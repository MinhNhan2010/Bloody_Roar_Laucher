/**
 * Bloody Roar Zoanthrope Kumite — 60 Hz Fighting Simulation, CPU AI & Canvas Renderer.
 * Zero external dependencies; shared across Web UI, Node.js tests, and interactive artifacts.
 */

import { getFighterComboProfile } from './fighterCombos.js';

export const ARENA_WIDTH = 860;
export const ARENA_HEIGHT = 330;
export const ARENA_LEFT = 46;
export const ARENA_RIGHT = 814;
export const GROUND_Y = 266;
export const MAX_HP = 240;
export const WALL_MAX_HP = 256; // 0x100 from Bloody Roar Extreme

export const KUMITE_FIGHTERS = [
  {
    id: 'yugo',
    name: 'Yugo Ogami',
    beast: 'Wolf',
    era: 'BR1',
    color: '#d9261c',
    beastColor: '#f59e0b',
    speed: 4.8,
    reach: 70,
    power: 1.0,
    driveName: 'Spiral Fang',
  },
  {
    id: 'long',
    name: 'Long (Shin)',
    beast: 'Tiger',
    era: 'BR1',
    color: '#ea580c',
    beastColor: '#fbbf24',
    speed: 4.9,
    reach: 72,
    power: 1.02,
    driveName: 'Zenith Furor',
  },
  {
    id: 'shenlong',
    name: 'Shenlong',
    beast: 'Blood Tiger',
    era: 'BR2',
    color: '#b91c1c',
    beastColor: '#ef4444',
    speed: 5.0,
    reach: 74,
    power: 1.1,
    driveName: 'Tiger Darkness',
  },
  {
    id: 'bakuryu',
    name: 'Bakuryu',
    beast: 'Mole',
    era: 'BR2',
    color: '#475569',
    beastColor: '#38bdf8',
    speed: 5.6,
    reach: 64,
    power: 0.94,
    driveName: 'Smoking Cannon',
  },
  {
    id: 'uriko',
    name: 'Uriko',
    beast: 'Half-Beast',
    era: 'BR2',
    color: '#e11d48',
    beastColor: '#fb7185',
    speed: 5.5,
    reach: 62,
    power: 0.92,
    driveName: 'Cat Pounce Barrage',
  },
  {
    id: 'stun',
    name: 'Stun',
    beast: 'Insect',
    era: 'BR2',
    color: '#059669',
    beastColor: '#34d399',
    speed: 4.0,
    reach: 80,
    power: 1.2,
    driveName: 'VTOL Bash',
  },
  {
    id: 'xion',
    name: 'Xion',
    beast: 'Unborn',
    era: 'BR3',
    color: '#991b1b',
    beastColor: '#f97316',
    speed: 5.1,
    reach: 78,
    power: 1.08,
    driveName: 'Chaos Burst',
  },
  {
    id: 'cronos',
    name: 'Cronos',
    beast: 'Phoenix',
    era: 'Extreme',
    color: '#b45309',
    beastColor: '#fde047',
    speed: 5.2,
    reach: 73,
    power: 1.06,
    driveName: 'Phoenix Talon',
  },
  {
    id: 'reiji',
    name: 'Reiji',
    beast: 'Crow',
    era: 'BR4',
    color: '#334155',
    beastColor: '#f87171',
    speed: 5.4,
    reach: 74,
    power: 1.12,
    driveName: 'Yatagarasu Dive',
  },
  {
    id: 'gado',
    name: 'Alan Gado',
    beast: 'Lion',
    era: 'BR1',
    color: '#b45309',
    beastColor: '#f59e0b',
    speed: 4.5,
    reach: 78,
    power: 1.14,
    driveName: 'G-Cannon',
  },
  {
    id: 'alice',
    name: 'Alice Tsukagami',
    beast: 'Rabbit',
    era: 'BR1',
    color: '#db2777',
    beastColor: '#fbcfe8',
    speed: 5.5,
    reach: 66,
    power: 0.95,
    driveName: 'Jumping Rabbit',
  },
  {
    id: 'shina',
    name: 'Shina (Marvel)',
    beast: 'Leopard',
    era: 'BR2',
    color: '#166534',
    beastColor: '#4ade80',
    speed: 5.3,
    reach: 72,
    power: 1.05,
    driveName: 'Cross Blade',
  },
  {
    id: 'busuzima',
    name: 'Busuzima',
    beast: 'Chameleon',
    era: 'BR2',
    color: '#0f766e',
    beastColor: '#2dd4bf',
    speed: 5.1,
    reach: 76,
    power: 0.96,
    driveName: 'Chameleon Mirage',
  },
  {
    id: 'ganesha',
    name: 'Ganesha',
    beast: 'Elephant',
    era: 'Extreme',
    color: '#78350f',
    beastColor: '#fbbf24',
    speed: 3.9,
    reach: 84,
    power: 1.24,
    driveName: 'Big Trunk Slam',
  },
  {
    id: 'fang',
    name: 'Fang',
    beast: 'Wolf',
    era: 'Extreme',
    color: '#dc2626',
    beastColor: '#fef08a',
    speed: 5.1,
    reach: 72,
    power: 1.08,
    driveName: 'Crimson Fang',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    beast: 'Chimera',
    era: 'BR3',
    color: '#7f1d1d',
    beastColor: '#f43f5e',
    speed: 5.3,
    reach: 82,
    power: 1.18,
    driveName: 'Chimera Genocide',
  },
  {
    id: 'nagi',
    name: 'Nagi Kirishima',
    beast: 'Spurious',
    era: 'BR4',
    color: '#be123c',
    beastColor: '#fda4af',
    speed: 5.3,
    reach: 74,
    power: 1.04,
    driveName: 'Spurious Blade',
  },
  {
    id: 'jenny',
    name: 'Jenny Burtory',
    beast: 'Bat',
    era: 'BR2',
    color: '#9f1239',
    beastColor: '#f43f5e',
    speed: 5.4,
    reach: 72,
    power: 0.98,
    driveName: 'Crimson Temptation',
  },
  {
    id: 'kohryu',
    name: 'Kohryu',
    beast: 'Iron Mole',
    era: 'BR3',
    color: '#475569',
    beastColor: '#ef4444',
    speed: 5.3,
    reach: 68,
    power: 1.06,
    driveName: 'Iron Drill Barrage',
  },
  {
    id: 'bakuryu1',
    name: 'Bakuryu (Ryuzo Kato)',
    beast: 'Mole',
    era: 'BR1',
    color: '#312e81',
    beastColor: '#f59e0b',
    speed: 5.4,
    reach: 66,
    power: 1.02,
    driveName: 'Kato Mirage Drop',
  },
  {
    id: 'fox',
    name: 'Hans "Fox" Taubemann',
    beast: 'Fox',
    era: 'BR1',
    color: '#a21caf',
    beastColor: '#fb923c',
    speed: 5.5,
    reach: 68,
    power: 0.96,
    driveName: 'Crimson Fox Edge',
  },
  {
    id: 'mitsuko',
    name: 'Mitsuko Nonomura',
    beast: 'Boar',
    era: 'BR1',
    color: '#1e40af',
    beastColor: '#f97316',
    speed: 4.1,
    reach: 78,
    power: 1.22,
    driveName: 'Mother Boar Rush',
  },
  {
    id: 'greg',
    name: 'Gregory Jones',
    beast: 'Gorilla',
    era: 'BR1',
    color: '#991b1b',
    beastColor: '#eab308',
    speed: 4.2,
    reach: 82,
    power: 1.2,
    driveName: 'Big Circus Lariat',
  },
  {
    id: 'mana',
    name: 'Mana',
    beast: 'Nine-Tailed Fox',
    era: 'BR4',
    color: '#be123c',
    beastColor: '#fb7185',
    speed: 5.4,
    reach: 70,
    power: 1.0,
    driveName: 'Fox Spirit Seal',
  },
  {
    id: 'ryoho',
    name: 'Ryoho',
    beast: 'Dragon',
    era: 'BR4',
    color: '#312e81',
    beastColor: '#fbbf24',
    speed: 4.6,
    reach: 84,
    power: 1.22,
    driveName: 'Dragon Flame Breath',
  },
];

