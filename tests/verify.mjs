import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { zipSync, strToU8 } from 'fflate';
import { parseDiscImage } from '../shared/discParserCore.js';
import { resolveRuntimePlan } from '../desktop/runtimes.mjs';
import {
  EXTERNAL_MODEL_CATALOG,
  FIGHTER_VISUAL_PROFILES,
  WIKI_ROSTER_BREAKDOWN,
  extractSketchfabUid,
  inferFighterAndFormFromFilename,
} from '../shared/fighterVisualProfiles.js';
import {
  createMatchState,
  stepMatch,
  computeCpuInput,
  KUMITE_FIGHTERS,
  getFightersForGame,
} from '../shared/kumiteEngine.js';

function makeSyntheticIso({ stride, dataOffset, cnfText, volumeId = 'BLOODY_ROAR' }) {
  const totalSectors = 25;
  const buf = Buffer.alloc(totalSectors * stride, 0);

  // Sector 16: ISO9660 Primary Volume Descriptor
  const pvdOff = 16 * stride + dataOffset;
  buf[pvdOff] = 0x01;
  buf.write('CD001', pvdOff + 1, 'ascii');
  buf.write(volumeId.padEnd(32, ' '), pvdOff + 40, 'ascii');
  // Root Directory Record at pvdOff + 156
  buf.writeUInt32LE(18, pvdOff + 158); // root LBA = 18
  buf.writeUInt32LE(2048, pvdOff + 166); // root size = 2048

  // Sector 18: Root Directory containing SYSTEM.CNF;1 at LBA 19
  const dirOff = 18 * stride + dataOffset;
  const name = 'SYSTEM.CNF;1';
  const recLen = 33 + name.length + (name.length % 2 === 0 ? 1 : 0);
  buf[dirOff] = recLen;
  buf.writeUInt32LE(19, dirOff + 2);
  buf.writeUInt32LE(cnfText.length, dirOff + 10);
  buf[dirOff + 32] = name.length;
  buf.write(name, dirOff + 33, 'ascii');

  // Sector 19: SYSTEM.CNF text
  const cnfOff = 19 * stride + dataOffset;
  buf.write(cnfText, cnfOff, 'ascii');
  return buf;
}

function bufferReader(buf) {
  return {
    fileSize: buf.length,
    readSlice: async (offset, length) => {
      if (offset >= buf.length) return new Uint8Array(0);
      const slice = buf.subarray(offset, Math.min(buf.length, offset + length));
      return new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength);
    },
    sha1Hex: async (bytes) => crypto.createHash('sha1').update(bytes).digest('hex'),
  };
}

console.log('1. Testing Binary BYOD Disc Parser across all 5 Bloody Roar games...');

// BR1 PS1 ISO (2048-byte)
{
  const buf = makeSyntheticIso({
    stride: 2048,
    dataOffset: 0,
    cnfText: 'BOOT = cdrom:\\SCUS_941.99;1\nTCB = 4\n',
  });
  const res = await parseDiscImage({ fileName: 'br1.iso', ...bufferReader(buf) });
  assert.equal(res.verified, true);
  assert.equal(res.gameId, 'br1');
  assert.equal(res.serial, 'SCUS-94199');
  assert.equal(res.region, 'USA');
}

// BR2 PS1 Raw BIN (2352-byte Mode 2 Form 1)
{
  const buf = makeSyntheticIso({
    stride: 2352,
    dataOffset: 24,
    cnfText: 'BOOT = cdrom:\\SCUS_944.24;1\n',
  });
  const res = await parseDiscImage({ fileName: 'Bloody Roar II (USA).bin', ...bufferReader(buf) });
  assert.equal(res.verified, true);
  assert.equal(res.gameId, 'br2');
  assert.equal(res.serial, 'SCUS-94424');
  assert.equal(res.region, 'USA');
  assert.equal(res.sectorFormat, 'BIN-2352-MODE2');
}

// BR3 PS2 ISO
{
  const buf = makeSyntheticIso({
    stride: 2048,
    dataOffset: 0,
    cnfText: 'BOOT2 = cdrom0:\\SLUS_202.12;1\nVER = 1.00\nVMODE = NTSC\n',
  });
  const res = await parseDiscImage({ fileName: 'br3_usa.iso', ...bufferReader(buf) });
  assert.equal(res.verified, true);
  assert.equal(res.gameId, 'br3');
  assert.equal(res.serial, 'SLUS-20212');
  assert.equal(res.platform, 'PS2');
}

