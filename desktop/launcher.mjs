#!/usr/bin/env node
import http from 'node:http';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { scanDiscDirectory } from './discScanner.mjs';
import { detectAllRuntimes, resolveRuntimePlan } from './runtimes.mjs';

const BRIDGE_PORT = Number(process.env.BR_BRIDGE_PORT || 19970);
const UDP_RELAY_PORT = Number(process.env.BR_UDP_PORT || 7777);
const DEFAULT_SERVER_ORIGIN = '__DEFAULT_SERVER_ORIGIN__';

function parseArgs(argv) {
  const out = {
    gamesDir: './games',
    runtimesDir: './runtimes',
    serverUrl: DEFAULT_SERVER_ORIGIN.startsWith('http') ? DEFAULT_SERVER_ORIGIN : 'http://localhost:8080',
    roomId: '',
    matchToken: '',
    role: 'host',
  };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--games' && argv[i + 1]) out.gamesDir = argv[++i];
    else if (arg === '--runtimes' && argv[i + 1]) out.runtimesDir = argv[++i];
    else if (arg === '--server' && argv[i + 1]) out.serverUrl = argv[++i];
    else if (arg === '--room' && argv[i + 1]) out.roomId = argv[++i];
    else if (arg === '--token' && argv[i + 1]) out.matchToken = argv[++i];
    else if (arg === '--role' && argv[i + 1]) out.role = argv[++i];
  }
  return out;
}

const config = parseArgs(process.argv);
let cachedScan = { directory: path.resolve(config.gamesDir), discs: [], errors: [] };
let activeTunnel = null;
let activeChild = null;

async function refreshScan() {
  cachedScan = await scanDiscDirectory(config.gamesDir);
  return cachedScan;
}

function startUdpTunnel({ serverUrl, roomId, matchToken, role }) {
  stopUdpTunnel();
  const wsUrl = serverUrl.replace(/^http/i, 'ws').replace(/\/$/, '') + '/ws';
  const udpSocket = dgram.createSocket('udp4');
  let peerEndpoint = null;

  const ws = new WebSocket(wsUrl);
  ws.addEventListener('open', () => {
    ws.send(
      JSON.stringify({
        type: 'tunnel-auth',
        roomId,
        matchToken,
        role: role === 'guest' ? 'guest' : 'host',
      })
    );
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (msg.type === 'tunnel-ready') {
      console.log(`[NAT Tunnel] Connected room=${msg.roomId} role=${msg.role} UDP=127.0.0.1:${UDP_RELAY_PORT}`);
    } else if (msg.type === 'relay-udp' && msg.payload && peerEndpoint) {
      const buf = Buffer.from(msg.payload, 'base64');
      udpSocket.send(buf, peerEndpoint.port, peerEndpoint.address);
    }
  });

  udpSocket.on('message', (msg, rinfo) => {
    peerEndpoint = { address: rinfo.address, port: rinfo.port };
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'relay-udp',
          payload: msg.toString('base64'),
        })
      );
    }
  });

  udpSocket.bind(UDP_RELAY_PORT, '127.0.0.1', () => {
    console.log(`[NAT Tunnel] Listening local UDP 127.0.0.1:${UDP_RELAY_PORT} -> ${wsUrl}`);
  });

  activeTunnel = { ws, udpSocket, roomId, role };
  return activeTunnel;
}

function stopUdpTunnel() {
  if (!activeTunnel) return;
  try {
    activeTunnel.ws.close();
  } catch {
    // ignore
  }
  try {
    activeTunnel.udpSocket.close();
  } catch {
    // ignore
  }
  activeTunnel = null;
}

function writeRuntimeConfigs(generatedConfigs, targetDir) {
  if (!Array.isArray(generatedConfigs) || generatedConfigs.length === 0) return [];
  fs.mkdirSync(targetDir, { recursive: true });
  const written = [];
  for (const cfg of generatedConfigs) {
    const outPath = path.join(targetDir, cfg.file);
    fs.writeFileSync(outPath, cfg.content, 'utf8');
    written.push(outPath);
  }
  return written;
}

function sendCorsJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

await refreshScan();
if (config.roomId && config.matchToken) {
  startUdpTunnel({
    serverUrl: config.serverUrl,
    roomId: config.roomId,
    matchToken: config.matchToken,
    role: config.role,
  });
}

const bridgeServer = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    sendCorsJson(res, 200, {
      ok: true,
      platform: process.platform,
      arch: process.arch,
      bridgePort: BRIDGE_PORT,
      udpRelayPort: UDP_RELAY_PORT,
      tunnelActive: Boolean(activeTunnel),
      discsCount: cachedScan.discs.length,
      gamesDir: cachedScan.directory,
      runtimes: detectAllRuntimes(config.runtimesDir),
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/discs') {
    sendCorsJson(res, 200, cachedScan);
    return;
  }

  if (req.method === 'POST' && req.url === '/scan') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const parsed = body ? JSON.parse(body) : {};
        if (parsed.gamesDir) config.gamesDir = String(parsed.gamesDir);
        const result = await refreshScan();
        sendCorsJson(res, 200, result);
      } catch (err) {
        sendCorsJson(res, 400, { error: err.message });
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/launch') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const matchedDisc =
          cachedScan.discs.find(
            (d) =>
              d.gameId === payload.gameId &&
              (!payload.discSerial || d.serial === payload.discSerial)
          ) || cachedScan.discs.find((d) => d.gameId === payload.gameId);

        const plan = resolveRuntimePlan({
          gameId: payload.gameId,
          discPath: matchedDisc?.fullPath || payload.discPath || '',
          discSerial: matchedDisc?.serial || payload.discSerial || '',
          discRegion: matchedDisc?.region || payload.discRegion || 'USA',
          platform: matchedDisc?.platform || '',
          mods: Array.isArray(payload.mods) ? payload.mods : [],
          netplay: payload.matchToken
            ? { localUdpPort: UDP_RELAY_PORT, matchToken: payload.matchToken }
            : null,
          runtimesRoot: config.runtimesDir,
          preferEmulator: Boolean(payload.preferEmulator),
        });

        const targetConfigDir = plan.installed
          ? path.dirname(plan.executable)
          : path.resolve(config.runtimesDir, plan.gameId);
        const writtenFiles = writeRuntimeConfigs(plan.generatedConfigs, targetConfigDir);

        if (payload.matchToken && payload.roomId) {
          startUdpTunnel({
            serverUrl: payload.serverUrl || config.serverUrl,
            roomId: payload.roomId,
            matchToken: payload.matchToken,
            role: payload.role || 'host',
          });
        }

        let launched = false;
        let launchNote = 'Đã chuẩn bị cấu hình & NAT Tunnel. Đang đợi binary Recomp/Giả lập.';
        if (plan.installed && !payload.dryRun) {
          if (activeChild) {
            try {
              activeChild.kill();
            } catch {
              // ignore
            }
          }
          activeChild = spawn(plan.executable, plan.args, {
            cwd: path.dirname(plan.executable),
            env: { ...process.env, ...plan.env },
            detached: true,
            windowsHide: false,
            stdio: 'ignore',
          });
          activeChild.unref();
          launched = true;
          launchNote = `Đã khởi chạy ${plan.selectedEngine} (${path.basename(plan.executable)})`;
        }

        sendCorsJson(res, 200, {
          ok: true,
          launched,
          launchNote,
          matchedDisc: matchedDisc || null,
          plan,
          writtenFiles,
        });
      } catch (err) {
        sendCorsJson(res, 400, { ok: false, error: err.message });
      }
    });
    return;
  }

  sendCorsJson(res, 404, { error: 'Not found' });
});

bridgeServer.listen(BRIDGE_PORT, '127.0.0.1', () => {
  console.log(`Bloody Roar Desktop Companion listening at http://127.0.0.1:${BRIDGE_PORT}`);
  console.log(`Games folder: ${cachedScan.directory} (${cachedScan.discs.length} verified discs found)`);
});
