import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import {
  BR2_EXPERIENCE_PRESETS,
  GYM_NAMED_ACTIONS,
  GYM_ROSTER_BR2,
  GYM_ZNT2P_KEYMAP,
  OFFICIAL_RUNTIME_RELEASES,
  getGameById,
} from '../shared/bloodyRoarCatalog.js';
import { parseDiscImage } from '../shared/discParserCore.js';
import { detectGymRuntime, resolveRuntimePlan } from '../desktop/runtimes.mjs';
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
  boxesOverlap,
  computeFighterBoxes,
  KUMITE_FIGHTERS,
  getFightersForGame,
} from '../shared/kumiteEngine.js';
import {
  FIGHTER_COMBO_PROFILES,
  formatChainForDevice,
  getFighterComboProfile,
} from '../shared/fighterCombos.js';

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

    // Depth-3 nested subdir & Gym runtime detection + recomp-ui launcher modes
    const nestedGymDir = path.join(subDir, 'nested', 'bin');
    fs.mkdirSync(nestedGymDir, { recursive: true });
    const fakeGymExe = path.join(nestedGymDir, 'bloodyroar2-gym');
    fs.writeFileSync(fakeGymExe, '#!/bin/sh\n');
    const gymDet = detectGymRuntime(tmpRunDir);
    assert.equal(gymDet.installed, true);
    assert.equal(gymDet.executable, fakeGymExe);

    const recompUiPlan = resolveRuntimePlan({
      gameId: 'br2',
      discPath: 'C:\\Games\\br2.bin',
      runtimesRoot: tmpRunDir,
      launcherMode: 'recomp-ui',
      videoBackend: 'vulkan',
      mods: ['br2.enhancement.widescreen', 'psx.enhancement.cd-speed', 'psx.enhancement.fast-loading'],
    });
    assert.deepEqual(recompUiPlan.args, ['--launcher', '--disc', 'C:\\Games\\br2.bin']);
    assert.equal(recompUiPlan.env.RECOMP_VIDEO_BACKEND, 'vulkan');
    assert.match(recompUiPlan.generatedConfigs[0].content, /cd_speed = true/);
    assert.match(recompUiPlan.generatedConfigs[0].content, /fast_loading = true/);

    const directPlan = resolveRuntimePlan({
      gameId: 'br2',
      discPath: 'C:\\Games\\br2.bin',
      runtimesRoot: tmpRunDir,
      launcherMode: 'direct',
    });
    assert.deepEqual(directPlan.args, ['--no-launcher', '--disc', 'C:\\Games\\br2.bin']);

    const debugPlan = resolveRuntimePlan({
      gameId: 'br2',
      discPath: 'C:\\Games\\br2.bin',
      runtimesRoot: tmpRunDir,
      launcherMode: 'recomp-debug',
      debugPort: 4370,
    });
    assert.deepEqual(debugPlan.args, ['--headless', '--no-launcher', '--debug-port', '4370', '--disc', 'C:\\Games\\br2.bin']);
  } finally {
    fs.rmSync(tmpRunDir, { recursive: true, force: true });
  }

  // Catalog v0.7.1 mods, Redump SHA-1, Presets, and Gym constants
  const br2Catalog = getGameById('br2');
  assert.equal(br2Catalog.mods.length, 7);
  assert.equal(OFFICIAL_RUNTIME_RELEASES.br2Recomp.tag, 'v0.7.1');
  assert.equal(
    OFFICIAL_RUNTIME_RELEASES.br2Recomp.windows.sha256,
    '745c2ae512a37b6a02087b418710ba92833c900393b133293fde54269aefd779'
  );
  assert.equal(
    OFFICIAL_RUNTIME_RELEASES.br2Recomp.linux.sha256,
    '19892a26be947eef2fc21a7ed47bd8e7c239f26f5aa5968da84c66595a72f551'
  );
  assert.equal(
    OFFICIAL_RUNTIME_RELEASES.br2Gym.windows.sha256,
    '6e8c2c81eba69350417425351efc010d3c39fffad0b5e617fb8ebfab2f130286'
  );
  assert.equal(BR2_EXPERIENCE_PRESETS.length, 4);
  const netplayPreset = BR2_EXPERIENCE_PRESETS.find((p) => p.id === 'tournament-netplay');
  assert.ok(netplayPreset && netplayPreset.netplaySafe === true);
  assert.equal(netplayPreset.mods.includes('br2.enhancement.unlock-all'), false);
  assert.equal(GYM_ROSTER_BR2.length, 11);
  assert.equal(GYM_NAMED_ACTIONS.length, 18);
  assert.ok(GYM_ZNT2P_KEYMAP.length >= 6);

  // Sony ZN-1 bldyror2.zip discParserCore check
  const zn1Zip = zipSync({ 'rom01.bin': new Uint8Array([0x42, 0x52, 0x32, 0x00]) });
  const parsedZn1 = await parseDiscImage({
    fileName: 'bldyror2.zip',
    fileSize: zn1Zip.byteLength,
    readSlice: async (off, len) => zn1Zip.subarray(off, off + len),
    sha1Hex: async (bytes) => crypto.createHash('sha1').update(bytes).digest('hex'),
  });
  assert.equal(parsedZn1.verified, true);
  assert.equal(parsedZn1.gameId, 'br2');
  assert.equal(parsedZn1.serial, 'ZN1-BLDYROR2');
  assert.equal(parsedZn1.region, 'ARCADE');
}
console.log('✓ Dual Runtime Resolver, v0.7.1 Presets & ZN-1 Parser passed.');

