import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BLOODY_ROAR_GAMES,
  ZOANTHROPE_FIGHTERS,
  REGIONS,
  getGameById,
  sanitizeNetplayMods,
} from './shared/bloodyRoarCatalog.js';
import {
  extractSketchfabUid,
  inferFighterAndFormFromFilename,
} from './shared/fighterVisualProfiles.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');
const DATA_DIR = process.env.BR_DATA_DIR ? path.resolve(process.env.BR_DATA_DIR) : path.join(__dirname, 'data');
const MODELS_DIR = process.env.BR_MODELS_DIR ? path.resolve(process.env.BR_MODELS_DIR) : path.join(__dirname, 'models');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
fs.mkdirSync(MODELS_DIR, { recursive: true });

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
  'launcher.mjs': path.join(__dirname, 'desktop', 'launcher.mjs'),
  'discScanner.mjs': path.join(__dirname, 'desktop', 'discScanner.mjs'),
  'runtimes.mjs': path.join(__dirname, 'desktop', 'runtimes.mjs'),
  'Start-Windows.bat': path.join(__dirname, 'desktop', 'Start-Windows.bat'),
  'start-linux.sh': path.join(__dirname, 'desktop', 'start-linux.sh'),
  'bloodyRoarCatalog.js': path.join(__dirname, 'shared', 'bloodyRoarCatalog.js'),
  'discParserCore.js': path.join(__dirname, 'shared', 'discParserCore.js'),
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

const SUPPORTED_MODEL_EXTS = new Set(['.zip', '.glb', '.gltf', '.dae', '.obj']);

app.get('/api/models', (_req, res) => {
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

app.get('/api/models/file/:name', (req, res) => {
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

app.post('/api/models/sketchfab-import', async (req, res) => {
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

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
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
