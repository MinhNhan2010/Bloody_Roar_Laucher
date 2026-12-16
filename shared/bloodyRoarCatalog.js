/**
 * Authoritative 5-part Bloody Roar catalog, regional serials, Xbox SHA-1 signatures,
 * fighter roster, mod definitions, and Dual Runtime launch profiles.
 * Zero copyrighted game binaries or assets are included (BYOD compliant).
 */

export const ZOANTHROPE_FIGHTERS = [
  { id: 'yugo', name: 'Yugo Ogami', beast: 'Wolf', debut: 'br1', style: 'Kickboxing' },
  { id: 'alice', name: 'Alice Tsukagami', beast: 'Rabbit', debut: 'br1', style: 'Acrobatic Kick' },
  { id: 'long', name: 'Long (Shin)', beast: 'Tiger', debut: 'br1', style: 'Kenpo / Xinyi Liuhe' },
  { id: 'gado', name: 'Alan Gado', beast: 'Lion', debut: 'br1', style: 'Military Strike' },
  { id: 'bakuryu1', name: 'Bakuryu (Ryuzo Kato)', beast: 'Mole', debut: 'br1', style: 'Kato Ninjutsu' },
  { id: 'fox', name: 'Hans "Fox" Taubemann', beast: 'Fox', debut: 'br1', style: 'Assassin Kick' },
  { id: 'mitsuko', name: 'Mitsuko Nonomura', beast: 'Boar', debut: 'br1', style: 'Power Rush / Sumo' },
  { id: 'greg', name: 'Gregory Jones', beast: 'Gorilla', debut: 'br1', style: 'Heavy Grappling' },
  { id: 'uriko', name: 'Uriko Nonomura', beast: 'Half-Beast / Cat', debut: 'br1', style: 'Animal Kenpo' },
  { id: 'stun', name: 'Steven "Stun" Goldberg', beast: 'Insect', debut: 'br2', style: 'Pro Wrestling' },
  { id: 'shina', name: 'Shina (Marvel)', beast: 'Leopard', debut: 'br2', style: 'CQC & Grappling' },
  { id: 'jenny', name: 'Jenny Burtory', beast: 'Bat', debut: 'br2', style: 'Aerial Kickboxing' },
  { id: 'busuzima', name: 'Hajime Busuzima', beast: 'Chameleon', debut: 'br2', style: 'Trickster Taijutsu' },
  { id: 'bakuryu2', name: 'Bakuryu (Kenji Ogami)', beast: 'Mole', debut: 'br2', style: 'Shinobi Art' },
  { id: 'shenlong', name: 'Shenlong', beast: 'Tiger', debut: 'br2', style: 'Lethal Kenpo' },
  { id: 'kohryu', name: 'Kohryu', beast: 'Iron Mole', debut: 'br3', style: 'Cyber Ninjutsu' },
  { id: 'xion', name: 'Xion', beast: 'Unborn', debut: 'br3', style: 'Blade Martial Arts' },
  { id: 'uranus', name: 'Uranus', beast: 'Chimera', debut: 'br3', style: 'Experimental Boss' },
  { id: 'cronos', name: 'Cronos Orma', beast: 'Penguin / Phoenix', debut: 'brextreme', style: 'Royal Arts' },
  { id: 'ganesha', name: 'Ganesha', beast: 'Elephant', debut: 'brextreme', style: 'Heavy Slam' },
  { id: 'fang', name: 'Fang', beast: 'Wolf', debut: 'brextreme', style: 'Extreme Fang' },
  { id: 'nagi', name: 'Nagi Kirishima', beast: 'Spurious', debut: 'br4', style: 'Dual Blade Rush' },
  { id: 'reiji', name: 'Reiji Takigawa', beast: 'Crow', debut: 'br4', style: 'Yatagarasu Talon' },
  { id: 'mana', name: 'Mana', beast: 'Nine-Tailed Fox', debut: 'br4', style: 'Spirit Seal' },
  { id: 'ryoho', name: 'Ryoho', beast: 'Dragon', debut: 'br4', style: 'Yatagarasu Monk' },
];

