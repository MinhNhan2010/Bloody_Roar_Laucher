import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { getGameById, sanitizeNetplayMods } from '../shared/bloodyRoarCatalog.js';

const EMULATOR_CANDIDATES = {
  duckstation: [
    'duckstation-qt-x64-ReleaseLTCG.exe',
    'duckstation-qt.exe',
    'duckstation-qt',
    'duckstation-nogui',
    'duckstation',
  ],
  pcsx2: ['pcsx2-qt.exe', 'pcsx2-qt', 'PCSX2.exe', 'pcsx2'],
  dolphin: ['Dolphin.exe', 'dolphin-emu', 'dolphin-emu-nogui'],
  xemu: ['xemu.exe', 'xemu'],
};

function collectSubdirs(rootDir, maxDepth = 3) {
  const dirs = [];
  if (!rootDir || !fs.existsSync(rootDir)) return dirs;
  const walk = (dir, depth) => {
    dirs.push(dir);
    if (depth >= maxDepth) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
        walk(path.join(dir, entry.name), depth + 1);
      }
    }
  };
  walk(rootDir, 0);
  return dirs;
}

function getWindowsStandardInstallDirs() {
  if (process.platform !== 'win32') return [];
  const bases = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs') : '',
    process.env.LOCALAPPDATA || '',
    process.env.ProgramFiles || '',
    process.env['ProgramFiles(x86)'] || '',
  ].filter(Boolean);

  const appNames = ['DuckStation', 'PCSX2', 'Dolphin-x64', 'Dolphin', 'xemu', 'Xemu'];
  const result = [];
  for (const base of bases) {
    for (const app of appNames) {
      const candidate = path.join(base, app);
      if (fs.existsSync(candidate)) result.push(candidate);
    }
  }
  return result;
}

