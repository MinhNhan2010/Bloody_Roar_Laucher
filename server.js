import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import {
  BLOODY_ROAR_GAMES,
  ZOANTHROPE_FIGHTERS,
  REGIONS,
  OFFICIAL_RUNTIME_RELEASES,
  GYM_NAMED_ACTIONS,
  GYM_ROSTER_BR2,
  getGameById,
  sanitizeNetplayMods,
} from './shared/bloodyRoarCatalog.js';
import {
  extractSketchfabUid,
  inferFighterAndFormFromFilename,
} from './shared/fighterVisualProfiles.js';
import { scanDiscDirectory } from './desktop/discScanner.mjs';
import {
  detectAllRuntimes,
  detectExtremeRecompRuntime,
  detectGymRuntime,
  detectOpenKumiteRuntime,
  resolveRuntimePlan,
} from './desktop/runtimes.mjs';

const SERVER_FILE = fileURLToPath(import.meta.url);
const SERVER_DIR = path.dirname(SERVER_FILE);
const DIST_DIR = path.join(SERVER_DIR, 'dist');
const DATA_DIR = process.env.BR_DATA_DIR ? path.resolve(process.env.BR_DATA_DIR) : path.join(SERVER_DIR, 'data');
const MODELS_DIR = process.env.BR_MODELS_DIR ? path.resolve(process.env.BR_MODELS_DIR) : path.join(SERVER_DIR, 'models');
const GAMES_DIR = process.env.BR_GAMES_DIR ? path.resolve(process.env.BR_GAMES_DIR) : path.join(SERVER_DIR, 'games');
const RUNTIMES_DIR = process.env.BR_RUNTIMES_DIR ? path.resolve(process.env.BR_RUNTIMES_DIR) : path.join(SERVER_DIR, 'runtimes');
const RELEASE_DIR = process.env.BR_RELEASE_DIR ? path.resolve(process.env.BR_RELEASE_DIR) : path.join(SERVER_DIR, 'release');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
const PORTABLE_ZIP_NAME = 'BloodyRoar5in1-Portable-v1.0.0.zip';
const IS_PORTABLE_BUNDLE = fs.existsSync(path.join(SERVER_DIR, 'launcher-core.cjs'));
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(MODELS_DIR, { recursive: true });
fs.mkdirSync(GAMES_DIR, { recursive: true });
fs.mkdirSync(RUNTIMES_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '::';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createRoomCode() {
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function normalizeSerial(val) {
  return String(val || '')
    .trim()
    .toUpperCase()
    .replace(/_/g, '-')
    .replace(/\./g, '');
}

function computeElo(hostElo, guestElo, hostWon) {
  const k = 32;
  const expectedHost = 1 / (1 + 10 ** ((guestElo - hostElo) / 400));
  const actualHost = hostWon ? 1 : 0;
  const hostDelta = Math.round(k * (actualHost - expectedHost));
  const guestDelta = -hostDelta;
  return {
    hostDelta,
    guestDelta,
    newHostElo: Math.max(800, hostElo + hostDelta),
    newGuestElo: Math.max(800, guestElo + guestDelta),
  };
}

function loadPersistentData() {
  try {
    if (fs.existsSync(LEADERBOARD_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, 'utf8'));
      return {
        profiles: new Map(Object.entries(parsed.profiles || {})),
        matches: Array.isArray(parsed.matches) ? parsed.matches : [],
      };
    }
  } catch (err) {
    console.warn('Warning loading leaderboard snapshot:', err.message);
  }

  const seedProfiles = {
    'seed-yugo-vn': {
      sessionId: 'seed-yugo-vn',
      callsign: 'Yugo_Saigon',
      favoriteFighter: 'yugo',
      favoriteGame: 'br2',
      region: 'VN / SEA',
      elo: 1348,
      wins: 19,
      losses: 6,
      isBenchmark: true,
      updatedAt: Date.now() - 86400000,
    },
    'seed-shenlong-jp': {
      sessionId: 'seed-shenlong-jp',
      callsign: 'Shenlong_Osaka',
      favoriteFighter: 'shenlong',
      favoriteGame: 'br3',
      region: 'JP / Asia',
      elo: 1312,
      wins: 16,
      losses: 7,
      isBenchmark: true,
      updatedAt: Date.now() - 72000000,
    },
    'seed-cronos-na': {
      sessionId: 'seed-cronos-na',
      callsign: 'Cronos_Zero',
      favoriteFighter: 'cronos',
      favoriteGame: 'brextreme',
      region: 'NA / West',
      elo: 1274,
      wins: 12,
      losses: 6,
      isBenchmark: true,
      updatedAt: Date.now() - 50000000,
    },
    'seed-reiji-eu': {
      sessionId: 'seed-reiji-eu',
      callsign: 'Reiji_Crow',
      favoriteFighter: 'reiji',
      favoriteGame: 'br4',
      region: 'EU',
      elo: 1236,
      wins: 9,
      losses: 6,
      isBenchmark: true,
      updatedAt: Date.now() - 32000000,
    },
  };

  const seedMatches = [
    {
      id: 'seed-m1',
      gameId: 'br2',
      gameTitle: 'Bloody Roar II',
      discRegion: 'USA',
      discSerial: 'SCUS-94424',
      hostId: 'seed-yugo-vn',
      hostName: 'Yugo_Saigon',
      hostFighter: 'yugo',
      guestId: 'seed-shenlong-jp',
      guestName: 'Shenlong_Osaka',
      guestFighter: 'shenlong',
      winnerId: 'seed-yugo-vn',
      hostScore: 3,
      guestScore: 2,
      hostEloDelta: 14,
      guestEloDelta: -14,
      avgPingMs: 38,
      transport: 'WebRTC P2P',
      completedAt: Date.now() - 18000000,
    },
  ];

  return {
    profiles: new Map(Object.entries(seedProfiles)),
    matches: seedMatches,
  };
}

const persisted = loadPersistentData();
const profiles = persisted.profiles; // persistent Elo stats keyed by sessionId
const matchHistory = persisted.matches; // recent matches (capped at 100)
const onlineSessions = new Map(); // sessionId -> active connection & metadata
const rooms = new Map(); // roomId -> Room object
const tunnelSockets = new Map(); // `${matchToken}:${role}` -> ws

function savePersistentData() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const obj = {
      profiles: Object.fromEntries(profiles.entries()),
      matches: matchHistory.slice(0, 100),
    };
    const tmpFile = `${LEADERBOARD_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(obj, null, 2));
    fs.renameSync(tmpFile, LEADERBOARD_FILE);
  } catch (err) {
    console.warn('Could not persist leaderboard snapshot:', err.message);
  }
}

function getOrCreateProfile(sessionId, defaults = {}) {
  const existing = profiles.get(sessionId);
  if (existing) {
    if (defaults.callsign) existing.callsign = String(defaults.callsign).slice(0, 28);
    if (defaults.favoriteFighter) existing.favoriteFighter = String(defaults.favoriteFighter).slice(0, 24);
    if (defaults.favoriteGame) existing.favoriteGame = String(defaults.favoriteGame).slice(0, 24);
    if (defaults.region) existing.region = String(defaults.region).slice(0, 20);
    existing.updatedAt = Date.now();
    return existing;
  }
  const fresh = {
    sessionId,
    callsign: String(defaults.callsign || `Zoanthrope_${sessionId.slice(0, 4).toUpperCase()}`).slice(0, 28),
    favoriteFighter: String(defaults.favoriteFighter || 'yugo').slice(0, 24),
    favoriteGame: String(defaults.favoriteGame || 'br2').slice(0, 24),
    region: REGIONS.includes(defaults.region) ? defaults.region : 'VN / SEA',
    elo: 1200,
    wins: 0,
    losses: 0,
    isBenchmark: false,
    updatedAt: Date.now(),
  };
  profiles.set(sessionId, fresh);
  savePersistentData();
  return fresh;
}

function evaluateDiscMatch(room, guestDisc) {
  if (!guestDisc || !guestDisc.serial || !guestDisc.region) {
    return { matched: false, reason: 'Chưa chọn đĩa đối chiếu phía Guest' };
  }
  const hostSerialNorm = normalizeSerial(room.discSerial);
  const guestSerialNorm = normalizeSerial(guestDisc.serial);
  if (guestDisc.gameId && guestDisc.gameId !== room.gameId) {
    return {
      matched: false,
      reason: `Lệch phiên bản game (${guestDisc.gameId} ≠ ${room.gameId})`,
    };
  }
  if (String(guestDisc.region).toUpperCase() !== String(room.discRegion).toUpperCase()) {
    return {
      matched: false,
      reason: `Lệch phân vùng đĩa (${guestDisc.region} ≠ ${room.discRegion}) — Netplay yêu cầu cùng phân vùng`,
    };
  }
  if (hostSerialNorm && guestSerialNorm && hostSerialNorm !== guestSerialNorm) {
    return {
      matched: false,
      reason: `Lệch mã Serial (${guestDisc.serial} ≠ ${room.discSerial})`,
    };
  }
  return { matched: true, reason: `Khớp hoàn toàn (${guestDisc.serial} • ${guestDisc.region})` };
}

function sanitizeRoomForLobby(room, viewerSessionId) {
  const isMember = room.hostId === viewerSessionId || room.guestId === viewerSessionId;
  return {
    id: room.id,
    roomCode: isMember || room.isPublic ? room.roomCode : 'LOCKED',
    title: room.title,
    isPublic: room.isPublic,
    gameId: room.gameId,
    discRegion: room.discRegion,
    discSerial: room.discSerial,
    discFingerprint: room.discFingerprint,
    runtimeMode: room.runtimeMode,
    modPlan: room.modPlan,
    effectiveModPlan: sanitizeNetplayMods(room.gameId, room.modPlan).allowed,
    strippedMods: sanitizeNetplayMods(room.gameId, room.modPlan).stripped,
    status: room.status,
    hostId: room.hostId,
    hostName: room.hostName,
    hostFighter: room.hostFighter,
    hostPingMs: onlineSessions.get(room.hostId)?.pingMs ?? null,
    hostReady: room.hostReady,
    guestId: room.guestId,
    guestName: room.guestName,
    guestFighter: room.guestFighter,
    guestPingMs: room.guestId ? (onlineSessions.get(room.guestId)?.pingMs ?? null) : null,
    guestDiscSerial: room.guestDiscSerial,
    guestDiscRegion: room.guestDiscRegion,
    guestDiscFingerprint: room.guestDiscFingerprint,
    guestDiscMatched: room.guestDiscMatched,
    gateReason: room.gateReason,
    guestReady: room.guestReady,
    botType: room.botType || null,
    botDifficulty: room.botDifficulty || 'normal',
    matchToken: isMember ? room.matchToken : null,
    messages: isMember ? room.messages : [],
    createdAt: room.createdAt,
  };
}

function getLeaderboardList() {
  return Array.from(profiles.values())
    .map((p) => ({
      ...p,
      online: onlineSessions.has(p.sessionId),
      pingMs: onlineSessions.get(p.sessionId)?.pingMs ?? null,
    }))
    .sort((a, b) => b.elo - a.elo || b.wins - a.wins);
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastLobbyState() {
  const onlinePlayers = Array.from(onlineSessions.values()).map((s) => {
    const prof = profiles.get(s.sessionId);
    return {
      sessionId: s.sessionId,
      callsign: prof?.callsign || s.callsign,
      favoriteFighter: prof?.favoriteFighter || 'yugo',
      region: prof?.region || 'VN / SEA',
      elo: prof?.elo ?? 1200,
      pingMs: s.pingMs,
      desktopConnected: Boolean(s.desktopConnected),
      verifiedDiscCount: Array.isArray(s.verifiedDiscs) ? s.verifiedDiscs.length : 0,
      acceptingChallenges: s.acceptingChallenges !== false,
      activity: s.activity || 'idle',
    };
  });

  const leaderboard = getLeaderboardList().slice(0, 30);
  const recentMatches = matchHistory.slice(0, 25);

  for (const session of onlineSessions.values()) {
    const visibleRooms = Array.from(rooms.values())
      .filter((r) => r.isPublic || r.hostId === session.sessionId || r.guestId === session.sessionId)
      .map((r) => sanitizeRoomForLobby(r, session.sessionId))
      .sort((a, b) => b.createdAt - a.createdAt);

    sendJson(session.ws, {
      type: 'lobby-state',
      onlinePlayers,
      rooms: visibleRooms,
      leaderboard,
      recentMatches,
    });
  }
}

function broadcastRoomUpdate(room) {
  const hostSession = onlineSessions.get(room.hostId);
  const guestSession = room.guestId ? onlineSessions.get(room.guestId) : null;
  if (hostSession) {
    sendJson(hostSession.ws, {
      type: 'room-update',
      room: sanitizeRoomForLobby(room, room.hostId),
    });
  }
  if (guestSession) {
    sendJson(guestSession.ws, {
      type: 'room-update',
      room: sanitizeRoomForLobby(room, room.guestId),
    });
  }
  broadcastLobbyState();
}

function removePlayerFromRooms(sessionId) {
  let changed = false;
  for (const [roomId, room] of rooms.entries()) {
    if (room.hostId === sessionId) {
      const guestSession = room.guestId ? onlineSessions.get(room.guestId) : null;
      if (guestSession) {
        sendJson(guestSession.ws, {
          type: 'room-closed',
          roomId,
          reason: 'Chủ phòng đã rời sảnh đấu.',
        });
      }
      rooms.delete(roomId);
      changed = true;
    } else if (room.guestId === sessionId) {
      room.guestId = '';
      room.guestName = '';
      room.guestFighter = '';
      room.guestDiscSerial = '';
      room.guestDiscRegion = '';
      room.guestDiscFingerprint = '';
      room.guestDiscMatched = false;
      room.gateReason = 'Đang chờ đối thủ vào ghế P2';
      room.guestReady = false;
      room.status = 'waiting';
      room.matchToken = null;
      room.messages.push({
        id: crypto.randomUUID(),
        senderId: 'system',
        senderName: 'Hệ Thống',
        text: 'Người chơi P2 đã rời phòng.',
        createdAt: Date.now(),
      });
      broadcastRoomUpdate(room);
      changed = true;
    }
  }
  if (changed) broadcastLobbyState();
}

// Express App
const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'bloody-roar-online-launcher',
    gamesCount: BLOODY_ROAR_GAMES.length,
    onlinePlayers: onlineSessions.size,
    activeRooms: rooms.size,
    totalMatches: matchHistory.length,
    timestamp: Date.now(),
  });
});

app.get('/api/catalog', (_req, res) => {
  res.json({
    games: BLOODY_ROAR_GAMES,
    fighters: ZOANTHROPE_FIGHTERS,
    regions: REGIONS,
  });
});

app.get('/api/state', (_req, res) => {
  const publicRooms = Array.from(rooms.values())
    .filter((r) => r.isPublic)
    .map((r) => sanitizeRoomForLobby(r, ''));
  res.json({
    onlineCount: onlineSessions.size,
    rooms: publicRooms,
    leaderboard: getLeaderboardList().slice(0, 30),
    recentMatches: matchHistory.slice(0, 25),
  });
});

const DESKTOP_FILES = {
  'launcher.mjs': path.join(SERVER_DIR, 'desktop', 'launcher.mjs'),
  'discScanner.mjs': path.join(SERVER_DIR, 'desktop', 'discScanner.mjs'),
  'runtimes.mjs': path.join(SERVER_DIR, 'desktop', 'runtimes.mjs'),
  'Start-Windows.bat': path.join(SERVER_DIR, 'desktop', 'Start-Windows.bat'),
  'start-linux.sh': path.join(SERVER_DIR, 'desktop', 'start-linux.sh'),
  'bloodyRoarCatalog.js': path.join(SERVER_DIR, 'shared', 'bloodyRoarCatalog.js'),
  'discParserCore.js': path.join(SERVER_DIR, 'shared', 'discParserCore.js'),
};

app.get('/api/desktop/manifest', (req, res) => {
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const origin = `${proto}://${req.get('host')}`;
  res.json({
    serverOrigin: origin,
    bridgeUrl: 'http://127.0.0.1:19970',
    udpRelayPort: 7777,
    files: Object.keys(DESKTOP_FILES),
  });
});