// Primal Fury GameCube (GBRJ18 + 0xC2339F3D)
{
  const gc = Buffer.alloc(4096, 0);
  gc.write('GBRJ18', 0, 'ascii');
  gc.writeUInt32BE(0xc2339f3d, 0x1c);
  gc.write('BLOODY ROAR EXTREME', 0x20, 'ascii');
  const res = await parseDiscImage({ fileName: 'primal_fury_jp.iso', ...bufferReader(gc) });
  assert.equal(res.verified, true);
  assert.equal(res.gameId, 'brextreme');
  assert.equal(res.serial, 'GBRJ18');
  assert.equal(res.region, 'JPN');
  assert.equal(res.platform, 'GameCube');
}

// Extreme Xbox (XBEH + Hudson Title ID 0x48530001)
{
  const xbe = Buffer.alloc(1024, 0);
  xbe.write('XBEH', 0, 'ascii');
  xbe.writeUInt32LE(0x00010000, 0x104); // BaseAddr
  xbe.writeUInt32LE(0x00010200, 0x118); // CertAddr -> offset 0x200
  xbe.writeUInt32LE(0x48530001, 0x208); // TitleID
  xbe.writeUInt32LE(0x00000001, 0x2a0); // Region NA/USA
  const res = await parseDiscImage({ fileName: 'default.xbe', ...bufferReader(xbe) });
  assert.equal(res.verified, true);
  assert.equal(res.gameId, 'brextreme');
  assert.equal(res.platform, 'Xbox');
  assert.equal(res.region, 'USA');
}

// BR4 PS2 PAL
{
  const buf = makeSyntheticIso({
    stride: 2048,
    dataOffset: 0,
    cnfText: 'BOOT2 = cdrom0:\\SLES_518.77;1\nVMODE = PAL\n',
  });
  const res = await parseDiscImage({ fileName: 'br4_pal.iso', ...bufferReader(buf) });
  assert.equal(res.verified, true);
  assert.equal(res.gameId, 'br4');
  assert.equal(res.serial, 'SLES-51877');
  assert.equal(res.region, 'EUR');
}

console.log('✓ Binary Disc Parser passed all 6 console/region checks.');

console.log('2. Testing Dual Runtime Resolver & Netplay Mod Sanitization...');
{
  const br2Native = resolveRuntimePlan({
    gameId: 'br2',
    discPath: './games/br2_usa.bin',
    discSerial: 'SCUS-94424',
    mods: ['br2.enhancement.widescreen', 'br2.enhancement.unlock-all'],
    netplay: { localUdpPort: 7777, matchToken: 'tok-123' },
    overrideBinary: '/opt/recomp/BloodyRoar2_Recompiled',
  });
  assert.equal(br2Native.selectedEngine, 'native-recomp');
  assert.ok(!br2Native.effectiveMods.includes('br2.enhancement.unlock-all'));
  assert.ok(br2Native.strippedMods.includes('br2.enhancement.unlock-all'));
  assert.equal(br2Native.netplayRelayEndpoint, '127.0.0.1:7777');

  const br2Fallback = resolveRuntimePlan({
    gameId: 'br2',
    discPath: './games/br2_usa.bin',
    preferEmulator: true,
  });
  assert.equal(br2Fallback.selectedEngine, 'emulator-fallback');
  assert.equal(br2Fallback.fallbackEmulator, 'duckstation');

  const br4Plan = resolveRuntimePlan({
    gameId: 'br4',
    discPath: './games/br4_pal.iso',
    mods: ['analog_stick_mod', 'pal_60hz_vblank', 'widescreen_16_9'],
    netplay: { localUdpPort: 7777, matchToken: 'tok-456' },
  });
  assert.equal(br4Plan.env.PS2X_PAD_ANALOG, '1');
  assert.equal(br4Plan.env.PS2X_BR4_WIDESCREEN, '1');
  assert.equal(br4Plan.env.PS2X_BR4_60HZ, '1');

  const gcPlan = resolveRuntimePlan({
    gameId: 'brextreme',
    discPath: 'C:\\Games\\PrimalFury.iso',
    discSerial: 'GBRJ18',
    platform: 'GameCube',
    mods: ['wall_durability_2x'],
  });
  assert.equal(gcPlan.fallbackEmulator, 'dolphin');
  assert.ok(gcPlan.generatedConfigs[0].content.includes('StaticRecompIdlePC = 2148521264'));
  assert.deepEqual(gcPlan.args, ['-b', '-e', 'C:\\Games\\PrimalFury.iso']);

  const xemuPlan = resolveRuntimePlan({
    gameId: 'brextreme',
    discPath: 'C:\\Games\\Extreme.xiso',
    discSerial: 'XBOX-BRE-USA',
    platform: 'Xbox',
    preferEmulator: true,
  });
  assert.equal(xemuPlan.fallbackEmulator, 'xemu');
  assert.deepEqual(xemuPlan.args, ['-dvd_path', 'C:\\Games\\Extreme.xiso']);

  const duckPlan = resolveRuntimePlan({
    gameId: 'br2',
    discPath: 'C:\\Games\\br2.bin',
    preferEmulator: true,
  });
  assert.deepEqual(duckPlan.args, ['-fullscreen', '--', 'C:\\Games\\br2.bin']);

  // Subfolder .exe discovery (e.g., extracted BloodyRoar2-v0.7.1.zip inside runtimes/)
  const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-rt-'));
  try {
    const subDir = path.join(tmpRunDir, 'BloodyRoar2-v0.7.1');
    fs.mkdirSync(subDir, { recursive: true });
    const fakeExe = path.join(subDir, 'BloodyRoar2_Recompiled.exe');
    fs.writeFileSync(fakeExe, 'MZ');
    const discovered = resolveRuntimePlan({
      gameId: 'br2',
      discPath: 'C:\\Games\\br2.bin',
      runtimesRoot: tmpRunDir,
    });
    assert.equal(discovered.installed, true);
    assert.equal(discovered.selectedEngine, 'native-recomp');
    assert.equal(discovered.executable, fakeExe);
    assert.deepEqual(discovered.args, ['--disc', 'C:\\Games\\br2.bin']);
  } finally {
    fs.rmSync(tmpRunDir, { recursive: true, force: true });
  }
}
console.log('✓ Dual Runtime Resolver passed.');