export const BLOODY_ROAR_GAMES = [
  {
    id: 'br1',
    order: 1,
    title: 'Bloody Roar',
    subtitle: 'Beastorizer (1997)',
    year: 1997,
    platforms: ['PlayStation 1', 'Arcade Sony ZN-1'],
    cpuArchitecture: 'MIPS R3000A 32-bit (33.86 MHz) + GTE Fixed-Point (Q12.4)',
    archiveFormats: 'ISO9660 + PS-EXE, .TIM CLUT, .VAB/.XA Audio, .STR Video',
    browserPlayable: true,
    browserCore: 'psx',
    defaultSerial: 'SCUS-94199',
    defaultRegion: 'USA',
    recompProject: {
      name: 'PSXRecomp (Bloody-Roar)',
      repo: 'omegakatana92/Bloody-Roar',
      binaryNames: ['psx-runtime', 'psx-runtime.exe', 'BloodyRoar_Recompiled', 'BloodyRoar_Recompiled.exe'],
      emulatorFallback: 'duckstation',
    },
    discs: [
      { serial: 'SCUS-94199', bootFile: 'SCUS_941.99', region: 'USA', platform: 'PS1', label: 'Bloody Roar (USA)' },
      { serial: 'SLES-01014', bootFile: 'SLES_010.14', region: 'EUR', platform: 'PS1', label: 'Bloody Roar (Europe)' },
      { serial: 'SLPS-01171', bootFile: 'SLPS_011.71', region: 'JPN', platform: 'PS1', label: 'Bloody Roar: Hyper Beast Duel (Japan)' },
    ],
    mods: [
      { id: 'psx.enhancement.pgxp', label: 'PGXP Precision (Chống rung đa giác)', defaultOn: true, netplayRestricted: false },
      { id: 'psx.enhancement.cd-speed', label: 'CD Speed 4x (Tải nhanh không lệch nhịp)', defaultOn: true, netplayRestricted: false },
      { id: 'br1.enhancement.widescreen', label: 'Widescreen GTE 16:9', defaultOn: false, netplayRestricted: false },
    ],
    fighters: ['yugo', 'alice', 'long', 'gado', 'bakuryu1', 'fox', 'mitsuko', 'greg', 'uriko'],
    engineNotes:
      'Dùng máy ảo kịch bản .SEQ đời đầu trên ZN-1/PS1. Phép chiếu 3D hoàn toàn qua bộ đồng xử lý GTE điểm tĩnh không có FPU.',
  },
  {
    id: 'br2',
    order: 2,
    title: 'Bloody Roar II',
    subtitle: 'Bringer of the New Age (1999)',
    year: 1999,
    platforms: ['PlayStation 1', 'Arcade Sony ZN-1'],
    cpuArchitecture: 'MIPS R3000A + GTE + Dynamic RAM Overlays',
    archiveFormats: 'ISO9660 + Overlay Modules, .TIM, .XA, .STR',
    browserPlayable: true,
    browserCore: 'psx',
    defaultSerial: 'SCUS-94424',
    defaultRegion: 'USA',
    recompProject: {
      name: 'BloodyRoar2Recomp (Universal + Rollback)',
      repo: 'novapowers0/BloodyRoar2Recomp',
      binaryNames: [
        'BloodyRoar2_Recompiled',
        'BloodyRoar2_Recompiled.exe',
        'BloodyRoar2_Recompiled_USA',
        'BloodyRoar2_Recompiled_USA.exe',
      ],
      emulatorFallback: 'duckstation',
    },
    discs: [
      { serial: 'SCUS-94424', bootFile: 'SCUS_944.24', region: 'USA', platform: 'PS1', label: 'Bloody Roar II (USA)' },
      { serial: 'SLES-01722', bootFile: 'SLES_017.22', region: 'EUR', platform: 'PS1', label: 'Bloody Roar II (Europe)' },
      { serial: 'SLPS-01842', bootFile: 'SLPS_018.42', region: 'JPN', platform: 'PS1', label: 'Bloody Roar 2 (Japan)' },
    ],
    mods: [
      { id: 'br2.enhancement.widescreen', label: 'GTE X-Squash Widescreen 16:9', defaultOn: true, netplayRestricted: false },
      { id: 'psx.enhancement.pgxp', label: 'PGXP Sub-Pixel Precision', defaultOn: true, netplayRestricted: false },
      { id: 'br2.enhancement.performance', label: 'Bỏ qua Intro FMV (Fast Boot)', defaultOn: true, netplayRestricted: false },
      { id: 'br2.enhancement.turbo', label: 'Arcade Turbo Mode (75/120 Hz)', defaultOn: false, netplayRestricted: false },
      { id: 'br2.enhancement.unlock-all', label: 'Mở khóa Gado / Shenlong (Offline)', defaultOn: false, netplayRestricted: true },
    ],
    fighters: ['yugo', 'alice', 'long', 'gado', 'bakuryu2', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong'],
    engineNotes:
      'Universal Binary biên dịch cả 3 vùng US/EU/JP vào namespace riêng. Widescreen nén trục X trong GTE để giữ chuẩn culling và HUD 4:3.',
  },
  {
    id: 'br3',
    order: 3,
    title: 'Bloody Roar 3',
    subtitle: 'Namco System 246 / PS2 (2001)',
    year: 2001,
    platforms: ['PlayStation 2', 'Arcade System 246'],
    cpuArchitecture: 'MIPS R5900 Emotion Engine (128-bit) + VU0/VU1 + GS',
    archiveFormats: 'IMAGE00.TBL/.DAT (.TTM Model, .MOT Anim, .TXG Swizzled, .SEQ, .PSS, SPU2 .ADP)',
    browserPlayable: false,
    browserCore: null,
    defaultSerial: 'SLUS-20212',
    defaultRegion: 'USA',
    recompProject: {
      name: 'Bloody Roar 3 PC Port & ok_br3_converter',
      repo: 'Muttgrine/bloody_roar_3_PC_Port',
      binaryNames: ['BloodyRoar3.exe', 'BloodyRoar3', 'openkumite_beast', 'openkumite_beast.exe'],
      emulatorFallback: 'pcsx2',
    },
    discs: [
      { serial: 'SLUS-20212', bootFile: 'SLUS_202.12', region: 'USA', platform: 'PS2', label: 'Bloody Roar 3 (USA)' },
      { serial: 'SLES-50203', bootFile: 'SLES_502.03', region: 'EUR', platform: 'PS2', label: 'Bloody Roar 3 (Europe)' },
      { serial: 'SLPM-65018', bootFile: 'SLPM_650.18', region: 'JPN', platform: 'PS2', label: 'Bloody Roar 3 (Japan)' },
    ],
    mods: [
      { id: 'widescreen_16_9', label: 'Widescreen 16:9 Native', defaultOn: true, netplayRestricted: false },
      { id: 'true_color_32bit', label: '32-bit True Color (Bỏ dithering PS2)', defaultOn: true, netplayRestricted: false },
      { id: 'upscale_4x', label: 'Render Scale 4x (2560x1792)', defaultOn: true, netplayRestricted: false },
      { id: 'hd_pss_fmv', label: 'Upscale Intro .PSS 1080p', defaultOn: false, netplayRestricted: false },
    ],
    fighters: [
      'yugo', 'alice', 'long', 'gado', 'bakuryu2', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong',
      'kohryu', 'xion', 'uranus',
    ],
    engineNotes:
      'Chuyển sang dấu phẩy động IEEE-754. Hoán đổi model Người/Thú tại frame 14 trong script biến hình 0x1a với lệch ID animation ±200.',
  },
  {
    id: 'brextreme',
    order: 4,
    title: 'Bloody Roar: Primal Fury / Extreme',
    subtitle: 'GameCube & Original Xbox (2002–2003)',
    year: 2002,
    platforms: ['Nintendo GameCube', 'Original Xbox'],
    cpuArchitecture: 'PowerPC Gekko 485 MHz (GC) & x86 Pentium III 733 MHz (Xbox)',
    archiveFormats: '.FPK (Eighting fpack compression), .SEQ, .TXG, .THP / Xbox ADPCM',
    browserPlayable: false,
    browserCore: null,
    defaultSerial: 'XBOX-BRE-USA',
    defaultRegion: 'USA',
    recompProject: {
      name: 'BloodyRoarExtremeRecomp (Xbox) & ModernGekko RingOut (GC)',
      repo: 'bromurok/BloodyRoarExtremeRecomp',
      binaryNames: [
        'BloodyRoarExtreme.exe',
        'BloodyRoarExtreme_EUR.exe',
        'BloodyRoarExtreme_JPN.exe',
        'BloodyRoarExtreme',
        'moderngekko-run',
        'moderngekko-run.exe',
      ],
      emulatorFallback: 'dolphin_or_xemu',
    },
    discs: [
      {
        serial: 'XBOX-BRE-USA',
        bootFile: 'default.xbe',
        sha1: 'e58541178170e32ba71babce2c9ccf905bdb4db4',
        region: 'USA',
        platform: 'Xbox',
        label: 'Bloody Roar Extreme (Xbox USA)',
      },
      {
        serial: 'XBOX-BRE-EUR',
        bootFile: 'default.xbe',
        sha1: '60380ebc7bc976aefd7e75d72609a02fae74a507',
        region: 'EUR',
        platform: 'Xbox',
        label: 'Bloody Roar Extreme (Xbox PAL)',
      },
      {
        serial: 'XBOX-BRE-JPN',
        bootFile: 'default.xbe',
        sha1: '85d897dc5ae88f8914eda42d31be81b6386045fa',
        region: 'JPN',
        platform: 'Xbox',
        label: 'Bloody Roar Extreme (Xbox Japan)',
      },
      { serial: 'GBRE08', bootFile: 'main.dol', region: 'USA', platform: 'GameCube', label: 'Bloody Roar: Primal Fury (GC USA)' },
      { serial: 'GBRP7D', bootFile: 'main.dol', region: 'EUR', platform: 'GameCube', label: 'Bloody Roar: Primal Fury (GC PAL)' },
      { serial: 'GBRJ18', bootFile: 'main.dol', region: 'JPN', platform: 'GameCube', label: 'Bloody Roar Extreme (GC Japan)' },
    ],
    mods: [
      { id: 'widescreen_16_9', label: 'Vulkan Widescreen 16:9', defaultOn: true, netplayRestricted: false },
      { id: 'render_scale_4x', label: 'Internal Scale 4x (Hỗ trợ tối đa 8x)', defaultOn: true, netplayRestricted: false },
      { id: 'hermite_agc_audio', label: 'Hermite Cubic Audio + AGC Peak Limiter', defaultOn: true, netplayRestricted: false },
      { id: 'wall_durability_2x', label: 'Độ bền tường x2 (Gecko 0x0200 @ 0x80047d90)', defaultOn: false, netplayRestricted: false },
      { id: 'unlock_all', label: 'Mở khóa Cronos / Ganesha / Fang (Offline)', defaultOn: false, netplayRestricted: true },
    ],
    fighters: [
      'yugo', 'alice', 'long', 'gado', 'bakuryu2', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong',
      'kohryu', 'xion', 'uranus', 'cronos', 'ganesha', 'fang',
    ],
    engineNotes:
      'GC dịch tĩnh 535.368 lệnh PowerPC (ghim IdlePC 0x800FD530). Xbox chạy trên XboxXBE-Recomp với Vulkan + SDL3 đa nền tảng.',
  },
  {
    id: 'br4',
    order: 5,
    title: 'Bloody Roar 4',
    subtitle: 'PS2 Final Chapter (2003)',
    year: 2003,
    platforms: ['PlayStation 2'],
    cpuArchitecture: 'MIPS R5900 (Entry 0x00100008) + PCSX2 GS Host',
    archiveFormats: 'ELF R5900 + Eighting .FPK/.SEQ + .PSS Streamed BGM',
    browserPlayable: false,
    browserCore: null,
    defaultSerial: 'SLES-51877',
    defaultRegion: 'EUR',
    recompProject: {
      name: 'bloody-roar4-recomp (PS2Recomp + recomp-online)',
      repo: 'recomp-code/bloody-roar4-recomp',
      binaryNames: ['BloodyRoar4.exe', 'bloody-roar4-recomp.exe', 'bloody-roar4-recomp', 'br4_recomp'],
      emulatorFallback: 'pcsx2',
    },
    discs: [
      { serial: 'SLES-51877', bootFile: 'SLES_518.77', region: 'EUR', platform: 'PS2', label: 'Bloody Roar 4 [Analog Stick Mod] (PAL)' },
      { serial: 'SLUS-20850', bootFile: 'SLUS_208.50', region: 'USA', platform: 'PS2', label: 'Bloody Roar 4 (USA)' },
      { serial: 'SLPM-65425', bootFile: 'SLPM_654.25', region: 'JPN', platform: 'PS2', label: 'Bloody Roar 4 (Japan)' },
    ],
    mods: [
      { id: 'analog_stick_mod', label: 'Analog Stick Mod (HLE scePadRead 0x002DA7D0)', defaultOn: true, netplayRestricted: false },
      { id: 'pal_60hz_vblank', label: 'Mở khóa 60 FPS VBlank trên bản PAL', defaultOn: true, netplayRestricted: false },
      { id: 'widescreen_16_9', label: '16:9 Projection (0x3FA3A283 @ 0x0060EC20)', defaultOn: true, netplayRestricted: false },
      { id: 'dlss_upscale', label: '6x Supersampling / DLSS Preset', defaultOn: false, netplayRestricted: false },
    ],
    fighters: [
      'yugo', 'alice', 'long', 'gado', 'bakuryu2', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong',
      'kohryu', 'xion', 'uranus', 'nagi', 'reiji', 'mana', 'ryoho',
    ],
    engineNotes:
      'Can thiệp HLE scePadRead, mở khóa 60Hz VBlank qua sceGsSyncV (0x002C9120) và bỏ qua idle queue 0x0029E6C0 để giữ ổn định 60 FPS online.',
  },
];

export const REGIONS = ['VN / SEA', 'JP / Asia', 'NA / West', 'EU'];

export function getGameById(gameId) {
  return BLOODY_ROAR_GAMES.find((g) => g.id === gameId) || BLOODY_ROAR_GAMES[1];
}

export function lookupDiscBySerial(rawSerial) {
  if (!rawSerial) return null;
  const normalized = String(rawSerial)
    .trim()
    .toUpperCase()
    .replace(/_/g, '-')
    .replace(/\./g, '');
  for (const game of BLOODY_ROAR_GAMES) {
    for (const disc of game.discs) {
      const discNorm = disc.serial.toUpperCase().replace(/_/g, '-').replace(/\./g, '');
      if (discNorm === normalized) {
        return { game, disc };
      }
    }
  }
  return null;
}

export function lookupXboxBySha1(sha1Hex) {
  if (!sha1Hex) return null;
  const clean = String(sha1Hex).trim().toLowerCase();
  const extreme = getGameById('brextreme');
  const match = extreme.discs.find((d) => d.sha1 && d.sha1.toLowerCase() === clean);
  if (match) return { game: extreme, disc: match };
  return null;
}

export function sanitizeNetplayMods(gameId, selectedModIds = []) {
  const game = getGameById(gameId);
  const restricted = new Set(game.mods.filter((m) => m.netplayRestricted).map((m) => m.id));
  const validIds = new Set(game.mods.map((m) => m.id));
  const allowed = [];
  const stripped = [];
  for (const id of selectedModIds) {
    if (!validIds.has(id)) continue;
    if (restricted.has(id)) stripped.push(id);
    else allowed.push(id);
  }
  return { allowed, stripped };
}