app.get('/api/desktop/file/:name', (req, res) => {
  const name = req.params.name;
  const target = DESKTOP_FILES[name];
  if (!target || !fs.existsSync(target)) {
    res.status(404).json({ error: 'Desktop companion file not found' });
    return;
  }
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const origin = `${proto}://${req.get('host')}`;
  let content = fs.readFileSync(target, 'utf8');
  content = content.replaceAll('__DEFAULT_SERVER_ORIGIN__', origin);
  if (name === 'discScanner.mjs' || name === 'runtimes.mjs') {
    content = content.replaceAll('../shared/', './');
  }

  const isBinaryLike = name.endsWith('.sh') || name.endsWith('.bat');
  res.setHeader(
    'Content-Type',
    isBinaryLike ? 'text/plain; charset=utf-8' : 'application/javascript; charset=utf-8'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(content);
});

const SUPPORTED_MODEL_EXTS = new Set(['.zip', '.glb', '.gltf', '.fbx', '.dae', '.obj']);

app.get(['/api/fighter-vault', '/api/models'], (_req, res) => {
  try {
    const entries = fs.existsSync(MODELS_DIR)
      ? fs.readdirSync(MODELS_DIR, { withFileTypes: true })
      : [];
    const files = entries
      .filter((entry) => entry.isFile())
      .filter((entry) => SUPPORTED_MODEL_EXTS.has(path.extname(entry.name).toLowerCase()))
      .map((entry) => {
        const fullPath = path.join(MODELS_DIR, entry.name);
        const stat = fs.statSync(fullPath);
        const inferred = inferFighterAndFormFromFilename(entry.name);
        return {
          name: entry.name,
          sizeBytes: stat.size,
          updatedAt: stat.mtimeMs,
          fighterId: inferred.fighterId,
          form: inferred.form,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ modelsDir: MODELS_DIR, files });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to read models folder', files: [] });
  }
});

app.get(['/api/fighter-vault/file/:name', '/api/models/file/:name'], (req, res) => {
  const rawName = String(req.params.name || '');
  const safeName = path.basename(rawName);
  if (!safeName || safeName !== rawName || !SUPPORTED_MODEL_EXTS.has(path.extname(safeName).toLowerCase())) {
    res.status(400).json({ error: 'Invalid model file name' });
    return;
  }
  const target = path.join(MODELS_DIR, safeName);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.status(404).json({ error: 'Model file not found' });
    return;
  }
  res.sendFile(target);
});

const MAX_SKETCHFAB_BYTES = 80 * 1024 * 1024;

app.post(['/api/fighter-vault/sketchfab-import', '/api/models/sketchfab-import'], async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const uid = extractSketchfabUid(body.uidOrUrl);
    if (!uid) {
      res.status(400).json({ error: 'Link hoặc UID Sketchfab không hợp lệ (cần mã UID 32 ký tự).' });
      return;
    }

    const rawFighterId = String(body.fighterId || 'yugo').trim().toLowerCase();
    const cleanFighterId = rawFighterId === 'bakuryu2' ? 'bakuryu' : rawFighterId;
    if (!/^[a-z0-9_-]{1,32}$/.test(cleanFighterId)) {
      res.status(400).json({ error: 'Mã đấu sĩ không hợp lệ.' });
      return;
    }

    const cleanForm = body.form === 'beast' ? 'beast' : body.form === 'human' ? 'human' : '';
    if (!cleanForm) {
      res.status(400).json({ error: 'Dạng đấu sĩ phải là human hoặc beast.' });
      return;
    }

    const headers = { 'User-Agent': 'BloodyRoar5in1Launcher/1.0' };
    const metaResp = await fetch(`https://api.sketchfab.com/v3/models/${uid}`, { headers });
    if (!metaResp.ok) {
      res.status(metaResp.status === 404 ? 404 : 502).json({
        error: `Không tìm thấy model Sketchfab (${metaResp.status}).`,
      });
      return;
    }
    const meta = await metaResp.json();
    if (!meta?.isDownloadable) {
      res.status(422).json({
        error:
          'Tác giả trên Sketchfab đã khóa tải file cho model này (View-Only). Bạn có thể bấm "Xem 3D Gốc Sketchfab" để xoay xem trực tiếp hoặc tải pack từ The Models Resource.',
        isDownloadable: false,
        embedUrl: meta?.embedUrl || `https://sketchfab.com/models/${uid}/embed`,
        name: meta?.name || '',
      });
      return;
    }

    const token = String(body.apiToken || process.env.SKETCHFAB_API_TOKEN || '').trim();
    if (!token) {
      res.status(401).json({
        error:
          'Sketchfab yêu cầu API Token cá nhân miễn phí (Settings → Password & API trên Sketchfab) để tải tự động qua API, hoặc bạn có thể bấm mở trang Sketchfab tải file .glb/.zip rồi kéo thả vào đây.',
        requiresToken: true,
        viewerUrl: meta?.viewerUrl || `https://sketchfab.com/3d-models/${uid}`,
      });
      return;
    }

    const dlMetaResp = await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, {
      headers: { ...headers, Authorization: `Token ${token}` },
    });
    if (!dlMetaResp.ok) {
      res.status(dlMetaResp.status === 401 || dlMetaResp.status === 403 ? 401 : 502).json({
        error:
          dlMetaResp.status === 401 || dlMetaResp.status === 403
            ? 'API Token Sketchfab chưa đúng hoặc đã hết hạn.'
            : `Sketchfab từ chối yêu cầu tải (${dlMetaResp.status}).`,
        requiresToken: dlMetaResp.status === 401 || dlMetaResp.status === 403,
      });
      return;
    }

    const dlData = await dlMetaResp.json();
    const downloadUrl = dlData?.glb?.url || dlData?.gltf?.url || dlData?.source?.url;
    if (!downloadUrl) {
      res.status(502).json({ error: 'Sketchfab không trả về liên kết tải glTF/GLB hợp lệ.' });
      return;
    }

    const binResp = await fetch(downloadUrl, { headers });
    if (!binResp.ok) {
      res.status(502).json({ error: `Tải file 3D từ CDN Sketchfab thất bại (${binResp.status}).` });
      return;
    }
    const contentLen = Number(binResp.headers.get('content-length') || 0);
    if (contentLen > MAX_SKETCHFAB_BYTES) {
      res.status(413).json({ error: 'File Sketchfab vượt quá giới hạn an toàn 80 MB.' });
      return;
    }

    const buf = Buffer.from(await binResp.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_SKETCHFAB_BYTES) {
      res.status(413).json({ error: 'Kích thước file Sketchfab không hợp lệ (rỗng hoặc > 80 MB).' });
      return;
    }

    const isGlbMagic =
      buf.byteLength >= 4 &&
      buf[0] === 0x67 &&
      buf[1] === 0x6c &&
      buf[2] === 0x54 &&
      buf[3] === 0x46;
    const ext = dlData?.glb?.url || isGlbMagic ? '.glb' : '.zip';
    const fileName = `${cleanFighterId}_${cleanForm}_sketchfab_${uid.slice(0, 8)}${ext}`;
    fs.mkdirSync(MODELS_DIR, { recursive: true });
    fs.writeFileSync(path.join(MODELS_DIR, fileName), buf);

    res.json({
      ok: true,
      fileName,
      sizeBytes: buf.byteLength,
      modelName: meta?.name || fileName,
      author: meta?.user?.username || '',
    });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Lỗi máy chủ khi tải model Sketchfab.' });
  }
});

const MODEL_MESH_EXTS = ['.glb', '.gltf', '.fbx', '.dae', '.obj'];

function detectBloodyRoarModelArchive(fileName, fileBytes) {
  const outer = inferFighterAndFormFromFilename(fileName);
  const ext = path.extname(fileName).toLowerCase();
  if (ext !== '.zip') {
    return {
      valid3D: MODEL_MESH_EXTS.includes(ext),
      fighterId: outer.fighterId,
      form: outer.form,
      error: MODEL_MESH_EXTS.includes(ext) ? null : 'Định dạng file 3D không được hỗ trợ.',
    };
  }

  let unzipped;
  try {
    unzipped = unzipSync(new Uint8Array(fileBytes));
  } catch {
    return {
      valid3D: false,
      fighterId: outer.fighterId,
      form: outer.form,
      error: 'File ZIP model không hợp lệ hoặc bị hỏng.',
    };
  }

  const meshEntries = Object.keys(unzipped).filter((entry) => {
    const low = entry.toLowerCase();
    return !low.endsWith('/') && MODEL_MESH_EXTS.some((mExt) => low.endsWith(mExt));
  });
  if (meshEntries.length === 0) {
    return {
      valid3D: false,
      fighterId: outer.fighterId,
      form: outer.form,
      error: 'Gói ZIP không chứa file lưới 3D (.dae, .obj, .gltf, .glb).',
    };
  }

  let resolvedFighterId = outer.fighterId;
  let sawHumanMesh = false;
  let sawBeastMesh = false;
  for (const entryPath of meshEntries) {
    const entryInf = inferFighterAndFormFromFilename(entryPath);
    if (!resolvedFighterId && entryInf.fighterId) {
      resolvedFighterId = entryInf.fighterId;
    }
    if (entryInf.form === 'both') {
      sawHumanMesh = true;
      sawBeastMesh = true;
    } else if (entryInf.form === 'beast') {
      sawBeastMesh = true;
    } else {
      sawHumanMesh = true;
    }
  }

  let resolvedForm = outer.form;
  if (outer.form !== 'both' && sawHumanMesh && sawBeastMesh) {
    resolvedForm = 'both';
  }

  return {
    valid3D: true,
    fighterId: resolvedFighterId,
    form: resolvedForm,
    error: null,
  };
}

