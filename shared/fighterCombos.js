/**
 * Bloody Roar 25-Fighter Unique Combo Trees, Competitive Frame Data, Hitbox Profiles & Stance Signatures.
 *
 * Every single fighter (25/25) has:
 *  - A unique martial-art posture & biomechanical rhythm signature (`posture`, `idleClip`)
 *  - Unique character-specific basic openers (`openers`: P, K, lowK, beast) with distinct clips & hitboxes
 *  - Two distinct multi-hit Gatling / Dial-a-Combo chains (`primaryChain`, `altChain`) — 25 unique button routes
 *  - Two unique Command / Motion Specials (`qcfSpecial` via ↓↘→ + Btn or R2/RT Modern Macro, `cmdSpecial` via Dir + B)
 *  - Exact 60fps Frame Data (`startup`, `active`, `total`, `recovery`, `onHitAdv`, `onBlockAdv`, `hitLevel`)
 *  - Explicit geometric Hitbox (`ox`, `oy`, `w`, `h`) in arena coordinates relative to `(fighter.x, fighter.y)`
 */

function step(
  input,
  id,
  label,
  clip,
  hitLevel,
  startup,
  active,
  total,
  damage,
  onBlockAdv,
  hitbox,
  opts = {}
) {
  const recovery = Math.max(4, total - startup - active);
  const knockdown = Boolean(opts.knockdown);
  const launch = Boolean(opts.launch);
  const onHitAdv =
    typeof opts.onHitAdv === 'number'
      ? opts.onHitAdv
      : launch
      ? 18
      : knockdown
      ? 24
      : Math.max(2, onBlockAdv + 6);
  return {
    input, // e.g. 'P', 'K', 'B', 'F+P', 'D+P', 'F+K', 'D+K', 'U+K', 'F+B', 'D+B', 'U+B'
    id,
    label,
    clip,
    hitLevel, // 'HIGH' | 'MID' | 'LOW' | 'THROW'
    startup,
    active,
    total,
    recovery,
    damage,
    onBlockAdv,
    onHitAdv,
    hitbox, // { ox: forward offset from x, oy: top offset above ground y (negative up), w, h }
    push: opts.push ?? (knockdown ? 14 : 5),
    vx: opts.vx ?? 3.2,
    vy: opts.vy ?? 0,
    knockdown,
    launch,
    launchVy: opts.launchVy ?? (launch ? -8.8 : -5.6),
  };
}

const BOX = {
  jab: { ox: 10, oy: -72, w: 54, h: 24 },
  hook: { ox: 12, oy: -74, w: 60, h: 28 },
  upper: { ox: 10, oy: -94, w: 52, h: 52 },
  palm: { ox: 12, oy: -68, w: 62, h: 28 },
  shoulder: { ox: 6, oy: -68, w: 56, h: 40 },
  midKick: { ox: 12, oy: -64, w: 68, h: 28 },
  highKick: { ox: 12, oy: -86, w: 68, h: 34 },
  axeKick: { ox: 14, oy: -88, w: 64, h: 58 },
  lowSweep: { ox: 10, oy: -28, w: 68, h: 26 },
  lowPoke: { ox: 10, oy: -34, w: 56, h: 24 },
  flipKick: { ox: 8, oy: -96, w: 66, h: 56 },
  clawMid: { ox: 12, oy: -72, w: 70, h: 36 },
  clawWide: { ox: 10, oy: -78, w: 78, h: 44 },
  drillRise: { ox: 8, oy: -98, w: 60, h: 66 },
  diveClaw: { ox: 14, oy: -66, w: 74, h: 44 },
  longWhip: { ox: 16, oy: -68, w: 96, h: 26 },
  quakeLow: { ox: 4, oy: -38, w: 88, h: 38 },
  goreHorn: { ox: 10, oy: -84, w: 74, h: 48 },
  lariat: { ox: 8, oy: -74, w: 80, h: 36 },
};