console.log('3. Testing Real-Time WebSocket Lobby, Netplay Gate, Input Relay & Elo...');
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-test-'));
const tmpModelsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-models-'));
const tmpGamesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-games-'));
const tmpRuntimesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-runtimes-'));
const syntheticZipBytes = zipSync({
  'Uriko.dae': strToU8('<COLLADA version="1.4.1"><asset><up_axis>Y_UP</up_axis></asset></COLLADA>'),
  'Texture_0_CMP.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
});
fs.writeFileSync(path.join(tmpModelsDir, 'Uriko (Beast Form).zip'), syntheticZipBytes);
fs.writeFileSync(
  path.join(tmpGamesDir, 'bldyror2.zip'),
  zipSync({ 'rom.u1': new Uint8Array([0x50, 0x4b, 0x01, 0x02]) })
);

const testPort = Number(process.env.TEST_PORT) || 18980;
const serverProc = spawn(process.execPath, ['server.js'], {
  env: {
    ...process.env,
    PORT: String(testPort),
    BR_DATA_DIR: tmpDataDir,
    BR_MODELS_DIR: tmpModelsDir,
    BR_GAMES_DIR: tmpGamesDir,
    BR_RUNTIMES_DIR: tmpRuntimesDir,
    SCULTA_BIN: '',
  },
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

  // Verify Launcher Status, Disc Scanner, Play Dry-Run, Gym API & Portable ZIP Download
  const statusResp = await fetch(`http://127.0.0.1:${testPort}/api/launcher/status`);
  assert.equal(statusResp.status, 200);
  const statusJson = await statusResp.json();
  assert.equal(statusJson.ok, true);
  assert.equal(statusJson.officialReleases.br2Recomp.tag, 'v0.7.1');
  assert.ok(
    statusJson.localDiscs.some((d) => d.serial === 'ZN1-BLDYROR2' && d.fileName === 'bldyror2.zip'),
    'Expected bldyror2.zip ZN-1 ROM detected in /api/launcher/status'
  );

  const scanResp = await fetch(`http://127.0.0.1:${testPort}/api/launcher/scan-discs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(scanResp.status, 200);
  const scanJson = await scanResp.json();
  assert.ok(scanJson.discs.some((d) => d.serial === 'ZN1-BLDYROR2'));

  const playDryResp = await fetch(`http://127.0.0.1:${testPort}/api/launcher/play`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gameId: 'br2',
      launcherMode: 'recomp-ui',
      videoBackend: 'vulkan',
      mods: ['br2.enhancement.widescreen', 'psx.enhancement.pgxp', 'psx.enhancement.cd-speed'],
      dryRun: true,
    }),
  });
  assert.equal(playDryResp.status, 200);
  const playDryJson = await playDryResp.json();
  assert.equal(playDryJson.dryRun, true);
  assert.equal(playDryJson.spawned, false);
  assert.ok(playDryJson.plan.args.includes('--launcher'));
  assert.equal(playDryJson.plan.env.RECOMP_VIDEO_BACKEND, 'vulkan');
  assert.equal(playDryJson.plan.generatedConfigs[0].file, 'game_options.toml');

  const gymStartResp = await fetch(`http://127.0.0.1:${testPort}/api/gym/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roster: 'shenlong' }),
  });
  assert.equal(gymStartResp.status, 200);
  const gymStartJson = await gymStartResp.json();
  assert.equal(gymStartJson.state.running, true);
  assert.equal(gymStartJson.state.selectedRoster, 'shenlong');

  const gymObsResp = await fetch(`http://127.0.0.1:${testPort}/api/gym/observe`);
  assert.equal(gymObsResp.status, 200);
  const gymObsJson = await gymObsResp.json();
  for (const field of [
    'frame',
    'player_health',
    'opponent_health',
    'beast_meter',
    'opponent_beast_meter',
    'round_time',
    'terminal',
    'native_playable',
    'rendered_frame_checksum',
    'render_progressing',
    'effects_progressing',
    'audio_progressing',
    'emulated_fps',
    'screenshot_b64',
  ]) {
    assert.ok(field in gymObsJson.state, `Expected Gym observation field ${field}`);
  }

  const gymAtkResp = await fetch(`http://127.0.0.1:${testPort}/api/gym/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command: 'step', action: 'beast_kick' }),
  });
  assert.equal(gymAtkResp.status, 200);
  const gymAtkJson = await gymAtkResp.json();
  assert.equal(gymAtkJson.state.opponent_health, 80);
  assert.equal(gymAtkJson.state.lastAction, 'beast_kick');

  const gymResetResp = await fetch(`http://127.0.0.1:${testPort}/api/gym/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command: 'reset' }),
  });
  assert.equal(gymResetResp.status, 200);
  const gymResetJson = await gymResetResp.json();
  assert.equal(gymResetJson.state.opponent_health, 100);
  assert.equal(gymResetJson.state.frame, 0);

  const gymStopResp = await fetch(`http://127.0.0.1:${testPort}/api/gym/stop`, { method: 'POST' });
  assert.equal(gymStopResp.status, 200);
  assert.equal((await gymStopResp.json()).state.running, false);

  const zipDlResp = await fetch(`http://127.0.0.1:${testPort}/api/portable/download`);
  assert.equal(zipDlResp.status, 200);
  assert.match(zipDlResp.headers.get('content-type') || '', /zip/);
  const zipDlBuf = new Uint8Array(await zipDlResp.arrayBuffer());
  const extractedEntries = unzipSync(zipDlBuf);
  assert.ok(extractedEntries['BloodyRoar5in1-Launcher/README-VI.txt'], 'Expected README-VI.txt inside portable ZIP');
  assert.ok(
    extractedEntries['BloodyRoar5in1-Launcher/games/BO_DIA_GAME_VAO_DAY.txt'],
    'Expected BYOD folder notice inside portable ZIP'
  );

  const aliceBeastZip = zipSync({
    'Alice.dae': strToU8('<COLLADA version="1.4.1"><asset><up_axis>Y_UP</up_axis></asset></COLLADA>'),
  });
  const batchUpResp = await fetch(
    `http://127.0.0.1:${testPort}/api/models/batch-upload?fileName=${encodeURIComponent('Alice (Beast Form).zip')}&fighterId=alice&form=beast`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: aliceBeastZip,
    }
  );
  assert.equal(batchUpResp.status, 200);
  const batchUpJson = await batchUpResp.json();
  assert.equal(batchUpJson.ok, true);
  assert.equal(batchUpJson.fighterId, 'alice');
  assert.equal(batchUpJson.form, 'beast');
  assert.ok(fs.existsSync(path.join(tmpModelsDir, 'Alice (Beast Form).zip')));

  const tmpDownloadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-dl-'));
  try {
    const longPack = zipSync({
      'Long.dae': strToU8('<COLLADA version="1.4.1"><asset><up_axis>Y_UP</up_axis></asset></COLLADA>'),
    });
    const unrelatedPack = zipSync({
      'notes.txt': strToU8('not a bloody roar model'),
    });
    fs.writeFileSync(path.join(tmpDownloadsDir, 'GameCube - Bloody Roar Primal Fury - Long.zip'), longPack);
    fs.writeFileSync(path.join(tmpDownloadsDir, 'unrelated-archive.zip'), unrelatedPack);

    const syncResp = await fetch(`http://127.0.0.1:${testPort}/api/models/sync-downloads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ directory: tmpDownloadsDir }),
    });
    assert.equal(syncResp.status, 200);
    const syncJson = await syncResp.json();
    assert.equal(syncJson.ok, true);
    assert.equal(syncJson.importedCount, 1);
    assert.equal(syncJson.imported[0].fighterId, 'long');
    assert.ok(fs.existsSync(path.join(tmpModelsDir, 'GameCube - Bloody Roar Primal Fury - Long.zip')));
    assert.equal(fs.existsSync(path.join(tmpModelsDir, 'unrelated-archive.zip')), false);
  } finally {
    fs.rmSync(tmpDownloadsDir, { recursive: true, force: true });
  }

  for (const scriptName of [
    'blender_zoanthrope_rig.py',
    'maya_zoanthrope_rig.py',
    '3dsmax_zoanthrope_rig.ms',
    'blender_byod_normalize.py',
    'README-DCC-VI.md',
  ]) {
    const dccResp = await fetch(`http://127.0.0.1:${testPort}/api/dcc/script/${scriptName}`);
    assert.equal(dccResp.status, 200, `Expected 200 for /api/dcc/script/${scriptName}`);
    const bodyText = await dccResp.text();
    assert.ok(bodyText.includes('BR_Hips'), `Expected BR_Hips in ${scriptName}`);
  }

  // BYOD: import a folder of user-extracted models (recursive, folder-name inference, auto-zip sidecars)
  const tmpByodDir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-byod-'));
  try {
    fs.mkdirSync(path.join(tmpByodDir, 'Yugo', 'beast'), { recursive: true });
    fs.writeFileSync(path.join(tmpByodDir, 'Yugo', 'beast', 'body.obj'), 'mtllib body.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
    fs.writeFileSync(path.join(tmpByodDir, 'Yugo', 'beast', 'body.mtl'), 'newmtl fur\nmap_Kd fur.png\n');
    fs.writeFileSync(path.join(tmpByodDir, 'Yugo', 'beast', 'fur.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    fs.copyFileSync(path.resolve('public', 'models', 'dcc', 'alice_human.glb'), path.join(tmpByodDir, 'alice_human.glb'));
    fs.writeFileSync(path.join(tmpByodDir, 'random_prop.obj'), 'v 0 0 0\n');
    const byodResp = await fetch(`http://127.0.0.1:${testPort}/api/models/import-folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ directory: tmpByodDir }),
    });
    assert.equal(byodResp.status, 200);
    const byod = await byodResp.json();
    assert.equal(byod.ok, true);
    assert.equal(byod.importedCount, 2, JSON.stringify(byod));
    const yugoBeast = byod.imported.find((x) => x.fighterId === 'yugo');
    assert.ok(yugoBeast && yugoBeast.form === 'beast' && yugoBeast.fileName.endsWith('.zip'));
    const zipped = unzipSync(new Uint8Array(fs.readFileSync(path.join(tmpModelsDir, yugoBeast.fileName))));
    assert.ok(zipped['body.obj'] && zipped['body.mtl'] && zipped['fur.png'], 'BYOD zip must bundle sidecar textures');
    assert.ok(byod.imported.some((x) => x.fighterId === 'alice' && x.form === 'human'));
    assert.equal(byod.skipped.length, 1);
    const badResp = await fetch(`http://127.0.0.1:${testPort}/api/models/import-folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ directory: path.join(tmpByodDir, 'missing') }),
    });
    assert.equal(badResp.status, 404);
  } finally {
    fs.rmSync(tmpByodDir, { recursive: true, force: true });
  }

  const scStatusResp = await fetch(`http://127.0.0.1:${testPort}/api/sculta/status`);
  assert.equal(scStatusResp.status, 200);
  const scStatus = await scStatusResp.json();
  assert.equal(scStatus.ok, true);
  assert.equal(scStatus.pinnedVersion, '0.4.7');
  assert.equal(scStatus.installed, false);
  const scEval412 = await fetch(`http://127.0.0.1:${testPort}/api/sculta/eval`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'p = box(1,1,1)' }),
  });
  assert.equal(scEval412.status, 412);

  // Verify OpenKumiteBeast v0.2.0 & BloodyRoarExtremeRecomp v1.0.5 runtime integration
  const stResp2 = await fetch(`http://127.0.0.1:${testPort}/api/launcher/status`);
  const stJson2 = await stResp2.json();
  assert.equal(stJson2.officialReleases.okBeast.tag, 'v0.2.0');
  assert.equal(stJson2.officialReleases.okBeastWeb.tag, 'v0.2.0');
  assert.equal(stJson2.officialReleases.brExtremeRecomp.tag, 'v.1.0.5');
  assert.equal(typeof stJson2.runtimes.okBeast.installed, 'boolean');
  assert.equal(typeof stJson2.runtimes.brExtreme.installed, 'boolean');

  const okDryResp = await fetch(`http://127.0.0.1:${testPort}/api/launcher/play`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId: 'br3', launcherMode: 'okbeast-br3', dryRun: true }),
  });
  assert.equal(okDryResp.status, 200);
  const okDry = await okDryResp.json();
  assert.equal(okDry.ok, true);
  assert.ok(
    okDry.plan.commandPreview.includes('okbeast') && okDry.plan.commandPreview.includes('--game br3'),
    `Expected okbeast --game br3 preview, got: ${okDry.plan.commandPreview}`
  );

  const exDryResp = await fetch(`http://127.0.0.1:${testPort}/api/launcher/play`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId: 'brextreme', launcherMode: 'direct', discRegion: 'EUR', dryRun: true }),
  });
  assert.equal(exDryResp.status, 200);
  const exDry = await exDryResp.json();
  assert.ok(
    exDry.plan.executable.includes('BloodyRoarExtreme_EUR.exe'),
    `Expected EUR regional ExtremeRecomp binary, got: ${exDry.plan.executable}`
  );

  host.ws.close();
  guest.ws.close();
  console.log('✓ WebSocket Lobby, Netplay Gate, Room CPU/Challenger Bot, OpenKumiteBeast/ExtremeRecomp/Gym/Sculta APIs, Batch Models, DCC Scripts & Portable ZIP passed.');
} finally {
  serverProc.kill('SIGTERM');
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
  fs.rmSync(tmpModelsDir, { recursive: true, force: true });
  fs.rmSync(tmpGamesDir, { recursive: true, force: true });
  fs.rmSync(tmpRuntimesDir, { recursive: true, force: true });
}