app.post(
  ['/api/fighter-vault/batch-upload', '/api/models/batch-upload'],
  express.raw({ type: 'application/octet-stream', limit: '60mb' }),
  (req, res) => {
    try {
      const rawFileName = String(req.query.fileName || '').trim();
      const cleanBase = path.basename(rawFileName).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
      const ext = path.extname(cleanBase).toLowerCase();
      if (!cleanBase || !SUPPORTED_MODEL_EXTS.has(ext)) {
        res.status(400).json({ error: 'Tên file hoặc định dạng 3D (.zip/.glb/.gltf/.dae/.obj) không hợp lệ.' });
        return;
      }

      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bodyBuf.byteLength === 0 || bodyBuf.byteLength > 60 * 1024 * 1024) {
        res.status(400).json({ error: 'Dữ liệu model rỗng hoặc vượt quá giới hạn 60 MB.' });
        return;
      }

      const detection = detectBloodyRoarModelArchive(cleanBase, bodyBuf);
      if (!detection.valid3D) {
        res.status(400).json({ error: detection.error || 'File model 3D không hợp lệ.' });
        return;
      }

      const outerInf = inferFighterAndFormFromFilename(cleanBase);
      const qFighter = String(req.query.fighterId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const cleanQueryFighter = qFighter === 'bakuryu2' ? 'bakuryu' : qFighter;
      const qForm =
        req.query.form === 'beast' || req.query.form === 'human' || req.query.form === 'both'
          ? req.query.form
          : 'human';

      const resolvedFighterId = detection.fighterId || cleanQueryFighter || 'yugo';
      const resolvedForm = detection.fighterId ? detection.form : qForm;
      const savedName = outerInf.fighterId ? cleanBase : `${resolvedFighterId}_${resolvedForm}_${cleanBase}`;

      fs.mkdirSync(MODELS_DIR, { recursive: true });
      fs.writeFileSync(path.join(MODELS_DIR, savedName), bodyBuf);

      res.json({
        ok: true,
        fileName: savedName,
        fighterId: resolvedFighterId,
        form: resolvedForm,
        sizeBytes: bodyBuf.byteLength,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Lỗi máy chủ khi lưu gói model 3D.' });
    }
  }
);

app.post(['/api/fighter-vault/sync-downloads', '/api/models/sync-downloads'], (req, res) => {
  try {
    const customDir = typeof req.body?.directory === 'string' ? req.body.directory.trim() : '';
    const targetDir = customDir ? path.resolve(customDir) : path.join(os.homedir(), 'Downloads');
    if (!fs.existsSync(targetDir)) {
      res.json({
        ok: true,
        directory: targetDir,
        importedCount: 0,
        imported: [],
        message: 'Không tìm thấy thư mục Downloads trên máy này.',
      });
      return;
    }

    const candidates = [];
    const scanLevel = (dir, depth) => {
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && depth < 1) {
          scanLevel(full, depth + 1);
        } else if (entry.isFile() && SUPPORTED_MODEL_EXTS.has(path.extname(entry.name).toLowerCase())) {
          candidates.push({ name: entry.name, fullPath: full });
        }
      }
    };
    scanLevel(targetDir, 0);

    fs.mkdirSync(MODELS_DIR, { recursive: true });
    const imported = [];
    for (const item of candidates) {
      const outerInf = inferFighterAndFormFromFilename(item.name);
      const isBloodyName = item.name.toLowerCase().includes('bloody');
      if (!outerInf.fighterId && !isBloodyName) continue;

      let stat;
      try {
        stat = fs.statSync(item.fullPath);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size === 0 || stat.size > 60 * 1024 * 1024) continue;

      const bytes = fs.readFileSync(item.fullPath);
      const detection = detectBloodyRoarModelArchive(item.name, bytes);
      if (!detection.valid3D || !detection.fighterId) continue;

      const safeBase = path.basename(item.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
      const savedName = outerInf.fighterId
        ? safeBase
        : `${detection.fighterId}_${detection.form}_${safeBase}`;
      fs.writeFileSync(path.join(MODELS_DIR, savedName), bytes);
      imported.push({
        fileName: savedName,
        fighterId: detection.fighterId,
        form: detection.form,
        sizeBytes: stat.size,
      });
    }

    res.json({
      ok: true,
      directory: targetDir,
      importedCount: imported.length,
      imported,
    });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Lỗi quét thư mục Downloads để đồng bộ model.' });
  }
});

// BYOD: import a folder of models the user extracted from their OWN game disc (e.g. via Noesis or the
// blender_byod_normalize.py tool). Recursive, path-aware fighter detection, loose .dae/.obj/.gltf are
// zipped together with sibling textures/materials so the launcher can load them as one package.
const BYOD_SIDECAR_EXTS = new Set(['.png', '.jpg', '.jpeg', '.tga', '.bmp', '.dds', '.webp', '.mtl', '.bin']);
const BYOD_MAX_FILES = 400;

function inferFromPath(fullPath, rootDir) {
  const rel = path.relative(rootDir, fullPath);
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  const fileInf = inferFighterAndFormFromFilename(parts[parts.length - 1] || '');
  let fighterId = fileInf.fighterId;
  let form = fileInf.form !== 'human' || /human/i.test(parts[parts.length - 1] || '') ? fileInf.form : '';
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    const dirInf = inferFighterAndFormFromFilename(parts[i]);
    if (!fighterId && dirInf.fighterId) fighterId = dirInf.fighterId;
    if (!form && (dirInf.form === 'beast' || /beast|zoan|animal|transform/i.test(parts[i]))) form = 'beast';
    if (!form && /human/i.test(parts[i])) form = 'human';
    if (fighterId && form) break;
  }
  if (!form) form = 'human';
  return { fighterId, form };
}

app.post(['/api/fighter-vault/import-folder', '/api/models/import-folder'], (req, res) => {
  try {
    const rawDir = typeof req.body?.directory === 'string' ? req.body.directory.trim() : '';
    if (!rawDir) {
      res.status(400).json({ error: 'Hãy nhập đường dẫn thư mục chứa model gốc bạn đã trích xuất.' });
      return;
    }
    const rootDir = path.resolve(rawDir);
    if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
      res.status(404).json({ error: `Không tìm thấy thư mục: ${rootDir}` });
      return;
    }
    const meshes = [];
    let visited = 0;
    const walk = (dir, depth) => {
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || visited > 20000) continue;
        visited += 1;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && depth < 4) walk(full, depth + 1);
        else if (entry.isFile() && SUPPORTED_MODEL_EXTS.has(path.extname(entry.name).toLowerCase())) {
          meshes.push(full);
        }
      }
    };
    walk(rootDir, 0);

    fs.mkdirSync(MODELS_DIR, { recursive: true });
    const imported = [];
    const skipped = [];
    for (const full of meshes.slice(0, BYOD_MAX_FILES)) {
      const inf = inferFromPath(full, rootDir);
      const base = path.basename(full);
      if (!inf.fighterId) {
        skipped.push({ file: path.relative(rootDir, full), reason: 'Không nhận ra tên đấu sĩ' });
        continue;
      }
      const stat = fs.statSync(full);
      if (stat.size === 0 || stat.size > 60 * 1024 * 1024) {
        skipped.push({ file: path.relative(rootDir, full), reason: 'Rỗng hoặc > 60 MB' });
        continue;
      }
      const ext = path.extname(base).toLowerCase();
      const stem = path.basename(base, ext).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48);
      const prefix = `${inf.fighterId}_${inf.form}_byod_${stem}`;
      let savedName;
      let bytes;
      if (ext === '.dae' || ext === '.obj' || ext === '.gltf') {
        const entries = { [base]: new Uint8Array(fs.readFileSync(full)) };
        const dir = path.dirname(full);
        let sidecarBytes = 0;
        for (const sib of fs.readdirSync(dir, { withFileTypes: true })) {
          if (!sib.isFile() || sib.name === base) continue;
          if (!BYOD_SIDECAR_EXTS.has(path.extname(sib.name).toLowerCase())) continue;
          const sibPath = path.join(dir, sib.name);
          const sz = fs.statSync(sibPath).size;
          if (sidecarBytes + sz > 50 * 1024 * 1024) break;
          sidecarBytes += sz;
          entries[sib.name] = new Uint8Array(fs.readFileSync(sibPath));
        }
        bytes = Buffer.from(zipSync(entries, { level: 6 }));
        savedName = `${prefix}.zip`;
      } else {
        bytes = fs.readFileSync(full);
        savedName = `${prefix}${ext}`;
        if (ext === '.zip' && !detectBloodyRoarModelArchive(base, bytes).valid3D) {
          skipped.push({ file: path.relative(rootDir, full), reason: 'ZIP không chứa model 3D' });
          continue;
        }
      }
      fs.writeFileSync(path.join(MODELS_DIR, savedName), bytes);
      imported.push({ fileName: savedName, fighterId: inf.fighterId, form: inf.form, sizeBytes: bytes.byteLength });
    }
    res.json({ ok: true, directory: rootDir, scanned: meshes.length, importedCount: imported.length, imported, skipped });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Lỗi khi nhập thư mục model gốc.' });
  }
});

const DCC_TOOLS_DIR = path.join(SERVER_DIR, 'dcc-tools');
const ALLOWED_DCC_SCRIPTS = new Set([
  'blender_zoanthrope_rig.py',
  'maya_zoanthrope_rig.py',
  '3dsmax_zoanthrope_rig.ms',
  'blender_byod_normalize.py',
  'README-DCC-VI.md',
]);

app.get('/api/dcc/script/:name', (req, res) => {
  const safeName = path.basename(String(req.params.name || ''));
  if (!ALLOWED_DCC_SCRIPTS.has(safeName)) {
    res.status(404).json({ error: 'DCC starter script not found' });
    return;
  }
  const target = path.join(DCC_TOOLS_DIR, safeName);
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: 'DCC script file missing on disk' });
    return;
  }
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.sendFile(target);
});

// =========================================================================
// Unified Local Launcher, 1-Click Runtime Installer, BloodyRoar2-gym & ZIP
// =========================================================================
let gymChildProcess = null;

function computeGymChecksum(state) {
  return (
    '0x' +
    crypto
      .createHash('sha1')
      .update(`${state.frame}:${state.player_health}:${state.opponent_health}:${state.beast_meter}:${state.lastAction}:${state.selectedRoster}`)
      .digest('hex')
      .slice(0, 8)
  );
}

function buildMockGymScreenshotB64(state) {
  const esc = (v) => String(v).replace(/[<>&"']/g, '');
  const p1W = Math.max(0, Math.min(180, Math.round((state.player_health / 100) * 180)));
  const p2W = Math.max(0, Math.min(180, Math.round((state.opponent_health / 100) * 180)));
  const beastW = Math.max(0, Math.min(120, Math.round((state.beast_meter / 100) * 120)));
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270">',
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#120918"/><stop offset="100%" stop-color="#05070e"/></linearGradient></defs>',
    '<rect width="480" height="270" fill="url(#bg)"/>',
    '<rect x="20" y="18" width="180" height="14" rx="3" fill="#242938"/>',
    `<rect x="20" y="18" width="${p1W}" height="14" rx="3" fill="#38bdf8"/>`,
    '<rect x="280" y="18" width="180" height="14" rx="3" fill="#242938"/>',
    `<rect x="${460 - p2W}" y="18" width="${p2W}" height="14" rx="3" fill="#f43f5e"/>`,
    `<text x="240" y="30" text-anchor="middle" fill="#fbbf24" font-family="monospace" font-size="16" font-weight="bold">${state.round_time}</text>`,
    `<text x="20" y="48" fill="#e2e8f0" font-family="monospace" font-size="11">${esc(state.selectedRoster.toUpperCase())} (P1)</text>`,
    '<text x="460" y="48" text-anchor="end" fill="#fda4af" font-family="monospace" font-size="11">SHENLONG (CPU/GYM)</text>',
    '<rect x="20" y="56" width="120" height="7" rx="2" fill="#1e293b"/>',
    `<rect x="20" y="56" width="${beastW}" height="7" rx="2" fill="#a855f7"/>`,
    '<line x1="0" y1="220" x2="480" y2="220" stroke="#334155" stroke-width="2"/>',
    `<circle cx="155" cy="172" r="28" fill="${state.beast_meter >= 100 ? '#a855f7' : '#0284c7'}" opacity="0.85"/>`,
    '<circle cx="325" cy="172" r="28" fill="#e11d48" opacity="0.85"/>',
    `<text x="155" y="176" text-anchor="middle" fill="#fff" font-family="monospace" font-size="11" font-weight="bold">${esc(state.lastAction)}</text>`,
    '<text x="325" y="176" text-anchor="middle" fill="#fff" font-family="monospace" font-size="11">GUARD</text>',
    `<text x="240" y="250" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="10">FRAME ${state.frame} | CRC ${esc(state.rendered_frame_checksum)} | MODE ${esc(state.mode.toUpperCase())}</text>`,
    '</svg>',
  ].join('');
  return Buffer.from(svg, 'utf8').toString('base64');
}

const gymSession = {
  running: false,
  mode: 'mock',
  serverUrl: null,
  frame: 0,
  player_health: 100,
  opponent_health: 100,
  beast_meter: 20,
  opponent_beast_meter: 15,
  round_time: 99,
  terminal: false,
  native_playable: false,
  rendered_frame_checksum: '0x00000000',
  render_progressing: false,
  effects_progressing: false,
  audio_progressing: false,
  emulated_fps: 60,
  screenshot_b64: null,
  lastAction: 'idle',
  selectedRoster: 'yugo',
};
gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);