export const FIGHTER_COMBO_PROFILES = {
  yugo: {
    fighterId: 'yugo',
    styleName: 'Quyền Anh Sói Hoang (Shoot Boxing)',
    idleClip: 'IDLE_BOXER',
    posture: { torsoPitch: 0.16, torsoYaw: 0.08, guardLift: 0.12, armSpread: -0.06, kneeFlex: 0.06, bobHz: 1.18 },
    hurtboxProfile: { standW: 36, standH: 88, crouchH: 58 },
    openers: {
      P: step('P', 'YUGO_JAB', 'Flicker Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 11, 1, BOX.jab, { vx: 2.4 }),
      K: step('K', 'YUGO_LOW_CHECK', 'Shoot Shin Kick', 'HEAVY_KICK', 'MID', 6, 5, 19, 18, -3, BOX.midKick, { vx: 3.0 }),
      lowK: step('D+K', 'YUGO_ANKLE_CUT', 'Wolf Ankle Cut', 'LOW_SWEEP', 'LOW', 6, 5, 21, 17, -7, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'YUGO_FANG_HOOK', 'feral Wolf Hook', 'BOX_HOOK', 'MID', 5, 5, 19, 22, -4, BOX.clawMid, { vx: 4.5, knockdown: true }),
    },
    primaryChainName: 'Spiral Wolf Rush',
    primaryChain: [
      step('P', 'YUGO_C1', 'Left Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 10, 1, BOX.jab, { vx: 2.5 }),
      step('P', 'YUGO_C2', 'Right Straight', 'PUNCH_2', 'HIGH', 4, 4, 15, 12, 0, BOX.hook, { vx: 3.2 }),
      step('F+P', 'YUGO_C3', 'Crescent Body Hook', 'BOX_HOOK', 'MID', 5, 5, 17, 16, -2, BOX.hook, { vx: 4.0 }),
      step('B', 'YUGO_C4', 'Bloody Roar Upper', 'UPPER_FANG', 'MID', 6, 6, 22, 24, -6, BOX.upper, { vx: 4.8, launch: true }),
    ],
    altChainName: 'Crescent Low Mix',
    altChain: [
      step('P', 'YUGO_A1', 'Left Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 10, 1, BOX.jab),
      step('D+K', 'YUGO_A2', 'Low Wolf Sweep', 'LOW_SWEEP', 'LOW', 6, 5, 21, 16, -7, BOX.lowSweep),
      step('B', 'YUGO_A3', 'Pouncing Claw', 'BEAST_CLAW', 'MID', 6, 6, 22, 22, -5, BOX.clawMid, { vx: 5.4, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'YUGO_SPIRAL_FANG', 'Spiral Fang', 'BOX_HOOK', 'MID', 6, 7, 23, 29, -3, BOX.clawWide, { vx: 7.4, push: 16, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'YUGO_WOLF_BITE', 'Moonlight Lunging Fang', 'UPPER_FANG', 'MID', 7, 6, 23, 25, -5, BOX.upper, { vx: 6.2, launch: true }),
  },

  long: {
    fighterId: 'long',
    styleName: 'Lục Hợp Quyền & Bát Cực Quyền (Rokugo Kenpo)',
    idleClip: 'IDLE_KENPO',
    posture: { torsoPitch: 0.1, torsoYaw: 0.24, guardLift: 0.04, armSpread: 0.12, kneeFlex: 0.14, bobHz: 0.92 },
    hurtboxProfile: { standW: 36, standH: 88, crouchH: 56 },
    openers: {
      P: step('P', 'LONG_PALM', 'Rokugo Thrust Palm', 'KENPO_PALM', 'MID', 4, 4, 14, 12, 0, BOX.palm, { vx: 2.6 }),
      K: step('K', 'LONG_SNAP_KICK', 'Kenpo Snap Kick', 'HEAVY_KICK', 'HIGH', 5, 5, 18, 18, -2, BOX.highKick, { vx: 3.1 }),
      lowK: step('D+K', 'LONG_TAIL_SWEEP', 'Coiling Tiger Sweep', 'TAIL_SWEEP', 'LOW', 6, 5, 21, 18, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'LONG_TIGER_CLAW', 'Twin Tiger Rend', 'TIGER_REND', 'MID', 6, 5, 20, 23, -4, BOX.clawMid, { vx: 4.4, knockdown: true }),
    },
    primaryChainName: 'Rokugo Renkan Circle',
    primaryChain: [
      step('P', 'LONG_C1', 'Yin Open Palm', 'KENPO_PALM', 'MID', 4, 4, 14, 11, 0, BOX.palm, { vx: 2.6 }),
      step('K', 'LONG_C2', 'Side Rib Kick', 'HEAVY_KICK', 'MID', 5, 4, 16, 13, -1, BOX.midKick, { vx: 3.2 }),
      step('P', 'LONG_C3', 'Baji Iron Shoulder', 'BAJI_SHOULDER', 'MID', 5, 5, 18, 17, -2, BOX.shoulder, { vx: 5.0 }),
      step('D+B', 'LONG_C4', 'Crouching Tiger Rend', 'TIGER_REND', 'LOW', 6, 6, 22, 24, -7, BOX.lowSweep, { vx: 4.6, knockdown: true }),
    ],
    altChainName: 'Heaven Tiger Ascent',
    altChain: [
      step('K', 'LONG_A1', 'Kenpo Snap Kick', 'HEAVY_KICK', 'HIGH', 5, 5, 17, 14, -2, BOX.highKick),
      step('F+P', 'LONG_A2', 'Iron Mountain Ram', 'BAJI_SHOULDER', 'MID', 5, 5, 18, 18, -3, BOX.shoulder, { vx: 5.2 }),
      step('U+B', 'LONG_A3', 'Ascending Tiger Knee', 'UPPER_FANG', 'MID', 6, 6, 22, 23, -6, BOX.upper, { launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'LONG_GEMINI_STRIKE', 'etsu-Zan Shoulder Cannon', 'BAJI_SHOULDER', 'MID', 6, 7, 22, 30, -2, BOX.lariat, { vx: 8.0, push: 18, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'LONG_CLAW_POUNCE', 'Tiger Pounce Double Claw', 'TIGER_REND', 'MID', 7, 6, 22, 25, -4, BOX.clawWide, { vx: 6.0, knockdown: true }),
  },

  shenlong: {
    fighterId: 'shenlong',
    styleName: 'Ám Sát Huyết Hổ Quyền (Dark Assassin Kenpo)',
    idleClip: 'IDLE_KENPO',
    posture: { torsoPitch: 0.18, torsoYaw: -0.18, guardLift: 0.08, armSpread: 0.16, kneeFlex: 0.12, bobHz: 1.24 },
    hurtboxProfile: { standW: 37, standH: 89, crouchH: 57 },
    openers: {
      P: step('P', 'SHEN_CLAW_JAB', 'Scarlet Backfist', 'PUNCH_2', 'HIGH', 4, 4, 14, 12, 1, BOX.hook, { vx: 2.8 }),
      K: step('K', 'SHEN_BRUTAL_KNEE', 'Crimson Knee Thrust', 'HEAVY_KICK', 'MID', 5, 5, 19, 20, -3, BOX.midKick, { vx: 3.6 }),
      lowK: step('D+K', 'SHEN_BLOOD_SWEEP', 'Blood Whip Sweep', 'TAIL_SWEEP', 'LOW', 6, 5, 22, 19, -7, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'SHEN_REND', 'Blood Tiger Eviscerate', 'TIGER_REND', 'MID', 6, 6, 21, 25, -5, BOX.clawWide, { vx: 5.0, knockdown: true }),
    },
    primaryChainName: 'Five-Scarlet Slaughter',
    primaryChain: [
      step('P', 'SHEN_C1', 'Dark Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 10, 1, BOX.jab, { vx: 2.8 }),
      step('P', 'SHEN_C2', 'Reverse Throat Strike', 'KENPO_PALM', 'HIGH', 4, 4, 15, 12, 0, BOX.palm, { vx: 3.2 }),
      step('K', 'SHEN_C3', 'Crushing Rib Knee', 'HEAVY_KICK', 'MID', 5, 4, 17, 14, -2, BOX.midKick, { vx: 3.8 }),
      step('B', 'SHEN_C4', 'Left Blood Claw', 'BEAST_CLAW', 'MID', 5, 5, 18, 16, -4, BOX.clawMid, { vx: 4.4 }),
      step('B', 'SHEN_C5', 'Scarlet Execution Cross', 'TIGER_REND', 'MID', 6, 6, 23, 24, -8, BOX.clawWide, { vx: 5.6, push: 18, knockdown: true }),
    ],
    altChainName: 'Shadow Tiger Launcher',
    altChain: [
      step('K', 'SHEN_A1', 'Crimson Knee', 'HEAVY_KICK', 'MID', 5, 5, 18, 15, -2, BOX.midKick),
      step('D+K', 'SHEN_A2', 'Low Tail Hook', 'LOW_SWEEP', 'LOW', 6, 5, 20, 15, -6, BOX.lowSweep),
      step('U+B', 'SHEN_A3', 'Tiger Darkness Upper', 'UPPER_FANG', 'MID', 6, 6, 23, 25, -7, BOX.upper, { launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'SHEN_BLOOD_TEMPEST', 'Blood Tiger Tempest', 'TIGER_REND', 'MID', 6, 8, 24, 33, -4, BOX.clawWide, { vx: 8.2, push: 19, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'SHEN_GUT_RIP', 'Shadow Spine Breaker', 'BAJI_SHOULDER', 'MID', 7, 5, 22, 26, -5, BOX.shoulder, { vx: 5.8, launch: true }),
  },

  bakuryu: {
    fighterId: 'bakuryu',
    styleName: 'Nhẫn Thuật Chuột Chũi (Ogami Shinobi Ninpo)',
    idleClip: 'IDLE_SHINOBI',
    posture: { torsoPitch: 0.3, torsoYaw: 0.14, guardLift: -0.06, armSpread: 0.2, kneeFlex: 0.24, bobHz: 1.42 },
    hurtboxProfile: { standW: 33, standH: 80, crouchH: 50 },
    openers: {
      P: step('P', 'BAKU_KUNAI', 'Kunai Reverse Cut', 'SHINOBI_SLASH', 'HIGH', 3, 3, 12, 10, 2, BOX.jab, { vx: 3.2 }),
      K: step('K', 'BAKU_ROUND', 'Shinobi Dart Kick', 'SAVATE_CRESCENT', 'MID', 5, 4, 17, 16, -2, BOX.midKick, { vx: 3.8 }),
      lowK: step('D+K', 'BAKU_SLIDE', 'Mole Dust Slide', 'LOW_SWEEP', 'LOW', 5, 5, 20, 16, -6, BOX.lowSweep, { vx: 5.2, knockdown: true }),
      beast: step('B', 'BAKU_DRILL', 'Twin Mole Dig Claw', 'SHINOBI_SLASH', 'MID', 5, 5, 19, 21, -4, BOX.clawMid, { vx: 5.0, knockdown: true }),
    },
    primaryChainName: 'Shinobi Spiral Drill',
    primaryChain: [
      step('P', 'BAKU_C1', 'Shadow Knife Hand', 'SHINOBI_SLASH', 'HIGH', 3, 3, 12, 9, 2, BOX.jab, { vx: 3.0 }),
      step('K', 'BAKU_C2', 'Spinning Shin Kick', 'HEAVY_KICK', 'MID', 4, 4, 15, 12, 0, BOX.midKick, { vx: 3.8 }),
      step('D+K', 'BAKU_C3', 'Earth Burrow Sweep', 'LOW_SWEEP', 'LOW', 5, 5, 18, 14, -5, BOX.lowSweep, { vx: 4.5 }),
      step('U+B', 'BAKU_C4', 'Rising Mole Corkscrew', 'RISING_DRILL', 'MID', 5, 7, 22, 23, -7, BOX.drillRise, { vx: 4.2, vy: -5.4, launch: true }),
    ],
    altChainName: 'Smoke Izuna String',
    altChain: [
      step('P', 'BAKU_A1', 'Kunai Cut', 'SHINOBI_SLASH', 'HIGH', 3, 3, 12, 9, 2, BOX.jab),
      step('P', 'BAKU_A2', 'Cross Throat Slash', 'PUNCH_2', 'HIGH', 4, 3, 14, 11, 0, BOX.hook),
      step('F+B', 'BAKU_A3', 'Shadow Gale Slash', 'DIVE_CLAW', 'MID', 5, 6, 20, 21, -4, BOX.diveClaw, { vx: 7.5, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'BAKU_SENPU_DRILL', 'Rasen Mole Torpedo', 'RISING_DRILL', 'MID', 5, 8, 22, 28, -4, BOX.diveClaw, { vx: 9.2, push: 16, knockdown: true }),
    },
    cmdSpecial: step('U+B', 'BAKU_SKY_DROP', 'Izuna Ceiling Drill', 'RISING_DRILL', 'MID', 6, 7, 23, 24, -6, BOX.drillRise, { vy: -6.2, launch: true }),
  },

  uriko: {
    fighterId: 'uriko',
    styleName: 'Miêu Quyền Linh Hoạt (Neko Kenpo Acrobatics)',
    idleClip: 'IDLE_ACROBAT',
    posture: { torsoPitch: 0.14, torsoYaw: -0.14, guardLift: 0.16, armSpread: 0.08, kneeFlex: 0.16, bobHz: 1.56 },
    hurtboxProfile: { standW: 31, standH: 76, crouchH: 48 },
    openers: {
      P: step('P', 'URIKO_PAW', 'Neko Rapid Paw', 'CAT_FLURRY', 'HIGH', 3, 3, 11, 9, 3, BOX.jab, { vx: 2.8 }),
      K: step('K', 'URIKO_HOP', 'Kitten Hop Kick', 'ACROBAT_FLIP_KICK', 'MID', 5, 5, 17, 15, -1, BOX.midKick, { vx: 3.6 }),
      lowK: step('D+K', 'URIKO_TAIL_TRIP', 'Cat Tail Ankle Trip', 'TAIL_SWEEP', 'LOW', 5, 4, 19, 14, -5, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'URIKO_POUNCE', 'Half-Beast Pounce', 'CAT_FLURRY', 'MID', 5, 6, 19, 20, -3, BOX.clawMid, { vx: 5.5, knockdown: true }),
    },
    primaryChainName: 'Five-Hit Cat Scratch Fever',
    primaryChain: [
      step('P', 'URIKO_C1', 'Left Cat Tap', 'PUNCH_1', 'HIGH', 3, 3, 11, 7, 3, BOX.jab, { vx: 2.4 }),
      step('P', 'URIKO_C2', 'Right Cat Tap', 'PUNCH_2', 'HIGH', 3, 3, 12, 8, 2, BOX.jab, { vx: 2.8 }),
      step('P', 'URIKO_C3', 'Double Neko Flurry', 'CAT_FLURRY', 'MID', 4, 4, 14, 10, 1, BOX.palm, { vx: 3.4 }),
      step('K', 'URIKO_C4', 'Cartwheel Rib Kick', 'ACROBAT_FLIP_KICK', 'MID', 5, 5, 17, 13, -2, BOX.flipKick, { vx: 4.2 }),
      step('B', 'URIKO_C5', 'Supreme Cat Cannonball', 'DIVE_CLAW', 'MID', 5, 6, 21, 20, -5, BOX.diveClaw, { vx: 6.4, launch: true }),
    ],
    altChainName: 'Whisker Low-Overhead Trick',
    altChain: [
      step('D+K', 'URIKO_A1', 'Sneaky Kitten Roll', 'LOW_SWEEP', 'LOW', 5, 4, 17, 12, -4, BOX.lowPoke),
      step('U+K', 'URIKO_A2', 'Rainbow Flip Heel', 'ACROBAT_FLIP_KICK', 'MID', 6, 6, 20, 19, -3, BOX.flipKick, { vy: -4.2, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'URIKO_PHENIX_ROLL', ' Rolling Cat Typhoon', 'CAT_FLURRY', 'MID', 5, 8, 22, 26, -2, BOX.clawWide, { vx: 8.4, push: 15, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'URIKO_LEAP_CLAW', 'Sky Neko Dive', 'ACROBAT_FLIP_KICK', 'MID', 6, 6, 21, 22, -3, BOX.flipKick, { vx: 6.6, vy: -3.5, knockdown: true }),
  },

  stun: {
    fighterId: 'stun',
    styleName: 'Đô Vật Sinh Học Côn Trùng (Hercules Bio-Grappling)',
    idleClip: 'IDLE_GRAPPLER',
    posture: { torsoPitch: 0.24, torsoYaw: 0.05, guardLift: -0.04, armSpread: 0.26, kneeFlex: 0.2, bobHz: 0.72 },
    hurtboxProfile: { standW: 44, standH: 94, crouchH: 64 },
    openers: {
      P: step('P', 'STUN_CHOP', 'Carapace Hammer Chop', 'GRAPPLER_LARIAT', 'MID', 6, 5, 18, 16, -2, BOX.lariat, { vx: 2.4 }),
      K: step('K', 'STUN_STOMP', 'Heavy Chitin Stomp', 'HEAVY_KICK', 'MID', 7, 5, 21, 22, -4, BOX.midKick, { vx: 2.6 }),
      lowK: step('D+K', 'STUN_QUAKE_LEG', 'Beetle Leg Sweep', 'GROUND_QUAKE', 'LOW', 8, 5, 24, 21, -8, BOX.quakeLow, { knockdown: true }),
      beast: step('B', 'STUN_HORN', 'Hercules Horn Toss', 'HORN_GORE', 'MID', 7, 6, 23, 28, -5, BOX.goreHorn, { vx: 4.0, launch: true }),
    },
    primaryChainName: 'Beetle Megaton Crusher',
    primaryChain: [
      step('P', 'STUN_C1', 'Heavy Shell Straight', 'PUNCH_2', 'MID', 6, 4, 17, 15, -1, BOX.hook, { vx: 2.5 }),
      step('F+P', 'STUN_C2', 'Bio-Armor Lariat', 'GRAPPLER_LARIAT', 'MID', 6, 5, 19, 19, -3, BOX.lariat, { vx: 4.2 }),
      step('D+B', 'STUN_C3', 'Hercules Megaton Slam', 'GROUND_QUAKE', 'MID', 8, 6, 25, 30, -7, BOX.quakeLow, { vx: 3.6, push: 20, knockdown: true }),
    ],
    altChainName: 'Carapace Horn Launcher',
    altChain: [
      step('F+P', 'STUN_A1', 'Bio-Lariat', 'GRAPPLER_LARIAT', 'MID', 6, 5, 19, 18, -3, BOX.lariat),
      step('B', 'STUN_A2', 'Skyward Beetle Horn Gore', 'HORN_GORE', 'MID', 7, 6, 24, 28, -6, BOX.goreHorn, { launch: true, launchVy: -9.6 }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'STUN_SPIDER_DROP', 'Bio-Shock Command Bomb', 'HORN_GORE', 'THROW', 7, 6, 25, 36, 0, BOX.goreHorn, { vx: 5.5, push: 22, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'STUN_TREMOR', 'Insect Ground Tremor', 'GROUND_QUAKE', 'LOW', 9, 6, 25, 27, -7, BOX.quakeLow, { knockdown: true }),
  },

  xion: {
    fighterId: 'xion',
    styleName: 'Huyết Nhận Dị Giới (Unborn Twin-Blade Arts)',
    idleClip: 'IDLE_MYSTIC',
    posture: { torsoPitch: 0.06, torsoYaw: 0.22, guardLift: 0.1, armSpread: 0.14, kneeFlex: 0.05, bobHz: 0.96 },
    hurtboxProfile: { standW: 35, standH: 90, crouchH: 58 },
    openers: {
      P: step('P', 'XION_LANCE_JAB', 'Forearm Blade Pierce', 'SHINOBI_SLASH', 'HIGH', 4, 4, 14, 13, 0, BOX.palm, { vx: 3.0 }),
      K: step('K', 'XION_CRESCENT', 'Nocturnal Crescent Kick', 'SAVATE_CRESCENT', 'HIGH', 5, 5, 18, 19, -2, BOX.highKick, { vx: 3.5 }),
      lowK: step('D+K', 'XION_SCYTHE_LOW', 'Nether Scythe Sweep', 'TAIL_SWEEP', 'LOW', 6, 5, 21, 18, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'XION_UNBORN_REND', 'Unborn Twin Scythe', 'SPIN_SCYTHE', 'MID', 6, 6, 21, 25, -4, BOX.clawWide, { vx: 5.2, knockdown: true }),
    },
    primaryChainName: 'Unborn Nocturne Rondo',
    primaryChain: [
      step('K', 'XION_C1', '优雅 High Heel Arc', 'SAVATE_CRESCENT', 'HIGH', 5, 4, 16, 13, 0, BOX.highKick, { vx: 3.2 }),
      step('K', 'XION_C2', 'Reverse Axe Heel', 'AXE_HEEL', 'MID', 6, 5, 18, 16, -2, BOX.axeKick, { vx: 3.8 }),
      step('F+B', 'XION_C3', 'Vortex Scythe Slash', 'SPIN_SCYTHE', 'MID', 5, 6, 19, 18, -3, BOX.clawWide, { vx: 4.8 }),
      step('B', 'XION_C4', 'Judgment Unborn Lance', 'DRAGON_TWIN_PALM', 'MID', 6, 6, 23, 25, -6, BOX.longWhip, { vx: 6.0, push: 19, knockdown: true }),
    ],
    altChainName: 'Abyssal Ascending Blade',
    altChain: [
      step('P', 'XION_A1', 'Blade Pierce', 'SHINOBI_SLASH', 'HIGH', 4, 4, 14, 12, 0, BOX.palm),
      step('F+B', 'XION_A2', 'Spinning Scythe', 'SPIN_SCYTHE', 'MID', 5, 6, 19, 18, -3, BOX.clawWide),
      step('U+B', 'XION_A3', 'Unborn Sky Sever', 'WING_ASCENSION', 'MID', 6, 6, 23, 24, -6, BOX.drillRise, { launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'XION_CHAOS_RAY', 'Unborn Void Thrust', 'SPIN_SCYTHE', 'MID', 6, 7, 23, 32, -3, BOX.longWhip, { vx: 7.6, push: 18, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'XION_GUILLOTINE', 'Crimson Guillotine Heel', 'AXE_HEEL', 'MID', 8, 5, 22, 26, -2, BOX.axeKick, { vx: 5.0, knockdown: true }),
  },

  cronos: {
    fighterId: 'cronos',
    styleName: 'Hoàng Điểu Phượng Hoàng Cước (Royal Phoenix Talon)',
    idleClip: 'IDLE_MYSTIC',
    posture: { torsoPitch: 0.04, torsoYaw: -0.2, guardLift: 0.14, armSpread: 0.18, kneeFlex: 0.06, bobHz: 1.05 },
    hurtboxProfile: { standW: 35, standH: 89, crouchH: 57 },
    openers: {
      P: step('P', 'CRONOS_FEATHER_JAB', 'Royal Wing Chop', 'KENPO_PALM', 'HIGH', 4, 4, 13, 11, 1, BOX.palm, { vx: 2.8 }),
      K: step('K', 'CRONOS_WHIP_KICK', 'Phoenix Whip Kick', 'SAVATE_CRESCENT', 'HIGH', 5, 5, 17, 19, -1, BOX.highKick, { vx: 3.6 }),
      lowK: step('D+K', 'CRONOS_EMBER_SWEEP', 'Ember Feather Sweep', 'LOW_SWEEP', 'LOW', 6, 5, 20, 17, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'CRONOS_PLUME_WING', 'Blazing Plume Slash', 'WING_ASCENSION', 'MID', 6, 6, 21, 24, -4, BOX.clawWide, { vx: 4.8, launch: true }),
    },
    primaryChainName: 'Phoenix Rebirth Symphony',
    primaryChain: [
      step('K', 'CRONOS_C1', 'Crown Side Kick', 'SAVATE_CRESCENT', 'HIGH', 5, 4, 16, 13, 0, BOX.highKick, { vx: 3.2 }),
      step('P', 'CRONOS_C2', 'Solar Wing Palm', 'KENPO_PALM', 'MID', 4, 4, 15, 12, 0, BOX.palm, { vx: 3.4 }),
      step('K', 'CRONOS_C3', 'Gale Roundhouse', 'ACROBAT_FLIP_KICK', 'MID', 5, 5, 18, 16, -2, BOX.flipKick, { vx: 4.2 }),
      step('U+B', 'CRONOS_C4', 'Immortal Phoenix Ascension', 'WING_ASCENSION', 'MID', 6, 7, 23, 25, -6, BOX.drillRise, { vx: 4.4, vy: -5.8, launch: true }),
    ],
    altChainName: 'Golden Crest Dive',
    altChain: [
      step('P', 'CRONOS_A1', 'Royal Wing Chop', 'KENPO_PALM', 'HIGH', 4, 4, 13, 11, 1, BOX.palm),
      step('F+K', 'CRONOS_A2', 'Blazing Axe Talon', 'AXE_HEEL', 'MID', 6, 5, 19, 18, -2, BOX.axeKick),
      step('B', 'CRONOS_A3', 'Solar Flare Wing', 'DIVE_CLAW', 'MID', 6, 6, 21, 23, -4, BOX.diveClaw, { vx: 6.8, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'K',
      ...step('QCF+K', 'CRONOS_FIREBIRD', 'Sacred Firebird Surge', 'WING_ASCENSION', 'MID', 6, 8, 23, 31, -3, BOX.clawWide, { vx: 8.6, vy: -3.2, push: 18, knockdown: true }),
    },
    cmdSpecial: step('U+B', 'CRONOS_RISING_SUN', 'Helios Wing Pillar', 'WING_ASCENSION', 'MID', 6, 7, 23, 25, -6, BOX.drillRise, { vy: -6.0, launch: true }),
  },

  reiji: {
    fighterId: 'reiji',
    styleName: 'Quạ Đen Đường Phố (Yatagarasu Street Slash)',
    idleClip: 'IDLE_FERAL',
    posture: { torsoPitch: 0.26, torsoYaw: -0.22, guardLift: 0.0, armSpread: 0.22, kneeFlex: 0.18, bobHz: 1.38 },
    hurtboxProfile: { standW: 34, standH: 85, crouchH: 53 },
    openers: {
      P: step('P', 'REIJI_BACKFIST', 'Punk Spinning Backfist', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 12, 1, BOX.hook, { vx: 3.2 }),
      K: step('K', 'REIJI_AXE', 'Crow Talon Drop Kick', 'AXE_HEEL', 'MID', 6, 5, 19, 20, -2, BOX.axeKick, { vx: 4.0 }),
      lowK: step('D+K', 'REIJI_SCRAPE', 'Asphalt Talon Scrape', 'LOW_SWEEP', 'LOW', 5, 5, 20, 17, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'REIJI_BEAK_REND', 'Yatagarasu Wing Rip', 'DIVE_CLAW', 'MID', 5, 6, 20, 24, -4, BOX.diveClaw, { vx: 5.8, knockdown: true }),
    },
    primaryChainName: 'Yatagarasu Dive Raid',
    primaryChain: [
      step('P', 'REIJI_C1', 'Street Backfist', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 11, 1, BOX.hook, { vx: 3.0 }),
      step('F+K', 'REIJI_C2', 'Leaping Crow Axe Heel', 'AXE_HEEL', 'MID', 6, 5, 18, 16, -1, BOX.axeKick, { vx: 4.4 }),
      step('B', 'REIJI_C3', 'Black Feather Slash', 'SPIN_SCYTHE', 'MID', 5, 5, 18, 17, -3, BOX.clawWide, { vx: 4.8 }),
      step('D+B', 'REIJI_C4', 'Yatagarasu Execution Dive', 'DIVE_CLAW', 'MID', 6, 6, 22, 25, -6, BOX.diveClaw, { vx: 7.0, push: 17, knockdown: true }),
    ],
    altChainName: 'Three-Legged Crow Launch',
    altChain: [
      step('D+K', 'REIJI_A1', 'Low Talon Scrape', 'LOW_SWEEP', 'LOW', 5, 5, 19, 15, -5, BOX.lowSweep),
      step('U+B', 'REIJI_A2', 'Crow Gale Updraft', 'WING_ASCENSION', 'MID', 5, 7, 22, 24, -6, BOX.drillRise, { vy: -5.5, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'REIJI_CROW_BLITZ', 'Crimson Crow Blitz', 'DIVE_CLAW', 'MID', 5, 8, 22, 31, -4, BOX.diveClaw, { vx: 9.4, push: 17, knockdown: true }),
    },
    cmdSpecial: step('F+K', 'REIJI_GUILLOTINE_DROP', 'Overhead Crow Stomp', 'AXE_HEEL', 'MID', 8, 5, 21, 24, 1, BOX.axeKick, { vx: 5.2, knockdown: true }),
  },

  gado: {
    fighterId: 'gado',
    styleName: 'Cận Chiến Đặc Nhiệm Sư Tử (Commando Strike CQC)',
    idleClip: 'IDLE_BOXER',
    posture: { torsoPitch: 0.12, torsoYaw: 0.12, guardLift: 0.08, armSpread: 0.16, kneeFlex: 0.1, bobHz: 0.84 },
    hurtboxProfile: { standW: 41, standH: 92, crouchH: 61 },
    openers: {
      P: step('P', 'GADO_ELBOW', 'Commando Iron Elbow', 'BOX_HOOK', 'MID', 5, 4, 15, 14, 0, BOX.hook, { vx: 2.8 }),
      K: step('K', 'GADO_BOOT', 'Combat Boot Side Kick', 'HEAVY_KICK', 'MID', 6, 5, 20, 21, -3, BOX.midKick, { vx: 3.4 }),
      lowK: step('D+K', 'GADO_TRENCH_SWEEP', 'Trench Boot Sweep', 'LOW_SWEEP', 'LOW', 7, 5, 22, 19, -7, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'GADO_LION_ROAR', 'White Lion Maul', 'GRAPPLER_LARIAT', 'MID', 6, 6, 22, 27, -4, BOX.lariat, { vx: 5.0, knockdown: true }),
    },
    primaryChainName: 'Heat Tomahawk Demolition',
    primaryChain: [
      step('F+P', 'GADO_C1', 'Advancing Elbow Smash', 'BAJI_SHOULDER', 'MID', 5, 4, 15, 14, 1, BOX.shoulder, { vx: 3.8 }),
      step('P', 'GADO_C2', 'Heavy Gut Straight', 'PUNCH_2', 'MID', 5, 4, 16, 15, -1, BOX.hook, { vx: 3.2 }),
      step('K', 'GADO_C3', 'Mercenary Rib Knee', 'HEAVY_KICK', 'MID', 6, 5, 18, 18, -3, BOX.midKick, { vx: 3.8 }),
      step('B', 'GADO_C4', 'Lion Tomahawk Cleave', 'GRAPPLER_LARIAT', 'MID', 7, 6, 24, 28, -5, BOX.lariat, { vx: 5.8, push: 22, knockdown: true }),
    ],
    altChainName: 'G-Bomber Shell Cracker',
    altChain: [
      step('P', 'GADO_A1', 'Iron Elbow', 'BOX_HOOK', 'MID', 5, 4, 15, 14, 0, BOX.hook),
      step('F+B', 'GADO_A2', 'Armor-Piercing Lion Shell', 'BAJI_SHOULDER', 'MID', 7, 6, 22, 27, 2, BOX.lariat, { vx: 6.4, push: 20, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'GADO_HEAT_CANNON', 'G-Pressure Magnum Fist', 'GRAPPLER_LARIAT', 'MID', 7, 7, 24, 34, 1, BOX.lariat, { vx: 7.8, push: 24, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'GADO_TACTICAL_BREAK', 'Lion Guard-Crush Charge', 'BAJI_SHOULDER', 'MID', 8, 6, 23, 28, 3, BOX.shoulder, { vx: 6.5, push: 20, knockdown: true }),
  },

  alice: {
    fighterId: 'alice',
    styleName: 'Cước Pháp Thỏ Ngọc Nhào Lộn (Rabbit Kick-Acrobatics)',
    idleClip: 'IDLE_ACROBAT',
    posture: { torsoPitch: 0.08, torsoYaw: 0.1, guardLift: 0.18, armSpread: -0.04, kneeFlex: 0.14, bobHz: 1.48 },
    hurtboxProfile: { standW: 32, standH: 82, crouchH: 52 },
    openers: {
      P: step('P', 'ALICE_JAB', 'Quick Nurse Jab', 'PUNCH_1', 'HIGH', 3, 3, 12, 9, 2, BOX.jab, { vx: 2.5 }),
      K: step('K', 'ALICE_HOP_KICK', 'Rabbit Spring Kick', 'SAVATE_CRESCENT', 'MID', 4, 5, 16, 16, 0, BOX.midKick, { vx: 3.8 }),
      lowK: step('D+K', 'ALICE_SLIDE_KICK', 'Bunny Low Dropkick', 'LOW_SWEEP', 'LOW', 5, 5, 20, 16, -6, BOX.lowSweep, { vx: 4.4, knockdown: true }),
      beast: step('B', 'ALICE_MOONSAULT', 'Rabbit Double Hind-Kick', 'ACROBAT_FLIP_KICK', 'MID', 5, 6, 20, 22, -4, BOX.flipKick, { vx: 4.5, vy: -4.2, launch: true }),
    },
    primaryChainName: 'Triple Bunny Moonsault',
    primaryChain: [
      step('K', 'ALICE_C1', 'First Bunny Hop Kick', 'HEAVY_KICK', 'MID', 4, 4, 15, 11, 1, BOX.midKick, { vx: 3.4 }),
      step('K', 'ALICE_C2', 'Second High Snap Kick', 'SAVATE_CRESCENT', 'HIGH', 4, 4, 16, 13, 0, BOX.highKick, { vx: 3.6 }),
      step('U+K', 'ALICE_C3', 'Somersault Lift Kick', 'ACROBAT_FLIP_KICK', 'MID', 5, 6, 19, 17, -3, BOX.flipKick, { vx: 3.4, vy: -4.6, launch: true }),
      step('B', 'ALICE_C4', 'Moonlight Rabbit Meteor', 'AXE_HEEL', 'MID', 6, 6, 22, 23, -5, BOX.axeKick, { vx: 5.2, knockdown: true }),
    ],
    altChainName: 'Lucky Clover Low-Flip',
    altChain: [
      step('P', 'ALICE_A1', 'Quick Jab', 'PUNCH_1', 'HIGH', 3, 3, 12, 9, 2, BOX.jab),
      step('D+K', 'ALICE_A2', 'Bunny Ankle Sweep', 'LOW_SWEEP', 'LOW', 5, 5, 19, 14, -5, BOX.lowSweep),
      step('U+B', 'ALICE_A3', 'Skyward Rabbit Flip', 'ACROBAT_FLIP_KICK', 'MID', 5, 6, 21, 22, -5, BOX.flipKick, { vy: -5.2, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'K',
      ...step('QCF+K', 'ALICE_RABBIT_SLIDER', 'Lethal Bunny Somersault', 'ACROBAT_FLIP_KICK', 'MID', 5, 7, 22, 28, -3, BOX.flipKick, { vx: 7.4, vy: -5.0, launch: true }),
    },
    cmdSpecial: step('U+K', 'ALICE_ACRO_VAULT', 'Springboard Overhead Heel', 'AXE_HEEL', 'MID', 7, 5, 20, 22, 0, BOX.axeKick, { vx: 5.4, knockdown: true }),
  },

  shina: {
    fighterId: 'shina',
    styleName: 'Đặc Công Báo Gấm (Marvel Leopard CQC)',
    idleClip: 'IDLE_BOXER',
    posture: { torsoPitch: 0.16, torsoYaw: -0.14, guardLift: 0.1, armSpread: 0.06, kneeFlex: 0.14, bobHz: 1.28 },
    hurtboxProfile: { standW: 34, standH: 85, crouchH: 54 },
    openers: {
      P: step('P', 'SHINA_STRIKE', 'Tactical Knife-Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 11, 1, BOX.jab, { vx: 3.0 }),
      K: step('K', 'SHINA_ROUND', 'Jungle Roundhouse', 'HEAVY_KICK', 'MID', 5, 5, 18, 18, -2, BOX.midKick, { vx: 3.6 }),
      lowK: step('D+K', 'SHINA_COMBAT_SLIDE', 'Leopard Trench Slide', 'LOW_SWEEP', 'LOW', 5, 5, 20, 17, -6, BOX.lowSweep, { vx: 4.8, knockdown: true }),
      beast: step('B', 'SHINA_CROSS_BLADE', 'Leopard X-Slash', 'TIGER_REND', 'MID', 5, 6, 20, 23, -4, BOX.clawMid, { vx: 5.2, knockdown: true }),
    },
    primaryChainName: 'Marvel Cross-Blade Rush',
    primaryChain: [
      step('P', 'SHINA_C1', 'CQC Snap Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 10, 1, BOX.jab, { vx: 2.8 }),
      step('K', 'SHINA_C2', 'Tactical Knee Kick', 'HEAVY_KICK', 'MID', 5, 4, 16, 13, -1, BOX.midKick, { vx: 3.5 }),
      step('F+P', 'SHINA_C3', 'Commando Gut Upper', 'UPPER_FANG', 'MID', 5, 5, 18, 16, -2, BOX.upper, { vx: 4.0 }),
      step('B', 'SHINA_C4', 'Leopard Cross Ripper', 'TIGER_REND', 'MID', 6, 6, 22, 24, -5, BOX.clawWide, { vx: 5.8, push: 17, knockdown: true }),
    ],
    altChainName: 'Panther Ambush Vault',
    altChain: [
      step('D+K', 'SHINA_A1', 'Trench Slide', 'LOW_SWEEP', 'LOW', 5, 5, 19, 15, -5, BOX.lowSweep),
      step('B', 'SHINA_A2', 'Pouncing Leopard Fang', 'DIVE_CLAW', 'MID', 6, 6, 21, 23, -4, BOX.diveClaw, { vx: 6.4, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'SHINA_MAD_TRAP', 'Assault Leopard Blitz', 'DIVE_CLAW', 'MID', 5, 7, 22, 30, -3, BOX.diveClaw, { vx: 8.8, push: 17, knockdown: true }),
    },
    cmdSpecial: step('F+P', 'SHINA_STUN_GRENADE', 'Mercenary Shoulder Tackle', 'BAJI_SHOULDER', 'MID', 6, 5, 20, 22, 1, BOX.shoulder, { vx: 5.8, knockdown: true }),
  },

  busuzima: {
    fighterId: 'busuzima',
    styleName: 'Quái Quyền Tắc Kè Hoa (Mirage Chameleon Trickery)',
    idleClip: 'IDLE_FERAL',
    posture: { torsoPitch: 0.34, torsoYaw: 0.28, guardLift: -0.1, armSpread: 0.28, kneeFlex: 0.28, bobHz: 1.34 },
    hurtboxProfile: { standW: 34, standH: 79, crouchH: 48 },
    openers: {
      P: step('P', 'BUSU_POKE', 'Weird Finger Eye-Poke', 'TONGUE_SNATCH', 'HIGH', 4, 4, 14, 11, 1, BOX.palm, { vx: 2.6 }),
      K: step('K', 'BUSU_KICK', 'Rubber Leg Kick', 'SAVATE_CRESCENT', 'MID', 5, 5, 18, 17, -2, BOX.midKick, { vx: 3.2 }),
      lowK: step('D+K', 'BUSU_CRAWL_SWEEP', 'Lizard Belly Crawl Sweep', 'TAIL_SWEEP', 'LOW', 5, 6, 21, 16, -5, BOX.lowSweep, { vx: 4.4, knockdown: true }),
      beast: step('B', 'BUSU_TONGUE', 'Chameleon Tongue Snatch', 'TONGUE_SNATCH', 'HIGH', 6, 6, 22, 23, -3, BOX.longWhip, { vx: 2.0, push: 18, knockdown: true }),
    },
    primaryChainName: 'Mirage Tongue Hijack',
    primaryChain: [
      step('D+P', 'BUSU_C1', 'Sneaky Ankle Poke', 'LOW_SWEEP', 'LOW', 4, 4, 14, 10, 1, BOX.lowPoke, { vx: 3.0 }),
      step('K', 'BUSU_C2', 'Freak Handstand Kick', 'ACROBAT_FLIP_KICK', 'MID', 5, 5, 17, 14, -2, BOX.flipKick, { vx: 3.6 }),
      step('F+B', 'BUSU_C3', 'Camouflage Surprise Slap', 'CAT_FLURRY', 'MID', 5, 5, 18, 16, -2, BOX.clawMid, { vx: 4.2 }),
      step('B', 'BUSU_C4', 'Long-Range Tongue Whip', 'TONGUE_SNATCH', 'MID', 6, 6, 23, 23, -4, BOX.longWhip, { vx: 2.4, push: 20, knockdown: true }),
    ],
    altChainName: 'Invisibility Fakeout',
    altChain: [
      step('P', 'BUSU_A1', 'Eye-Poke', 'TONGUE_SNATCH', 'HIGH', 4, 4, 14, 10, 1, BOX.palm),
      step('D+K', 'BUSU_A2', 'Lizard Crawl Trip', 'TAIL_SWEEP', 'LOW', 5, 5, 19, 15, -5, BOX.lowSweep),
      step('U+B', 'BUSU_A3', 'Spring Lizard Launch', 'ACROBAT_FLIP_KICK', 'MID', 6, 6, 22, 22, -6, BOX.flipKick, { launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'BUSU_SUPER_TONGUE', ' elastic Tongue Harpoon', 'TONGUE_SNATCH', 'MID', 6, 7, 23, 29, -2, BOX.longWhip, { vx: 1.5, push: 22, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'BUSU_LOW_SNATCH', 'Ankle Tongue Yank', 'TAIL_SWEEP', 'LOW', 7, 5, 22, 22, -6, BOX.quakeLow, { knockdown: true }),
  },

  ganesha: {
    fighterId: 'ganesha',
    styleName: 'Thần Tượng Voi Chiến Ấn Độ (Sacred War-Elephant Malla-Yuddha)',
    idleClip: 'IDLE_GRAPPLER',
    posture: { torsoPitch: 0.14, torsoYaw: 0.04, guardLift: 0.02, armSpread: 0.3, kneeFlex: 0.18, bobHz: 0.68 },
    hurtboxProfile: { standW: 48, standH: 96, crouchH: 66 },
    openers: {
      P: step('P', 'GANE_PALM', 'Colossus War Palm', 'DRAGON_TWIN_PALM', 'MID', 7, 5, 20, 18, -2, BOX.lariat, { vx: 2.2 }),
      K: step('K', 'GANE_STAMP', 'Pillar Earth Stomp', 'GROUND_QUAKE', 'LOW', 8, 5, 23, 23, -5, BOX.quakeLow, { vx: 2.0 }),
      lowK: step('D+K', 'GANE_TREMOR', 'Seismic Foot Quake', 'GROUND_QUAKE', 'LOW', 9, 6, 25, 23, -8, BOX.quakeLow, { knockdown: true }),
      beast: step('B', 'GANE_TRUNK', 'Ivory Tusk & Trunk Gore', 'HORN_GORE', 'MID', 7, 7, 24, 30, -4, BOX.goreHorn, { vx: 4.2, launch: true }),
    },
    primaryChainName: 'Airavata Earthshaker',
    primaryChain: [
      step('F+P', 'GANE_C1', 'Juggernaut Open Palm', 'DRAGON_TWIN_PALM', 'MID', 7, 5, 19, 17, 0, BOX.lariat, { vx: 3.0 }),
      step('B', 'GANE_C2', 'Ivory Tusk Sky Lift', 'HORN_GORE', 'MID', 7, 6, 21, 22, -3, BOX.goreHorn, { vx: 3.8, launch: true }),
      step('D+B', 'GANE_C3', 'Giant Trunk Meteor Slam', 'GROUND_QUAKE', 'MID', 8, 7, 26, 32, -6, BOX.quakeLow, { vx: 3.2, push: 24, knockdown: true }),
    ],
    altChainName: 'Sacred Pillar Crush',
    altChain: [
      step('P', 'GANE_A1', 'Colossus Palm', 'DRAGON_TWIN_PALM', 'MID', 7, 5, 19, 17, -1, BOX.lariat),
      step('F+B', 'GANE_A2', 'Stampede Trunk Lariat', 'GRAPPLER_LARIAT', 'MID', 8, 6, 24, 29, 2, BOX.lariat, { vx: 5.8, push: 24, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'GANE_GANAPATI_ROAR', 'Ganapati Trunk Cyclone', 'GRAPPLER_LARIAT', 'MID', 8, 8, 26, 37, 1, BOX.clawWide, { vx: 6.2, push: 25, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'GANE_EARTHQUAKE', 'Continent Tremor Stomp', 'GROUND_QUAKE', 'LOW', 10, 6, 26, 28, -6, BOX.quakeLow, { knockdown: true }),
  },

  fang: {
    fighterId: 'fang',
    styleName: 'Quyền Đường Phố Sói Đỏ (feral Delinquent Brawling)',
    idleClip: 'IDLE_FERAL',
    posture: { torsoPitch: 0.22, torsoYaw: 0.16, guardLift: 0.04, armSpread: 0.1, kneeFlex: 0.14, bobHz: 1.26 },
    hurtboxProfile: { standW: 36, standH: 88, crouchH: 57 },
    openers: {
      P: step('P', 'FANG_BRAWL_JAB', 'Knuckle Duster Jab', 'PUNCH_1', 'HIGH', 4, 4, 13, 12, 1, BOX.jab, { vx: 3.0 }),
      K: step('K', 'FANG_STREET_KICK', 'Yakuza Punt Kick', 'HEAVY_KICK', 'MID', 6, 5, 19, 19, -3, BOX.midKick, { vx: 3.6 }),
      lowK: step('D+K', 'FANG_DIRTY_SWEEP', 'Gutter Boot Sweep', 'LOW_SWEEP', 'LOW', 6, 5, 21, 18, -7, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'FANG_SAVAGE_BITE', 'Crimson Wolf Haymaker', 'BOX_HOOK', 'MID', 6, 5, 20, 24, -4, BOX.clawMid, { vx: 5.2, knockdown: true }),
    },
    primaryChainName: 'Wild Delinquent Haymakers',
    primaryChain: [
      step('P', 'FANG_C1', 'Quick Street Jab', 'PUNCH_1', 'HIGH', 4, 3, 13, 11, 1, BOX.jab, { vx: 3.0 }),
      step('F+P', 'FANG_C2', 'Left Wild Haymaker', 'BOX_HOOK', 'MID', 5, 5, 17, 15, -1, BOX.hook, { vx: 4.2 }),
      step('F+P', 'FANG_C3', 'Right Overhand Smash', 'GRAPPLER_LARIAT', 'MID', 6, 5, 19, 17, -3, BOX.lariat, { vx: 4.8 }),
      step('U+B', 'FANG_C4', 'Crimson Fang Sky Upper', 'UPPER_FANG', 'MID', 6, 6, 23, 25, -6, BOX.upper, { vx: 5.0, launch: true }),
    ],
    altChainName: 'Alleyway Gut-Buster',
    altChain: [
      step('K', 'FANG_A1', 'Street Punt Kick', 'HEAVY_KICK', 'MID', 6, 5, 18, 16, -2, BOX.midKick),
      step('B', 'FANG_A2', 'Feral Wolf Headbutt', 'BOAR_STAMPEDE', 'MID', 6, 6, 21, 24, -3, BOX.shoulder, { vx: 6.2, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'FANG_BLAZING_RUSH', 'Blazing Wolf Knuckle', 'UPPER_FANG', 'MID', 6, 7, 23, 31, -3, BOX.upper, { vx: 8.2, launch: true }),
    },
    cmdSpecial: step('F+B', 'FANG_OVERHAND', 'Guard-Crushing Overhand', 'GRAPPLER_LARIAT', 'MID', 8, 5, 22, 26, 2, BOX.lariat, { vx: 6.0, knockdown: true }),
  },

  uranus: {
    fighterId: 'uranus',
    styleName: 'Siêu Thú Chimera Tối Thượng (Tylon Chimera Overdrive)',
    idleClip: 'IDLE_MYSTIC',
    posture: { torsoPitch: -0.04, torsoYaw: 0.16, guardLift: 0.2, armSpread: 0.22, kneeFlex: 0.04, bobHz: 1.1 },
    hurtboxProfile: { standW: 36, standH: 90, crouchH: 58 },
    openers: {
      P: step('P', 'URA_PULSE', 'Chimera Telekinetic Palm', 'DRAGON_TWIN_PALM', 'MID', 4, 4, 14, 13, 2, BOX.palm, { vx: 3.0 }),
      K: step('K', 'URA_LANCE_KICK', 'Valkyrie Heel Spear', 'SAVATE_CRESCENT', 'HIGH', 5, 5, 18, 20, -1, BOX.highKick, { vx: 3.8 }),
      lowK: step('D+K', 'URA_TAIL_WHIP', 'Serpent Tail Lash', 'TAIL_SWEEP', 'LOW', 5, 5, 20, 19, -5, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'URA_CHIMERA_WING', 'Chimera Horn & Wing Cleave', 'SPIN_SCYTHE', 'MID', 5, 6, 20, 26, -2, BOX.clawWide, { vx: 5.5, knockdown: true }),
    },
    primaryChainName: 'Omega Chimera Cataclysm',
    primaryChain: [
      step('B', 'URA_C1', 'Chimera Wing Ignition', 'SPIN_SCYTHE', 'MID', 5, 5, 17, 15, 0, BOX.clawMid, { vx: 3.8 }),
      step('K', 'URA_C2', 'Gale Spin Heel', 'SAVATE_CRESCENT', 'HIGH', 5, 4, 16, 15, -1, BOX.highKick, { vx: 4.0 }),
      step('P', 'URA_C3', 'Bio-Plasma Palm', 'KENPO_PALM', 'MID', 4, 5, 17, 16, 0, BOX.palm, { vx: 4.2 }),
      step('F+B', 'URA_C4', 'Chimera Railgun Burst', 'DRAGON_TWIN_PALM', 'MID', 6, 7, 23, 27, -4, BOX.longWhip, { vx: 6.5, push: 22, knockdown: true }),
    ],
    altChainName: 'Gorgon Sky Rupture',
    altChain: [
      step('P', 'URA_A1', 'Telekinetic Palm', 'DRAGON_TWIN_PALM', 'MID', 4, 4, 14, 13, 2, BOX.palm),
      step('U+B', 'URA_A2', 'Pegasus Wing Ascension', 'WING_ASCENSION', 'MID', 5, 7, 22, 26, -5, BOX.drillRise, { vy: -6.0, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'URA_GENOCIDE_WAVE', 'Chimera Genocide Beam', 'DRAGON_TWIN_PALM', 'MID', 6, 8, 24, 35, -1, BOX.longWhip, { vx: 5.0, push: 24, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'URA_HORN_RUSH', 'Baphomet Horn Charge', 'HORN_GORE', 'MID', 6, 6, 22, 27, -3, BOX.goreHorn, { vx: 8.2, launch: true }),
  },

  nagi: {
    fighterId: 'nagi',
    styleName: 'Song Kiếm Huyết Thú Spurious (Spurious Arm-Blade Duelist)',
    idleClip: 'IDLE_SHINOBI',
    posture: { torsoPitch: 0.14, torsoYaw: 0.2, guardLift: 0.08, armSpread: 0.12, kneeFlex: 0.12, bobHz: 1.3 },
    hurtboxProfile: { standW: 33, standH: 85, crouchH: 54 },
    openers: {
      P: step('P', 'NAGI_CUT', 'Quick Wrist-Blade Slash', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 11, 1, BOX.palm, { vx: 3.0 }),
      K: step('K', 'NAGI_THRUST_KICK', 'Crimson Snap Kick', 'HEAVY_KICK', 'MID', 5, 5, 18, 18, -2, BOX.midKick, { vx: 3.6 }),
      lowK: step('D+K', 'NAGI_LOW_SCYTHE', 'Low Anklet Sever', 'LOW_SWEEP', 'LOW', 5, 5, 20, 17, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'NAGI_SPURIOUS_X', 'Spurious Twin Blade Cross', 'SPIN_SCYTHE', 'MID', 5, 6, 20, 23, -3, BOX.clawWide, { vx: 5.0, knockdown: true }),
    },
    primaryChainName: 'Spurious Blade Tempest',
    primaryChain: [
      step('P', 'NAGI_C1', 'Forearm Edge Cut', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 10, 1, BOX.palm, { vx: 2.8 }),
      step('B', 'NAGI_C2', 'Spurious Cross Cleave', 'SPIN_SCYTHE', 'MID', 5, 5, 17, 15, -1, BOX.clawMid, { vx: 4.0 }),
      step('K', 'NAGI_C3', 'Spinning High Heel', 'SAVATE_CRESCENT', 'HIGH', 5, 4, 17, 15, -2, BOX.highKick, { vx: 4.2 }),
      step('F+B', 'NAGI_C4', 'Spiral Spurious Sever', 'DIVE_CLAW', 'MID', 6, 6, 22, 24, -5, BOX.longWhip, { vx: 7.2, push: 18, knockdown: true }),
    ],
    altChainName: 'Scarlet Vortex Launch',
    altChain: [
      step('D+K', 'NAGI_A1', 'Low Anklet Sever', 'LOW_SWEEP', 'LOW', 5, 5, 19, 14, -5, BOX.lowSweep),
      step('U+B', 'NAGI_A2', 'Rising Spurious Corkscrew', 'RISING_DRILL', 'MID', 5, 7, 22, 23, -6, BOX.drillRise, { vy: -5.4, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'NAGI_CRIMSON_EDGE', 'Spurious Guillotine Wave', 'SPIN_SCYTHE', 'MID', 5, 7, 22, 30, -3, BOX.longWhip, { vx: 8.4, push: 18, knockdown: true }),
    },
    cmdSpecial: step('U+B', 'NAGI_SKY_BLADE', 'Heavenward Blade Pillar', 'WING_ASCENSION', 'MID', 6, 6, 22, 23, -6, BOX.drillRise, { launch: true }),
  },

  jenny: {
    fighterId: 'jenny',
    styleName: 'Cước Pháp Giày Gót Nhọn Dơi Đêm (Nocturnal Savate Elegance)',
    idleClip: 'IDLE_SAVATE',
    posture: { torsoPitch: -0.02, torsoYaw: -0.24, guardLift: 0.14, armSpread: 0.08, kneeFlex: 0.04, bobHz: 1.12 },
    hurtboxProfile: { standW: 32, standH: 88, crouchH: 55 },
    openers: {
      P: step('P', 'JENNY_SLAP', 'Velvet Glove Slap', 'CAT_FLURRY', 'HIGH', 4, 3, 13, 10, 2, BOX.jab, { vx: 2.4 }),
      K: step('K', 'JENNY_STILETTO', 'Stiletto High Kick', 'SAVATE_CRESCENT', 'HIGH', 4, 5, 16, 18, 0, BOX.highKick, { vx: 3.6 }),
      lowK: step('D+K', 'JENNY_HEEL_SWEEP', 'Silk Heel Sweep', 'TAIL_SWEEP', 'LOW', 5, 5, 20, 16, -5, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'JENNY_BAT_GLIDE', 'Vampire Wing Drain Slash', 'WING_ASCENSION', 'MID', 5, 6, 20, 22, -3, BOX.clawWide, { vx: 5.2, knockdown: true }),
    },
    primaryChainName: 'Stiletto Midnight Sonata',
    primaryChain: [
      step('K', 'JENNY_C1', 'Savate Fouette Flick', 'SAVATE_CRESCENT', 'HIGH', 4, 4, 15, 11, 1, BOX.highKick, { vx: 3.2 }),
      step('F+K', 'JENNY_C2', 'Chasse Rib Side-Kick', 'HEAVY_KICK', 'MID', 5, 4, 16, 13, 0, BOX.midKick, { vx: 3.8 }),
      step('K', 'JENNY_C3', 'Pirouette Axe Heel', 'AXE_HEEL', 'MID', 5, 5, 18, 16, -2, BOX.axeKick, { vx: 4.0 }),
      step('U+B', 'JENNY_C4', 'Crimson Bat Cyclone', 'WING_ASCENSION', 'MID', 5, 7, 22, 23, -5, BOX.drillRise, { vx: 4.2, vy: -5.6, launch: true }),
    ],
    altChainName: 'Vampire Kiss Drain',
    altChain: [
      step('P', 'JENNY_A1', 'Velvet Slap', 'CAT_FLURRY', 'HIGH', 4, 3, 13, 10, 2, BOX.jab),
      step('K', 'JENNY_A2', 'Stiletto High Kick', 'SAVATE_CRESCENT', 'HIGH', 4, 5, 16, 14, 0, BOX.highKick),
      step('F+B', 'JENNY_A3', 'Nightwing Dive Talon', 'DIVE_CLAW', 'MID', 5, 6, 21, 22, -4, BOX.diveClaw, { vx: 7.0, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'K',
      ...step('QCF+K', 'JENNY_SKY_SYMPHONY', 'Eccentric Stiletto Barrage', 'SAVATE_CRESCENT', 'MID', 5, 8, 22, 29, -2, BOX.flipKick, { vx: 7.8, push: 16, knockdown: true }),
    },
    cmdSpecial: step('F+K', 'JENNY_DROP_HEEL', 'High-Heel Guillotine', 'AXE_HEEL', 'MID', 7, 5, 20, 22, 1, BOX.axeKick, { vx: 4.8, knockdown: true }),
  },

  kohryu: {
    fighterId: 'kohryu',
    styleName: 'Cơ Khí Nhẫn Thuật Thiết Thử (Cybernetic Iron-Mole Ninpo)',
    idleClip: 'IDLE_SHINOBI',
    posture: { torsoPitch: 0.28, torsoYaw: 0.18, guardLift: -0.02, armSpread: 0.22, kneeFlex: 0.22, bobHz: 0.9 },
    hurtboxProfile: { standW: 36, standH: 83, crouchH: 52 },
    openers: {
      P: step('P', 'KOH_PISTON', 'Hydraulic Piston Chop', 'SHINOBI_SLASH', 'MID', 4, 4, 13, 12, 1, BOX.palm, { vx: 2.8 }),
      K: step('K', 'KOH_STEEL_KICK', ' Alloy Shin Kick', 'HEAVY_KICK', 'MID', 5, 5, 18, 19, -3, BOX.midKick, { vx: 3.4 }),
      lowK: step('D+K', 'KOH_ROTOR_SWEEP', 'Servo Rotor Low Sweep', 'LOW_SWEEP', 'LOW', 5, 6, 21, 18, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'KOH_IRON_DRILL', 'Iron Mole Auger Claw', 'RISING_DRILL', 'MID', 5, 6, 21, 25, -4, BOX.clawMid, { vx: 5.4, knockdown: true }),
    },
    primaryChainName: 'Cyber Auger Overdrive',
    primaryChain: [
      step('P', 'KOH_C1', 'Piston Knife-Hand', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 11, 1, BOX.jab, { vx: 2.8 }),
      step('P', 'KOH_C2', 'Titanium Elbow Piston', 'BOX_HOOK', 'MID', 4, 4, 15, 13, 0, BOX.hook, { vx: 3.4 }),
      step('D+K', 'KOH_C3', 'Rotary Saw Sweep', 'LOW_SWEEP', 'LOW', 5, 5, 19, 15, -5, BOX.lowSweep, { vx: 4.0 }),
      step('F+B', 'KOH_C4', 'Hyper Iron Drill Thrust', 'DIVE_CLAW', 'MID', 6, 7, 23, 26, -5, BOX.longWhip, { vx: 8.2, push: 19, knockdown: true }),
    ],
    altChainName: 'Vertical Drill Silo',
    altChain: [
      step('K', 'KOH_A1', 'Alloy Shin Kick', 'HEAVY_KICK', 'MID', 5, 5, 17, 15, -2, BOX.midKick),
      step('U+B', 'KOH_A2', 'Anti-Air Iron Auger', 'RISING_DRILL', 'MID', 5, 7, 23, 25, -7, BOX.drillRise, { vy: -5.8, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'KOH_MISSILE_DRILL', 'Mecha-Mole Torpedo', 'DIVE_CLAW', 'MID', 5, 8, 23, 32, -4, BOX.diveClaw, { vx: 9.5, push: 20, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'KOH_QUAKE_DRILL', 'Subterranean Drill Quake', 'GROUND_QUAKE', 'LOW', 8, 6, 24, 24, -6, BOX.quakeLow, { knockdown: true }),
  },

  bakuryu1: {
    fighterId: 'bakuryu1',
    styleName: 'Cổ Lưu Ám Nhẫn Kato (Kato Old-School Shadow Ninpo)',
    idleClip: 'IDLE_SHINOBI',
    posture: { torsoPitch: 0.32, torsoYaw: -0.18, guardLift: -0.08, armSpread: 0.16, kneeFlex: 0.26, bobHz: 1.16 },
    hurtboxProfile: { standW: 34, standH: 82, crouchH: 51 },
    openers: {
      P: step('P', 'KATO_CHOP', 'Throat Nerve Strike', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 11, 1, BOX.jab, { vx: 3.0 }),
      K: step('K', 'KATO_SIDE_KICK', 'Kato Shadow Side Kick', 'HEAVY_KICK', 'MID', 5, 5, 18, 18, -2, BOX.midKick, { vx: 3.6 }),
      lowK: step('D+K', 'KATO_ANKLE_HOOK', 'Old Ninpo Scythe Sweep', 'TAIL_SWEEP', 'LOW', 5, 5, 20, 17, -6, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'KATO_MOLE_RIP', ' venomous Mole Ripper', 'TIGER_REND', 'MID', 5, 6, 20, 23, -4, BOX.clawMid, { vx: 5.0, knockdown: true }),
    },
    primaryChainName: 'Kato Forbidden Assassination',
    primaryChain: [
      step('K', 'KATO_C1', 'Shinobi Lead Kick', 'HEAVY_KICK', 'MID', 5, 4, 15, 12, 0, BOX.midKick, { vx: 3.4 }),
      step('P', 'KATO_C2', 'Poison Nerve Chop', 'SHINOBI_SLASH', 'HIGH', 4, 4, 15, 12, 0, BOX.palm, { vx: 3.2 }),
      step('D+K', 'KATO_C3', 'Shadow Leg Hook', 'TAIL_SWEEP', 'LOW', 5, 5, 18, 15, -5, BOX.lowSweep, { vx: 4.0 }),
      step('B', 'KATO_C4', 'Kato Phantom Claw Drop', 'DIVE_CLAW', 'MID', 6, 6, 22, 24, -5, BOX.diveClaw, { vx: 6.8, knockdown: true }),
    ],
    altChainName: 'Phantom Ceiling Ascent',
    altChain: [
      step('P', 'KATO_A1', 'Throat Strike', 'SHINOBI_SLASH', 'HIGH', 4, 3, 13, 11, 1, BOX.jab),
      step('U+B', 'KATO_A2', 'Kato Spiral Fang Rise', 'RISING_DRILL', 'MID', 5, 7, 22, 23, -6, BOX.drillRise, { vy: -5.5, launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'KATO_SHADOW_FANG', 'Phantom Mole Assassinate', 'SHINOBI_SLASH', 'MID', 5, 7, 22, 30, -3, BOX.clawWide, { vx: 8.8, push: 16, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'KATO_TUNNEL_LUNGE', 'Burrowing Claw Ambush', 'DIVE_CLAW', 'LOW', 7, 6, 22, 23, -5, BOX.lowSweep, { vx: 7.0, knockdown: true }),
  },

  fox: {
    fighterId: 'fox',
    styleName: 'Ám Sát Hồ Ly Điệu Đà (Flamboyant Fox Assassin Arts)',
    idleClip: 'IDLE_SAVATE',
    posture: { torsoPitch: -0.03, torsoYaw: 0.25, guardLift: 0.16, armSpread: 0.1, kneeFlex: 0.06, bobHz: 1.32 },
    hurtboxProfile: { standW: 33, standH: 87, crouchH: 55 },
    openers: {
      P: step('P', 'FOX_NEEDLE', 'Manicure Needle Slash', 'CAT_FLURRY', 'HIGH', 4, 3, 12, 10, 2, BOX.jab, { vx: 2.8 }),
      K: step('K', 'FOX_WHIP', 'Elegant Fox Whip Kick', 'SAVATE_CRESCENT', 'HIGH', 4, 5, 17, 17, 0, BOX.highKick, { vx: 3.8 }),
      lowK: step('D+K', 'FOX_SLIDE', 'Silky Tail Low Slide', 'TAIL_SWEEP', 'LOW', 5, 5, 20, 16, -5, BOX.lowSweep, { vx: 4.6, knockdown: true }),
      beast: step('B', 'FOX_THROAT_CUT', 'Crimson Vixen Slash', 'SPIN_SCYTHE', 'MID', 5, 6, 20, 22, -3, BOX.clawMid, { vx: 5.2, knockdown: true }),
    },
    primaryChainName: 'Rouge Fox Pirouette',
    primaryChain: [
      step('K', 'FOX_C1', 'Graceful High Flick', 'SAVATE_CRESCENT', 'HIGH', 4, 4, 15, 11, 1, BOX.highKick, { vx: 3.2 }),
      step('P', 'FOX_C2', 'Twin Needle Backhand', 'CAT_FLURRY', 'HIGH', 4, 4, 14, 11, 1, BOX.palm, { vx: 3.2 }),
      step('F+K', 'FOX_C3', 'Pirouette Axe Heel', 'AXE_HEEL', 'MID', 5, 5, 18, 16, -2, BOX.axeKick, { vx: 4.4 }),
      step('B', 'FOX_C4', 'Crimson Fox Throat Rip', 'SPIN_SCYTHE', 'MID', 5, 6, 21, 23, -5, BOX.clawWide, { vx: 5.8, launch: true }),
    ],
    altChainName: 'perfume Low-High Feint',
    altChain: [
      step('D+K', 'FOX_A1', 'Silky Low Slide', 'TAIL_SWEEP', 'LOW', 5, 5, 19, 14, -5, BOX.lowSweep),
      step('F+B', 'FOX_A2', 'Fox Somersault Slash', 'ACROBAT_FLIP_KICK', 'MID', 5, 6, 21, 22, -4, BOX.flipKick, { launch: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'K',
      ...step('QCF+K', 'FOX_MIRAGE_WALTZ', 'Scarlet Fox Waltz', 'ACROBAT_FLIP_KICK', 'MID', 5, 7, 22, 28, -2, BOX.flipKick, { vx: 8.0, vy: -3.8, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'FOX_PINWHEEL', 'Cartwheel Vixen Talon', 'SPIN_SCYTHE', 'MID', 6, 6, 21, 23, -3, BOX.clawWide, { vx: 6.4, knockdown: true }),
  },

  mitsuko: {
    fighterId: 'mitsuko',
    styleName: 'Thiết Đầu Lợn Rừng Càn Quét (Wild Boar Sumo Stampede)',
    idleClip: 'IDLE_GRAPPLER',
    posture: { torsoPitch: 0.22, torsoYaw: -0.06, guardLift: -0.02, armSpread: 0.24, kneeFlex: 0.22, bobHz: 0.8 },
    hurtboxProfile: { standW: 44, standH: 90, crouchH: 60 },
    openers: {
      P: step('P', 'MITS_HARITE', 'Mother Sumo Harite Slap', 'KENPO_PALM', 'HIGH', 6, 5, 18, 16, 0, BOX.lariat, { vx: 2.8 }),
      K: step('K', 'MITS_SHIKO', 'Boar Shiko Stomp', 'GROUND_QUAKE', 'LOW', 7, 5, 22, 21, -4, BOX.quakeLow, { vx: 2.4 }),
      lowK: step('D+K', 'MITS_HOOF_SWEEP', 'Wild Hoof Plow', 'LOW_SWEEP', 'LOW', 7, 6, 23, 20, -7, BOX.quakeLow, { knockdown: true }),
      beast: step('B', 'MITS_TUSK_CHARGE', 'Raging Boar Tusk Charge', 'BOAR_STAMPEDE', 'MID', 6, 7, 23, 28, -3, BOX.goreHorn, { vx: 7.2, knockdown: true }),
    },
    primaryChainName: 'Mother Boar Full Stampede',
    primaryChain: [
      step('P', 'MITS_C1', 'Heavy Harite Palm', 'KENPO_PALM', 'MID', 6, 4, 17, 15, 0, BOX.palm, { vx: 2.8 }),
      step('B', 'MITS_C2', 'Twin Tusk Skyward Gore', 'HORN_GORE', 'MID', 6, 6, 20, 21, -3, BOX.goreHorn, { vx: 4.2, launch: true }),
      step('F+B', 'MITS_C3', 'Unstoppable Boar Train', 'BOAR_STAMPEDE', 'MID', 7, 8, 25, 31, -4, BOX.lariat, { vx: 8.6, push: 24, knockdown: true }),
    ],
    altChainName: 'Dinner-Table Flip',
    altChain: [
      step('D+K', 'MITS_A1', 'Hoof Plow', 'LOW_SWEEP', 'LOW', 7, 5, 21, 17, -6, BOX.quakeLow),
      step('B', 'MITS_A2', 'Skull-Cracker Headbutt', 'BOAR_STAMPEDE', 'MID', 6, 7, 23, 27, -2, BOX.shoulder, { vx: 6.8, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'MITS_EXPRESS_RUSH', 'Boar Express Bulldozer', 'BOAR_STAMPEDE', 'MID', 6, 9, 25, 35, -2, BOX.lariat, { vx: 9.8, push: 25, knockdown: true }),
    },
    cmdSpecial: step('F+P', 'MITS_BELLY_BUMP', 'Iron Apron Shoulder Check', 'BAJI_SHOULDER', 'MID', 6, 5, 20, 24, 2, BOX.shoulder, { vx: 5.5, push: 18, knockdown: true }),
  },

  greg: {
    fighterId: 'greg',
    styleName: 'Đô Vật Xiếc Khỉ Đột (Circus Silverback Power Wrestling)',
    idleClip: 'IDLE_GRAPPLER',
    posture: { torsoPitch: 0.28, torsoYaw: 0.1, guardLift: -0.06, armSpread: 0.32, kneeFlex: 0.24, bobHz: 0.76 },
    hurtboxProfile: { standW: 45, standH: 93, crouchH: 62 },
    openers: {
      P: step('P', 'GREG_CLUB', 'Silverback Club Fist', 'GRAPPLER_LARIAT', 'MID', 6, 5, 18, 17, -1, BOX.lariat, { vx: 2.6 }),
      K: step('K', 'GREG_DROPKICK', 'Circus Drop Kick', 'HEAVY_KICK', 'MID', 7, 6, 22, 22, -4, BOX.midKick, { vx: 4.0 }),
      lowK: step('D+K', 'GREG_KNUCKLE_SWEEP', 'Gorilla Knuckle Drag', 'GROUND_QUAKE', 'LOW', 7, 6, 23, 20, -7, BOX.quakeLow, { knockdown: true }),
      beast: step('B', 'GREG_LARIAT', 'King Gorilla Cyclone Lariat', 'GRAPPLER_LARIAT', 'MID', 6, 7, 23, 28, -3, BOX.lariat, { vx: 5.4, knockdown: true }),
    },
    primaryChainName: 'Big-Top Silverback Slam',
    primaryChain: [
      step('F+P', 'GREG_C1', 'Double Hammer Smash', 'GRAPPLER_LARIAT', 'MID', 6, 5, 18, 17, 0, BOX.lariat, { vx: 3.2 }),
      step('D+P', 'GREG_C2', 'Low Ape Knuckle Scoop', 'GROUND_QUAKE', 'LOW', 7, 5, 20, 18, -5, BOX.quakeLow, { vx: 3.4 }),
      step('B', 'GREG_C3', 'Silverback Hurricane Lariat', 'SPIN_SCYTHE', 'MID', 7, 7, 25, 31, -4, BOX.clawWide, { vx: 6.2, push: 23, launch: true }),
    ],
    altChainName: 'Ringmaster Giant Swing',
    altChain: [
      step('P', 'GREG_A1', 'Club Fist', 'GRAPPLER_LARIAT', 'MID', 6, 5, 18, 17, -1, BOX.lariat),
      step('U+B', 'GREG_A2', 'Ape Skyward Uppercut', 'UPPER_FANG', 'MID', 7, 6, 24, 28, -6, BOX.upper, { launch: true, launchVy: -9.4 }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'GREG_WILD_SWING', 'Circus Megaton Lariat', 'GRAPPLER_LARIAT', 'MID', 7, 8, 25, 35, 1, BOX.clawWide, { vx: 7.4, push: 24, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'GREG_CHEST_DRUM', 'Silverback Ground Pound', 'GROUND_QUAKE', 'LOW', 9, 6, 25, 27, -6, BOX.quakeLow, { knockdown: true }),
  },

  mana: {
    fighterId: 'mana',
    styleName: 'Thần Vũ Vu Nữ Cửu Vĩ Hồ (Shrine Miko Nine-Tail Arts)',
    idleClip: 'IDLE_MYSTIC',
    posture: { torsoPitch: 0.05, torsoYaw: 0.12, guardLift: 0.18, armSpread: 0.04, kneeFlex: 0.08, bobHz: 1.36 },
    hurtboxProfile: { standW: 30, standH: 76, crouchH: 48 },
    openers: {
      P: step('P', 'MANA_OFUDA', 'Sacred Ofuda Seal Palm', 'KENPO_PALM', 'MID', 4, 4, 13, 10, 2, BOX.palm, { vx: 2.4 }),
      K: step('K', 'MANA_DANCE_KICK', 'Kagura Bell Kick', 'SAVATE_CRESCENT', 'MID', 5, 4, 16, 15, 0, BOX.midKick, { vx: 3.2 }),
      lowK: step('D+K', 'MANA_TAIL_FAN', 'Nine-Tail Low Brush', 'TAIL_SWEEP', 'LOW', 5, 5, 19, 15, -5, BOX.lowSweep, { knockdown: true }),
      beast: step('B', 'MANA_KITSUNE_FIRE', 'Kitsune Nine-Tail Burst', 'SPIN_SCYTHE', 'MID', 5, 6, 20, 22, -2, BOX.clawWide, { vx: 4.4, knockdown: true }),
    },
    primaryChainName: 'Kagura Nine-Tail Benediction',
    primaryChain: [
      step('P', 'MANA_C1', 'Purifying Seal Palm', 'KENPO_PALM', 'MID', 4, 3, 13, 9, 2, BOX.palm, { vx: 2.4 }),
      step('K', 'MANA_C2', 'Shrine Maiden Spin Kick', 'SAVATE_CRESCENT', 'MID', 4, 4, 15, 12, 0, BOX.midKick, { vx: 3.2 }),
      step('B', 'MANA_C3', 'Golden Nine-Tail Wheel', 'SPIN_SCYTHE', 'MID', 5, 6, 18, 16, -2, BOX.clawWide, { vx: 4.0 }),
      step('U+B', 'MANA_C4', 'Celestial Fox Ascension', 'WING_ASCENSION', 'MID', 5, 7, 22, 23, -5, BOX.drillRise, { vx: 3.8, vy: -5.4, launch: true }),
    ],
    altChainName: 'Inari Foxfire Sweep',
    altChain: [
      step('D+K', 'MANA_A1', 'Nine-Tail Low Brush', 'TAIL_SWEEP', 'LOW', 5, 5, 18, 14, -4, BOX.lowSweep),
      step('F+B', 'MANA_A2', 'Foxfire Talisman Surge', 'DRAGON_TWIN_PALM', 'MID', 6, 6, 21, 22, -2, BOX.longWhip, { vx: 5.2, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'B',
      ...step('QCF+B', 'MANA_TAMAMO_SEAL', 'Tamamo Foxfire Storm', 'SPIN_SCYTHE', 'MID', 5, 8, 23, 29, -1, BOX.longWhip, { vx: 6.4, push: 19, knockdown: true }),
    },
    cmdSpecial: step('F+B', 'MANA_SPIRIT_WARD', 'Sacred Barrier Repulse', 'DRAGON_TWIN_PALM', 'MID', 6, 6, 20, 21, 2, BOX.clawWide, { push: 22, knockdown: true }),
  },

  ryoho: {
    fighterId: 'ryoho',
    styleName: 'Chân Long Thần Chưởng (Hidden Dragon Monk Palm)',
    idleClip: 'IDLE_MYSTIC',
    posture: { torsoPitch: 0.08, torsoYaw: -0.16, guardLift: 0.12, armSpread: 0.2, kneeFlex: 0.14, bobHz: 0.78 },
    hurtboxProfile: { standW: 40, standH: 91, crouchH: 59 },
    openers: {
      P: step('P', 'RYO_IRON_PALM', 'Monk Iron Dragon Palm', 'DRAGON_TWIN_PALM', 'MID', 5, 5, 16, 15, 1, BOX.palm, { vx: 2.8 }),
      K: step('K', 'RYO_SWEEP_KICK', 'Temple Pillar Kick', 'HEAVY_KICK', 'MID', 6, 5, 20, 20, -2, BOX.midKick, { vx: 3.2 }),
      lowK: step('D+K', 'RYO_DRAGON_TAIL', 'Coiling Dragon Tail Sweep', 'TAIL_SWEEP', 'LOW', 7, 5, 22, 20, -6, BOX.quakeLow, { knockdown: true }),
      beast: step('B', 'RYO_HORN_ASCEND', 'Imperial Dragon Claw', 'DRAGON_TWIN_PALM', 'MID', 6, 6, 22, 27, -3, BOX.clawWide, { vx: 4.8, knockdown: true }),
    },
    primaryChainName: 'Ascending Imperial Dragon',
    primaryChain: [
      step('F+P', 'RYO_C1', 'Advancing Monk Palm', 'KENPO_PALM', 'MID', 5, 4, 15, 14, 1, BOX.palm, { vx: 3.4 }),
      step('K', 'RYO_C2', 'Crescent Scale Kick', 'SAVATE_CRESCENT', 'HIGH', 5, 5, 17, 16, -1, BOX.highKick, { vx: 3.6 }),
      step('F+P', 'RYO_C3', 'Twin Dragon Qigong Palm', 'DRAGON_TWIN_PALM', 'MID', 6, 5, 19, 19, 0, BOX.lariat, { vx: 4.4 }),
      step('B', 'RYO_C4', 'Heaven-Piercing Dragon Horn', 'WING_ASCENSION', 'MID', 6, 7, 24, 29, -5, BOX.drillRise, { vx: 4.8, vy: -5.2, launch: true }),
    ],
    altChainName: 'Earth-Shaking Dragon Coil',
    altChain: [
      step('D+K', 'RYO_A1', 'Dragon Tail Sweep', 'TAIL_SWEEP', 'LOW', 7, 5, 21, 18, -6, BOX.quakeLow),
      step('F+B', 'RYO_A2', 'Roaring Dragon Breath Palm', 'DRAGON_TWIN_PALM', 'MID', 7, 7, 24, 29, 1, BOX.longWhip, { vx: 5.5, push: 24, knockdown: true }),
    ],
    qcfSpecial: {
      motion: 'QCF',
      button: 'P',
      ...step('QCF+P', 'RYO_SORYU_HA', 'Soryu Twin Dragon Wave', 'DRAGON_TWIN_PALM', 'MID', 6, 8, 24, 36, 1, BOX.longWhip, { vx: 6.8, push: 25, knockdown: true }),
    },
    cmdSpecial: step('D+B', 'RYO_SCALE_QUAKE', 'Dragon Scale Earth Stomp', 'GROUND_QUAKE', 'LOW', 9, 6, 25, 27, -5, BOX.quakeLow, { knockdown: true }),
  },
};

export function getFighterComboProfile(fighterId) {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId;
  return FIGHTER_COMBO_PROFILES[cleanId] || FIGHTER_COMBO_PROFILES.yugo;
}

/**
 * Formats an abstract move token ('P', 'F+P', 'D+K', 'U+B', 'QCF+P', 'QCF+B') into controller-specific
 * badges/labels for Xbox Series, PlayStation DualSense, Nintendo Switch Pro, or Keyboard.
 */
export const CONTROLLER_GLYPH_MAPS = {
  xbox: {
    label: 'Xbox (XInput)',
    P: 'X',
    K: 'A',
    B: 'B',
    G: 'LB',
    THROW: 'Y',
    DRIVE: 'RB',
    SPECIAL: 'RT',
  },
  playstation: {
    label: 'PlayStation (DualSense / DS4)',
    P: '□',
    K: '×',
    B: '○',
    G: 'L1',
    THROW: '△',
    DRIVE: 'R1',
    SPECIAL: 'R2',
  },
  switch: {
    label: 'Nintendo Switch Pro',
    P: 'Y',
    K: 'B',
    B: 'A',
    G: 'L',
    THROW: 'X',
    DRIVE: 'R',
    SPECIAL: 'ZR',
  },
  keyboard: {
    label: 'Bàn Phím PC',
    P: 'Z',
    K: 'X',
    B: 'C',
    G: 'Q',
    THROW: '→+Q',
    DRIVE: 'V',
    SPECIAL: '↓↘→+C',
  },
};

export function formatComboTokenForDevice(token, device = 'xbox') {
  const glyphs = CONTROLLER_GLYPH_MAPS[device] || CONTROLLER_GLYPH_MAPS.xbox;
  return String(token)
    .replace(/^QCF\+/, '↓↘→ + ')
    .replace(/^QCB\+/, '↓↙← + ')
    .replace(/^F\+/, '→ + ')
    .replace(/^B\+/, '← + ')
    .replace(/^D\+/, '↓ + ')
    .replace(/^U\+/, '↑ + ')
    .replace(/\bP\b/g, glyphs.P)
    .replace(/\bK\b/g, glyphs.K)
    .replace(/\bB\b/g, glyphs.B)
    .replace(/\bG\b/g, glyphs.G);
}

export function formatChainForDevice(chainSteps, device = 'xbox') {
  return (chainSteps || []).map((s) => formatComboTokenForDevice(s.input, device)).join('  ▸  ');
}