console.log('4. Testing 3D Profiles, 50 Blender GLBs, 25 Fighters Roster, FBX Inference & 60Hz Kumite Engine...');
{
  assert.equal(KUMITE_FIGHTERS.length, 25, `Expected 25 mainline fighters, got ${KUMITE_FIGHTERS.length}`);
  assert.equal(WIKI_ROSTER_BREAKDOWN.mainlinePlayableCount, 25);
  assert.equal(WIKI_ROSTER_BREAKDOWN.totalCategoryEntries, 46);
  for (const f of KUMITE_FIGHTERS) {
    assert.ok(FIGHTER_VISUAL_PROFILES[f.id], `Missing visual profile for ${f.id}`);
    for (const form of ['human', 'beast']) {
      const glbPath = path.resolve('public', 'models', 'dcc', `${f.id}_${form}.glb`);
      assert.ok(fs.existsSync(glbPath), `Missing Blender GLB asset ${glbPath}`);
      const buf = fs.readFileSync(glbPath);
      assert.equal(buf.toString('ascii', 0, 4), 'glTF', `Invalid glTF magic in ${glbPath}`);
      assert.equal(buf.readUInt32LE(4), 2, `Expected glTF v2 in ${glbPath}`);
      const jsonLen = buf.readUInt32LE(12);
      const jsonChunk = buf.toString('utf8', 20, 20 + jsonLen);
      assert.ok(jsonChunk.includes('BR_Hips'), `Missing BR_Hips node in ${glbPath}`);
      assert.ok(jsonChunk.includes('BR_Torso'), `Missing BR_Torso node in ${glbPath}`);
      assert.ok(jsonChunk.includes('BR_Head'), `Missing BR_Head node in ${glbPath}`);

      // Realistic MPFB set: skinned, webp textures, identity rest rotations on BR_* bones
      const realPath = path.resolve('public', 'models', 'realistic', `${f.id}_${form}.glb`);
      assert.ok(fs.existsSync(realPath), `Missing realistic GLB asset ${realPath}`);
      const rbuf = fs.readFileSync(realPath);
      assert.equal(rbuf.toString('ascii', 0, 4), 'glTF', `Invalid glTF magic in ${realPath}`);
      assert.ok(rbuf.byteLength < 2.5 * 1024 * 1024, `Realistic GLB too large: ${realPath}`);
      const rjson = JSON.parse(rbuf.toString('utf8', 20, 20 + rbuf.readUInt32LE(12)));
      assert.ok((rjson.skins || []).length >= 1, `Expected skin in ${realPath}`);
      for (const jn of ['BR_Hips', 'BR_Torso', 'BR_Head', 'BR_ShoulderL', 'BR_ElbowR', 'BR_KneeL']) {
        const node = rjson.nodes.find((n) => n.name === jn);
        assert.ok(node, `Missing ${jn} in ${realPath}`);
        assert.ok(!node.rotation || Math.abs(node.rotation[3]) > 0.9999, `${jn} rest must be identity in ${realPath}`);
      }
      assert.ok((rjson.images || []).length > 0 && rjson.images.every((im) => im.mimeType === 'image/webp'), `Expected webp textures in ${realPath}`);
    }
  }
  const realManifest = JSON.parse(fs.readFileSync(path.resolve('public', 'models', 'realistic', 'manifest.json'), 'utf8'));
  assert.equal(realManifest.count, 50);
  assert.ok(fs.existsSync(path.resolve('public', 'models', 'realistic', 'CREDITS.md')));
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
  assert.deepEqual(inferFighterAndFormFromFilename('Yugo_Wolf_Maya.fbx'), { fighterId: 'yugo', form: 'beast' });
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

  // Sculta Arena Stage Props
  const arenaManifest = JSON.parse(fs.readFileSync(path.resolve('public', 'models', 'arena', 'manifest.json'), 'utf8'));
  assert.equal((arenaManifest.props || []).length, 3, 'Expected 3 Sculta arena stage GLBs');
  for (const st of ['stage_cage.glb', 'stage_shrine.glb', 'stage_tylon.glb']) {
    const p = path.resolve('public', 'models', 'arena', st);
    assert.ok(fs.existsSync(p), `Missing arena GLB ${p}`);
    assert.equal(fs.readFileSync(p).toString('ascii', 0, 4), 'glTF');
  }

  // Spec-driven 47-clip FK Motion Library + QA Gate
  const motionLib = JSON.parse(fs.readFileSync(path.resolve('public', 'models', 'motion', 'br_motion_library.json'), 'utf8'));
  const clipSet = new Set(Object.keys(motionLib.clips || {}));
  assert.equal(clipSet.size, 47, `Expected 47 clips in motion library, got ${clipSet.size}`);
  const qaReport = JSON.parse(fs.readFileSync(path.resolve('public', 'models', 'motion', 'qa_report.json'), 'utf8'));
  const bakeFailures = (qaReport.results || []).filter((r) => r.rig === 'yugo_human' && !r.ok).length;
  assert.equal(bakeFailures, 0, 'Expected 0 bake-rig failures in motion QA report');

  // Verify 25 Strictly Unique Fighter Combo Trees, 47 FK Clips Coverage, Controller Glyphs & Competitive Frame Data
  assert.equal(Object.keys(FIGHTER_COMBO_PROFILES).length, 25, 'Expected 25 fighter combo profiles');
  const seenPrimaryRoutes = new Set();
  const seenQcfIds = new Set();
  for (const f of KUMITE_FIGHTERS) {
    const prof = getFighterComboProfile(f.id);
    assert.equal(prof.fighterId, f.id);
    assert.ok(clipSet.has(prof.idleClip), `Missing idleClip ${prof.idleClip} for ${f.id}`);
    const primarySig = prof.primaryChain.map((s) => s.input).join('>');
    assert.equal(
      seenPrimaryRoutes.has(primarySig),
      false,
      `Duplicate primaryChain route ${primarySig} on ${f.id}`
    );
    seenPrimaryRoutes.add(primarySig);
    assert.equal(seenQcfIds.has(prof.qcfSpecial.id), false, `Duplicate qcfSpecial ${prof.qcfSpecial.id}`);
    seenQcfIds.add(prof.qcfSpecial.id);

    const allMoves = [
      ...Object.values(prof.openers),
      ...prof.primaryChain,
      ...prof.altChain,
      prof.qcfSpecial,
      prof.cmdSpecial,
    ];
    for (const mv of allMoves) {
      assert.ok(clipSet.has(mv.clip), `Move ${mv.id} (${f.id}) references missing clip ${mv.clip}`);
      assert.ok(mv.startup >= 3 && mv.active >= 2 && mv.total > mv.startup + mv.active, `Invalid frame timing on ${mv.id}`);
      assert.ok(['HIGH', 'MID', 'LOW', 'THROW'].includes(mv.hitLevel), `Invalid hitLevel on ${mv.id}`);
      assert.ok(mv.hitbox && mv.hitbox.w > 0 && mv.hitbox.h > 0, `Invalid hitbox geometry on ${mv.id}`);
    }
  }
  assert.equal(seenPrimaryRoutes.size, 25, 'All 25 fighters must have 25 distinct primary combo chains');
  assert.ok(formatChainForDevice(FIGHTER_COMBO_PROFILES.yugo.primaryChain, 'playstation').includes('□'));
  assert.ok(formatChainForDevice(FIGHTER_COMBO_PROFILES.yugo.primaryChain, 'xbox').includes('X'));
  assert.equal(formatChainForDevice([{ input: 'D+K' }, { input: 'B' }], 'switch'), '↓ + B  ▸  A');

  // Test Geometric AABB Hitbox Collision, High-Crush Crouch Ducking, QCF Motion & Frame Data Advantage
  {
    const tm = createMatchState({ mode: 'local2p', p1FighterId: 'yugo', p2FighterId: 'alice' });
    tm.phase = 'fight';
    tm.phaseFrames = 0;
    tm.p1.x = 400;
    tm.p2.x = 446;

    // 1) HIGH jab whiffs cleanly over crouching defender (authentic 3D fighter high-crush!)
    const hpBeforeHigh = tm.p2.hp;
    stepMatch(tm, { punch: true }, { down: true });
    for (let k = 0; k < 14; k += 1) stepMatch(tm, {}, { down: true });
    assert.equal(tm.p2.hp, hpBeforeHigh, 'HIGH jab must whiff over crouching hurtbox');

    // 2) Quarter-Circle Forward (↓ -> ↘ -> → + P) triggers Yugo's unique MID Spiral Fang & hits crouching defender!
    stepMatch(tm, { down: true }, { down: true });
    stepMatch(tm, { down: true, right: true }, { down: true });
    stepMatch(tm, { right: true, punch: true }, { down: true });
    assert.equal(tm.p1.moveName, 'YUGO_SPIRAL_FANG');
    let sawActiveHitbox = false;
    for (let k = 0; k < 12; k += 1) {
      const b1 = computeFighterBoxes(tm.p1);
      const b2 = computeFighterBoxes(tm.p2);
      if (b1.hitbox && b2.hurtboxes.some((hb) => boxesOverlap(b1.hitbox, hb))) {
        sawActiveHitbox = true;
      }
      stepMatch(tm, {}, { down: true });
    }
    assert.equal(sawActiveHitbox, true, 'Expected geometric AABB hitbox overlap during active frames');
    assert.ok(tm.p2.hp < hpBeforeHigh, 'MID QCF special must hit crouching opponent');
    assert.ok(tm.lastAdvantage && tm.lastAdvantage.kind === 'HIT', 'Expected live Frame Data advantage record');
    assert.ok(tm.p1.frameHistory.includes('S') && tm.p1.frameHistory.includes('A'), 'Expected 60fps Frame Meter S/A cells');
  }

  // 50 Sculta Signature Accessory GLBs with top-level BR_* bone nodes
  const accManifest = JSON.parse(fs.readFileSync(path.resolve('public', 'models', 'accessories', 'manifest.json'), 'utf8'));
  assert.equal((accManifest.items || []).length, 50, 'Expected 50 fighter accessory sets');
  for (const f of KUMITE_FIGHTERS) {
    for (const form of ['human', 'beast']) {
      const accPath = path.resolve('public', 'models', 'accessories', `${f.id}_${form}.glb`);
      assert.ok(fs.existsSync(accPath), `Missing accessory GLB ${accPath}`);
      const abuf = fs.readFileSync(accPath);
      assert.equal(abuf.toString('ascii', 0, 4), 'glTF');
      const ajson = JSON.parse(abuf.toString('utf8', 20, 20 + abuf.readUInt32LE(12)));
      const rootIndices = ajson.scenes?.[0]?.nodes || [];
      assert.ok(rootIndices.length >= 1, `Expected >=1 root bone node in ${accPath}`);
      for (const idx of rootIndices) {
        const nm = ajson.nodes?.[idx]?.name || '';
        assert.ok(nm.startsWith('BR_'), `Expected top-level BR_* node in ${accPath}, got ${nm}`);
      }
    }
  }

  // Living Beast Form 3D Shader, Realistic DCC Anatomy Grafting, 60fps Secondary Biomechanics & 3D Beastorize Pillar checks
  const celSrc = fs.readFileSync(path.resolve('src', 'lib', 'animeCelShader.ts'), 'utf8');
  const builderSrc = fs.readFileSync(path.resolve('src', 'lib', 'kumite3dBuilder.ts'), 'utf8');
  const arenaSrc = fs.readFileSync(path.resolve('src', 'lib', 'kumite3dArena.ts'), 'utf8');
  const modalSrc = fs.readFileSync(path.resolve('src', 'components', 'Model3DManagerModal.tsx'), 'utf8');

  assert.ok(celSrc.includes('isFurOrHide') && celSrc.includes('velvetSheen') && celSrc.includes('preserveBeastGlow'), 'Expected anisotropic Beast fur cel shader & preserved tapetum eye glow');
  assert.ok(
    builderSrc.includes('graftZoanthropeBeastAnatomyOnRealisticDcc') &&
      builderSrc.includes('makeBeastFurBumpTexture') &&
      builderSrc.includes('attachBeastLivingVfx') &&
      builderSrc.includes('applyBeastLivingKinematics'),
    'Expected Realistic DCC Beast anatomy grafting, fur bump map, living breath/eye/claw VFX & 60fps Beast biomechanics'
  );
  assert.ok(arenaSrc.includes('spawnBeastorizeBurst'), 'Expected 3D Beastorize bio-energy pillar & rising spirit embers');
  assert.ok(modalSrc.includes('btn-pose-${pKey}') && modalSrc.includes("['roar', 'Gầm Thú']"), 'Expected 360° Turntable Gầm Thú (Roar) preview pose button');
}
console.log('✓ 3D Profiles, 50 Realistic GLBs, Sculta Arena & Accessories, Living Beast 3D Anatomy & Biomechanics, 47-Clip FK Motion Library, 25 Unique Combo Trees, Hitboxes & Frame Data passed.');