function stopGymProcess() {
  if (gymChildProcess && !gymChildProcess.killed) {
    try {
      gymChildProcess.kill();
    } catch {
      // ignore kill error
    }
  }
  gymChildProcess = null;
}

const shutdownServer = () => {
  stopGymProcess();
  process.exit(0);
};
process.on('SIGINT', shutdownServer);
process.on('SIGTERM', shutdownServer);
process.on('exit', stopGymProcess);

function applyMockGymAction(actionName) {
  const clean = GYM_NAMED_ACTIONS.includes(actionName) ? actionName : 'idle';
  gymSession.frame += 4;
  gymSession.round_time = Math.max(0, 99 - Math.floor(gymSession.frame / 60));

  let damage = 0;
  let beastDelta = 2;
  let selfDamage = 0;
  if (['punch', 'jump_punch', 'forward_punch'].includes(clean)) {
    damage = 7;
    beastDelta = 8;
  } else if (['kick', 'crouch_kick'].includes(clean)) {
    damage = 9;
    beastDelta = 9;
  } else if (clean === 'punch_kick') {
    damage = 12;
    beastDelta = 12;
  } else if (clean === 'transform') {
    gymSession.beast_meter = 100;
    damage = 4;
    beastDelta = 0;
  } else if (clean === 'beast_punch') {
    damage = 16;
    beastDelta = -4;
  } else if (clean === 'beast_kick') {
    damage = 20;
    beastDelta = -6;
  } else if (['guard', 'back_guard'].includes(clean)) {
    gymSession.opponent_beast_meter = Math.min(100, gymSession.opponent_beast_meter + 2);
  } else if (clean === 'dash_forward') {
    beastDelta = 4;
    selfDamage = 1;
  }

  gymSession.opponent_health = Math.max(0, Math.min(100, gymSession.opponent_health - damage));
  gymSession.player_health = Math.max(0, Math.min(100, gymSession.player_health - selfDamage));
  gymSession.beast_meter = Math.max(0, Math.min(100, gymSession.beast_meter + beastDelta));
  gymSession.lastAction = clean;
  gymSession.terminal =
    gymSession.opponent_health <= 0 || gymSession.player_health <= 0 || gymSession.round_time <= 0;
  gymSession.render_progressing = true;
  gymSession.effects_progressing = damage > 0 || clean === 'transform';
  gymSession.audio_progressing = true;
  gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
  gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
}

async function buildLauncherStatus() {
  const scan = await scanDiscDirectory(GAMES_DIR, 4);
  const allRuntimes = detectAllRuntimes(RUNTIMES_DIR);
  const gymRt = detectGymRuntime(RUNTIMES_DIR);
  const okBeastRt = detectOpenKumiteRuntime(RUNTIMES_DIR);
  const brExtremeRt = detectExtremeRecompRuntime(RUNTIMES_DIR);
  const gamesRecord = {};
  for (const rt of allRuntimes) {
    gamesRecord[rt.gameId] = {
      detected: Boolean(rt.nativeRecomp.installed || rt.emulatorFallback.installed),
      preferredEngine: rt.nativeRecomp.installed ? 'native-recomp' : rt.emulatorFallback.name,
      nativeExecutable: rt.nativeRecomp.installed ? rt.nativeRecomp.executable : null,
      fallbackExecutable: rt.emulatorFallback.installed ? rt.emulatorFallback.executable : null,
    };
  }

  const zipPath = path.join(RELEASE_DIR, PORTABLE_ZIP_NAME);
  let portableZipReady = false;
  let portableZipBytes = 0;
  if (fs.existsSync(zipPath)) {
    try {
      const stat = fs.statSync(zipPath);
      if (stat.isFile() && stat.size > 0) {
        portableZipReady = true;
        portableZipBytes = stat.size;
      }
    } catch {
      portableZipReady = false;
    }
  }

  return {
    ok: true,
    version: '1.0.0',
    platform: process.platform,
    arch: process.arch,
    isPortable: IS_PORTABLE_BUNDLE,
    portableZipReady,
    portableZipName: PORTABLE_ZIP_NAME,
    portableZipBytes,
    directories: {
      games: GAMES_DIR,
      runtimes: RUNTIMES_DIR,
      models: MODELS_DIR,
      data: DATA_DIR,
      release: RELEASE_DIR,
    },
    runtimes: {
      games: gamesRecord,
      gym: {
        detected: gymRt.installed,
        executable: gymRt.executable,
        serverRunning: gymSession.running,
        serverUrl: gymSession.serverUrl,
        pid: gymChildProcess ? gymChildProcess.pid || null : null,
      },
      okBeast: okBeastRt,
      brExtreme: brExtremeRt,
    },
    localDiscs: scan.discs.map((d) => ({
      fileName: d.fileName,
      fullPath: d.fullPath,
      fileSize: d.fileSize,
      gameId: d.gameId,
      serial: d.serial,
      region: d.region,
      platform: d.platform,
      label: `${d.gameTitle || d.gameId} (${d.serial})`,
      sha1: d.sha1 || null,
    })),
    scanErrors: scan.errors,
    officialReleases: OFFICIAL_RUNTIME_RELEASES,
  };
}

function collectFilesForFallbackZip(rootDir, baseRel, zipEntries) {
  if (!fs.existsSync(rootDir)) return;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const abs = path.join(rootDir, entry.name);
    const rel = path.posix.join(baseRel, entry.name);
    if (entry.isDirectory()) {
      collectFilesForFallbackZip(abs, rel, zipEntries);
    } else if (entry.isFile()) {
      zipEntries[rel] = fs.readFileSync(abs);
    }
  }
}

app.get('/api/launcher/status', async (_req, res) => {
  try {
    const status = await buildLauncherStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi đọc trạng thái launcher.' });
  }
});

app.post('/api/launcher/scan-discs', async (req, res) => {
  try {
    const customDir = typeof req.body?.directory === 'string' && req.body.directory.trim()
      ? path.resolve(req.body.directory.trim())
      : GAMES_DIR;
    const result = await scanDiscDirectory(customDir, 4);
    res.json({
      ok: true,
      directory: result.directory,
      discs: result.discs,
      errors: result.errors,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi quét thư mục games/.' });
  }
});

const VALID_INSTALL_TARGETS = new Set([
  'br2Recomp',
  'br2Gym',
  'okBeast',
  'okBeastWeb',
  'brExtremeRecomp',
]);

app.use('/okbeast-web', (req, res, next) => {
  const webRoot = path.join(RUNTIMES_DIR, 'okbeast-web');
  if (!fs.existsSync(webRoot)) {
    res.status(404).send('Chưa cài OpenKumiteBeast Web (WASM). Hãy bấm "Cài OpenKumiteBeast Web" trong Studio.');
    return;
  }
  express.static(webRoot)(req, res, next);
});

app.post('/api/launcher/install-runtime', async (req, res) => {
  try {
    const rawTarget = String(req.body?.target || 'br2Recomp');
    const target = VALID_INSTALL_TARGETS.has(rawTarget) ? rawTarget : 'br2Recomp';
    const platKey =
      process.platform === 'win32'
        ? 'windows'
        : process.platform === 'darwin'
          ? 'macos'
          : 'linux';
    const releaseGroup = OFFICIAL_RUNTIME_RELEASES[target];
    const asset = releaseGroup?.[platKey];
    if (!asset) {
      res.status(400).json({
        ok: false,
        error: `Phiên bản chính thức ${target} (${releaseGroup?.tag || ''}) chưa có gói binary cho hệ điều hành ${process.platform}. Hãy dùng Windows/Linux hoặc cài trình giả lập dự phòng.`,
      });
      return;
    }

    const downloadResp = await fetch(asset.url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'BloodyRoar5in1Launcher/1.1.0' },
    });
    if (!downloadResp.ok) {
      res.status(502).json({
        ok: false,
        error: `Tải gói ${asset.fileName} thất bại (HTTP ${downloadResp.status}).`,
      });
      return;
    }

    const buf = Buffer.from(await downloadResp.arrayBuffer());
    const sha256Actual = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
    if (buf.byteLength !== asset.bytes || sha256Actual !== asset.sha256.toLowerCase()) {
      res.status(422).json({
        ok: false,
        error: `Kiểm tra SHA-256 không khớp cho ${asset.fileName}. Đã hủy giải nén để bảo toàn an toàn.`,
        expectedSha256: asset.sha256,
        actualSha256: sha256Actual,
        expectedBytes: asset.bytes,
        actualBytes: buf.byteLength,
      });
      return;
    }

    const installDir = path.resolve(RUNTIMES_DIR, asset.installSubdir);
    fs.mkdirSync(installDir, { recursive: true });
    let extractedFiles = 0;
    let archiveSavedOnly = false;

    if (asset.archiveType === 'zip') {
      const files = unzipSync(new Uint8Array(buf));
      for (const [rawEntryName, fileBytes] of Object.entries(files)) {
        const cleanRel = rawEntryName.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleanRel || cleanRel.endsWith('/')) continue;
        const destPath = path.resolve(installDir, cleanRel);
        if (!destPath.startsWith(installDir + path.sep)) {
          throw new Error(`Unsafe zip path blocked: ${rawEntryName}`);
        }
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, fileBytes);
        extractedFiles += 1;
        if (process.platform !== 'win32') {
          const isElf =
            fileBytes.length >= 4 &&
            fileBytes[0] === 0x7f &&
            fileBytes[1] === 0x45 &&
            fileBytes[2] === 0x4c &&
            fileBytes[3] === 0x46;
          if (isElf || destPath.endsWith('.sh') || !path.extname(destPath)) {
            fs.chmodSync(destPath, 0o755);
          }
        }
      }
    } else if (asset.archiveType === 'rar') {
      const savedRar = path.join(installDir, asset.fileName);
      fs.writeFileSync(savedRar, buf);
      let unpacked = false;
      for (const [tool, toolArgs] of [
        ['7z', ['x', '-y', savedRar, `-o${installDir}`]],
        ['unrar', ['x', '-o+', savedRar, `${installDir}${path.sep}`]],
        ['unar', ['-f', '-o', installDir, savedRar]],
        ['bsdtar', ['-xf', savedRar, '-C', installDir]],
      ]) {
        try {
          execFileSync(tool, toolArgs, { stdio: 'ignore', timeout: 30000 });
          unpacked = true;
          break;
        } catch {
          // try next extractor if available
        }
      }
      extractedFiles = fs.readdirSync(installDir).length;
      archiveSavedOnly = !unpacked || extractedFiles <= 1;
    } else {
      const tmpArchive = path.join(RUNTIMES_DIR, `_tmp_${Date.now()}_${asset.fileName}`);
      fs.writeFileSync(tmpArchive, buf);
      try {
        execFileSync('tar', ['-xzf', tmpArchive, '-C', installDir], { stdio: 'ignore' });
      } finally {
        if (fs.existsSync(tmpArchive)) fs.unlinkSync(tmpArchive);
      }
      for (const binName of ['okbeast', 'bloodyroar2-gym']) {
        const binCand = path.join(installDir, binName);
        if (fs.existsSync(binCand) && process.platform !== 'win32') {
          fs.chmodSync(binCand, 0o755);
        }
      }
      extractedFiles = fs.readdirSync(installDir).length;
    }

    const updatedStatus = await buildLauncherStatus();
    res.json({
      ok: true,
      target,
      fileName: asset.fileName,
      bytes: buf.byteLength,
      sha256: sha256Actual,
      sha256Verified: true,
      installDir,
      extractedFiles,
      archiveSavedOnly,
      status: updatedStatus,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi cài đặt runtime chính thức.' });
  }
});