console.log('3. Testing Real-Time WebSocket Lobby, Netplay Gate, Input Relay & Elo...');
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-test-'));
const tmpModelsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-models-'));
const syntheticZipBytes = zipSync({
  'Uriko.dae': strToU8('<COLLADA version="1.4.1"><asset><up_axis>Y_UP</up_axis></asset></COLLADA>'),
  'Texture_0_CMP.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
});
fs.writeFileSync(path.join(tmpModelsDir, 'Uriko (Beast Form).zip'), syntheticZipBytes);

const testPort = 18080;
const serverProc = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: String(testPort), BR_DATA_DIR: tmpDataDir, BR_MODELS_DIR: tmpModelsDir },
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Server failed to start')), 5000);
  serverProc.stdout.on('data', (chunk) => {
    if (chunk.toString().includes('listening')) {
      clearTimeout(timer);
      resolve();
    }
  });
  serverProc.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });
});

function connectClient(sessionId, callsign) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${testPort}/ws`);
    const queue = [];
    const waiters = [];
    ws.on('message', (data) => {
      const parsed = JSON.parse(data.toString());
      if (waiters.length > 0) {
        const idx = waiters.findIndex((w) => w.pred(parsed));
        if (idx !== -1) {
          const w = waiters.splice(idx, 1)[0];
          w.resolve(parsed);
          return;
        }
      }
      queue.push(parsed);
    });
    const waitFor = (pred, timeoutMs = 4000) => {
      const queuedIdx = queue.findIndex(pred);
      if (queuedIdx !== -1) {
        return Promise.resolve(queue.splice(queuedIdx, 1)[0]);
      }
      return new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('Timeout waiting for WS message')), timeoutMs);
        waiters.push({
          pred,
          resolve: (m) => {
            clearTimeout(t);
            res(m);
          },
        });
      });
    };
    ws.on('open', async () => {
      ws.send(JSON.stringify({ type: 'hello', sessionId, callsign, favoriteFighter: 'yugo' }));
      await waitFor((m) => m.type === 'welcome');
      resolve({ ws, waitFor });
    });
    ws.on('error', reject);
  });
}

try {
  const host = await connectClient('host-test-001', 'HostYugo');
  const guest = await connectClient('guest-test-002', 'GuestShenlong');

  // Host creates private room with unlock-all mod
  host.ws.send(
    JSON.stringify({
      type: 'create-room',
      title: 'Private Test Arena',
      gameId: 'br2',
      discRegion: 'USA',
      discSerial: 'SCUS-94424',
      discFingerprint: 'abc123',
      isPublic: false,
      modPlan: ['br2.enhancement.widescreen', 'br2.enhancement.unlock-all'],
    })
  );
  const created = await host.waitFor((m) => m.type === 'room-joined');
  const room = created.room;
  assert.equal(room.isPublic, false);
  assert.equal(room.roomCode.length, 6);

  // Guest joins via roomCode with mismatched EUR disc -> Gate must block ready
  guest.ws.send(
    JSON.stringify({
      type: 'join-room',
      roomCode: room.roomCode,
      guestDisc: { gameId: 'br2', serial: 'SLES-01722', region: 'EUR', fingerprint: 'eur999' },
    })
  );
  const joined = await guest.waitFor((m) => m.type === 'room-joined');
  assert.equal(joined.room.guestDiscMatched, false);

  guest.ws.send(JSON.stringify({ type: 'toggle-ready', roomId: room.id }));
  const gateBlock = await guest.waitFor((m) => m.type === 'error');
  assert.ok(gateBlock.message.includes('Netplay Gate'));

  // Guest switches to matching USA SCUS-94424 disc -> Gate passes
  guest.ws.send(
    JSON.stringify({
      type: 'sync-guest-disc',
      roomId: room.id,
      guestDisc: { gameId: 'br2', serial: 'SCUS-94424', region: 'USA', fingerprint: 'usa111' },
    })
  );
  const gatePass = await guest.waitFor((m) => m.type === 'room-update' && m.room.guestDiscMatched === true);
  assert.equal(gatePass.room.guestDiscMatched, true);

  host.ws.send(JSON.stringify({ type: 'toggle-ready', roomId: room.id }));
  guest.ws.send(JSON.stringify({ type: 'toggle-ready', roomId: room.id }));
  await host.waitFor((m) => m.type === 'room-update' && m.room.hostReady && m.room.guestReady);

  host.ws.send(JSON.stringify({ type: 'start-match', roomId: room.id }));
  const started = await guest.waitFor((m) => m.type === 'match-started');
  assert.ok(started.matchToken);
  assert.ok(started.effectiveModPlan.includes('br2.enhancement.widescreen'));
  assert.ok(!started.effectiveModPlan.includes('br2.enhancement.unlock-all'));

  // Relay input check
  host.ws.send(
    JSON.stringify({
      type: 'relay-input',
      roomId: room.id,
      matchToken: started.matchToken,
      buttons: ['RIGHT', 'PUNCH (□)'],
    })
  );
  const relayed = await guest.waitFor((m) => m.type === 'relay-input');
  assert.deepEqual(relayed.buttons, ['RIGHT', 'PUNCH (□)']);

  // Match score -> Elo K=32 check (1200 vs 1200 => 1216 vs 1184)
  host.ws.send(
    JSON.stringify({
      type: 'report-match',
      roomId: room.id,
      hostScore: 3,
      guestScore: 1,
      transport: 'NAT Relay Test',
    })
  );
  const completed = await host.waitFor((m) => m.type === 'match-completed');
  assert.equal(completed.hostProfile.elo, 1216);
  assert.equal(completed.guestProfile.elo, 1184);

  // Online Challenger Interrupt ("HERE COMES A NEW CHALLENGER!")
  host.ws.send(JSON.stringify({ type: 'set-challenger-status', acceptingChallenges: true, activity: 'vs-cpu' }));
  guest.ws.send(JSON.stringify({ type: 'challenge-player', targetSessionId: 'host-test-001', fighterId: 'shenlong', gameId: 'br2' }));
  const hostAlert = await host.waitFor((m) => m.type === 'challenger-alert');
  const guestAlert = await guest.waitFor((m) => m.type === 'challenger-alert');
  assert.equal(hostAlert.room.runtimeMode, 'kumite');
  assert.equal(guestAlert.room.status, 'playing');

  guest.ws.send(JSON.stringify({
    type: 'kumite-sync',
    roomId: hostAlert.room.id,
    kind: 'input',
    payload: { left: true, punch: true },
  }));
  const syncedInput = await host.waitFor((m) => m.type === 'kumite-sync' && m.kind === 'input');
  assert.equal(syncedInput.payload.punch, true);

  // In-Room CPU AI & Challenger Bot + Human Replacement checks (Bloody Roar Extreme)
  host.ws.send(
    JSON.stringify({
      type: 'create-room',
      title: 'BR Extreme Bot Room',
      gameId: 'brextreme',
      discRegion: 'USA',
      discSerial: 'XBOX-BRE-USA',
      discFingerprint: 'breusa1',
      isPublic: true,
    })
  );
  const botRoomMsg = await host.waitFor((m) => m.type === 'room-joined');
  const botRoom = botRoomMsg.room;

  host.ws.send(
    JSON.stringify({
      type: 'add-room-bot',
      roomId: botRoom.id,
      botType: 'cpu',
      fighterId: 'cronos',
      difficulty: 'normal',
    })
  );
  const cpuAdded = await host.waitFor(
    (m) => m.type === 'room-update' && m.room.id === botRoom.id && m.room.guestId === 'bot-cpu'
  );
  assert.equal(cpuAdded.room.guestDiscMatched, true);
  assert.equal(cpuAdded.room.status, 'playing');

  host.ws.send(
    JSON.stringify({
      type: 'add-room-bot',
      roomId: botRoom.id,
      botType: 'challenger',
      fighterId: 'uranus',
    })
  );
  const chalAdded = await host.waitFor(
    (m) => m.type === 'room-update' && m.room.id === botRoom.id && m.room.guestId === 'bot-challenger'
  );
  assert.equal(chalAdded.room.botType, 'challenger');
  assert.equal(chalAdded.room.status, 'playing');

  host.ws.send(
    JSON.stringify({
      type: 'report-match',
      roomId: botRoom.id,
      hostScore: 2,
      guestScore: 0,
      transport: 'Challenger AI Ranked',
    })
  );
  const chalDone = await host.waitFor((m) => m.type === 'match-completed');
  assert.ok(chalDone.hostProfile.elo > 1216, `Expected Host Elo > 1216, got ${chalDone.hostProfile.elo}`);

  // Seat CPU again, then verify real human Guest replaces bot cleanly via roomCode
  host.ws.send(
    JSON.stringify({
      type: 'add-room-bot',
      roomId: botRoom.id,
      botType: 'cpu',
      fighterId: 'shenlong',
      difficulty: 'normal',
    })
  );
  await host.waitFor(
    (m) => m.type === 'room-update' && m.room.id === botRoom.id && m.room.guestId === 'bot-cpu'
  );

  guest.ws.send(
    JSON.stringify({
      type: 'join-room',
      roomCode: botRoom.roomCode,
      guestDisc: { gameId: 'brextreme', serial: 'XBOX-BRE-USA', region: 'USA', fingerprint: 'breusa1' },
    })
  );
  const humanReplaced = await guest.waitFor((m) => m.type === 'room-joined' && m.room.id === botRoom.id);
  assert.equal(humanReplaced.room.guestId, 'guest-test-002');
  assert.equal(humanReplaced.room.botType, null);

  // Verify GET /api/models and /api/models/file/:name endpoints
  const modelsResp = await fetch(`http://127.0.0.1:${testPort}/api/models`);
  assert.equal(modelsResp.status, 200);
  const modelsJson = await modelsResp.json();
  assert.ok(Array.isArray(modelsJson.files));
  const urikoPack = modelsJson.files.find((f) => f.name === 'Uriko (Beast Form).zip');
  assert.ok(urikoPack, 'Expected synthetic Uriko (Beast Form).zip in /api/models');
  assert.equal(urikoPack.fighterId, 'uriko');
  assert.equal(urikoPack.form, 'beast');

  const dlResp = await fetch(
    `http://127.0.0.1:${testPort}/api/models/file/${encodeURIComponent('Uriko (Beast Form).zip')}`
  );
  assert.equal(dlResp.status, 200);
  const dlBuf = await dlResp.arrayBuffer();
  assert.equal(dlBuf.byteLength, syntheticZipBytes.byteLength);

  // Verify POST /api/models/sketchfab-import rejects invalid UID cleanly with 400
  const badSfResp = await fetch(`http://127.0.0.1:${testPort}/api/models/sketchfab-import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uidOrUrl: 'not-a-valid-uid', fighterId: 'yugo', form: 'human' }),
  });
  assert.equal(badSfResp.status, 400);

  host.ws.close();
  guest.ws.close();
  console.log('✓ WebSocket Lobby, Netplay Gate, Room CPU/Challenger Bot, Human Replace, /api/models & Elo passed.');
} finally {
  serverProc.kill('SIGTERM');
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
  fs.rmSync(tmpModelsDir, { recursive: true, force: true });
}

console.log('4. Testing 3D Profiles, 25 Fighters Roster, Filename Inference & 60Hz Kumite Engine...');
{
  assert.equal(KUMITE_FIGHTERS.length, 25, `Expected 25 mainline fighters, got ${KUMITE_FIGHTERS.length}`);
  assert.equal(WIKI_ROSTER_BREAKDOWN.mainlinePlayableCount, 25);
  assert.equal(WIKI_ROSTER_BREAKDOWN.totalCategoryEntries, 46);
  for (const f of KUMITE_FIGHTERS) {
    assert.ok(FIGHTER_VISUAL_PROFILES[f.id], `Missing visual profile for ${f.id}`);
  }
  assert.equal(getFightersForGame('br1').length, 9);
  assert.equal(getFightersForGame('br2').length, 11);
  assert.equal(getFightersForGame('br3').length, 14);
  assert.equal(getFightersForGame('brextreme').length, 17);
  assert.equal(getFightersForGame('br4').length, 18);
  assert.ok(getFightersForGame('brextreme').some((f) => f.id === 'cronos'));
  assert.ok(getFightersForGame('br4').some((f) => f.id === 'mana'));
  assert.ok(getFightersForGame('br4').some((f) => f.id === 'ryoho'));

  assert.equal(
    extractSketchfabUid('https://sketchfab.com/3d-models/alice-bloody-roar-fanart-07fb336923b8488db15e212461ce2e76'),
    '07fb336923b8488db15e212461ce2e76'
  );
  assert.equal(extractSketchfabUid('invalid-url'), null);
  for (const dlUid of [
    'fe8bbb1b32b748e7a532914c2978ef8d',
    'c9ac337b5367449b9ef6115bb17c5cd5',
    '1d82ebaf88d340afb51e0073e8f5df4e',
  ]) {
    assert.ok(
      EXTERNAL_MODEL_CATALOG.some((item) => item.sketchfabUid === dlUid && item.downloadable === true),
      `Expected downloadable Sketchfab UID ${dlUid} in EXTERNAL_MODEL_CATALOG`
    );
  }
  assert.ok(
    EXTERNAL_MODEL_CATALOG.some(
      (item) => item.sketchfabUid === '07fb336923b8488db15e212461ce2e76' && item.downloadable === false
    ),
    'Expected view-only Sketchfab Alice fanart in EXTERNAL_MODEL_CATALOG'
  );

  assert.deepEqual(inferFighterAndFormFromFilename('Uriko (Beast Form).zip'), { fighterId: 'uriko', form: 'beast' });
  assert.deepEqual(inferFighterAndFormFromFilename('Alice.zip'), { fighterId: 'alice', form: 'human' });
  assert.deepEqual(inferFighterAndFormFromFilename('Bakuryu the Mole (1P).zip'), { fighterId: 'bakuryu', form: 'both' });
  assert.deepEqual(inferFighterAndFormFromFilename('Long (Human).zip'), { fighterId: 'long', form: 'human' });

  const m = createMatchState({ mode: 'cpu', p1FighterId: 'yugo', p2FighterId: 'shenlong', difficulty: 'hard' });
  // Advance past 55-frame intro
  for (let i = 0; i < 60; i += 1) stepMatch(m, {}, {});
  assert.equal(m.phase, 'fight');

  // Verify CPU AI walks toward P1 when far
  const cpuAct = computeCpuInput(m, 'hard');
  assert.equal(cpuAct.left, true);

  // Move P1 near P2 and test Beastorize transformation (gauge starts at 55 >= 50)
  m.p1.x = m.p2.x - 60;
  stepMatch(m, { beast: true }, {});
  assert.equal(m.p1.isBeast, true);
  assert.equal(m.callout, 'BEASTORIZE!');

  // Test Wall Break -> Ring-Out mechanic
  m.p2.x = 812;
  m.p2.vx = 10;
  m.p2.state = 'hitstun';
  m.rightWallHp = 64;
  stepMatch(m, {}, {});
  assert.equal(m.rightWallBroken, true);
  assert.equal(m.callout, 'WALL BREAK!');

  // Knock P2 out past broken right wall
  m.p2.x = 832;
  m.p2.vx = 6;
  m.p2.state = 'knockdown';
  stepMatch(m, {}, {});
  assert.equal(m.phase, 'roundEnd');
  assert.equal(m.endReason, 'RING OUT!');
  assert.equal(m.p1Wins, 1);
}
console.log('✓ 3D Profiles, 25 Fighters Roster & 60Hz Kumite Engine passed.');