const GAME_FIGHTER_IDS = {
  br1: ['yugo', 'alice', 'long', 'gado', 'bakuryu1', 'fox', 'mitsuko', 'greg', 'uriko'],
  br2: ['yugo', 'alice', 'long', 'gado', 'bakuryu', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong'],
  br3: ['yugo', 'alice', 'long', 'gado', 'bakuryu', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong', 'kohryu', 'xion', 'uranus'],
  brextreme: ['yugo', 'alice', 'long', 'gado', 'bakuryu', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong', 'kohryu', 'xion', 'uranus', 'cronos', 'ganesha', 'fang'],
  br4: ['yugo', 'alice', 'long', 'gado', 'bakuryu', 'uriko', 'stun', 'shina', 'jenny', 'busuzima', 'shenlong', 'kohryu', 'xion', 'uranus', 'nagi', 'reiji', 'mana', 'ryoho'],
};

export const ARCADE_LADDER_STAGES = [
  { stage: 1, gameLabel: 'Bloody Roar 1 (PS1)', fighterId: 'yugo', cpuName: 'CPU Yugo (BR1)', difficulty: 'easy' },
  { stage: 2, gameLabel: 'Bloody Roar II (PS1)', fighterId: 'shenlong', cpuName: 'CPU Shenlong (BR2)', difficulty: 'normal' },
  { stage: 3, gameLabel: 'Bloody Roar 3 (PS2)', fighterId: 'xion', cpuName: 'CPU Xion (BR3)', difficulty: 'normal' },
  { stage: 4, gameLabel: 'Primal Fury / Extreme', fighterId: 'cronos', cpuName: 'CPU Cronos (Extreme)', difficulty: 'hard' },
  { stage: 5, gameLabel: 'Bloody Roar 4 (Final Boss)', fighterId: 'reiji', cpuName: 'BOSS Reiji (BR4)', difficulty: 'hard' },
];

export function getKumiteFighter(id) {
  const normalizedId = id === 'bakuryu2' ? 'bakuryu' : id;
  return KUMITE_FIGHTERS.find((f) => f.id === normalizedId) || KUMITE_FIGHTERS[0];
}

export function getFightersForGame(gameId) {
  const ids = GAME_FIGHTER_IDS[gameId];
  if (!ids) return KUMITE_FIGHTERS;
  return ids.map((id) => getKumiteFighter(id));
}

function createFighterState(slot, fighterId, label, x, facing) {
  const cleanId = getKumiteFighter(fighterId).id;
  const profile = getFighterComboProfile(cleanId);
  return {
    slot,
    fighterId: cleanId,
    label: label || getKumiteFighter(cleanId).name,
    x,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing, // 1 right, -1 left
    hp: MAX_HP,
    recoverableHp: MAX_HP,
    beastGauge: 55, // Start with half beast gauge like Arcade BR2/3
    isBeast: false,
    state: 'idle', // idle | walk | crouch | jump | attack | guard | blockstun | hitstun | knockdown | transform | drive
    stateFrame: 0,
    stunFramesTotal: 17,
    crouchingGuard: false,
    idleClip: profile.idleClip || 'idle',
    moveName: '',
    moveLabel: '',
    moveClip: '',
    moveHitLevel: 'MID', // HIGH | MID | LOW | THROW
    moveHitChecked: false,
    moveStartup: 0,
    moveActive: 0,
    moveTotal: 0,
    moveRecovery: 0,
    moveOnBlockAdv: 0,
    moveOnHitAdv: 0,
    moveDamage: 0,
    moveReach: 0,
    movePush: 0,
    moveKnockdown: false,
    moveLaunch: false,
    moveLaunchVy: -5.6,
    moveHitboxSpec: null,
    activeChain: '', // 'primary' | 'alt' | ''
    comboStep: 0,
    comboRouteBanner: '',
    comboReceived: 0,
    invulnFrames: 0,
    dirHistory: [], // Ring buffer of relative numpad directions (1..9) over last 18 frames
    inputLog: [], // Recent display tokens for training HUD
    frameHistory: [], // 24-slot ring buffer: 'I' | 'S' | 'A' | 'R' | 'H' | 'B' | 'V'
    prevButtons: {},
  };
}

export function boxesOverlap(a, b) {
  if (!a || !b) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Computes true geometric AABB Pushbox, Multi-Zone Hurtboxes (Head + Body/Legs),
 * Startup Preview Box, and Active Hitbox in arena coordinates (860x330, GROUND_Y = 266).
 */
export function computeFighterBoxes(f) {
  const profile = getFighterComboProfile(f.fighterId);
  const hbCfg = profile.hurtboxProfile || { standW: 36, standH: 88, crouchH: 56 };
  const beastScale = f.isBeast ? 1.09 : 1.0;
  const w = Math.round(hbCfg.standW * beastScale);
  const isLowProfile =
    f.state === 'crouch' ||
    (f.state === 'guard' && f.crouchingGuard) ||
    (f.state === 'blockstun' && f.crouchingGuard) ||
    (f.state === 'attack' && (f.moveHitLevel === 'LOW' || f.moveClip === 'LOW_SWEEP' || f.moveClip === 'TAIL_SWEEP'));
  const isDowned =
    f.state === 'knockdown' && f.y >= GROUND_Y - 2 && f.vy >= 0 && f.stateFrame >= 10;
  const airborneLift = f.y < GROUND_Y - 8 ? 10 : 0; // Lifts ankle hurtbox so aerials crush low sweeps

  const pushbox = {
    x: Math.round(f.x - w * 0.42),
    y: Math.round(f.y - (isLowProfile ? hbCfg.crouchH : hbCfg.standH * 0.78)),
    w: Math.round(w * 0.84),
    h: Math.round(isLowProfile ? hbCfg.crouchH : hbCfg.standH * 0.78),
  };

  const hurtboxes = [];
  if (isDowned) {
    hurtboxes.push({
      zone: 'downed',
      x: Math.round(f.x - w * 0.8),
      y: Math.round(f.y - 24),
      w: Math.round(w * 1.6),
      h: 24,
    });
  } else if (isLowProfile) {
    const ch = Math.round(hbCfg.crouchH * beastScale);
    hurtboxes.push({
      zone: 'crouch',
      x: Math.round(f.x - w * 0.52),
      y: Math.round(f.y - ch),
      w: Math.round(w * 1.04),
      h: ch,
    });
  } else {
    const totalH = Math.round(hbCfg.standH * beastScale);
    const headH = Math.round(totalH * 0.25);
    const bodyH = Math.max(24, totalH - headH - airborneLift);
    // Head hurtbox (ducks away when crouching; vulnerable to HIGH/MID)
    hurtboxes.push({
      zone: 'head',
      x: Math.round(f.x - w * 0.34 + f.facing * 3),
      y: Math.round(f.y - totalH),
      w: Math.round(w * 0.68),
      h: headH,
    });
    // Torso & legs hurtbox
    hurtboxes.push({
      zone: 'body',
      x: Math.round(f.x - w * 0.5),
      y: Math.round(f.y - totalH + headH),
      w,
      h: bodyH,
    });
  }

  let hitbox = null;
  let startupBox = null;
  const inAttackState = f.state === 'attack' || f.state === 'transform' || f.state === 'drive';
  if (inAttackState) {
    const spec = f.moveHitboxSpec || {
      ox: 8,
      oy: -72,
      w: Math.max(44, (f.moveReach || 68) - 8),
      h: 36,
    };
    const bw = Math.round(spec.w * (f.isBeast ? 1.12 : 1.0));
    const bh = Math.round(spec.h * (f.isBeast ? 1.08 : 1.0));
    const bx = f.facing === 1 ? Math.round(f.x + spec.ox) : Math.round(f.x - spec.ox - bw);
    const by = Math.round(f.y + spec.oy);
    const candidate = {
      x: bx,
      y: by,
      w: bw,
      h: bh,
      hitLevel: f.moveHitLevel || 'MID',
    };

    if (f.stateFrame >= f.moveStartup && f.stateFrame <= f.moveStartup + f.moveActive) {
      hitbox = candidate;
    } else if (f.stateFrame < f.moveStartup) {
      startupBox = candidate;
    }
  }

  return {
    pushbox,
    hurtboxes,
    hitbox,
    startupBox,
    invulnerable: f.invulnFrames > 0,
    guarding: f.state === 'guard' || f.state === 'blockstun',
    inRecovery:
      inAttackState && f.stateFrame > f.moveStartup + f.moveActive && f.stateFrame < f.moveTotal,
  };
}

export function createMatchState({
  mode = 'cpu', // 'cpu' | 'arcade' | 'local2p' | 'online'
  p1FighterId = 'yugo',
  p2FighterId = 'shenlong',
  p1Name = 'P1',
  p2Name = 'CPU',
  difficulty = 'normal',
  arcadeStage = 1,
} = {}) {
  return {
    mode,
    difficulty,
    arcadeStage,
    round: 1,
    roundsToWin: 2,
    p1Wins: 0,
    p2Wins: 0,
    timerFrames: 60 * 60,
    phase: 'intro', // intro | fight | roundEnd | matchOver
    phaseFrames: 55,
    callout: 'ROUND 1',
    calloutTimer: 55,
    superFreeze: 0,
    hitStop: 0,
    shakeFrames: 0,
    leftWallHp: WALL_MAX_HP,
    rightWallHp: WALL_MAX_HP,
    leftWallBroken: false,
    rightWallBroken: false,
    winnerSlot: 0, // 0 none, 1 p1, 2 p2
    endReason: '',
    lastAdvantage: null, // { slot, adv, kind: 'HIT'|'BLOCK'|'COUNTER', moveLabel, hitLevel, damage, timer }
    p1: createFighterState(1, p1FighterId, p1Name, 250, 1),
    p2: createFighterState(2, p2FighterId, p2Name, 610, -1),
    sparks: [],
    frameCount: 0,
    events: [],
  };
}

export function resetRoundState(match) {
  const p1f = match.p1.fighterId;
  const p2f = match.p2.fighterId;
  const p1Name = match.p1.label;
  const p2Name = match.p2.label;
  const keepP1Gauge = Math.max(50, match.p1.beastGauge);
  const keepP2Gauge = Math.max(50, match.p2.beastGauge);

  match.p1 = createFighterState(1, p1f, p1Name, 250, 1);
  match.p2 = createFighterState(2, p2f, p2Name, 610, -1);
  match.p1.beastGauge = keepP1Gauge;
  match.p2.beastGauge = keepP2Gauge;
  match.timerFrames = 60 * 60;
  match.leftWallHp = WALL_MAX_HP;
  match.rightWallHp = WALL_MAX_HP;
  match.leftWallBroken = false;
  match.rightWallBroken = false;
  match.phase = 'intro';
  match.phaseFrames = 55;
  match.callout = `ROUND ${match.round}`;
  match.calloutTimer = 55;
  match.superFreeze = 0;
  match.hitStop = 0;
  match.shakeFrames = 0;
  match.sparks = [];
  match.lastAdvantage = null;
  match.endReason = '';
}

function addSpark(match, x, y, color, count = 8) {
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const spd = 2.5 + Math.random() * 4.5;
    match.sparks.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 1.2,
      life: 16 + Math.floor(Math.random() * 8),
      color,
    });
  }
}

function justPressed(fighter, input, key) {
  return Boolean(input[key]) && !Boolean(fighter.prevButtons[key]);
}

function getRelativeNumpadDir(facing, input) {
  const fwd = facing === 1 ? Boolean(input.right) : Boolean(input.left);
  const back = facing === 1 ? Boolean(input.left) : Boolean(input.right);
  const up = Boolean(input.up);
  const down = Boolean(input.down);
  if (down && fwd) return 3;
  if (down && back) return 1;
  if (down) return 2;
  if (up && fwd) return 9;
  if (up && back) return 7;
  if (up) return 8;
  if (fwd) return 6;
  if (back) return 4;
  return 5;
}

function hasQuarterCircleForward(dirHistory) {
  // Recognizes 2 -> 3 -> 6 or lenient gamepad D-pad 2 -> 6 within last 16 frames
  let sawDown = false;
  for (let i = Math.max(0, dirHistory.length - 16); i < dirHistory.length; i += 1) {
    const d = dirHistory[i];
    if (d === 2 || d === 1 || d === 3) sawDown = true;
    else if (sawDown && (d === 6 || d === 3)) {
      if (d === 6) return true;
    }
  }
  return false;
}

function buildInputStepToken(facing, input, btnToken) {
  const fwd = facing === 1 ? Boolean(input.right) : Boolean(input.left);
  const back = facing === 1 ? Boolean(input.left) : Boolean(input.right);
  if (input.down) return `D+${btnToken}`;
  if (input.up) return `U+${btnToken}`;
  if (fwd) return `F+${btnToken}`;
  if (back) return `B+${btnToken}`;
  return btnToken;
}

function matchesChainInput(expectedToken, actualDirToken, bareBtn) {
  if (expectedToken === actualDirToken) return 'exact';
  // Allow neutral button press only when expectedToken is bare ('P', 'K', 'B'), or exact directional match
  if (expectedToken === bareBtn && actualDirToken === `F+${bareBtn}`) return 'lenient';
  return '';
}

function startAttack(fighter, def, config) {
  const dmgScale = (fighter.isBeast ? 1.24 : 1.0) * def.power * (config.bonusScale || 1.0);
  fighter.state = config.state || 'attack';
  fighter.stateFrame = 0;
  fighter.moveName = config.id || config.name;
  fighter.moveLabel = config.label || config.name;
  fighter.moveClip = config.clip || config.name;
  fighter.moveHitLevel = config.hitLevel || 'MID';
  fighter.moveHitChecked = false;
  fighter.moveStartup = config.startup;
  fighter.moveActive = config.active;
  fighter.moveTotal = config.total;
  fighter.moveRecovery = Math.max(3, config.total - config.startup - config.active);
  fighter.moveOnBlockAdv = config.onBlockAdv ?? -2;
  fighter.moveOnHitAdv = config.onHitAdv ?? 4;
  fighter.moveDamage = Math.max(4, Math.round(config.damage * dmgScale));
  const boxSpec = config.hitbox || null;
  fighter.moveHitboxSpec = boxSpec;
  const specReach = boxSpec ? boxSpec.ox + boxSpec.w : def.reach + (config.reachBonus || 0);
  fighter.moveReach = Math.round(specReach + (fighter.isBeast ? 8 : 0));
  fighter.movePush = config.push ?? 6;
  fighter.moveKnockdown = Boolean(config.knockdown);
  fighter.moveLaunch = Boolean(config.launch);
  fighter.moveLaunchVy = config.launchVy ?? (config.launch ? -8.6 : -5.6);
  if (config.vx) fighter.vx = fighter.facing * config.vx;
  if (config.vy) fighter.vy = config.vy;
}

function pushInputTokenLog(fighter, token) {
  if (!token) return;
  const prev = fighter.inputLog[fighter.inputLog.length - 1];
  if (prev === token && (token === '→' || token === '←' || token === '↓' || token === '↑' || token === '↘')) {
    return;
  }
  fighter.inputLog.push(token);
  if (fighter.inputLog.length > 10) fighter.inputLog.shift();
}

function handleFighterInput(match, f, opp, input) {
  const def = getKumiteFighter(f.fighterId);
  const comboProfile = getFighterComboProfile(f.fighterId);
  const onGround = f.y >= GROUND_Y;

  // Record 8-way numpad direction for Quarter-Circle motion detection & HUD input stream
  const numDir = getRelativeNumpadDir(f.facing, input);
  f.dirHistory.push(numDir);
  if (f.dirHistory.length > 20) f.dirHistory.shift();
  const dirArrowMap = { 2: '↓', 3: '↘', 6: '→', 4: '←', 8: '↑', 1: '↙', 9: '↗', 7: '↖' };
  if (dirArrowMap[numDir]) pushInputTokenLog(f, dirArrowMap[numDir]);

  const pressedP = justPressed(f, input, 'punch');
  const pressedK = justPressed(f, input, 'kick');
  const pressedB = justPressed(f, input, 'beast');
  const pressedSpecial = justPressed(f, input, 'special');
  const pressedThrow = justPressed(f, input, 'throwMacro');
  const bareBtn = pressedB ? 'B' : pressedK ? 'K' : pressedP ? 'P' : '';
  const dirToken = bareBtn ? buildInputStepToken(f.facing, input, bareBtn) : '';
  if (bareBtn) pushInputTokenLog(f, dirToken);

  if (f.state === 'hitstun' || f.state === 'knockdown' || f.state === 'blockstun') {
    return;
  }

  // === 1. Character-Specific Multi-Route Gatling / Dial-a-Combo Cancel Window ===
  if (
    f.state === 'attack' &&
    f.stateFrame >= Math.max(2, f.moveStartup) &&
    f.stateFrame <= f.moveTotal - 1
  ) {
    // Allow Special Cancel into QCF Signature Special or Beast Drive!
    if (
      onGround &&
      f.isBeast &&
      f.beastGauge >= 25 &&
      justPressed(f, input, 'drive')
    ) {
      f.beastGauge = 0;
      f.invulnFrames = 26;
      match.superFreeze = 22;
      match.callout = `${def.driveName.toUpperCase()}!`;
      match.calloutTimer = 46;
      match.events.push('beast');
      startAttack(f, def, {
        state: 'drive',
        name: 'BEAST_DRIVE',
        label: def.driveName,
        clip: 'BEAST_DRIVE',
        hitLevel: 'MID',
        startup: 7,
        active: 14,
        total: 32,
        damage: 48,
        onBlockAdv: -8,
        onHitAdv: 30,
        hitbox: { ox: 8, oy: -86, w: 96, h: 58 },
        push: 22,
        knockdown: true,
        vx: 10.5,
      });
      return;
    }

    if (onGround && (pressedSpecial || (bareBtn && hasQuarterCircleForward(f.dirHistory)))) {
      const qcf = comboProfile.qcfSpecial;
      if (pressedSpecial || qcf.button === bareBtn || bareBtn === 'B') {
        f.activeChain = '';
        f.comboStep = 0;
        f.dirHistory.length = 0;
        f.comboRouteBanner = `${qcf.label.toUpperCase()}!`;
        match.events.push('heavy');
        startAttack(f, def, { ...qcf, bonusScale: 1.08 });
        return;
      }
    }

    if (bareBtn) {
      const pChain = comboProfile.primaryChain;
      const aChain = comboProfile.altChain;

      // Check active primary chain continuation
      if ((f.activeChain === 'primary' || f.activeChain === 'any') && f.comboStep < pChain.length) {
        const nextStep = pChain[f.comboStep];
        if (matchesChainInput(nextStep.input, dirToken, bareBtn)) {
          f.activeChain = 'primary';
          f.comboStep += 1;
          const isFinisher = f.comboStep === pChain.length;
          if (isFinisher) {
            f.comboRouteBanner = `${comboProfile.primaryChainName.toUpperCase()}!`;
          }
          startAttack(f, def, { ...nextStep, bonusScale: isFinisher ? 1.15 : 1.0 });
          return;
        }
      }

      // Check active alt chain continuation (or branch from step 1 into alt chain step 2!)
      if ((f.activeChain === 'alt' || f.activeChain === 'any' || f.comboStep === 1) && f.comboStep < aChain.length) {
        const nextAlt = aChain[f.comboStep];
        if (matchesChainInput(nextAlt.input, dirToken, bareBtn)) {
          f.activeChain = 'alt';
          f.comboStep += 1;
          const isFinisher = f.comboStep === aChain.length;
          if (isFinisher) {
            f.comboRouteBanner = `${comboProfile.altChainName.toUpperCase()}!`;
          }
          startAttack(f, def, { ...nextAlt, bonusScale: isFinisher ? 1.12 : 1.0 });
          return;
        }
      }

      // Accessible Gatling Fallback: pressing P->P->P or P->K->B still plays this fighter's unique moves!
      if (f.comboStep < Math.min(3, pChain.length) && bareBtn === 'P') {
        const stepCfg = pChain[f.comboStep];
        f.comboStep += 1;
        startAttack(f, def, stepCfg);
        return;
      }
      if (f.comboStep === 1 && bareBtn === 'K') {
        f.comboStep = 2;
        startAttack(f, def, input.down ? comboProfile.openers.lowK : comboProfile.openers.K);
        return;
      }
      if (f.comboStep === 2 && bareBtn === 'B') {
        f.comboStep = 3;
        startAttack(f, def, comboProfile.openers.beast);
        return;
      }
    }
  }

  if (f.state === 'attack' || f.state === 'transform' || f.state === 'drive') {
    return;
  }

  // Face opponent automatically when idle/walking/guarding on ground
  if (onGround) {
    f.facing = opp.x >= f.x ? 1 : -1;
  }

  // === 2. Beast Drive Super (V / RB / R1) ===
  if (onGround && f.isBeast && f.beastGauge >= 25 && justPressed(f, input, 'drive')) {
    f.beastGauge = 0;
    f.invulnFrames = 26;
    match.superFreeze = 22;
    match.callout = `${def.driveName.toUpperCase()}!`;
    match.calloutTimer = 46;
    match.events.push('beast');
    startAttack(f, def, {
      state: 'drive',
      name: 'BEAST_DRIVE',
      label: def.driveName,
      clip: 'BEAST_DRIVE',
      hitLevel: 'MID',
      startup: 7,
      active: 14,
      total: 32,
      damage: 48,
      onBlockAdv: -8,
      onHitAdv: 30,
      hitbox: { ox: 8, oy: -86, w: 96, h: 58 },
      push: 22,
      knockdown: true,
      vx: 10.5,
    });
    return;
  }

  // === 3. Modern 1-Touch Special Trigger (RT / R2 / ZR) or Classic Quarter-Circle Forward (↓↘→ + Btn) ===
  if (onGround && (pressedSpecial || (bareBtn && hasQuarterCircleForward(f.dirHistory)))) {
    // Do not steal neutral Beastorize transform when pressing neutral B without QCF!
    const qcf = comboProfile.qcfSpecial;
    if (pressedSpecial || qcf.button === bareBtn || bareBtn === 'P' || bareBtn === 'K' || f.isBeast) {
      f.dirHistory.length = 0;
      f.activeChain = '';
      f.comboStep = 0;
      f.comboRouteBanner = `${qcf.label.toUpperCase()}!`;
      startAttack(f, def, qcf);
      return;
    }
  }

  // === 4. Modern Throw / Command Macro (Y / △ / X) ===
  if (onGround && pressedThrow) {
    if (Math.abs(opp.x - f.x) <= 74 && opp.y >= GROUND_Y - 14) {
      startAttack(f, def, {
        name: 'THROW',
        label: 'Guard-Break Throw',
        clip: 'THROW',
        hitLevel: 'THROW',
        startup: 4,
        active: 4,
        total: 22,
        damage: 28,
        onBlockAdv: 0,
        onHitAdv: 26,
        hitbox: { ox: 4, oy: -76, w: 58, h: 54 },
        push: 22,
        knockdown: true,
      });
    } else {
      f.comboRouteBanner = `${comboProfile.cmdSpecial.label.toUpperCase()}!`;
      startAttack(f, def, comboProfile.cmdSpecial);
    }
    return;
  }

  // === 5. Beastorize Transform / Unique Character Command & Beast Attacks (C / B / ○) ===
  if (onGround && pressedB) {
    const neutralDir = !input.left && !input.right && !input.up && !input.down;
    if (!f.isBeast && f.beastGauge >= 50 && neutralDir) {
      f.isBeast = true;
      f.hp = Math.min(MAX_HP, Math.max(f.hp, f.recoverableHp));
      f.invulnFrames = 20;
      match.callout = 'BEASTORIZE!';
      match.calloutTimer = 34;
      match.events.push('beast');
      addSpark(match, f.x, f.y - 50, def.beastColor, 14);
      startAttack(f, def, {
        state: 'transform',
        name: 'BEAST_SHOCKWAVE',
        label: 'Zoanthrope Burst',
        clip: 'transform',
        hitLevel: 'MID',
        startup: 3,
        active: 8,
        total: 18,
        damage: 10,
        onBlockAdv: 4,
        onHitAdv: 22,
        hitbox: { ox: -34, oy: -88, w: 128, h: 82 },
        push: 16,
        knockdown: true,
      });
      return;
    }

    // Check if fighter's primaryChain starts with B (e.g. Uranus!)
    if (matchesChainInput(comboProfile.primaryChain[0].input, dirToken, 'B')) {
      f.activeChain = 'primary';
      f.comboStep = 1;
      startAttack(f, def, comboProfile.primaryChain[0]);
      return;
    }

    // Directional Command Special (F+B / D+B / U+B) vs Character-Specific Beast Strike
    if (dirToken === comboProfile.cmdSpecial.input || dirToken !== 'B') {
      f.comboRouteBanner = `${comboProfile.cmdSpecial.label.toUpperCase()}!`;
      startAttack(f, def, comboProfile.cmdSpecial);
    } else {
      startAttack(f, def, comboProfile.openers.beast);
    }
    return;
  }

  // === 6. Standing / Crouching Guard or Forward+Guard Throw (Q / LB / L1) ===
  if (onGround && input.guard) {
    const pressingForward = (f.facing === 1 && input.right) || (f.facing === -1 && input.left);
    if (
      pressingForward &&
      Math.abs(opp.x - f.x) <= 74 &&
      opp.y >= GROUND_Y - 12 &&
      justPressed(f, input, 'guard')
    ) {
      startAttack(f, def, {
        name: 'THROW',
        label: 'Guard-Break Throw',
        clip: 'THROW',
        hitLevel: 'THROW',
        startup: 4,
        active: 4,
        total: 22,
        damage: 28,
        onBlockAdv: 0,
        onHitAdv: 26,
        hitbox: { ox: 4, oy: -76, w: 58, h: 54 },
        push: 22,
        knockdown: true,
      });
      return;
    }
    f.state = 'guard';
    f.crouchingGuard = Boolean(input.down);
    f.vx = 0;
    return;
  }
  f.crouchingGuard = false;

  // === 7. Character-Unique Punch & Kick Openers / Chain Starters ===
  if (pressedP || pressedK) {
    if (!onGround) {
      startAttack(f, def, {
        name: 'AIR_KICK',
        label: pressedP ? 'Jumping Claw Chop' : 'Aerial Drop Kick',
        clip: 'AIR_KICK',
        hitLevel: 'MID',
        startup: 4,
        active: 9,
        total: 18,
        damage: 18,
        onBlockAdv: 2,
        onHitAdv: 10,
        hitbox: { ox: 8, oy: -56, w: 62, h: 40 },
        push: 9,
        knockdown: false,
      });
      return;
    }

    const p0 = comboProfile.primaryChain[0];
    const a0 = comboProfile.altChain[0];
    const matchP = matchesChainInput(p0.input, dirToken, bareBtn);
    const matchA = matchesChainInput(a0.input, dirToken, bareBtn);

    if (matchP === 'exact' && matchA === 'exact') {
      f.activeChain = 'any';
      f.comboStep = 1;
      startAttack(f, def, p0);
      return;
    }
    if (matchP === 'exact') {
      f.activeChain = 'primary';
      f.comboStep = 1;
      startAttack(f, def, p0);
      return;
    }
    if (matchA === 'exact') {
      f.activeChain = 'alt';
      f.comboStep = 1;
      startAttack(f, def, a0);
      return;
    }
    if (dirToken === comboProfile.cmdSpecial.input) {
      f.comboRouteBanner = `${comboProfile.cmdSpecial.label.toUpperCase()}!`;
      startAttack(f, def, comboProfile.cmdSpecial);
      return;
    }

    if (pressedP) {
      f.activeChain = 'primary';
      f.comboStep = 1;
      startAttack(f, def, comboProfile.openers.P);
    } else if (input.down) {
      f.activeChain = 'alt';
      f.comboStep = 1;
      startAttack(f, def, comboProfile.openers.lowK);
    } else {
      f.activeChain = 'alt';
      f.comboStep = 1;
      startAttack(f, def, comboProfile.openers.K);
    }
    return;
  }

  // === 8. Ground Movement ===
  if (onGround) {
    if (input.up) {
      f.vy = -12.6;
      f.vx = input.left ? -def.speed * 1.15 : input.right ? def.speed * 1.15 : 0;
      f.state = 'jump';
      f.stateFrame = 0;
    } else if (input.down) {
      f.state = 'crouch';
      f.vx = 0;
    } else if (input.left) {
      f.state = 'walk';
      f.vx = -def.speed * (f.isBeast ? 1.12 : 1.0);
    } else if (input.right) {
      f.state = 'walk';
      f.vx = def.speed * (f.isBeast ? 1.12 : 1.0);
    } else {
      f.state = 'idle';
      f.vx = 0;
    }
  }
}

function recordFighterFrameMeter(f) {
  let code = 'I';
  if (f.invulnFrames > 0) code = 'V';
  else if (f.state === 'hitstun' || f.state === 'knockdown') code = 'H';
  else if (f.state === 'blockstun' || f.state === 'guard') code = 'B';
  else if (f.state === 'attack' || f.state === 'transform' || f.state === 'drive') {
    if (f.stateFrame < f.moveStartup) code = 'S';
    else if (f.stateFrame <= f.moveStartup + f.moveActive) code = 'A';
    else code = 'R';
  }
  f.frameHistory.push(code);
  if (f.frameHistory.length > 24) f.frameHistory.shift();
}

function advanceFighterPhysics(match, f) {
  f.stateFrame += 1;
  if (f.invulnFrames > 0) f.invulnFrames -= 1;

  // Passive Beast Gauge regeneration
  if (match.phase === 'fight') {
    if (!f.isBeast) {
      f.beastGauge = Math.min(100, f.beastGauge + 0.08);
    }
  }

  f.x += f.vx;
  if (f.y < GROUND_Y || f.vy !== 0) {
    f.y += f.vy;
    f.vy += 0.68;
    if (f.y >= GROUND_Y) {
      f.y = GROUND_Y;
      f.vy = 0;
      if (f.state === 'jump' || f.state === 'attack') {
        f.state = 'idle';
        f.vx = 0;
        f.comboStep = 0;
        f.activeChain = '';
      }
    }
  } else {
    f.vx *= 0.78;
    if (Math.abs(f.vx) < 0.2) f.vx = 0;
  }

  // Wall collision & Ring-Out check
  if (f.x < ARENA_LEFT) {
    if (match.leftWallBroken && (f.state === 'hitstun' || f.state === 'knockdown')) {
      if (f.x < ARENA_LEFT - 16) {
        f.hp = 0;
        match.endReason = 'RING OUT!';
        match.events.push('ko');
      }
    } else {
      f.x = ARENA_LEFT;
      if (f.state === 'hitstun' && Math.abs(f.vx) > 4 && !match.leftWallBroken) {
        match.leftWallHp = Math.max(0, match.leftWallHp - 64);
        f.hp = Math.max(0, f.hp - 12);
        f.vx = 4;
        addSpark(match, ARENA_LEFT + 6, f.y - 48, '#f59e0b', 10);
        if (match.leftWallHp === 0) {
          match.leftWallBroken = true;
          match.callout = 'WALL BREAK!';
          match.calloutTimer = 42;
          match.shakeFrames = 14;
          match.events.push('wallBreak');
        }
      }
    }
  }

  if (f.x > ARENA_RIGHT) {
    if (match.rightWallBroken && (f.state === 'hitstun' || f.state === 'knockdown')) {
      if (f.x > ARENA_RIGHT + 16) {
        f.hp = 0;
        match.endReason = 'RING OUT!';
        match.events.push('ko');
      }
    } else {
      f.x = ARENA_RIGHT;
      if (f.state === 'hitstun' && Math.abs(f.vx) > 4 && !match.rightWallBroken) {
        match.rightWallHp = Math.max(0, match.rightWallHp - 64);
        f.hp = Math.max(0, f.hp - 12);
        f.vx = -4;
        addSpark(match, ARENA_RIGHT - 6, f.y - 48, '#f59e0b', 10);
        if (match.rightWallHp === 0) {
          match.rightWallBroken = true;
          match.callout = 'WALL BREAK!';
          match.calloutTimer = 42;
          match.shakeFrames = 14;
          match.events.push('wallBreak');
        }
      }
    }
  }

  // State completion transitions using true moveTotal / stunFramesTotal
  if (
    (f.state === 'attack' || f.state === 'transform' || f.state === 'drive') &&
    f.stateFrame >= f.moveTotal
  ) {
    f.state = 'idle';
    f.stateFrame = 0;
    f.comboStep = 0;
    f.activeChain = '';
    f.comboRouteBanner = '';
  } else if (f.state === 'blockstun' && f.stateFrame >= (f.stunFramesTotal || 10)) {
    f.state = 'idle';
    f.stateFrame = 0;
  } else if (f.state === 'hitstun' && f.stateFrame >= (f.stunFramesTotal || 17) && f.y >= GROUND_Y) {
    f.state = 'idle';
    f.stateFrame = 0;
    f.comboReceived = 0;
  } else if (f.state === 'knockdown' && f.stateFrame >= 32 && f.y >= GROUND_Y) {
    f.state = 'idle';
    f.stateFrame = 0;
    f.invulnFrames = 14;
    f.comboReceived = 0;
  }

  recordFighterFrameMeter(f);
}

function resolveHitCheck(match, attacker, defender) {
  if (
    attacker.state !== 'attack' &&
    attacker.state !== 'transform' &&
    attacker.state !== 'drive'
  ) {
    return;
  }
  if (attacker.moveHitChecked) return;
  if (
    attacker.stateFrame < attacker.moveStartup ||
    attacker.stateFrame > attacker.moveStartup + attacker.moveActive
  ) {
    return;
  }
  if (defender.invulnFrames > 0 || defender.hp <= 0) return;

  // True Geometric AABB Hitbox vs Multi-Zone Hurtbox Intersection!
  const atkBoxes = computeFighterBoxes(attacker);
  const defBoxes = computeFighterBoxes(defender);
  if (!atkBoxes.hitbox) return;

  // HIGH attacks whiff cleanly over crouching opponents (authentic 3D fighter high-crush!)
  const hitZone = defBoxes.hurtboxes.find((hb) => {
    if (attacker.moveHitLevel === 'HIGH' && hb.zone === 'crouch') return false;
    if (hb.zone === 'downed' && attacker.moveHitLevel !== 'LOW') return false;
    return boxesOverlap(atkBoxes.hitbox, hb);
  });
  if (!hitZone) return;

  attacker.moveHitChecked = true;
  const hitLevel = attacker.moveHitLevel || 'MID';
  const isThrow = hitLevel === 'THROW' || attacker.moveName === 'THROW';
  const isLow = hitLevel === 'LOW';
  const defenderGuarding = defender.state === 'guard' || defender.state === 'blockstun';
  const blocking =
    !isThrow &&
    defenderGuarding &&
    (isLow ? defender.crouchingGuard : !defender.crouchingGuard || hitLevel === 'HIGH');

  const attackerRemaining = Math.max(2, attacker.moveTotal - attacker.stateFrame);

  if (blocking) {
    const chip = attacker.isBeast ? Math.max(2, Math.round(attacker.moveDamage * 0.16)) : 0;
    defender.hp = Math.max(1, defender.hp - chip);
    defender.state = 'blockstun';
    defender.stateFrame = 0;
    defender.stunFramesTotal = Math.max(4, attackerRemaining + (attacker.moveOnBlockAdv ?? -2));
    defender.vx = attacker.facing * (attacker.movePush * 0.55);
    attacker.beastGauge = Math.min(100, attacker.beastGauge + 4);
    match.hitStop = 3;
    match.lastAdvantage = {
      slot: attacker.slot,
      adv: attacker.moveOnBlockAdv ?? -2,
      kind: 'BLOCK',
      moveLabel: attacker.moveLabel || attacker.moveName,
      hitLevel,
      damage: chip,
      timer: 85,
    };
    match.events.push('block');
    addSpark(match, (attacker.x + defender.x) / 2, hitZone.y + hitZone.h * 0.4, '#38bdf8', 5);
    return;
  }

  // Detect Counter-Hit (hitting opponent during their startup frames!)
  const isCounterHit =
    (defender.state === 'attack' || defender.state === 'drive') &&
    defender.stateFrame < defender.moveStartup;

  const dmg = Math.round(attacker.moveDamage * (isCounterHit ? 1.15 : 1.0));
  defender.hp = Math.max(0, defender.hp - dmg);
  defender.recoverableHp = Math.min(
    MAX_HP,
    Math.max(defender.hp, defender.recoverableHp - Math.round(dmg * 0.45))
  );
  defender.comboReceived += 1;

  if (defender.isBeast) {
    defender.beastGauge = Math.max(0, defender.beastGauge - Math.round(dmg * 0.7));
    if (defender.beastGauge === 0) {
      defender.isBeast = false;
      match.callout = 'BEAST BREAK!';
      match.calloutTimer = 36;
      match.events.push('wallBreak');
    }
  } else {
    defender.beastGauge = Math.min(100, defender.beastGauge + Math.round(dmg * 0.55));
  }
  attacker.beastGauge = Math.min(100, attacker.beastGauge + (attacker.isBeast ? 0 : 8));

  const effHitAdv = (attacker.moveOnHitAdv ?? 5) + (isCounterHit ? 3 : 0);
  if (attacker.moveLaunch) {
    defender.state = 'hitstun';
    defender.stateFrame = 0;
    defender.stunFramesTotal = Math.max(20, attackerRemaining + effHitAdv);
    defender.vx = attacker.facing * Math.max(2.6, attacker.movePush * 0.6);
    defender.vy = attacker.moveLaunchVy || -8.6;
  } else if (attacker.moveKnockdown) {
    defender.state = 'knockdown';
    defender.stateFrame = 0;
    defender.stunFramesTotal = 32;
    defender.vx = attacker.facing * attacker.movePush;
    defender.vy = -5.6;
  } else {
    defender.state = 'hitstun';
    defender.stateFrame = 0;
    defender.stunFramesTotal = Math.max(11, attackerRemaining + effHitAdv);
    defender.vx = attacker.facing * attacker.movePush;
  }

  match.lastAdvantage = {
    slot: attacker.slot,
    adv: effHitAdv,
    kind: isCounterHit ? 'COUNTER' : 'HIT',
    moveLabel: attacker.moveLabel || attacker.moveName,
    hitLevel,
    damage: dmg,
    timer: 90,
  };

  if (attacker.comboRouteBanner) {
    match.callout = attacker.comboRouteBanner;
    match.calloutTimer = 32;
    attacker.comboRouteBanner = '';
  }

  const heavyImpact = attacker.moveKnockdown || attacker.moveLaunch || isCounterHit;
  match.hitStop = heavyImpact ? 6 : 3;
  match.shakeFrames = heavyImpact ? 8 : 3;
  match.events.push(heavyImpact ? 'heavy' : 'hit');
  addSpark(
    match,
    (attacker.x + defender.x) / 2,
    hitZone.y + hitZone.h * 0.4,
    isCounterHit ? '#fde047' : attacker.isBeast ? '#f59e0b' : '#ef4444',
    heavyImpact ? 13 : 7
  );
}

/**
 * Generates CPU AI input using each CPU fighter's own unique primary/alt combo chains & specials!
 */
export function computeCpuInput(match, difficulty = 'normal') {
  const cpu = match.p2;
  const opp = match.p1;
  const profile = getFighterComboProfile(cpu.fighterId);
  const input = {
    left: false,
    right: false,
    up: false,
    down: false,
    punch: false,
    kick: false,
    beast: false,
    guard: false,
    drive: false,
    special: false,
  };

  if (match.phase !== 'fight') return input;

  const dx = opp.x - cpu.x;
  const dist = Math.abs(dx);
  const towardLeft = dx < 0;
  const aggro = difficulty === 'hard' ? 0.88 : difficulty === 'normal' ? 0.58 : 0.28;
  const guardChance = difficulty === 'hard' ? 0.82 : difficulty === 'normal' ? 0.48 : 0.16;

  const applyStepToken = (token) => {
    if (token.startsWith('F+')) {
      if (towardLeft) input.left = true;
      else input.right = true;
    } else if (token.startsWith('D+')) {
      input.down = true;
    } else if (token.startsWith('U+')) {
      input.up = true;
    }
    const btn = token.split('+').pop();
    if (btn === 'P') input.punch = true;
    else if (btn === 'K') input.kick = true;
    else if (btn === 'B') input.beast = true;
  };

  // Continue CPU's own character-specific combo chain during cancel window!
  if (
    cpu.state === 'attack' &&
    cpu.stateFrame >= cpu.moveStartup + 1 &&
    dist < 110 &&
    Math.random() < aggro * 0.65
  ) {
    const chain = cpu.activeChain === 'alt' ? profile.altChain : profile.primaryChain;
    if (cpu.comboStep > 0 && cpu.comboStep < chain.length) {
      applyStepToken(chain[cpu.comboStep].input);
      return input;
    }
  }

  // Transform to Beast when gauge >= 65
  if (!cpu.isBeast && cpu.beastGauge >= 65 && match.frameCount % 15 === 0) {
    input.beast = true;
    return input;
  }

  // Unleash Beast Drive finisher when in Beast & in range
  if (
    cpu.isBeast &&
    cpu.beastGauge >= 30 &&
    dist < 130 &&
    Math.random() < (difficulty === 'hard' ? 0.14 : 0.05)
  ) {
    input.drive = true;
    return input;
  }

  // Defensive Standing / Crouching Guard if P1 is attacking nearby
  if (
    (opp.state === 'attack' || opp.state === 'drive') &&
    dist < 108 &&
    Math.random() < guardChance
  ) {
    input.guard = true;
    if (opp.moveHitLevel === 'LOW') input.down = true;
    return input;
  }

  // Keep pressure or move in
  if (dist > 84) {
    if (towardLeft) input.left = true;
    else input.right = true;
    if (dist > 220 && Math.random() < 0.025 * aggro) {
      input.up = true;
    }
    return input;
  }

  // Anti-air if P1 jumped
  if (opp.y < GROUND_Y - 26 && Math.random() < 0.16 * aggro) {
    applyStepToken(profile.cmdSpecial.input);
    return input;
  }

  // Character-unique combo opener, command special, low mixup, or throw!
  const roll = Math.random();
  if (roll < 0.15 * aggro) {
    applyStepToken(profile.primaryChain[0].input);
  } else if (roll < 0.23 * aggro) {
    if (opp.state === 'guard') applyStepToken('D+K');
    else applyStepToken(profile.altChain[0].input);
  } else if (roll < 0.27 * aggro && dist < 70 && opp.state === 'guard') {
    if (towardLeft) input.left = true;
    else input.right = true;
    input.guard = true;
  } else if (roll < 0.31 * aggro) {
    input.special = true;
  } else if (dist > 56) {
    if (towardLeft) input.left = true;
    else input.right = true;
  }

  return input;
}

/**
 * Advances simulation by one 60 Hz frame.
 */
export function stepMatch(match, p1Input = {}, p2Input = {}) {
  match.events = [];
  match.frameCount += 1;

  if (match.calloutTimer > 0) match.calloutTimer -= 1;
  if (match.shakeFrames > 0) match.shakeFrames -= 1;
  if (match.lastAdvantage && match.lastAdvantage.timer > 0) match.lastAdvantage.timer -= 1;

  // Update sparks even during freeze
  match.sparks = match.sparks.filter((s) => {
    s.x += s.vx;
    s.y += s.vy;
    s.vy += 0.25;
    s.life -= 1;
    return s.life > 0;
  });

  if (match.superFreeze > 0) {
    match.superFreeze -= 1;
    return match;
  }

  if (match.hitStop > 0) {
    match.hitStop -= 1;
    return match;
  }

  if (match.phase === 'intro') {
    match.phaseFrames -= 1;
    if (match.phaseFrames === 20) {
      match.callout = 'FIGHT!';
      match.calloutTimer = 28;
    }
    if (match.phaseFrames <= 0) {
      match.phase = 'fight';
    }
    return match;
  }

  if (match.phase === 'roundEnd') {
    match.phaseFrames -= 1;
    if (match.phaseFrames <= 0) {
      if (match.p1Wins >= match.roundsToWin || match.p2Wins >= match.roundsToWin) {
        match.phase = 'matchOver';
        match.winnerSlot = match.p1Wins >= match.roundsToWin ? 1 : 2;
        match.callout = match.winnerSlot === 1 ? `${match.p1.label} WINS!` : `${match.p2.label} WINS!`;
        match.calloutTimer = 9999;
      } else {
        match.round += 1;
        resetRoundState(match);
      }
    }
    return match;
  }

  if (match.phase === 'matchOver') {
    return match;
  }

  // Active Fight Phase
  if (match.timerFrames > 0) match.timerFrames -= 1;

  handleFighterInput(match, match.p1, match.p2, p1Input);
  handleFighterInput(match, match.p2, match.p1, p2Input);

  advanceFighterPhysics(match, match.p1);
  advanceFighterPhysics(match, match.p2);

  // Body pushbox separation (uses per-fighter geometric pushboxes)
  const p1Push = computeFighterBoxes(match.p1).pushbox;
  const p2Push = computeFighterBoxes(match.p2).pushbox;
  const minSep = Math.max(34, Math.round((p1Push.w + p2Push.w) * 0.56));
  const sep = Math.abs(match.p1.x - match.p2.x);
  const dyBody = Math.abs(match.p1.y - match.p2.y);
  if (sep < minSep && dyBody < 56) {
    const pushHalf = (minSep - sep) / 2;
    if (match.p1.x <= match.p2.x) {
      match.p1.x = Math.max(ARENA_LEFT, match.p1.x - pushHalf);
      match.p2.x = Math.min(ARENA_RIGHT, match.p2.x + pushHalf);
    } else {
      match.p2.x = Math.max(ARENA_LEFT, match.p2.x - pushHalf);
      match.p1.x = Math.min(ARENA_RIGHT, match.p1.x + pushHalf);
    }
  }

  resolveHitCheck(match, match.p1, match.p2);
  resolveHitCheck(match, match.p2, match.p1);

  match.p1.prevButtons = { ...p1Input };
  match.p2.prevButtons = { ...p2Input };

  // Check K.O. / Ring Out / Time Over
  if (match.p1.hp <= 0 || match.p2.hp <= 0 || match.timerFrames === 0) {
    match.phase = 'roundEnd';
    match.phaseFrames = 90;
    if (match.p1.hp <= 0 && match.p2.hp <= 0) {
      match.p1Wins += 1;
      match.p2Wins += 1;
      match.callout = 'DOUBLE K.O.!';
    } else if (match.p2.hp <= 0) {
      match.p1Wins += 1;
      match.callout = match.endReason || 'K.O.!';
    } else if (match.p1.hp <= 0) {
      match.p2Wins += 1;
      match.callout = match.endReason || 'K.O.!';
    } else {
      match.callout = 'TIME OVER!';
      if (match.p1.hp >= match.p2.hp) match.p1Wins += 1;
      else match.p2Wins += 1;
    }
    match.calloutTimer = 90;
    match.events.push('ko');
  }

  return match;
}

function drawFighterBody(ctx, f, palette) {
  const def = getKumiteFighter(f.fighterId);
  const bodyColor = f.isBeast ? def.beastColor : def.color;
  const isCrouch = f.state === 'crouch';
  const height = isCrouch ? 50 : 76;
  const topY = f.y - height;

  ctx.save();
  ctx.translate(f.x, 0);

  // Beast Aura
  if (f.isBeast) {
    ctx.fillStyle = `${def.beastColor}33`;
    ctx.beginPath();
    ctx.ellipse(0, f.y - height / 2, 32, height * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, GROUND_Y + 4, 22, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Knockdown rotation
  if (f.state === 'knockdown') {
    ctx.translate(0, f.y - 16);
    ctx.rotate(-f.facing * 1.35);
    ctx.translate(0, -(f.y - 16));
  }

  // Legs
  const stride = f.state === 'walk' ? Math.sin(f.stateFrame * 0.35) * 9 : 0;
  ctx.strokeStyle = palette.fg;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-7, f.y - 30);
  ctx.lineTo(-10 + stride, f.y);
  ctx.moveTo(7, f.y - 30);
  ctx.lineTo(10 - stride, f.y);
  ctx.stroke();

  // Torso
  ctx.fillStyle = bodyColor;
  ctx.fillRect(-15, topY + 20, 30, height - 44);

  // Head + Beast Ears/Horns/Wings
  ctx.fillStyle = f.state === 'hitstun' ? '#ffffff' : bodyColor;
  ctx.beginPath();
  ctx.arc(0, topY + 12, 12, 0, Math.PI * 2);
  ctx.fill();

  if (f.isBeast) {
    // Beast ears / talons
    ctx.fillStyle = palette.warn;
    ctx.beginPath();
    ctx.moveTo(-10, topY + 6);
    ctx.lineTo(-16, topY - 10);
    ctx.lineTo(-2, topY + 2);
    ctx.moveTo(10, topY + 6);
    ctx.lineTo(16, topY - 10);
    ctx.lineTo(2, topY + 2);
    ctx.fill();
  }

  // Eyes direction
  ctx.fillStyle = f.isBeast ? '#ffffff' : palette.bg;
  ctx.fillRect(f.facing === 1 ? 4 : -9, topY + 9, 5, 3);

  // Attack limb extension or Guard shield
  if (f.state === 'guard') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(f.facing * 16, topY + 34, 24, -1.1, 1.1);
    ctx.stroke();
  } else if (
    (f.state === 'attack' || f.state === 'drive' || f.state === 'transform') &&
    f.stateFrame >= f.moveStartup &&
    f.stateFrame <= f.moveStartup + f.moveActive + 4
  ) {
    if (f.state === 'drive') {
      ctx.fillStyle = `${def.beastColor}44`;
      ctx.beginPath();
      ctx.arc(f.facing * 32, topY + 34, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    const ext = Math.min(68, f.moveReach - 18);
    ctx.strokeStyle = f.isBeast ? def.beastColor : palette.warn;
    ctx.lineWidth = f.isBeast ? 10 : 7;
    ctx.beginPath();
    ctx.moveTo(f.facing * 10, topY + (f.moveName.includes('KICK') || f.moveName.includes('SWEEP') ? 46 : 28));
    ctx.lineTo(
      f.facing * (12 + ext),
      topY + (f.moveName === 'LOW_SWEEP' ? height - 6 : f.moveName.includes('KICK') ? 38 : 26)
    );
    ctx.stroke();
  }

  ctx.restore();
}

export function renderMatchCanvas(ctx, match, palette = {}, hudOptions = {}) {
  const colors = {
    bg: palette.bg || '#141110',
    fg: palette.fg || '#f2eee9',
    muted: palette.muted || '#9c948c',
    primary: palette.primary || '#d9261c',
    warn: palette.warn || '#f59e0b',
    ok: palette.ok || '#22c55e',
  };

  ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  ctx.save();
  if (match.shakeFrames > 0) {
    ctx.translate((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6);
  }

  // Background (Darkens during Beast Drive Super Freeze)
  ctx.fillStyle = match.superFreeze > 0 ? '#050204' : colors.bg;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Arena Floor Grid Line
  ctx.strokeStyle = colors.muted;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(20, GROUND_Y + 2);
  ctx.lineTo(ARENA_WIDTH - 20, GROUND_Y + 2);
  ctx.stroke();

  // Destructible Walls (Left & Right)
  const drawWall = (x, hp, broken) => {
    if (broken) {
      ctx.fillStyle = `${colors.muted}44`;
      ctx.fillRect(x - 6, GROUND_Y - 12, 12, 14);
      return;
    }
    const ratio = hp / WALL_MAX_HP;
    ctx.fillStyle = ratio > 0.5 ? colors.muted : colors.primary;
    ctx.fillRect(x - 6, 86, 12, GROUND_Y - 84);
    ctx.fillStyle = colors.warn;
    ctx.fillRect(x - 6, 80, 12 * ratio, 4);
  };
  drawWall(ARENA_LEFT - 12, match.leftWallHp, match.leftWallBroken);
  drawWall(ARENA_RIGHT + 12, match.rightWallHp, match.rightWallBroken);

  // Fighters
  drawFighterBody(ctx, match.p1, colors);
  drawFighterBody(ctx, match.p2, colors);

  // Sparks
  for (const s of match.sparks) {
    ctx.fillStyle = s.color;
    ctx.fillRect(s.x - 2, s.y - 2, 5, 5);
  }

  renderMatchHud(ctx, match, colors, hudOptions);
  ctx.restore();
}

export function renderMatchHud(ctx, match, palette = {}, hudOptions = {}) {
  const colors = {
    bg: palette.bg || '#141110',
    fg: palette.fg || '#f2eee9',
    muted: palette.muted || '#9c948c',
    primary: palette.primary || '#d9261c',
    warn: palette.warn || '#f59e0b',
    ok: palette.ok || '#22c55e',
  };

  const getPortrait =
    typeof hudOptions?.getPortraitCanvas === 'function' ? hudOptions.getPortraitCanvas : null;
  const p1Def = getKumiteFighter(match.p1.fighterId);
  const p2Def = getKumiteFighter(match.p2.fighterId);
  const pulse = 0.5 + 0.5 * Math.sin((match.frameCount || 0) * 0.18);

  const drawSlantedRect = (x, y, w, h, slant) => {
    ctx.beginPath();
    ctx.moveTo(x + slant, y);
    ctx.lineTo(x + w + slant, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  };

  const drawOutlinedText = (text, x, y, fill, stroke = '#090405', lineW = 3.2) => {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineW;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  const drawPortraitFrame = (x, y, size, fighter, def, mirror) => {
    const beastActive = Boolean(fighter.isBeast);
    ctx.save();
    // Outer metallic bevel plate
    ctx.fillStyle = '#090607';
    ctx.fillRect(x - 2, y - 2, size + 4, size + 4);
    ctx.strokeStyle = beastActive ? '#f59e0b' : '#b68b3a';
    ctx.lineWidth = beastActive ? 2.4 : 1.8;
    ctx.strokeRect(x - 1, y - 1, size + 2, size + 2);

    const portraitImg = getPortrait ? getPortrait(fighter.fighterId, beastActive) : null;
    if (portraitImg) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, size, size);
      ctx.clip();
      if (mirror) {
        ctx.translate(x + size, y);
        ctx.scale(-1, 1);
        ctx.drawImage(portraitImg, 0, 0, size, size);
      } else {
        ctx.drawImage(portraitImg, x, y, size, size);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = beastActive ? '#3b1112' : '#1c1517';
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = colors.fg;
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText((def?.name || 'BR').slice(0, 2).toUpperCase(), x + size / 2, y + size / 2 + 6);
    }

    // Top inner glass highlight + form tag corner
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x, y, size, 4);
    if (beastActive) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
      ctx.fillRect(x, y + size - 11, size, 11);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BEAST', x + size / 2, y + size - 2.5);
    }
    ctx.restore();
  };

  // 0. Geometric Hitbox / Hurtbox / Pushbox Overlay (Camera-Projected in 3D or 1:1 in 2D)
  if (hudOptions?.showFrameData) {
    const project =
      typeof hudOptions.projectBox === 'function' ? hudOptions.projectBox : (box) => box;
    const drawFighterBoxSet = (fighter, zSlot) => {
      const boxes = computeFighterBoxes(fighter);
      ctx.save();

      // Pushbox (Amber dashed outline)
      const pb = project(boxes.pushbox, zSlot);
      if (pb && pb.w > 1 && pb.h > 1) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.1)';
        ctx.fillRect(pb.x, pb.y, pb.w, pb.h);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(pb.x, pb.y, pb.w, pb.h);
        ctx.setLineDash([]);
      }

      // Multi-Zone Hurtboxes (Head + Body / Crouch / Downed)
      for (const hbRaw of boxes.hurtboxes) {
        const hb = project(hbRaw, zSlot);
        if (!hb || hb.w <= 1 || hb.h <= 1) continue;
        let fill = 'rgba(34, 197, 94, 0.18)';
        let stroke = '#4ade80';
        if (boxes.invulnerable) {
          fill = 'rgba(56, 189, 248, 0.25)';
          stroke = '#7dd3fc';
        } else if (boxes.guarding) {
          fill = 'rgba(59, 130, 246, 0.24)';
          stroke = '#93c5fd';
        } else if (boxes.inRecovery) {
          fill = 'rgba(250, 204, 21, 0.18)';
          stroke = '#fde047';
        }
        ctx.fillStyle = fill;
        ctx.fillRect(hb.x, hb.y, hb.w, hb.h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

        if (hbRaw.zone === 'head' || hbRaw.zone === 'crouch') {
          ctx.font = 'bold 7.5px monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = stroke;
          ctx.fillText(
            boxes.invulnerable ? 'INVULN' : hbRaw.zone.toUpperCase(),
            hb.x + 2,
            hb.y + 8
          );
        }
      }

      // Startup Preview Box (Dashed Gold)
      if (boxes.startupBox) {
        const sb = project(boxes.startupBox, zSlot);
        if (sb && sb.w > 1 && sb.h > 1) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
          ctx.fillRect(sb.x, sb.y, sb.w, sb.h);
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(sb.x, sb.y, sb.w, sb.h);
          ctx.setLineDash([]);
        }
      }

      // Active Hitbox (Crimson Red + Crosshair + Hit Level Tag)
      if (boxes.hitbox) {
        const ab = project(boxes.hitbox, zSlot);
        if (ab && ab.w > 1 && ab.h > 1) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
          ctx.fillRect(ab.x, ab.y, ab.w, ab.h);
          ctx.strokeStyle = '#fecaca';
          ctx.lineWidth = 2.1;
          ctx.strokeRect(ab.x, ab.y, ab.w, ab.h);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1;
          ctx.strokeRect(ab.x + 1.5, ab.y + 1.5, Math.max(1, ab.w - 3), Math.max(1, ab.h - 3));

          // Impact center crosshair
          const hx = ab.x + ab.w * 0.5;
          const hy = ab.y + ab.h * 0.5;
          ctx.beginPath();
          ctx.moveTo(hx - 6, hy);
          ctx.lineTo(hx + 6, hy);
          ctx.moveTo(hx, hy - 6);
          ctx.lineTo(hx, hy + 6);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.3;
          ctx.stroke();

          // Hit-level pill badge
          const lvl = boxes.hitbox.hitLevel || 'MID';
          ctx.fillStyle = 'rgba(127, 29, 29, 0.9)';
          ctx.fillRect(ab.x, Math.max(64, ab.y - 11), Math.min(ab.w, 46), 11);
          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fef08a';
          ctx.fillText(lvl, ab.x + 3, Math.max(72, ab.y - 2.5));
        }
      }

      // Ground Origin Anchor Cross (+)
      const originPt = project({ x: fighter.x - 1, y: fighter.y - 1, w: 2, h: 2 }, zSlot);
      if (originPt) {
        const ox = originPt.x + originPt.w * 0.5;
        const oy = originPt.y + originPt.h * 0.5;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ox - 5, oy);
        ctx.lineTo(ox + 5, oy);
        ctx.moveTo(ox, oy - 5);
        ctx.lineTo(ox, oy + 5);
        ctx.stroke();
      }

      ctx.restore();
    };

    drawFighterBoxSet(match.p2, -0.08);
    drawFighterBoxSet(match.p1, 0.08);
  }

  // 1. P1 & P2 Anime Portrait Frames
  const pSize = 50;
  drawPortraitFrame(12, 10, pSize, match.p1, p1Def, false);
  drawPortraitFrame(ARENA_WIDTH - 12 - pSize, 10, pSize, match.p2, p2Def, true);

  // 2. Slanted Commercial Arcade Lifebars (anchored symmetrically toward center timer)
  const barW = 316;
  const barH = 16;
  const barY = 13;
  const p1BarX = 68;
  const p2BarX = ARENA_WIDTH - 68 - barW;

  const drawLifebar = (bx, fighter, alignRight) => {
    const slant = alignRight ? 8 : -8;
    const hpRatio = Math.max(0, Math.min(1, fighter.hp / MAX_HP));
    const recRatio = Math.max(hpRatio, Math.min(1, fighter.recoverableHp / MAX_HP));
    const lowDanger = hpRatio > 0 && hpRatio < 0.26;

    // Outer dark iron trough
    drawSlantedRect(bx - 2, barY - 2, barW + 4, barH + 4, slant);
    ctx.fillStyle = 'rgba(8, 5, 6, 0.86)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = lowDanger && pulse > 0.5 ? '#ef4444' : '#b68b3a';
    ctx.stroke();

    // Recoverable Zoanthrope Cyan-Silver Health
    if (recRatio > 0) {
      const rw = barW * recRatio;
      const rx = alignRight ? bx + (barW - rw) : bx;
      drawSlantedRect(rx, barY, rw, barH, slant);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fill();
    }

    // Active Arcade Lifebar Fill (Gold -> Amber -> Crimson gradient)
    if (hpRatio > 0) {
      const hw = barW * hpRatio;
      const hx = alignRight ? bx + (barW - hw) : bx;
      const grad = ctx.createLinearGradient(bx, barY, bx + barW, barY);
      if (alignRight) {
        grad.addColorStop(0, '#991b1b');
        grad.addColorStop(0.45, '#dc2626');
        grad.addColorStop(0.8, '#f59e0b');
        grad.addColorStop(1, '#fde047');
      } else {
        grad.addColorStop(0, '#fde047');
        grad.addColorStop(0.2, '#f59e0b');
        grad.addColorStop(0.55, '#dc2626');
        grad.addColorStop(1, '#991b1b');
      }
      drawSlantedRect(hx, barY, hw, barH, slant);
      ctx.fillStyle = lowDanger && pulse > 0.55 ? '#ef4444' : grad;
      ctx.fill();

      // Top cel specular glass shine
      drawSlantedRect(hx, barY, hw, 4.5, slant * 0.35);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
    }

    // Subtle 25% metallic tick notches
    ctx.strokeStyle = 'rgba(12, 7, 8, 0.55)';
    ctx.lineWidth = 1;
    for (let t = 1; t <= 3; t += 1) {
      const tx = bx + (barW * t) / 4;
      ctx.beginPath();
      ctx.moveTo(tx + slant, barY);
      ctx.lineTo(tx, barY + barH);
      ctx.stroke();
    }
  };

  drawLifebar(p1BarX, match.p1, true);
  drawLifebar(p2BarX, match.p2, false);

  // 3. Blazing Zoanthrope BEAST Gauge + Fighter Nameplates
  const gaugeW = 204;
  const gaugeH = 7;
  const gaugeY = 34;
  const drawBeastGauge = (gx, fighter, alignRight) => {
    const ratio = Math.max(0, Math.min(1, fighter.beastGauge / 100));
    const ready = fighter.isBeast || fighter.beastGauge >= 50;
    const slant = alignRight ? 5 : -5;
    drawSlantedRect(gx, gaugeY, gaugeW, gaugeH, slant);
    ctx.fillStyle = 'rgba(9, 6, 7, 0.82)';
    ctx.fill();
    ctx.strokeStyle = ready ? '#f59e0b' : '#574c46';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (ratio > 0) {
      const fw = gaugeW * ratio;
      const fx = alignRight ? gx + (gaugeW - fw) : gx;
      const gGrad = ctx.createLinearGradient(gx, gaugeY, gx + gaugeW, gaugeY);
      if (fighter.isBeast) {
        gGrad.addColorStop(0, '#dc2626');
        gGrad.addColorStop(0.5, '#f97316');
        gGrad.addColorStop(1, '#fef08a');
      } else if (ready) {
        gGrad.addColorStop(0, '#d97706');
        gGrad.addColorStop(1, '#fde047');
      } else {
        gGrad.addColorStop(0, '#64748b');
        gGrad.addColorStop(1, '#94a3b8');
      }
      drawSlantedRect(fx, gaugeY, fw, gaugeH, slant);
      ctx.fillStyle = gGrad;
      ctx.fill();
    }

    // Beast status micro-tag
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = alignRight ? 'left' : 'right';
    const statusLabel = fighter.isBeast
      ? 'ZOANTHROPE'
      : ready
      ? 'BEAST READY'
      : `BEAST ${Math.round(fighter.beastGauge)}%`;
    drawOutlinedText(
      statusLabel,
      alignRight ? gx - 4 : gx + gaugeW + 4,
      gaugeY + 7,
      fighter.isBeast ? '#fca5a5' : ready ? '#fde047' : '#cbd5e1',
      '#090405',
      2.5
    );
  };

  drawBeastGauge(p1BarX + (barW - gaugeW), match.p1, true);
  drawBeastGauge(p2BarX, match.p2, false);

  // Fighter & Beast Nameplates + Round Win Diamonds
  ctx.font = 'bold 11.5px sans-serif';
  ctx.textAlign = 'left';
  drawOutlinedText(
    `${p1Def.name.toUpperCase()}  ·  ${p1Def.beast.toUpperCase()}`,
    p1BarX + 2,
    56,
    match.p1.isBeast ? '#fde68a' : colors.fg,
    '#080405',
    3
  );

  ctx.textAlign = 'right';
  drawOutlinedText(
    `${p2Def.beast.toUpperCase()}  ·  ${p2Def.name.toUpperCase()}`,
    p2BarX + barW - 2,
    56,
    match.p2.isBeast ? '#fde68a' : colors.fg,
    '#080405',
    3
  );

  // Round Win Gems flanking the center timer
  const roundsNeeded = match.roundsToWin || 2;
  const drawWinGems = (anchorX, dir, wins) => {
    for (let i = 0; i < roundsNeeded; i += 1) {
      const cx = anchorX + dir * i * 13;
      const cy = 47;
      const won = i < wins;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx + 5, cy);
      ctx.lineTo(cx, cy + 5);
      ctx.lineTo(cx - 5, cy);
      ctx.closePath();
      ctx.fillStyle = won ? '#ef4444' : 'rgba(24, 18, 18, 0.85)';
      ctx.fill();
      ctx.strokeStyle = won ? '#fde047' : '#786c64';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  };
  drawWinGems(ARENA_WIDTH / 2 - 34, -1, match.p1Wins);
  drawWinGems(ARENA_WIDTH / 2 + 34, 1, match.p2Wins);

  // 4. Center Octagonal Metallic Arcade Timer Plate
  const secs = Math.max(0, Math.ceil(match.timerFrames / 60));
  const cx = ARENA_WIDTH / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 21, 9);
  ctx.lineTo(cx + 21, 9);
  ctx.lineTo(cx + 27, 16);
  ctx.lineTo(cx + 27, 36);
  ctx.lineTo(cx + 20, 43);
  ctx.lineTo(cx - 20, 43);
  ctx.lineTo(cx - 27, 36);
  ctx.lineTo(cx - 27, 16);
  ctx.closePath();
  ctx.fillStyle = '#0c0809';
  ctx.fill();
  ctx.strokeStyle = secs <= 10 ? '#ef4444' : '#c59b45';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = 'bold 21px monospace';
  ctx.textAlign = 'center';
  drawOutlinedText(
    String(secs).padStart(2, '0'),
    cx,
    33,
    secs <= 10 ? '#fca5a5' : '#fef3c7',
    '#050203',
    3
  );
  ctx.restore();

  // 5. Anime Super Freeze Cut-In Strip (Beast Drive / Zoanthrope Burst)
  if (match.superFreeze > 0) {
    const p1Super =
      match.p1.state === 'drive' ||
      match.p1.state === 'beastDrive' ||
      match.p1.state === 'transform' ||
      match.p1.stateTimer > 0;
    const actor = p1Super ? match.p1 : match.p2;
    const actorDef = p1Super ? p1Def : p2Def;
    const cutY = 74;
    const cutH = 54;
    ctx.save();
    ctx.fillStyle = 'rgba(14, 5, 7, 0.88)';
    ctx.fillRect(0, cutY, ARENA_WIDTH, cutH);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cutY);
    ctx.lineTo(ARENA_WIDTH, cutY);
    ctx.moveTo(0, cutY + cutH);
    ctx.lineTo(ARENA_WIDTH, cutY + cutH);
    ctx.stroke();

    // Horizontal anime speedlines across the cut-in bar
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    for (let sy = cutY + 5; sy < cutY + cutH - 3; sy += 7) {
      ctx.fillRect((sy * 37) % 120, sy, 260 + ((sy * 53) % 340), 2);
    }

    const cutPortrait = getPortrait ? getPortrait(actor.fighterId, true) : null;
    if (cutPortrait) {
      const px = p1Super ? 56 : ARENA_WIDTH - 56 - cutH;
      ctx.drawImage(cutPortrait, px, cutY, cutH, cutH);
    }

    ctx.textAlign = p1Super ? 'left' : 'right';
    ctx.font = 'italic bold 22px sans-serif';
    const superTitle =
      actor.state === 'drive' || actor.state === 'beastDrive'
        ? `BEAST DRIVE · ${(actorDef.driveName || 'HYPER FANG').toUpperCase()}!`
        : `BEASTORIZE · ${actorDef.beast.toUpperCase()} AWAKENS!`;
    drawOutlinedText(
      superTitle,
      p1Super ? 124 : ARENA_WIDTH - 124,
      cutY + 35,
      '#fef08a',
      '#7f1d1d',
      4
    );
    ctx.restore();
  }

  // 6. Heavy Inked Arcade Combo Callouts
  if (match.p2.comboReceived >= 2) {
    ctx.textAlign = 'left';
    ctx.font = 'italic bold 18px sans-serif';
    drawOutlinedText(`${match.p2.comboReceived} HITS!`, 18, 86, '#fde047', '#7f1d1d', 4);
  }
  if (match.p1.comboReceived >= 2) {
    ctx.textAlign = 'right';
    ctx.font = 'italic bold 18px sans-serif';
    drawOutlinedText(`${match.p1.comboReceived} HITS!`, ARENA_WIDTH - 18, 86, '#fde047', '#7f1d1d', 4);
  }

  // 7. Center Announcer Callout (ROUND 1 / FIGHT! / K.O.!)
  if (match.callout && match.calloutTimer > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    drawSlantedRect(ARENA_WIDTH / 2 - 186, ARENA_HEIGHT / 2 - 32, 372, 48, 10);
    ctx.fillStyle = 'rgba(10, 6, 7, 0.82)';
    ctx.fill();
    ctx.strokeStyle = '#d4a13a';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.font = 'italic bold 25px sans-serif';
    drawOutlinedText(match.callout, ARENA_WIDTH / 2 + 4, ARENA_HEIGHT / 2 + 1, '#fef3c7', '#7f1d1d', 4.5);
    ctx.restore();
  }

  // 8. 60fps Competitive Frame Data & 24-Slot Color-Coded Frame Meter Strip (Lower Floor Apron)
  if (hudOptions?.showFrameData) {
    const panelX = 12;
    const panelY = 274;
    const panelW = ARENA_WIDTH - 24;
    const panelH = 50;
    ctx.save();
    ctx.fillStyle = 'rgba(7, 6, 9, 0.86)';
    ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.strokeStyle = 'rgba(197, 155, 69, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(panelX, panelY, panelW, panelH);

    const cellPalette = {
      S: '#06b6d4', // Startup (Cyan)
      A: '#ef4444', // Active Hitbox (Crimson)
      R: '#8b5cf6', // Recovery (Indigo-Violet)
      H: '#eab308', // Hitstun / Knockdown (Amber)
      B: '#3b82f6', // Guard / Blockstun (Blue)
      V: '#f8fafc', // Invulnerable (White)
      I: 'rgba(51, 65, 85, 0.55)', // Idle / Walk
    };

    const formatFighterFrameSummary = (f) => {
      const attacking = f.state === 'attack' || f.state === 'drive' || f.state === 'transform';
      const title = attacking
        ? `${(f.moveLabel || f.moveName || 'STRIKE').slice(0, 20)} [${f.stateFrame}/${f.moveTotal}f]`
        : `${f.state.toUpperCase()}${f.comboStep > 0 ? ` · C${f.comboStep}` : ''}`;
      const metrics =
        f.moveStartup > 0
          ? `S:${f.moveStartup}f A:${f.moveActive}f R:${f.moveRecovery || Math.max(0, f.moveTotal - f.moveStartup - f.moveActive)}f · ${f.moveHitLevel || 'MID'} · ${f.moveDamage || 0}dmg`
          : 'S:-- A:-- R:-- · 60Hz READY';
      return { title, metrics };
    };

    const drawFrameMeterSide = (f, startX, alignRight) => {
      const info = formatFighterFrameSummary(f);
      ctx.font = 'bold 9.5px monospace';
      ctx.textAlign = alignRight ? 'right' : 'left';
      const anchorX = alignRight ? startX + 362 : startX;
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(info.title, anchorX, panelY + 13);

      ctx.font = '9px monospace';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(info.metrics, anchorX, panelY + 25);

      // 24-cell 60fps Frame Meter Strip
      const hist = Array.isArray(f.frameHistory) ? f.frameHistory : [];
      const cells = 24;
      const cellW = 10;
      const gap = 1.5;
      const stripW = cells * (cellW + gap) - gap;
      const stripX = alignRight ? startX + 362 - stripW : startX;
      const stripY = panelY + 31;
      for (let i = 0; i < cells; i += 1) {
        const code = hist[hist.length - cells + i] || 'I';
        const cxCell = stripX + i * (cellW + gap);
        ctx.fillStyle = cellPalette[code] || cellPalette.I;
        ctx.fillRect(cxCell, stripY, cellW, 13);
        if (code !== 'I') {
          ctx.font = 'bold 7.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = code === 'V' || code === 'H' ? '#090607' : '#ffffff';
          ctx.fillText(code, cxCell + cellW * 0.5, stripY + 9.5);
        }
      }

      // Live Input Stream (for P1 or P2)
      const recentInputs = (f.inputLog || []).slice(-6).join(' ');
      if (recentInputs) {
        ctx.font = 'bold 8.5px monospace';
        ctx.textAlign = alignRight ? 'left' : 'right';
        ctx.fillStyle = '#fde047';
        ctx.fillText(
          recentInputs,
          alignRight ? startX : startX + 362,
          stripY + 10
        );
      }
    };

    drawFrameMeterSide(match.p1, 20, false);
    drawFrameMeterSide(match.p2, ARENA_WIDTH - 20 - 362, true);

    // Center Advantage Badge (+/-f On Hit / On Block / Counter) + Color Legend
    const midX = ARENA_WIDTH / 2;
    const advInfo = match.lastAdvantage && match.lastAdvantage.timer > 0 ? match.lastAdvantage : null;
    ctx.fillStyle = 'rgba(17, 13, 16, 0.96)';
    ctx.fillRect(midX - 44, panelY + 4, 88, 26);
    let advColor = '#94a3b8';
    let advText = 'ADV ±0f';
    if (advInfo) {
      const sign = advInfo.adv > 0 ? '+' : '';
      const prefix = advInfo.slot === 1 ? 'P1' : 'P2';
      advText = `${prefix} ${sign}${advInfo.adv}f ${advInfo.kind === 'COUNTER' ? 'CH!' : advInfo.kind}`;
      advColor = advInfo.adv > 0 ? '#4ade80' : advInfo.adv < 0 ? '#f87171' : '#fde047';
    }
    ctx.strokeStyle = advColor;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(midX - 44, panelY + 4, 88, 26);
    ctx.font = 'bold 9.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = advColor;
    ctx.fillText(advText, midX, panelY + 20);

    // Compact Box Legend below center badge
    ctx.font = 'bold 7.5px monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('S:Khởi A:Đòn R:Hồi', midX, panelY + 43);

    ctx.restore();
  }
}