// ---------------------------------------------------------------------------
// Sculta 3D (https://github.com/wrong-nebula/sculta, GPL-3.0)
// Never bundled: downloaded on demand from the official GitHub release, size +
// SHA-256 pinned below (copied from the release's own .sha256 files), extracted to
// runtimes/sculta/. User source is evaluated with --no-fs (no filesystem imports) and
// strict invariants (never --no-strict).
// ---------------------------------------------------------------------------
const SCULTA_VERSION = '0.4.7';
const SCULTA_RELEASE_BASE = `https://github.com/wrong-nebula/sculta/releases/download/v${SCULTA_VERSION}`;
const SCULTA_ASSETS = {
  'win32-x64': { file: 'sculta-windows-x86_64.zip', bytes: 4034554, sha256: 'e3219806d314595138a8cba5ab9cbee6c8dc3f2d212ceaa5bbff75808eb30eea', type: 'zip' },
  'linux-x64': { file: 'sculta-linux-x86_64-musl.tar.gz', bytes: 3865786, sha256: '6372c368ff2fd2c5525d400ef1746ea8765617c0c0f701809933027d6d107f29', type: 'tgz' },
  'linux-arm64': { file: 'sculta-linux-aarch64-musl.tar.gz', bytes: 3349907, sha256: '214a9b47ebfdcca1d7e2f16b012c8f73300663c81f85b783384d12f1ae4e532d', type: 'tgz' },
  'darwin-arm64': { file: 'sculta-macos-aarch64.tar.gz', bytes: 3163296, sha256: '5dad2c36edd2341759995ee164d1462e0f54d67aeedbf73d1cc2a4467e7ae554', type: 'tgz' },
  'darwin-x64': { file: 'sculta-macos-x86_64.tar.gz', bytes: 3597185, sha256: 'df10df3d161469af1540b35d14dcd3450871097845d17a4dda5904c4a93af9cc', type: 'tgz' },
};
const SCULTA_DIR = path.join(RUNTIMES_DIR, 'sculta');
const SCULTA_VIEWS = new Set(['iso', 'front', 'back', 'left', 'right', 'top', 'quad']);
const SCULTA_INSPECT_EXTS = new Set(['.glb', '.obj', '.stl']);
const SCULTA_NOT_INSTALLED = 'Chưa cài Sculta. Bấm "Cài Sculta" trong Sculta Studio (tải từ GitHub chính thức, kiểm tra SHA-256).';

function scultaExeName(base = 'sculta') {
  return process.platform === 'win32' ? `${base}.exe` : base;
}

function scultaBinPath() {
  if (process.env.SCULTA_BIN && fs.existsSync(process.env.SCULTA_BIN)) return process.env.SCULTA_BIN;
  const p = path.join(SCULTA_DIR, scultaExeName());
  return fs.existsSync(p) ? p : null;
}

function scultaStatus() {
  const platformKey = `${process.platform}-${process.arch}`;
  const bin = scultaBinPath();
  let version = null;
  if (bin) {
    try {
      version = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 8000 }).trim();
    } catch {
      version = null;
    }
  }
  const mcp = bin ? path.join(path.dirname(bin), scultaExeName('sculta-mcp')) : null;
  return {
    ok: true,
    installed: Boolean(bin && version),
    version,
    binPath: bin,
    mcpPath: mcp && fs.existsSync(mcp) ? mcp : null,
    pinnedVersion: SCULTA_VERSION,
    platformKey,
    assetAvailable: Boolean(SCULTA_ASSETS[platformKey]),
    asset: SCULTA_ASSETS[platformKey]?.file || null,
    license: 'GPL-3.0 (tải theo yêu cầu, không đóng gói kèm launcher)',
    releaseUrl: `https://github.com/wrong-nebula/sculta/releases/tag/v${SCULTA_VERSION}`,
  };
}

function runSculta(args, { input, timeoutMs = 20000, cwd } = {}) {
  return new Promise((resolve) => {
    const bin = scultaBinPath();
    if (!bin) {
      resolve({ code: -1, stdout: '', stderr: SCULTA_NOT_INSTALLED });
      return;
    }
    const child = spawn(bin, args, { cwd: cwd || os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    const cap = 8 * 1024 * 1024;
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (d) => {
      if (stdout.length < cap) stdout += d;
    });
    child.stderr.on('data', (d) => {
      if (stderr.length < cap) stderr += d;
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err?.message || err) });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code: signal ? -1 : code, stdout, stderr: signal ? `Sculta bị dừng sau ${timeoutMs / 1000}s` : stderr });
    });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

app.get('/api/sculta/status', (_req, res) => {
  res.json(scultaStatus());
});

app.post('/api/sculta/install', async (_req, res) => {
  try {
    const platformKey = `${process.platform}-${process.arch}`;
    const asset = SCULTA_ASSETS[platformKey];
    if (!asset) {
      res.status(400).json({ ok: false, error: `Sculta v${SCULTA_VERSION} chưa có bản cho ${platformKey}.` });
      return;
    }
    const url = `${SCULTA_RELEASE_BASE}/${asset.file}`;
    const resp = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'BloodyRoar5in1Launcher/1.1.0' } });
    if (!resp.ok) {
      res.status(502).json({ ok: false, error: `Tải ${asset.file} thất bại (HTTP ${resp.status}).` });
      return;
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (buf.byteLength !== asset.bytes || sha !== asset.sha256) {
      res.status(422).json({
        ok: false,
        error: `SHA-256 không khớp cho ${asset.file}. Đã hủy cài đặt.`,
        expectedSha256: asset.sha256,
        actualSha256: sha,
        expectedBytes: asset.bytes,
        actualBytes: buf.byteLength,
      });
      return;
    }
    fs.mkdirSync(SCULTA_DIR, { recursive: true });
    let extracted = 0;
    if (asset.type === 'zip') {
      const files = unzipSync(new Uint8Array(buf));
      for (const [rawName, bytes] of Object.entries(files)) {
        const rel = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!rel || rel.endsWith('/')) continue;
        const dest = path.resolve(SCULTA_DIR, path.basename(rel));
        if (!dest.startsWith(SCULTA_DIR + path.sep)) throw new Error(`Unsafe zip path blocked: ${rawName}`);
        fs.writeFileSync(dest, bytes);
        extracted += 1;
      }
    } else {
      const tmpArchive = path.join(RUNTIMES_DIR, `_tmp_${Date.now()}_${asset.file}`);
      fs.writeFileSync(tmpArchive, buf);
      try {
        execFileSync('tar', ['-xzf', tmpArchive, '-C', SCULTA_DIR], { stdio: 'ignore' });
      } finally {
        if (fs.existsSync(tmpArchive)) fs.unlinkSync(tmpArchive);
      }
      for (const name of ['sculta', 'sculta-mcp']) {
        const p = path.join(SCULTA_DIR, name);
        if (fs.existsSync(p)) {
          fs.chmodSync(p, 0o755);
          extracted += 1;
        }
      }
    }
    fs.writeFileSync(
      path.join(SCULTA_DIR, 'SOURCE.txt'),
      `Sculta v${SCULTA_VERSION} - GPL-3.0\nDownloaded from ${url}\nSHA-256 ${sha} (verified)\nSource code: https://github.com/wrong-nebula/sculta\n`
    );
    res.json({ ok: true, file: asset.file, bytes: buf.byteLength, sha256: sha, sha256Verified: true, extracted, status: scultaStatus() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi cài Sculta.' });
  }
});

