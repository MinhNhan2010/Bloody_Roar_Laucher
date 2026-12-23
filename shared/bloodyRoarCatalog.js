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
      name: 'OpenKumiteBeast / PSXRecomp & ok_br1_converter',
      repo: 'openkumite/ok_br1_converter',
      binaryNames: ['okbeast.exe', 'okbeast', 'psx-runtime', 'psx-runtime.exe', 'BloodyRoar_Recompiled', 'BloodyRoar_Recompiled.exe'],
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
      {
        serial: 'SCUS-94424',
        bootFile: 'SCUS_944.24',
        region: 'USA',
        platform: 'PS1',
        label: 'Bloody Roar II (USA)',
        sha1: '75a13364ae026fe555e9c666c7c3434e5b403cc8',
        status: 'verified',
      },
      {
        serial: 'SLES-01722',
        bootFile: 'SLES_017.22',
        region: 'EUR',
        platform: 'PS1',
        label: 'Bloody Roar II (Europe)',
        sha1: 'c6021ee7817cdd3dba3e2cf8238054a7943aa5be',
        status: 'verified',
      },
      {
        serial: 'SLPS-01842',
        bootFile: 'SLPS_018.42',
        region: 'JPN',
        platform: 'PS1',
        label: 'Bloody Roar 2 (Japan)',
        sha1: '2274696c309bdf9b4770d853489d4ecfdbaa59d0',
        status: 'experimental',
      },
      {
        serial: 'ZN1-BLDYROR2',
        bootFile: 'bldyror2.zip',
        region: 'ARCADE',
        platform: 'Sony ZN-1 (PS1 Hardware)',
        label: 'Bloody Roar 2 Arcade / Namco ZN-1 (bldyror2.zip)',
        status: 'gym-native',
      },
    ],
    mods: [
      { id: 'br2.enhancement.widescreen', label: 'GTE X-Squash Widescreen 16:9', defaultOn: true, netplayRestricted: false },
      { id: 'psx.enhancement.pgxp', label: 'PGXP Sub-Pixel Precision', defaultOn: true, netplayRestricted: false },
      { id: 'br2.enhancement.performance', label: 'Bỏ qua Intro FMV (Fast Boot / Performance)', defaultOn: true, netplayRestricted: false },
      { id: 'psx.enhancement.cd-speed', label: 'CD-ROM Speed Boost (v0.7.1)', defaultOn: true, netplayRestricted: false },
      { id: 'psx.enhancement.fast-loading', label: 'Fast Disc Seek / Loading Boost', defaultOn: true, netplayRestricted: false },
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
      name: 'OpenKumiteBeast v0.2.0 (Rust + wgpu) & ok_br3_converter',
      repo: 'openkumite/open_kumite_beast',
      binaryNames: ['okbeast.exe', 'okbeast', 'BloodyRoar3.exe', 'BloodyRoar3', 'openkumite_beast', 'openkumite_beast.exe'],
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

/**
 * @typedef {Object} Br2Preset
 * @property {string} id
 * @property {string} name
 * @property {string} badge
 * @property {string} description
 * @property {'opengl' | 'vulkan'} videoBackend
 * @property {boolean} netplaySafe
 * @property {string[]} mods
 */

/** @type {Br2Preset[]} */
export const BR2_EXPERIENCE_PRESETS = [
  {
    id: 'authentic',
    name: 'Authentic 1999 (PS1 / Arcade)',
    badge: 'Nguyên bản',
    description: 'Giữ tỷ lệ 4:3 cổ điển và độ chính xác khung hình gốc, chỉ bật Fast Boot bỏ qua intro FMV.',
    videoBackend: 'opengl',
    netplaySafe: true,
    mods: ['br2.enhancement.performance'],
  },
  {
    id: 'enhanced-hd',
    name: 'Enhanced HD 16:9 + PGXP',
    badge: 'Khuyên dùng',
    description: 'GTE X-Squash Widescreen 16:9, PGXP khử rung đa giác PS1 và tăng tốc đọc đĩa CD-ROM v0.7.1.',
    videoBackend: 'opengl',
    netplaySafe: true,
    mods: [
      'br2.enhancement.widescreen',
      'psx.enhancement.pgxp',
      'br2.enhancement.performance',
      'psx.enhancement.cd-speed',
      'psx.enhancement.fast-loading',
    ],
  },
  {
    id: 'tournament-netplay',
    name: 'Tournament Lock-Step Netplay',
    badge: 'Đấu giải',
    description: 'Đồng bộ khóa khung hình trực tuyến với Vulkan/OpenGL, tự động loại bỏ unlock-all để tránh lệch sync.',
    videoBackend: 'vulkan',
    netplaySafe: true,
    mods: [
      'br2.enhancement.widescreen',
      'psx.enhancement.pgxp',
      'br2.enhancement.performance',
      'psx.enhancement.cd-speed',
      'psx.enhancement.fast-loading',
    ],
  },
  {
    id: 'turbo-unlock',
    name: 'Turbo 120Hz + Full Roster (Offline)',
    badge: 'Offline Lab',
    description: 'Bật toàn bộ 7 mod v0.7.1 gồm Turbo Mode 75/120Hz và mở khóa sẵn Shenlong & Gado để tập luyện.',
    videoBackend: 'vulkan',
    netplaySafe: false,
    mods: [
      'br2.enhancement.widescreen',
      'psx.enhancement.pgxp',
      'br2.enhancement.performance',
      'psx.enhancement.cd-speed',
      'psx.enhancement.fast-loading',
      'br2.enhancement.turbo',
      'br2.enhancement.unlock-all',
    ],
  },
];

/**
 * @typedef {Object} OfficialReleaseAsset
 * @property {string} fileName
 * @property {string} url
 * @property {number} bytes
 * @property {string} sha256
 * @property {string} installSubdir
 * @property {'zip' | 'tar.gz' | 'rar'} archiveType
 */

/**
 * @typedef {Object} OfficialReleaseGroup
 * @property {string} repo
 * @property {string} tag
 * @property {string} releaseUrl
 * @property {string} publishedAt
 * @property {OfficialReleaseAsset} windows
 * @property {OfficialReleaseAsset} linux
 * @property {OfficialReleaseAsset} [macos]
 */

/** @type {{ br2Recomp: OfficialReleaseGroup; br2Gym: OfficialReleaseGroup; okBeast: OfficialReleaseGroup; okBeastWeb: OfficialReleaseGroup; brExtremeRecomp: OfficialReleaseGroup }} */
export const OFFICIAL_RUNTIME_RELEASES = {
  br2Recomp: {
    repo: 'novapowers0/BloodyRoar2Recomp',
    tag: 'v0.7.1',
    releaseUrl: 'https://github.com/novapowers0/BloodyRoar2Recomp/releases/tag/v0.7.1',
    publishedAt: '2026-09-26T09:39:14Z',
    windows: {
      fileName: 'BloodyRoar2-v0.7.1.zip',
      url: 'https://github.com/novapowers0/BloodyRoar2Recomp/releases/download/v0.7.1/BloodyRoar2-v0.7.1.zip',
      bytes: 20650840,
      sha256: '745c2ae512a37b6a02087b418710ba92833c900393b133293fde54269aefd779',
      installSubdir: 'br2-recomp',
      archiveType: 'zip',
    },
    linux: {
      fileName: 'BloodyRoar2-linux-x64-0.7.1.zip',
      url: 'https://github.com/novapowers0/BloodyRoar2Recomp/releases/download/v0.7.1/BloodyRoar2-linux-x64-0.7.1.zip',
      bytes: 19640058,
      sha256: '19892a26be947eef2fc21a7ed47bd8e7c239f26f5aa5968da84c66595a72f551',
      installSubdir: 'br2-recomp',
      archiveType: 'zip',
    },
  },
  br2Gym: {
    repo: 'NomaDamas/BloodyRoar2-gym',
    tag: 'v0.1.3',
    releaseUrl: 'https://github.com/NomaDamas/BloodyRoar2-gym/releases/tag/v0.1.3',
    publishedAt: '2026-11-21T15:36:49Z',
    windows: {
      fileName: 'bloodyroar2-gym-windows-x86_64.zip',
      url: 'https://github.com/NomaDamas/BloodyRoar2-gym/releases/download/v0.1.3/bloodyroar2-gym-windows-x86_64.zip',
      bytes: 3355716,
      sha256: '6e8c2c81eba69350417425351efc010d3c39fffad0b5e617fb8ebfab2f130286',
      installSubdir: 'br2-gym',
      archiveType: 'zip',
    },
    linux: {
      fileName: 'bloodyroar2-gym-linux-x86_64.tar.gz',
      url: 'https://github.com/NomaDamas/BloodyRoar2-gym/releases/download/v0.1.3/bloodyroar2-gym-linux-x86_64.tar.gz',
      bytes: 4370058,
      sha256: 'b38d62c6214338d1002511e34e579e6b5953311b44d30d361b4fa6ef3780ab2c',
      installSubdir: 'br2-gym',
      archiveType: 'tar.gz',
    },
    macos: {
      fileName: 'bloodyroar2-gym-macos-aarch64.tar.gz',
      url: 'https://github.com/NomaDamas/BloodyRoar2-gym/releases/download/v0.1.3/bloodyroar2-gym-macos-aarch64.tar.gz',
      bytes: 2838191,
      sha256: 'cf9a940a3860925c38fd02eff5e2952ce8378ead3b47221fd00c0dcc517bb9d5',
      installSubdir: 'br2-gym',
      archiveType: 'tar.gz',
    },
  },
  okBeast: {
    repo: 'openkumite/open_kumite_beast',
    tag: 'v0.2.0',
    releaseUrl: 'https://github.com/openkumite/open_kumite_beast/releases/tag/v0.2.0',
    publishedAt: '2026-12-13T21:26:52Z',
    windows: {
      fileName: 'okbeast-0.2.0-windows-x86_64.zip',
      url: 'https://github.com/openkumite/open_kumite_beast/releases/download/v0.2.0/okbeast-0.2.0-windows-x86_64.zip',
      bytes: 12821309,
      sha256: 'c706007e3391febb3fa16497245c64adc831766ab67c412d4c74577f32bae894',
      installSubdir: 'okbeast',
      archiveType: 'zip',
    },
    linux: {
      fileName: 'okbeast-0.2.0-linux-x86_64.tar.gz',
      url: 'https://github.com/openkumite/open_kumite_beast/releases/download/v0.2.0/okbeast-0.2.0-linux-x86_64.tar.gz',
      bytes: 15030384,
      sha256: '28e838689a28790afad961692d69183d19c47bbf48bf8b4ff7c0b54f17b4eb9e',
      installSubdir: 'okbeast',
      archiveType: 'tar.gz',
    },
    macos: {
      fileName: 'okbeast-0.2.0-macos-arm64.zip',
      url: 'https://github.com/openkumite/open_kumite_beast/releases/download/v0.2.0/okbeast-0.2.0-macos-arm64.zip',
      bytes: 12158066,
      sha256: 'd5ce8d1c7a6d0f3c652b508b278fb159d4b78881a36d25025c7cd7fcf3bf1426',
      installSubdir: 'okbeast',
      archiveType: 'zip',
    },
  },
  okBeastWeb: {
    repo: 'openkumite/open_kumite_beast',
    tag: 'v0.2.0',
    releaseUrl: 'https://github.com/openkumite/open_kumite_beast/releases/tag/v0.2.0',
    publishedAt: '2026-12-13T21:26:52Z',
    windows: {
      fileName: 'okbeast-0.2.0-web.zip',
      url: 'https://github.com/openkumite/open_kumite_beast/releases/download/v0.2.0/okbeast-0.2.0-web.zip',
      bytes: 3155629,
      sha256: 'bfb7612ff331a77a5486c3a4e2d0c31aed55131fa81003705b93b00028d9a70c',
      installSubdir: 'okbeast-web',
      archiveType: 'zip',
    },
    linux: {
      fileName: 'okbeast-0.2.0-web.zip',
      url: 'https://github.com/openkumite/open_kumite_beast/releases/download/v0.2.0/okbeast-0.2.0-web.zip',
      bytes: 3155629,
      sha256: 'bfb7612ff331a77a5486c3a4e2d0c31aed55131fa81003705b93b00028d9a70c',
      installSubdir: 'okbeast-web',
      archiveType: 'zip',
    },
    macos: {
      fileName: 'okbeast-0.2.0-web.zip',
      url: 'https://github.com/openkumite/open_kumite_beast/releases/download/v0.2.0/okbeast-0.2.0-web.zip',
      bytes: 3155629,
      sha256: 'bfb7612ff331a77a5486c3a4e2d0c31aed55131fa81003705b93b00028d9a70c',
      installSubdir: 'okbeast-web',
      archiveType: 'zip',
    },
  },
  brExtremeRecomp: {
    repo: 'bromurok/BloodyRoarExtremeRecomp',
    tag: 'v.1.0.5',
    releaseUrl: 'https://github.com/bromurok/BloodyRoarExtremeRecomp/releases/tag/v.1.0.5',
    publishedAt: '2026-11-07T02:29:03Z',
    windows: {
      fileName: 'bloodyextreme.rar',
      url: 'https://github.com/bromurok/BloodyRoarExtremeRecomp/releases/download/v.1.0.5/bloodyextreme.rar',
      bytes: 18292611,
      sha256: 'f7e41ba9c5d110d08a8ea91d9c81abc19a1934141a25df282e99d4d34cfe7cfc',
      installSubdir: 'brextreme-recomp',
      archiveType: 'rar',
    },
    linux: {
      fileName: 'bloodyextreme.rar',
      url: 'https://github.com/bromurok/BloodyRoarExtremeRecomp/releases/download/v.1.0.5/bloodyextreme.rar',
      bytes: 18292611,
      sha256: 'f7e41ba9c5d110d08a8ea91d9c81abc19a1934141a25df282e99d4d34cfe7cfc',
      installSubdir: 'brextreme-recomp',
      archiveType: 'rar',
    },
  },
};

export const OPEN_SOURCE_MODEL_CONVERTERS = [
  {
    id: 'ok_br1_converter',
    gameId: 'br1',
    title: 'ok_br1_converter (Bloody Roar 1 PS1 → Skinned glTF)',
    repo: 'https://github.com/openkumite/ok_br1_converter',
    discs: ['SCUS-94199'],
    outputs: 'Model nhân vật .glTF có sẵn xương skinning, đủ mọi trang phục & animation + sàn đấu 3D + âm thanh FLAC/WAV.',
    cliExample: 'okconv-br1 convert "games/Bloody Roar (USA)" -o models/okb1_export',
  },
  {
    id: 'ok_br2_converter',
    gameId: 'br2',
    title: 'ok_br2_converter (Bloody Roar II PS1 → Skinned glTF + *.ANI/*.ACT)',
    repo: 'https://github.com/openkumite/ok_br2_converter',
    discs: ['SCUS-94424'],
    outputs: 'Model đấu sĩ & sàn đấu .glTF kèm toàn bộ clip chuyển động, bảng frame data tĩnh và Three.js Viewer.',
    cliExample: 'okconv-br2 convert "games/Bloody Roar II (USA).cue" models/okb2_export --viewer',
  },
  {
    id: 'ok_br3_converter',
    gameId: 'br3',
    title: 'ok_br3_converter (Bloody Roar 3 PS2 → glTF & OpenKumiteBeast Pack)',
    repo: 'https://github.com/openkumite/ok_br3_converter',
    discs: ['SLUS-20212', 'SLES-50203'],
    outputs: 'Giải mã IMAGE00.TBL/.DAT (.TTM/.MOT/.TXG) của đĩa PS2 trong ~25 giây sang gallery HTML5/glTF & gói chạy okbeast --game br3.',
    cliExample: 'okconv-br3 all "games/Bloody Roar 3 (USA).bin"',
  },
  {
    id: 'bloodyroar_native_gc',
    gameId: 'brextreme',
    title: 'TreyesD/bloodyroar-native (Primal Fury GameCube DolRecomp)',
    repo: 'https://github.com/TreyesD/bloodyroar-native',
    discs: ['GBRJ18'],
    outputs: 'Dịch tĩnh 535.368 lệnh PowerPC Gekko sang mã C chạy native trên RingOut/ModernGekko (không chứa sẵn asset bản quyền).',
    cliExample: 'moderngekko-run -e "games/Bloody Roar Extreme (Japan).iso"',
  },
];

/** @type {readonly string[]} */
export const GYM_ROSTER_BR2 = [
  'yugo',
  'stun',
  'marvel',
  'bakuryu',
  'long',
  'shenlong',
  'alice',
  'uriko',
  'busuzima',
  'jenny',
  'gado',
];

/** @type {readonly string[]} */
export const GYM_NAMED_ACTIONS = [
  'idle',
  'move_forward',
  'move_backward',
  'crouch',
  'jump',
  'dash_forward',
  'dash_backward',
  'punch',
  'kick',
  'guard',
  'transform',
  'jump_punch',
  'crouch_kick',
  'forward_punch',
  'back_guard',
  'punch_kick',
  'beast_punch',
  'beast_kick',
];

/** @type {Array<{ key: string; action: string; player: 'System' | 'P1' | 'P2' }>} */
export const GYM_ZNT2P_KEYMAP = [
  { key: '5', action: 'Nạp xu Arcade (Insert Coin)', player: 'System' },
  { key: '1', action: 'Bắt đầu Player 1 (P1 Start)', player: 'P1' },
  { key: '2', action: 'Bắt đầu Player 2 (P2 Start)', player: 'P2' },
  { key: 'Mũi tên / WASD', action: 'Di chuyển 8 hướng (D-Pad)', player: 'P1' },
  { key: 'Z / Ctrl trái', action: 'Đấm nhẹ / Đòn tay (Punch)', player: 'P1' },
  { key: 'X / Alt trái', action: 'Đá / Đòn chân (Kick)', player: 'P1' },
  { key: 'C / Space', action: 'Thủ thế / Né đòn (Guard)', player: 'P1' },
  { key: 'V / Shift trái', action: 'Biến hình Zoanthrope (Beast)', player: 'P1' },
  { key: 'Esc', action: 'Thoát phiên Arcade native-play', player: 'System' },
];