export function createKumiteAudio() {
  let audioCtx = null;
  let muted = false;

  const ensureCtx = () => {
    if (muted || typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  };

  const tone = (freq, dur, type = 'square', gainVal = 0.08, endFreq = freq * 0.6) => {
    const c = ensureCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), c.currentTime + dur);
    g.gain.setValueAtTime(gainVal, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + dur);
  };

  return {
    setMuted: (val) => {
      muted = Boolean(val);
    },
    playEvents: (events = []) => {
      for (const ev of events) {
        if (ev === 'hit') tone(220, 0.08, 'sawtooth', 0.07, 90);
        else if (ev === 'heavy') tone(150, 0.16, 'sawtooth', 0.11, 55);
        else if (ev === 'block') tone(440, 0.06, 'triangle', 0.06, 300);
        else if (ev === 'beast') tone(180, 0.35, 'sawtooth', 0.12, 520);
        else if (ev === 'wallBreak') tone(110, 0.28, 'square', 0.12, 45);
        else if (ev === 'ko') tone(320, 0.45, 'sawtooth', 0.13, 60);
        else if (ev === 'challenger') {
          tone(580, 0.14, 'square', 0.11, 880);
          setTimeout(() => tone(880, 0.22, 'square', 0.11, 580), 150);
        }
      }
    },
  };
}