app.post('/api/sculta/eval', async (req, res) => {
  if (!scultaBinPath()) {
    res.status(412).json({ ok: false, error: SCULTA_NOT_INSTALLED });
    return;
  }
  const source = String(req.body?.source || '');
  if (!source.trim() || source.length > 64 * 1024) {
    res.status(400).json({ ok: false, error: 'Mã Sculta-Pipe trống hoặc vượt quá 64 KB.' });
    return;
  }
  const view = SCULTA_VIEWS.has(req.body?.view) ? req.body.view : 'iso';
  const size = Math.max(256, Math.min(1024, Number(req.body?.size) || 640));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sculta-'));
  try {
    const glb = path.join(tmp, 'model.glb');
    const png = path.join(tmp, 'preview.png');
    const r = await runSculta(
      ['eval', '--no-fs', '--scene', '--json', '--out', glb, '--render', png, '--view', view, '--size', String(size), '-'],
      { input: source, cwd: tmp }
    );
    let report = null;
    try {
      report = JSON.parse(r.stdout);
    } catch {
      report = null;
    }
    if (!report || report.ok === false || !fs.existsSync(glb)) {
      res.status(422).json({ ok: false, error: report?.error || r.stderr.trim() || r.stdout.trim() || 'Sculta báo lỗi.', report });
      return;
    }
    const glbBuf = fs.readFileSync(glb);
    res.json({
      ok: true,
      report,
      text: report.text || '',
      pngBase64: fs.existsSync(png) ? fs.readFileSync(png).toString('base64') : null,
      glbBase64: glbBuf.toString('base64'),
      glbBytes: glbBuf.byteLength,
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

app.get('/api/sculta/inspect/:name', async (req, res) => {
  if (!scultaBinPath()) {
    res.status(412).json({ ok: false, error: SCULTA_NOT_INSTALLED });
    return;
  }
  const name = path.basename(String(req.params.name || ''));
  const ext = path.extname(name).toLowerCase();
  if (!name || name.startsWith('.') || !SCULTA_INSPECT_EXTS.has(ext)) {
    res.status(415).json({ ok: false, error: 'Sculta chỉ kiểm tra được .glb / .obj / .stl (file .zip/.fbx/.dae hãy chuẩn hoá sang GLB bằng Blender trước).' });
    return;
  }
  const file = path.join(MODELS_DIR, name);
  if (!fs.existsSync(file)) {
    res.status(404).json({ ok: false, error: `Không thấy model ${name} trong Tủ Model.` });
    return;
  }
  const r = await runSculta(['inspect', '--json', file], { timeoutMs: 30000 });
  let data = null;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    data = null;
  }
  if (!data || !data.invariants) {
    res.status(422).json({ ok: false, error: r.stderr.trim() || 'Sculta không đọc được model.' });
    return;
  }
  const inv = data.invariants;
  const height = inv.size ? Math.max(...inv.size) : 0;
  const hints = [];
  if (height > 20) hints.push('Model có vẻ đang ở đơn vị cm/mm (cao > 20 m) - hãy hiệu chỉnh tỉ lệ khi nạp.');
  if (height > 0 && height < 0.2) hints.push('Model rất nhỏ (< 0.2 m) - có thể cần phóng to.');
  if (inv.tris > 150000) hints.push('Hơn 150k tam giác - nên decimate để giữ 60 FPS.');
  if (inv.non_manifold_edges > 0) hints.push('Có cạnh non-manifold (bình thường với nhân vật nhiều lớp quần áo; không ảnh hưởng khi chơi).');
  res.json({
    ok: true,
    name,
    unit: data.unit,
    parts: (data.parts || []).map((p) => ({ name: p.name, tris: p.invariants?.tris, watertight: p.invariants?.watertight })),
    summary: {
      tris: inv.tris,
      verts: inv.verts,
      components: inv.components,
      watertight: inv.watertight,
      nonManifoldEdges: inv.non_manifold_edges,
      size: inv.size,
      heightMeters: Number(height.toFixed(3)),
      surfaceArea: inv.surface_area,
    },
    hints,
  });
});

app.post('/api/launcher/play', async (req, res) => {
  try {
    const body = req.body || {};
    const gameId = String(body.gameId || 'br2');
    const launcherMode = String(body.launcherMode || 'direct');
    const videoBackend = body.videoBackend === 'vulkan' ? 'vulkan' : 'opengl';
    const debugPort = Number(body.debugPort) || 4370;
    const preferEmulator = Boolean(body.preferEmulator);
    const mods = Array.isArray(body.mods) ? body.mods : [];
    const netplay = body.netplay || null;
    const dryRun = Boolean(body.dryRun);

    let resolvedDiscPath = typeof body.discPath === 'string' ? body.discPath.trim() : '';
    let resolvedSerial = typeof body.discSerial === 'string' ? body.discSerial.trim() : '';
    let resolvedRegion = typeof body.discRegion === 'string' ? body.discRegion.trim() : 'USA';
    let resolvedPlatform = typeof body.platform === 'string' ? body.platform.trim() : '';

    if (!resolvedDiscPath) {
      const scan = await scanDiscDirectory(GAMES_DIR, 4);
      const matches = scan.discs.filter((d) => d.gameId === gameId);
      const picked =
        (resolvedSerial ? matches.find((d) => d.serial === resolvedSerial) : null) ||
        matches.find((d) => d.kind !== 'zn1_arcade_zip') ||
        matches[0];
      if (picked) {
        resolvedDiscPath = picked.fullPath;
        resolvedSerial = picked.serial;
        resolvedRegion = picked.region;
        resolvedPlatform = picked.platform;
      }
    }

    const plan = resolveRuntimePlan({
      gameId,
      discPath: resolvedDiscPath,
      discSerial: resolvedSerial,
      discRegion: resolvedRegion,
      platform: resolvedPlatform,
      mods,
      netplay,
      runtimesRoot: RUNTIMES_DIR,
      preferEmulator,
      launcherMode,
      videoBackend,
      debugPort,
    });

    if (dryRun) {
      res.json({
        ok: true,
        dryRun: true,
        spawned: false,
        resolvedDiscPath,
        plan,
      });
      return;
    }

    if (!plan.installed) {
      res.status(404).json({
        ok: false,
        error: `Chưa phát hiện runtime cho ${plan.gameTitle}. Hãy bấm Cài Runtime 1-Click hoặc kiểm tra thư mục runtimes/.`,
        installHint: gameId === 'br2' ? 'br2Recomp' : null,
        plan,
      });
      return;
    }

    const cfgDir = path.join(DATA_DIR, 'configs', gameId);
    fs.mkdirSync(cfgDir, { recursive: true });
    for (const cfg of plan.generatedConfigs || []) {
      fs.writeFileSync(path.join(cfgDir, cfg.file), cfg.content, 'utf8');
      const exeDir = path.dirname(plan.executable);
      if (fs.existsSync(exeDir)) {
        try {
          fs.writeFileSync(path.join(exeDir, cfg.file), cfg.content, 'utf8');
        } catch {
          // ignore read-only runtime dir
        }
      }
    }

    const child = spawn(plan.executable, plan.args, {
      cwd: path.dirname(plan.executable),
      env: { ...process.env, ...plan.env },
      detached: true,
      stdio: 'ignore',
    });
    child.unref();

    res.json({
      ok: true,
      dryRun: false,
      spawned: true,
      pid: child.pid || null,
      resolvedDiscPath,
      plan,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi khởi chạy game.' });
  }
});

app.post('/api/gym/start', async (req, res) => {
  try {
    const body = req.body || {};
    const requestedMode = String(body.mode || 'auto');
    const port = Number(body.port) || 8765;
    const roster = GYM_ROSTER_BR2.includes(body.roster) ? body.roster : gymSession.selectedRoster;
    stopGymProcess();

    gymSession.selectedRoster = roster;
    gymSession.frame = 0;
    gymSession.player_health = 100;
    gymSession.opponent_health = 100;
    gymSession.beast_meter = 20;
    gymSession.opponent_beast_meter = 15;
    gymSession.round_time = 99;
    gymSession.terminal = false;
    gymSession.lastAction = 'idle';

    const gymRt = detectGymRuntime(RUNTIMES_DIR);
    const scan = await scanDiscDirectory(GAMES_DIR, 4);
    const zn1Rom = scan.discs.find((d) => d.serial === 'ZN1-BLDYROR2');
    const br2Disc = scan.discs.find((d) => d.gameId === 'br2' && d.kind !== 'zn1_arcade_zip');

    if (requestedMode === 'native-gym' && gymRt.installed && (body.romPath || zn1Rom)) {
      const bindAddr = `127.0.0.1:${port}`;
      const args = ['serve', bindAddr];
      if (body.romPath || zn1Rom?.fullPath) {
        args.push(body.romPath || zn1Rom.fullPath);
      }
      const child = spawn(gymRt.executable, args, {
        cwd: path.dirname(gymRt.executable),
        stdio: 'ignore',
      });
      gymChildProcess = child;
      child.on('exit', () => {
        if (gymChildProcess === child) {
          gymChildProcess = null;
          gymSession.running = false;
        }
      });

      const serverUrl = `http://${bindAddr}`;
      let ready = false;
      for (let i = 0; i < 6; i += 1) {
        await new Promise((r) => setTimeout(r, 150));
        try {
          const r = await fetch(`${serverUrl}/health`);
          if (r.ok) {
            ready = true;
            break;
          }
        } catch {
          // retry
        }
      }
      gymSession.running = true;
      gymSession.mode = ready ? 'native-gym' : 'mock';
      gymSession.native_playable = ready;
      gymSession.serverUrl = ready ? serverUrl : null;
      gymSession.render_progressing = true;
      gymSession.effects_progressing = true;
      gymSession.audio_progressing = true;
      gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
      gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
      res.json({ ok: true, state: gymSession });
      return;
    }

    if (requestedMode === 'recomp-mcp' && gymRt.installed && br2Disc) {
      const plan = resolveRuntimePlan({
        gameId: 'br2',
        discPath: br2Disc.fullPath,
        runtimesRoot: RUNTIMES_DIR,
        launcherMode: 'recomp-debug',
        debugPort: Number(body.debugPort) || 4370,
      });
      gymSession.running = true;
      gymSession.mode = 'recomp-mcp';
      gymSession.native_playable = Boolean(plan.installed);
      gymSession.serverUrl = `tcp://127.0.0.1:${Number(body.debugPort) || 4370}`;
      gymSession.render_progressing = true;
      gymSession.effects_progressing = true;
      gymSession.audio_progressing = true;
      gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
      gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
      res.json({ ok: true, state: gymSession, plan });
      return;
    }

    // Default deterministic simulation harness so UI/RL users can test immediately
    gymSession.running = true;
    gymSession.mode = 'mock';
    gymSession.serverUrl = null;
    gymSession.native_playable = Boolean(gymRt.installed && zn1Rom);
    gymSession.render_progressing = true;
    gymSession.effects_progressing = true;
    gymSession.audio_progressing = true;
    gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
    gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
    res.json({ ok: true, state: gymSession });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi khởi động BloodyRoar2-gym.' });
  }
});

app.post('/api/gym/stop', (_req, res) => {
  stopGymProcess();
  gymSession.running = false;
  gymSession.render_progressing = false;
  gymSession.effects_progressing = false;
  gymSession.audio_progressing = false;
  gymSession.serverUrl = null;
  gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
  gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
  res.json({ ok: true, state: gymSession });
});

app.get('/api/gym/observe', async (_req, res) => {
  if (gymSession.running && gymSession.mode === 'native-gym' && gymSession.serverUrl) {
    try {
      const [hRes, sRes] = await Promise.all([
        fetch(`${gymSession.serverUrl}/health`),
        fetch(`${gymSession.serverUrl}/screenshot`).catch(() => null),
      ]);
      if (hRes.ok) {
        const healthData = await hRes.json();
        Object.assign(gymSession, healthData);
        if (sRes && sRes.ok) {
          const shotData = await sRes.json().catch(() => null);
          if (shotData?.screenshot_b64) {
            gymSession.screenshot_b64 = shotData.screenshot_b64;
          }
        }
      }
    } catch {
      // keep last known snapshot
    }
  }
  res.json({ ok: true, state: gymSession });
});

app.post('/api/gym/control', async (req, res) => {
  try {
    const body = req.body || {};
    const command = String(body.command || 'step');

    if (command === 'select_roster') {
      const nextRoster = String(body.roster || 'yugo').toLowerCase();
      if (!GYM_ROSTER_BR2.includes(nextRoster)) {
        res.status(400).json({ ok: false, error: `Nhân vật ${nextRoster} không nằm trong 11 nhân vật BR2-gym.` });
        return;
      }
      gymSession.selectedRoster = nextRoster;
      gymSession.frame += 1;
      gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
      gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
      res.json({ ok: true, state: gymSession });
      return;
    }

    if (gymSession.running && gymSession.mode === 'native-gym' && gymSession.serverUrl) {
      const endpoint =
        command === 'reset'
          ? '/reset'
          : command === 'action'
            ? '/action'
            : command === 'step_sequence'
              ? '/step_sequence'
              : '/step';
      const upstream = await fetch(`${gymSession.serverUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (upstream.ok) {
        const data = await upstream.json().catch(() => ({}));
        Object.assign(gymSession, data);
        res.json({ ok: true, state: gymSession });
        return;
      }
    }

    if (!gymSession.running) {
      gymSession.running = true;
      gymSession.mode = 'mock';
    }

    if (command === 'reset') {
      gymSession.frame = 0;
      gymSession.player_health = 100;
      gymSession.opponent_health = 100;
      gymSession.beast_meter = 20;
      gymSession.opponent_beast_meter = 15;
      gymSession.round_time = 99;
      gymSession.terminal = false;
      gymSession.lastAction = 'idle';
      gymSession.render_progressing = true;
      gymSession.effects_progressing = false;
      gymSession.audio_progressing = true;
      gymSession.rendered_frame_checksum = computeGymChecksum(gymSession);
      gymSession.screenshot_b64 = buildMockGymScreenshotB64(gymSession);
      res.json({ ok: true, state: gymSession });
      return;
    }

    if (command === 'step_sequence') {
      const seq = Array.isArray(body.sequence) ? body.sequence : [];
      if (seq.length === 0) {
        res.status(400).json({ ok: false, error: 'Thiếu danh sách chuỗi đòn sequence.' });
        return;
      }
      for (const act of seq) {
        applyMockGymAction(String(act));
      }
      res.json({ ok: true, state: gymSession });
      return;
    }

    const action = String(body.action || 'idle');
    applyMockGymAction(action);
    res.json({ ok: true, state: gymSession });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi điều khiển Gym.' });
  }
});

app.get('/api/portable/download', (_req, res) => {
  try {
    const zipPath = path.join(RELEASE_DIR, PORTABLE_ZIP_NAME);
    if (fs.existsSync(zipPath)) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${PORTABLE_ZIP_NAME}"`);
      res.sendFile(zipPath);
      return;
    }

    // Fallback: assemble instant zero-ROM source/dist portable ZIP if pre-built zip absent
    const zipEntries = {};
    const rootPrefix = 'BloodyRoar5in1-Launcher';
    collectFilesForFallbackZip(DIST_DIR, `${rootPrefix}/dist`, zipEntries);
    collectFilesForFallbackZip(path.join(SERVER_DIR, 'shared'), `${rootPrefix}/shared`, zipEntries);
    collectFilesForFallbackZip(path.join(SERVER_DIR, 'desktop'), `${rootPrefix}/desktop`, zipEntries);
    for (const fileName of ['server.js', 'package.json', 'Start-All-Windows.bat', 'Quick-Install-Windows.ps1']) {
      const src = path.join(SERVER_DIR, fileName);
      if (fs.existsSync(src)) {
        zipEntries[`${rootPrefix}/${fileName}`] = fs.readFileSync(src);
      }
    }
    zipEntries[`${rootPrefix}/games/BO_DIA_GAME_VAO_DAY.txt`] = strToU8(
      'Dat file dia game Bloody Roar hop phap (.bin/.cue/.iso/.gcm/.xbe/bldyror2.zip) vao thu muc nay.\n'
    );
    zipEntries[`${rootPrefix}/runtimes/README.txt`] = strToU8(
      'Thu muc luu BloodyRoar2Recomp v0.7.1, BloodyRoar2-gym v0.1.3 hoac trinh gia lap DuckStation/PCSX2/Dolphin/xemu.\n'
    );
    zipEntries[`${rootPrefix}/models/README.txt`] = strToU8(
      'Thu muc luu model 3D tuy chinh (.glb/.gltf/.zip) cho dau si.\n'
    );
    zipEntries[`${rootPrefix}/README-VI.txt`] = strToU8(
      'BLOODY ROAR 5-IN-1 HYBRID ONLINE LAUNCHER\nChay Start-All-Windows.bat hoac Play-BloodyRoar.bat de mo Launcher tai http://localhost:8080\n'
    );

    const packed = zipSync(zipEntries, { level: 6 });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${PORTABLE_ZIP_NAME}"`);
    res.send(Buffer.from(packed));
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Lỗi tạo gói Portable ZIP.' });
  }
});

const BUILTIN_3D_ASSETS_DIR = fs.existsSync(path.join(DIST_DIR, 'models'))
  ? path.join(DIST_DIR, 'models')
  : path.join(SERVER_DIR, 'public', 'models');
if (fs.existsSync(BUILTIN_3D_ASSETS_DIR)) {
  app.use('/br-assets', express.static(BUILTIN_3D_ASSETS_DIR));
}

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws') || req.path.startsWith('/br-assets/')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.status(200).send('Bloody Roar Online Server running. Build frontend with "npm run build".');
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let boundSessionId = null;
  let boundTunnelKey = null;
  let packetWindowStart = Date.now();
  let packetCount = 0;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return;
    }

    const now = Date.now();
    if (now - packetWindowStart > 1000) {
      packetWindowStart = now;
      packetCount = 0;
    }
    packetCount += 1;
    if (packetCount > 240) {
      return; // anti-flood rate cap
    }

    // Desktop Companion UDP NAT Tunnel authentication
    if (msg.type === 'tunnel-auth') {
      const { matchToken, roomId, role } = msg;
      const room = rooms.get(roomId);
      if (!room || !room.matchToken || room.matchToken !== matchToken) {
        sendJson(ws, { type: 'tunnel-error', message: 'Invalid match token for UDP relay' });
        return;
      }
      const tunnelRole = role === 'host' ? 'host' : 'guest';
      boundTunnelKey = `${matchToken}:${tunnelRole}`;
      tunnelSockets.set(boundTunnelKey, ws);
      sendJson(ws, {
        type: 'tunnel-ready',
        roomId: room.id,
        role: tunnelRole,
        gameId: room.gameId,
        discSerial: room.discSerial,
      });
      return;
    }

    if (msg.type === 'relay-udp' && boundTunnelKey) {
      const [matchToken, role] = boundTunnelKey.split(':');
      const peerRole = role === 'host' ? 'guest' : 'host';
      const peerWs = tunnelSockets.get(`${matchToken}:${peerRole}`);
      if (peerWs) {
        sendJson(peerWs, {
          type: 'relay-udp',
          from: role,
          payload: String(msg.payload || '').slice(0, 8192),
          ts: Date.now(),
        });
      }
      return;
    }

    // Standard Web Client handshake
    if (msg.type === 'hello') {
      const requestedId = String(msg.sessionId || '').trim();
      const sessionId =
        requestedId && /^[a-zA-Z0-9_-]{8,64}$/.test(requestedId)
          ? requestedId
          : crypto.randomUUID();
      boundSessionId = sessionId;

      const profile = getOrCreateProfile(sessionId, {
        callsign: msg.callsign,
        favoriteFighter: msg.favoriteFighter,
        favoriteGame: msg.favoriteGame,
        region: msg.region,
      });

      const previous = onlineSessions.get(sessionId);
      if (previous && previous.ws !== ws) {
        try {
          previous.ws.close(1000, 'Replaced by new tab');
        } catch {
          // ignore
        }
      }

      onlineSessions.set(sessionId, {
        sessionId,
        ws,
        callsign: profile.callsign,
        verifiedDiscs: Array.isArray(msg.verifiedDiscs) ? msg.verifiedDiscs.slice(0, 20) : [],
        desktopConnected: Boolean(msg.desktopConnected),
        pingMs: typeof msg.pingMs === 'number' ? msg.pingMs : 24,
        acceptingChallenges: msg.acceptingChallenges !== false,
        activity: msg.activity || 'idle',
        lastChatAt: 0,
      });

      sendJson(ws, {
        type: 'welcome',
        sessionId,
        profile,
      });
      broadcastLobbyState();
      return;
    }

    if (!boundSessionId || !onlineSessions.has(boundSessionId)) {
      sendJson(ws, { type: 'error', message: 'Phiên kết nối chưa khởi tạo.' });
      return;
    }

    const session = onlineSessions.get(boundSessionId);
    const profile = profiles.get(boundSessionId);

    if (msg.type === 'ping-check') {
      if (typeof msg.lastRttMs === 'number' && msg.lastRttMs >= 0 && msg.lastRttMs < 5000) {
        session.pingMs = Math.round(msg.lastRttMs);
      }
      sendJson(ws, { type: 'pong-check', clientTs: msg.clientTs, serverTs: Date.now() });
      return;
    }

    if (msg.type === 'update-profile') {
      getOrCreateProfile(boundSessionId, {
        callsign: msg.callsign,
        favoriteFighter: msg.favoriteFighter,
        favoriteGame: msg.favoriteGame,
        region: msg.region,
      });
      if (Array.isArray(msg.verifiedDiscs)) {
        session.verifiedDiscs = msg.verifiedDiscs.slice(0, 20);
      }
      if (typeof msg.desktopConnected === 'boolean') {
        session.desktopConnected = msg.desktopConnected;
      }
      session.callsign = profile.callsign;
      sendJson(ws, { type: 'profile-updated', profile });
      broadcastLobbyState();
      return;
    }

    if (msg.type === 'create-room') {
      removePlayerFromRooms(boundSessionId);
      const game = getGameById(msg.gameId);
      const region = String(msg.discRegion || game.defaultRegion || 'USA').toUpperCase();
      const serial = String(msg.discSerial || game.defaultSerial).toUpperCase();
      const fingerprint = String(msg.discFingerprint || 'MANUAL-CONFIG').slice(0, 32);
      const modPlan = Array.isArray(msg.modPlan) ? msg.modPlan.slice(0, 12) : [];
      const roomId = crypto.randomUUID().slice(0, 12);
      const roomCode = createRoomCode();

      const room = {
        id: roomId,
        roomCode,
        title:
          String(msg.title || '').trim().slice(0, 48) ||
          `${game.title} — ${profile.callsign}`,
        isPublic: msg.isPublic !== false,
        gameId: game.id,
        discRegion: region,
        discSerial: serial,
        discFingerprint: fingerprint,
        runtimeMode:
          msg.runtimeMode === 'kumite'
            ? 'kumite'
            : msg.runtimeMode === 'desktop'
            ? 'desktop'
            : game.browserPlayable
            ? 'browser'
            : 'desktop',
        modPlan,
        status: 'waiting',
        hostId: boundSessionId,
        hostName: profile.callsign,
        hostFighter: profile.favoriteFighter,
        hostReady: false,
        guestId: '',
        guestName: '',
        guestFighter: '',
        guestDiscSerial: '',
        guestDiscRegion: '',
        guestDiscFingerprint: '',
        guestDiscMatched: false,
        gateReason: 'Đang chờ đối thủ vào ghế P2',
        guestReady: false,
        matchToken: null,
        messages: [
          {
            id: crypto.randomUUID(),
            senderId: 'system',
            senderName: 'Hệ Thống',
            text: `Phòng ${roomCode} đã mở (${game.title} • ${serial} • ${region}).`,
            createdAt: Date.now(),
          },
        ],
        createdAt: Date.now(),
      };

      rooms.set(roomId, room);
      sendJson(ws, {
        type: 'room-joined',
        room: sanitizeRoomForLobby(room, boundSessionId),
      });
      broadcastLobbyState();
      return;
    }

    if (msg.type === 'join-room') {
      const targetRoomId = String(msg.roomId || '').trim();
      const targetCode = String(msg.roomCode || '').trim().toUpperCase();

      let room = null;
      if (targetRoomId && rooms.has(targetRoomId)) {
        room = rooms.get(targetRoomId);
        if (!room.isPublic && room.roomCode !== targetCode) {
          sendJson(ws, { type: 'error', message: 'Phòng riêng tư yêu cầu đúng Mã Mời 6 ký tự.' });
          return;
        }
      } else if (targetCode) {
        room = Array.from(rooms.values()).find((r) => r.roomCode === targetCode) || null;
      }

      if (!room) {
        sendJson(ws, { type: 'error', message: 'Không tìm thấy phòng đấu hoặc Mã Mời không hợp lệ.' });
        return;
      }
      if (room.hostId === boundSessionId || room.guestId === boundSessionId) {
        sendJson(ws, { type: 'room-joined', room: sanitizeRoomForLobby(room, boundSessionId) });
        return;
      }
      if (room.guestId && !room.guestId.startsWith('bot-')) {
        sendJson(ws, { type: 'error', message: 'Phòng đã đủ 2 đấu sĩ.' });
        return;
      }

      const replacedBot = Boolean(room.guestId && room.guestId.startsWith('bot-'));
      removePlayerFromRooms(boundSessionId);
      room.guestId = boundSessionId;
      room.guestName = profile.callsign;
      room.guestFighter = profile.favoriteFighter;
      room.guestReady = false;
      room.botType = null;
      room.status = 'waiting';
      room.matchToken = null;

      // Auto-select matching disc from Guest verified discs if present
      const matchedFromProfile = (session.verifiedDiscs || []).find(
        (d) =>
          d.gameId === room.gameId &&
          String(d.region).toUpperCase() === String(room.discRegion).toUpperCase() &&
          normalizeSerial(d.serial) === normalizeSerial(room.discSerial)
      );
      const candidateDisc = msg.guestDisc || matchedFromProfile || null;
      if (candidateDisc) {
        room.guestDiscSerial = String(candidateDisc.serial || '');
        room.guestDiscRegion = String(candidateDisc.region || '');
        room.guestDiscFingerprint = String(candidateDisc.fingerprint || '');
      }
      const gate = evaluateDiscMatch(room, candidateDisc);
      room.guestDiscMatched = gate.matched;
      room.gateReason = gate.reason;

      room.messages.push({
        id: crypto.randomUUID(),
        senderId: 'system',
        senderName: replacedBot ? 'CHALLENGER' : 'Hệ Thống',
        text: replacedBot
          ? `HERE COMES A NEW CHALLENGER! ${profile.callsign} đã vào thay thế Máy ở ghế P2 (${gate.reason}).`
          : `${profile.callsign} đã vào phòng. Netplay Gate: ${gate.reason}`,
        createdAt: Date.now(),
      });

      sendJson(ws, {
        type: 'room-joined',
        room: sanitizeRoomForLobby(room, boundSessionId),
      });
      broadcastRoomUpdate(room);
      return;
    }

    if (msg.type === 'leave-room') {
      removePlayerFromRooms(boundSessionId);
      sendJson(ws, { type: 'room-left' });
      return;
    }

    if (msg.type === 'sync-guest-disc') {
      const room = rooms.get(msg.roomId);
      if (!room || room.guestId !== boundSessionId) return;
      const guestDisc = msg.guestDisc || null;
      room.guestDiscSerial = guestDisc ? String(guestDisc.serial || '') : '';
      room.guestDiscRegion = guestDisc ? String(guestDisc.region || '') : '';
      room.guestDiscFingerprint = guestDisc ? String(guestDisc.fingerprint || '') : '';
      const gate = evaluateDiscMatch(room, guestDisc);
      room.guestDiscMatched = gate.matched;
      room.gateReason = gate.reason;
      if (!gate.matched) room.guestReady = false;

      room.messages.push({
        id: crypto.randomUUID(),
        senderId: 'system',
        senderName: 'Netplay Gate',
        text: `${profile.callsign}: ${gate.reason}`,
        createdAt: Date.now(),
      });
      broadcastRoomUpdate(room);
      return;
    }

    if (msg.type === 'toggle-ready') {
      const room = rooms.get(msg.roomId);
      if (!room) return;
      if (room.hostId === boundSessionId) {
        room.hostReady = !room.hostReady;
        broadcastRoomUpdate(room);
      } else if (room.guestId === boundSessionId) {
        if (!room.guestDiscMatched) {
          sendJson(ws, {
            type: 'error',
            message: `Netplay Gate chặn Ready: ${room.gateReason}`,
          });
          return;
        }
        room.guestReady = !room.guestReady;
        broadcastRoomUpdate(room);
      }
      return;
    }

    if (msg.type === 'start-match') {
      const room = rooms.get(msg.roomId);
      if (!room || room.hostId !== boundSessionId) return;
      if (!room.guestId || !room.guestDiscMatched || !room.hostReady || !room.guestReady) {
        sendJson(ws, {
          type: 'error',
          message: 'Cần cả P1 & P2 khớp đĩa tại Netplay Gate và cùng Ready trước khi vào trận.',
        });
        return;
      }
      const { allowed, stripped } = sanitizeNetplayMods(room.gameId, room.modPlan);
      room.status = 'playing';
      room.matchToken = crypto.randomBytes(16).toString('hex');

      const note =
        stripped.length > 0
          ? `Trận đấu bắt đầu! Netplay tự tắt mod offline: ${stripped.join(', ')}.`
          : 'Trận đấu bắt đầu! Đồng bộ 60 FPS qua WebRTC P2P / NAT Relay.';
      room.messages.push({
        id: crypto.randomUUID(),
        senderId: 'system',
        senderName: 'Arena',
        text: note,
        createdAt: Date.now(),
      });

      const payload = {
        type: 'match-started',
        roomId: room.id,
        matchToken: room.matchToken,
        effectiveModPlan: allowed,
        strippedMods: stripped,
      };
      sendJson(onlineSessions.get(room.hostId)?.ws, payload);
      sendJson(onlineSessions.get(room.guestId)?.ws, payload);
      broadcastRoomUpdate(room);
      return;
    }

    if (msg.type === 'chat-message') {
      const room = rooms.get(msg.roomId);
      if (!room || (room.hostId !== boundSessionId && room.guestId !== boundSessionId)) return;
      if (Date.now() - session.lastChatAt < 350) return;
      session.lastChatAt = Date.now();
      const text = String(msg.text || '').trim().slice(0, 400);
      if (!text) return;
      room.messages.push({
        id: crypto.randomUUID(),
        senderId: boundSessionId,
        senderName: profile.callsign,
        text,
        createdAt: Date.now(),
      });
      if (room.messages.length > 80) {
        room.messages = room.messages.slice(-80);
      }
      broadcastRoomUpdate(room);
      return;
    }

    if (msg.type === 'rtc-signal') {
      const room = rooms.get(msg.roomId);
      if (!room) return;
      const peerId =
        room.hostId === boundSessionId
          ? room.guestId
          : room.guestId === boundSessionId
          ? room.hostId
          : null;
      if (!peerId) return;
      const peerWs = onlineSessions.get(peerId)?.ws;
      sendJson(peerWs, {
        type: 'rtc-signal',
        roomId: room.id,
        fromId: boundSessionId,
        signalType: msg.signalType,
        data: msg.data,
      });
      return;
    }

    if (msg.type === 'relay-input') {
      const room = rooms.get(msg.roomId);
      if (!room || room.status !== 'playing') return;
      if (msg.matchToken && room.matchToken && msg.matchToken !== room.matchToken) return;
      const peerId =
        room.hostId === boundSessionId
          ? room.guestId
          : room.guestId === boundSessionId
          ? room.hostId
          : null;
      if (!peerId) return;
      sendJson(onlineSessions.get(peerId)?.ws, {
        type: 'relay-input',
        roomId: room.id,
        fromId: boundSessionId,
        frame: msg.frame,
        buttons: msg.buttons,
        ts: Date.now(),
      });
      return;
    }

    if (msg.type === 'set-challenger-status') {
      session.acceptingChallenges = msg.acceptingChallenges !== false;
      if (typeof msg.activity === 'string') {
        session.activity = msg.activity.slice(0, 24);
      }
      broadcastLobbyState();
      return;
    }

    if (msg.type === 'challenge-player') {
      const targetId = String(msg.targetSessionId || '').trim();
      const targetSession = onlineSessions.get(targetId);
      const targetProfile = profiles.get(targetId);
      if (!targetSession || !targetProfile || targetId === boundSessionId) {
        sendJson(ws, { type: 'error', message: 'Đối thủ không còn trực tuyến để thách đấu.' });
        return;
      }
      if (targetSession.acceptingChallenges === false) {
        sendJson(ws, { type: 'error', message: `${targetProfile.callsign} đang tắt chế độ nhận thách đấu.` });
        return;
      }

      removePlayerFromRooms(boundSessionId);
      removePlayerFromRooms(targetId);

      const game = getGameById(msg.gameId || targetProfile.favoriteGame || 'br2');
      const roomId = crypto.randomUUID().slice(0, 12);
      const roomCode = createRoomCode();
      const matchToken = crypto.randomBytes(16).toString('hex');

      const room = {
        id: roomId,
        roomCode,
        title: `CHALLENGER: ${targetProfile.callsign} vs ${profile.callsign}`,
        isPublic: true,
        gameId: game.id,
        discRegion: game.defaultRegion || 'USA',
        discSerial: game.defaultSerial,
        discFingerprint: 'KUMITE-ARENA',
        runtimeMode: 'kumite',
        modPlan: [],
        status: 'playing',
        hostId: targetId,
        hostName: targetProfile.callsign,
        hostFighter: targetProfile.favoriteFighter || 'yugo',
        hostReady: true,
        guestId: boundSessionId,
        guestName: profile.callsign,
        guestFighter: msg.fighterId || profile.favoriteFighter || 'shenlong',
        guestDiscSerial: game.defaultSerial,
        guestDiscRegion: game.defaultRegion || 'USA',
        guestDiscFingerprint: 'KUMITE-ARENA',
        guestDiscMatched: true,
        gateReason: 'Khớp Đấu Trường Zoanthrope Kumite 60 FPS',
        guestReady: true,
        matchToken,
        messages: [
          {
            id: crypto.randomUUID(),
            senderId: 'system',
            senderName: 'CHALLENGER',
            text: `HERE COMES A NEW CHALLENGER! ${profile.callsign} đã gửi lời thách đấu tới ${targetProfile.callsign}!`,
            createdAt: Date.now(),
          },
        ],
        createdAt: Date.now(),
      };

      rooms.set(roomId, room);
      targetSession.activity = 'in-room';
      session.activity = 'in-room';

      const alertPayload = {
        type: 'challenger-alert',
        room: sanitizeRoomForLobby(room, targetId),
        challengerName: profile.callsign,
        challengerFighter: room.guestFighter,
      };
      sendJson(targetSession.ws, alertPayload);
      sendJson(session.ws, {
        type: 'challenger-alert',
        room: sanitizeRoomForLobby(room, boundSessionId),
        challengerName: profile.callsign,
        challengerFighter: room.guestFighter,
      });
      broadcastLobbyState();
      return;
    }

    if (msg.type === 'kumite-sync') {
      const room = rooms.get(msg.roomId);
      if (!room) return;
      const peerId =
        room.hostId === boundSessionId
          ? room.guestId
          : room.guestId === boundSessionId
          ? room.hostId
          : null;
      if (!peerId) return;
      sendJson(onlineSessions.get(peerId)?.ws, {
        type: 'kumite-sync',
        roomId: room.id,
        fromId: boundSessionId,
        kind: msg.kind,
        payload: msg.payload,
      });
      return;
    }

    if (msg.type === 'add-room-bot') {
      const room = rooms.get(msg.roomId);
      if (!room || room.hostId !== boundSessionId) return;
      if (room.guestId && !room.guestId.startsWith('bot-')) {
        sendJson(ws, { type: 'error', message: 'Ghế P2 đã có người chơi thật.' });
        return;
      }

      const botType = msg.botType === 'challenger' ? 'challenger' : 'cpu';
      const difficulty = ['easy', 'normal', 'hard'].includes(msg.difficulty)
        ? msg.difficulty
        : botType === 'challenger'
        ? 'hard'
        : 'normal';
      const fighterId = String(msg.fighterId || (botType === 'challenger' ? 'cronos' : 'shenlong'));
      const fighterMeta = ZOANTHROPE_FIGHTERS.find((f) => f.id === fighterId);
      const fighterDisplay = fighterMeta ? fighterMeta.name.split(' ')[0] : fighterId;

      room.guestId = botType === 'challenger' ? 'bot-challenger' : 'bot-cpu';
      room.guestName =
        botType === 'challenger'
          ? `CHALLENGER ${fighterDisplay}`
          : `CPU ${fighterDisplay} (${difficulty.toUpperCase()})`;
      room.guestFighter = fighterId;
      room.guestDiscSerial = room.discSerial;
      room.guestDiscRegion = room.discRegion;
      room.guestDiscFingerprint = 'AI-BOT-SYNC';
      room.guestDiscMatched = true;
      room.hostReady = true;
      room.guestReady = true;
      room.botType = botType;
      room.botDifficulty = difficulty;
      room.gateReason =
        botType === 'challenger'
          ? 'HERE COMES A NEW CHALLENGER! Đã sẵn sàng giao đấu ngay!'
          : 'Máy (CPU AI) đã vào ghế P2 — Đã mở khóa đấu ngay!';

      if (msg.autoStart !== false) {
        room.status = 'playing';
        room.matchToken = crypto.randomBytes(16).toString('hex');
      }

      room.messages.push({
        id: crypto.randomUUID(),
        senderId: 'system',
        senderName: botType === 'challenger' ? 'CHALLENGER' : 'Hệ Thống',
        text:
          botType === 'challenger'
            ? `HERE COMES A NEW CHALLENGER! ${room.guestName} đã vào phòng (Bạn bè dùng mã ${room.roomCode} vẫn vào thế chỗ P2 được).`
            : `${room.guestName} đã vào ghế P2 để đấu tập trong lúc chờ bạn bè.`,
        createdAt: Date.now(),
      });

      broadcastRoomUpdate(room);
      if (room.status === 'playing') {
        sendJson(ws, {
          type: 'match-started',
          roomId: room.id,
          matchToken: room.matchToken,
          effectiveModPlan: sanitizeNetplayMods(room.gameId, room.modPlan).allowed,
          strippedMods: sanitizeNetplayMods(room.gameId, room.modPlan).stripped,
        });
      }
      return;
    }

    if (msg.type === 'remove-room-bot') {
      const room = rooms.get(msg.roomId);
      if (!room || room.hostId !== boundSessionId) return;
      if (!room.guestId || !room.guestId.startsWith('bot-')) return;

      room.guestId = '';
      room.guestName = '';
      room.guestFighter = '';
      room.guestDiscSerial = '';
      room.guestDiscRegion = '';
      room.guestDiscFingerprint = '';
      room.guestDiscMatched = false;
      room.guestReady = false;
      room.botType = null;
      room.status = 'waiting';
      room.matchToken = null;
      room.gateReason = 'Đang chờ đối thủ vào ghế P2';
      broadcastRoomUpdate(room);
      return;
    }

    if (msg.type === 'report-match') {
      const room = rooms.get(msg.roomId);
      if (!room || (room.hostId !== boundSessionId && room.guestId !== boundSessionId)) return;
      if (!room.guestId) {
        sendJson(ws, { type: 'error', message: 'Không thể ghi nhận kết quả khi chưa có đối thủ P2.' });
        return;
      }

      const hostScore = Math.max(0, Math.min(99, Number(msg.hostScore) || 0));
      const guestScore = Math.max(0, Math.min(99, Number(msg.guestScore) || 0));
      if (hostScore === guestScore) {
        sendJson(ws, { type: 'error', message: 'Tỷ số trận đấu không thể hòa.' });
        return;
      }

      const hostProf = getOrCreateProfile(room.hostId);
      const isBotMatch = room.guestId.startsWith('bot-');
      const isChallengerBot = room.guestId === 'bot-challenger';
      const guestProf = isBotMatch
        ? {
            sessionId: room.guestId,
            callsign: room.guestName,
            favoriteFighter: room.guestFighter || 'shenlong',
            elo: isChallengerBot ? 1250 : 1200,
            wins: 0,
            losses: 0,
          }
        : getOrCreateProfile(room.guestId);
      const hostWon = hostScore > guestScore;
      const eloResult = isBotMatch
        ? isChallengerBot
          ? (() => {
              const exp = 1 / (1 + 10 ** ((1250 - hostProf.elo) / 400));
              const d = Math.round(16 * ((hostWon ? 1 : 0) - exp));
              return { hostDelta: d, guestDelta: -d, newHostElo: Math.max(800, hostProf.elo + d), newGuestElo: 1250 };
            })()
          : { hostDelta: 0, guestDelta: 0, newHostElo: hostProf.elo, newGuestElo: 1200 }
        : computeElo(hostProf.elo, guestProf.elo, hostWon);

      hostProf.elo = eloResult.newHostElo;
      if (hostWon) {
        hostProf.wins += 1;
        if (!isBotMatch) guestProf.losses += 1;
      } else {
        hostProf.losses += 1;
        if (!isBotMatch) guestProf.wins += 1;
      }
      if (!isBotMatch) {
        guestProf.elo = eloResult.newGuestElo;
        guestProf.updatedAt = Date.now();
      }
      hostProf.updatedAt = Date.now();

      const game = getGameById(room.gameId);
      const hostPing = onlineSessions.get(room.hostId)?.pingMs ?? 25;
      const guestPing = onlineSessions.get(room.guestId)?.pingMs ?? 25;

      const record = {
        id: crypto.randomUUID().slice(0, 12),
        roomId: room.id,
        gameId: room.gameId,
        gameTitle: game.title,
        discRegion: room.discRegion,
        discSerial: room.discSerial,
        hostId: room.hostId,
        hostName: hostProf.callsign,
        hostFighter: room.hostFighter || hostProf.favoriteFighter,
        guestId: room.guestId,
        guestName: guestProf.callsign,
        guestFighter: room.guestFighter || guestProf.favoriteFighter,
        winnerId: hostWon ? room.hostId : room.guestId,
        hostScore,
        guestScore,
        hostEloDelta: eloResult.hostDelta,
        guestEloDelta: eloResult.guestDelta,
        avgPingMs: Math.round((hostPing + guestPing) / 2),
        transport: String(msg.transport || 'WebSocket NAT Relay').slice(0, 40),
        completedAt: Date.now(),
      };

      matchHistory.unshift(record);
      if (matchHistory.length > 100) matchHistory.length = 100;
      savePersistentData();

      room.status = 'waiting';
      room.hostReady = false;
      room.guestReady = false;
      room.matchToken = null;
      room.messages.push({
        id: crypto.randomUUID(),
        senderId: 'system',
        senderName: 'Kết Quả Elo',
        text: `${hostProf.callsign} ${hostScore}–${guestScore} ${guestProf.callsign} (${hostWon ? '+' : ''}${eloResult.hostDelta} / ${!hostWon ? '+' : ''}${eloResult.guestDelta} Elo).`,
        createdAt: Date.now(),
      });

      const completionMsg = {
        type: 'match-completed',
        record,
        hostProfile: hostProf,
        guestProfile: guestProf,
      };
      sendJson(onlineSessions.get(room.hostId)?.ws, completionMsg);
      sendJson(onlineSessions.get(room.guestId)?.ws, completionMsg);
      broadcastRoomUpdate(room);
    }
  });

  ws.on('close', () => {
    if (boundTunnelKey) {
      tunnelSockets.delete(boundTunnelKey);
    }
    if (boundSessionId) {
      const current = onlineSessions.get(boundSessionId);
      if (current && current.ws === ws) {
        onlineSessions.delete(boundSessionId);
        removePlayerFromRooms(boundSessionId);
        broadcastLobbyState();
      }
    }
  });
});

server.on('error', (err) => {
  if (HOST === '::' && (err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT')) {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Bloody Roar Arena server listening at http://localhost:${PORT}`);
    });
    return;
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log(`Bloody Roar Arena server listening at http://localhost:${PORT}`);
});