function findExecutableOnPath(candidates, searchDirs = []) {
  for (const dir of searchDirs) {
    for (const bin of candidates) {
      const candidatePath = path.join(dir, bin);
      if (fs.existsSync(candidatePath)) {
        return candidatePath;
      }
    }
  }

  const isWin = process.platform === 'win32';
  for (const bin of candidates) {
    try {
      const cmd = isWin ? `where "${bin}"` : `command -v "${bin}"`;
      const resolved = execSync(cmd, {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim()
        .split(/\r?\n/)[0];
      if (resolved) return resolved;
    } catch {
      // continue searching
    }
  }
  return null;
}

export function resolveRuntimePlan({
  gameId,
  discPath = '',
  discSerial = '',
  discRegion = 'USA',
  platform = '',
  mods = [],
  netplay = null,
  runtimesRoot = './runtimes',
  preferEmulator = false,
  overrideBinary = null,
  launcherMode = 'default',
  videoBackend = 'opengl',
  debugPort = 4370,
}) {
  const game = getGameById(gameId);
  const { allowed: effectiveMods, stripped } = netplay
    ? sanitizeNetplayMods(game.id, mods)
    : { allowed: mods, stripped: [] };

  const searchDirs = [
    ...collectSubdirs(path.resolve(runtimesRoot), 3),
    ...getWindowsStandardInstallDirs(),
  ];

  const br2ExtraBins =
    game.id === 'br2'
      ? [
          'BloodyRoar2Recomp.exe',
          'BloodyRoar2.exe',
          'BloodyRoar2',
          'bloodyroar2-recomp.exe',
          'bloodyroar2-recomp',
          'recomp-ui.exe',
          'recomp-ui',
        ]
      : [];
  const candidateNativeBins = [...new Set([...(game.recompProject.binaryNames || []), ...br2ExtraBins])];
  const nativeBin = overrideBinary || findExecutableOnPath(candidateNativeBins, searchDirs);

  // Pick emulator fallback family (Extreme uses Dolphin for GC or Xemu for Xbox)
  let emuKey = game.recompProject.emulatorFallback;
  if (emuKey === 'dolphin_or_xemu') {
    const isGc =
      String(platform).toLowerCase().includes('gamecube') ||
      String(discSerial).toUpperCase().startsWith('GBR');
    emuKey = isGc ? 'dolphin' : 'xemu';
  }
  const emuCandidates = EMULATOR_CANDIDATES[emuKey] || [];
  const emuBin = findExecutableOnPath(emuCandidates, searchDirs);

  const explicitRecompMode = Boolean(launcherMode && launcherMode !== 'default' && !preferEmulator);
  const useNative = Boolean((nativeBin || explicitRecompMode) && !preferEmulator);
  const selectedEngine = useNative ? 'native-recomp' : 'emulator-fallback';
  const executable = useNative
    ? nativeBin || candidateNativeBins[0]
    : emuBin || emuCandidates[0] || game.recompProject.binaryNames[0];
  const installed = useNative ? Boolean(nativeBin) : Boolean(emuBin);

  const env = {};
  const args = [];
  const generatedConfigs = [];
  const normalizedBackend = videoBackend === 'vulkan' ? 'vulkan' : 'opengl';

  // Config file generation for Recomp / GameCube settings
  if (game.id === 'br2') {
    const widescreen = effectiveMods.includes('br2.enhancement.widescreen');
    const pgxp = effectiveMods.includes('psx.enhancement.pgxp');
    const performance = effectiveMods.includes('br2.enhancement.performance');
    const cdSpeed = effectiveMods.includes('psx.enhancement.cd-speed');
    const fastLoading = effectiveMods.includes('psx.enhancement.fast-loading');
    const turbo = effectiveMods.includes('br2.enhancement.turbo');
    generatedConfigs.push({
      file: 'game_options.toml',
      content: [
        '# Auto-generated by Bloody Roar Desktop Companion',
        `widescreen = ${widescreen}`,
        `pgxp = ${pgxp}`,
        `performance = ${performance}`,
        `cd_speed = ${cdSpeed}`,
        `fast_loading = ${fastLoading}`,
        `turbo_hz = ${turbo ? 75 : 60}`,
        `unlock_all = ${effectiveMods.includes('br2.enhancement.unlock-all')}`,
        `video_backend = "${normalizedBackend}"`,
        `launcher_mode = "${launcherMode}"`,
        netplay ? `netplay_relay = "127.0.0.1:${netplay.localUdpPort || 7777}"` : '# offline mode',
      ].join('\n'),
    });
  } else if (game.id === 'br4') {
    env.PS2X_PAD_ANALOG = effectiveMods.includes('analog_stick_mod') ? '1' : '0';
    env.PS2X_BR4_STICK = effectiveMods.includes('analog_stick_mod') ? '1' : '0';
    env.PS2X_BR4_WIDESCREEN = effectiveMods.includes('widescreen_16_9') ? '1' : '0';
    env.PS2X_BR4_60HZ = effectiveMods.includes('pal_60hz_vblank') ? '1' : '0';
    if (netplay) {
      env.PS2X_ONLINE_RELAY = `127.0.0.1:${netplay.localUdpPort || 7777}`;
      env.PS2X_ONLINE_TOKEN = netplay.matchToken || '';
    }
  } else if (game.id === 'brextreme') {
    const isGc = emuKey === 'dolphin';
    if (isGc) {
      generatedConfigs.push({
        file: `${discSerial || 'GBRJ18'}.ini`,
        content: [
          '[Core]',
          'StaticRecompIdlePC = 2148521264',
          '[Gecko_Enabled]',
          effectiveMods.includes('wall_durability_2x') ? '$Wall Durability 2x' : '# standard wall HP',
          '[Gecko]',
          '$Wall Durability 2x',
          '04047d90 38A00200',
        ].join('\n'),
      });
    } else {
      const lang = String(discRegion).toUpperCase() === 'EUR' ? 'english' : 'default';
      generatedConfigs.push({
        file: 'settings.toml',
        content: [
          `language = "${lang}"`,
          `widescreen = ${effectiveMods.includes('widescreen_16_9')}`,
          `render_scale = ${effectiveMods.includes('render_scale_4x') ? 4 : 1}`,
          `hermite_agc = ${effectiveMods.includes('hermite_agc_audio')}`,
        ].join('\n'),
      });
    }
  }

  // Separate CLI flags cleanly between Native Recomp ports and Emulator Fallbacks
  if (useNative) {
    if (game.id === 'br2') {
      env.RECOMP_VIDEO_BACKEND = normalizedBackend;
      if (launcherMode === 'direct') {
        args.push('--no-launcher');
        if (discPath) args.push('--disc', discPath);
        if (netplay) args.push('--netplay-peer', `127.0.0.1:${netplay.localUdpPort || 7777}`);
      } else if (launcherMode === 'recomp-ui') {
        args.push('--launcher');
        if (discPath) args.push('--disc', discPath);
      } else if (launcherMode === 'verify-disc') {
        if (discPath) args.push('--verify-disc', discPath);
        else args.push('--launcher');
      } else if (launcherMode === 'recomp-debug') {
        args.push('--headless', '--no-launcher', '--debug-port', String(Number(debugPort) || 4370));
        if (discPath) args.push('--disc', discPath);
      } else {
        if (discPath) args.push('--disc', discPath);
        if (netplay) args.push('--netplay-peer', `127.0.0.1:${netplay.localUdpPort || 7777}`);
      }
    } else if (game.id === 'br4') {
      if (discPath) args.push('--iso', discPath);
    } else if (game.id === 'brextreme') {
      if (emuKey === 'dolphin') {
        if (discPath) args.push('-e', discPath);
      } else {
        if (discPath) args.push('--iso', discPath);
      }
    } else {
      if (discPath) args.push(discPath);
    }
  } else {
    if (emuKey === 'duckstation' || emuKey === 'pcsx2') {
      if (discPath) args.push('-fullscreen', '--', discPath);
    } else if (emuKey === 'dolphin') {
      if (discPath) args.push('-b', '-e', discPath);
    } else if (emuKey === 'xemu') {
      if (discPath) args.push('-dvd_path', discPath);
    }
  }

  return {
    gameId: game.id,
    gameTitle: game.title,
    selectedEngine,
    recompName: game.recompProject.name,
    fallbackEmulator: emuKey,
    executable,
    installed,
    launcherMode,
    videoBackend: normalizedBackend,
    debugPort: Number(debugPort) || 4370,
    args,
    commandPreview: [executable, ...args].filter(Boolean).join(' '),
    env,
    effectiveMods,
    strippedMods: stripped,
    generatedConfigs,
    netplayRelayEndpoint: netplay ? `127.0.0.1:${netplay.localUdpPort || 7777}` : null,
  };
}

const GYM_BINARY_CANDIDATES = [
  'bloodyroar2-gym.exe',
  'bloodyroar2-gym',
  'br2-gym.exe',
  'br2-gym',
];

export function detectGymRuntime(runtimesRoot = './runtimes') {
  const searchDirs = [
    ...collectSubdirs(path.resolve(runtimesRoot), 3),
    ...getWindowsStandardInstallDirs(),
  ];
  const exe = findExecutableOnPath(GYM_BINARY_CANDIDATES, searchDirs);
  return {
    installed: Boolean(exe),
    executable: exe,
    binaryCandidates: GYM_BINARY_CANDIDATES,
  };
}

export function detectAllRuntimes(runtimesRoot = './runtimes') {
  return ['br1', 'br2', 'br3', 'brextreme', 'br4'].map((gameId) => {
    const nativePlan = resolveRuntimePlan({ gameId, runtimesRoot, preferEmulator: false });
    const fallbackPlan = resolveRuntimePlan({ gameId, runtimesRoot, preferEmulator: true });
    return {
      gameId,
      gameTitle: nativePlan.gameTitle,
      nativeRecomp: {
        name: nativePlan.recompName,
        installed: nativePlan.selectedEngine === 'native-recomp' && nativePlan.installed,
        executable: nativePlan.executable,
      },
      emulatorFallback: {
        name: fallbackPlan.fallbackEmulator,
        installed: fallbackPlan.installed,
        executable: fallbackPlan.executable,
      },
    };
  });
}

if (
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('runtimes') &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const isDryRun = process.argv.includes('--dry-run');
  const gameArgIdx = process.argv.indexOf('--game');
  const gameId = gameArgIdx !== -1 ? process.argv[gameArgIdx + 1] : 'br2';
  const isNetplay = process.argv.includes('--netplay');
  if (isDryRun) {
    const plan = resolveRuntimePlan({
      gameId,
      discPath: './games/disc.bin',
      mods: getGameById(gameId).mods.map((m) => m.id),
      netplay: isNetplay ? { localUdpPort: 7777, matchToken: 'dry-run-token' } : null,
    });
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(JSON.stringify(detectAllRuntimes(), null, 2));
  }
}
