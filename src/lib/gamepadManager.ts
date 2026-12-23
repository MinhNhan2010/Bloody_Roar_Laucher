/**
 * Modern Fighting-Game Controller Manager (XInput / Xbox Series, PS5 DualSense / PS4, Switch Pro, Fightstick)
 *
 * Features:
 *  - Auto-detection of controller family & button glyph set (Xbox, PlayStation, Switch, Keyboard)
 *  - Radial analog deadzone (0.26) + 8-way fighting-game directional gate (clean ↓↘→ QCF diagonals)
 *  - Modern fighting button layout:
 *      West  (X / □ / Y)       -> Punch (P)
 *      South (A / × / B)       -> Kick (K)
 *      East  (B / ○ / A)       -> Beast / Zoanthrope (B)
 *      North (Y / △ / X)       -> Guard-Break Throw / Command Technique Macro
 *      LB/LT (LB / L1 / L)     -> Guard (G)
 *      RB    (RB / R1 / R)     -> Beast Drive Super
 *      RT    (RT / R2 / ZR)    -> 1-Touch Signature Special (↓↘→ Macro)
 *      Select/Share            -> Toggle Live Hitbox & 60fps Frame Data Overlay
 *      Start/Options           -> Quick Rematch
 *  - Dual-Rumble Haptic Feedback (`vibrationActuator`) synced to combat events
 */

export type ControllerGlyphDevice = 'xbox' | 'playstation' | 'switch' | 'keyboard';
export type ControllerGlyphPreference = 'auto' | ControllerGlyphDevice;

export interface ConnectedPadSummary {
  index: number;
  id: string;
  shortName: string;
  device: Exclude<ControllerGlyphDevice, 'keyboard'>;
  hasRumble: boolean;
}

export interface PolledFighterPadInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  beast: boolean;
  guard: boolean;
  drive: boolean;
  special: boolean;
  throwMacro: boolean;
  toggleHitboxJustPressed: boolean;
  startJustPressed: boolean;
  active: boolean;
}

const GLYPH_PREF_KEY = 'br.controllerGlyphPref';
const RUMBLE_PREF_KEY = 'br.controllerRumble';
const RADIAL_DEADZONE = 0.26;
const TRIGGER_THRESHOLD = 0.35;

const prevSystemButtons = new Map<number, { select: boolean; start: boolean }>();

export function detectControllerDeviceFromId(rawId: string): {
  device: Exclude<ControllerGlyphDevice, 'keyboard'>;
  shortName: string;
} {
  const id = (rawId || '').toLowerCase();
  if (
    id.includes('054c') ||
    id.includes('dualsense') ||
    id.includes('dualshock') ||
    id.includes('playstation') ||
    id.includes('ps5') ||
    id.includes('ps4') ||
    id.includes('wireless controller')
  ) {
    const isPs5 = id.includes('dualsense') || id.includes('0ce6') || id.includes('ps5');
    return {
      device: 'playstation',
      shortName: isPs5 ? 'PS5 DualSense' : 'PlayStation DS4',
    };
  }
  if (
    id.includes('057e') ||
    id.includes('nintendo') ||
    id.includes('switch') ||
    id.includes('pro controller') ||
    id.includes('joy-con')
  ) {
    return {
      device: 'switch',
      shortName: 'Switch Pro',
    };
  }
  if (
    id.includes('fightstick') ||
    id.includes('arcade') ||
    id.includes('hori') ||
    id.includes('qanba') ||
    id.includes('hitbox')
  ) {
    return {
      device: 'xbox',
      shortName: 'Arcade Fightstick',
    };
  }
  return {
    device: 'xbox',
    shortName: id.includes('xbox') || id.includes('xinput') ? 'Xbox Controller' : 'Gamepad XInput',
  };
}

export function listConnectedGamepads(): ConnectedPadSummary[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  const rawPads = navigator.getGamepads() || [];
  const out: ConnectedPadSummary[] = [];
  for (let i = 0; i < rawPads.length; i += 1) {
    const pad = rawPads[i];
    if (!pad || !pad.connected) continue;
    const det = detectControllerDeviceFromId(pad.id);
    const anyPad = pad as any;
    out.push({
      index: pad.index,
      id: pad.id,
      shortName: det.shortName,
      device: det.device,
      hasRumble: Boolean(anyPad.vibrationActuator && typeof anyPad.vibrationActuator.playEffect === 'function'),
    });
  }
  return out;
}

export function getStoredGlyphPreference(): ControllerGlyphPreference {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(GLYPH_PREF_KEY) : null;
    if (v === 'xbox' || v === 'playstation' || v === 'switch' || v === 'keyboard' || v === 'auto') {
      return v;
    }
  } catch {
    /* ignore */
  }
  return 'auto';
}

export function setStoredGlyphPreference(pref: ControllerGlyphPreference): void {
  try {
    localStorage.setItem(GLYPH_PREF_KEY, pref);
  } catch {
    /* ignore */
  }
}

export function getStoredRumbleEnabled(): boolean {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(RUMBLE_PREF_KEY) : null;
    return v === null ? true : v === '1';
  } catch {
    return true;
  }
}

export function setStoredRumbleEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(RUMBLE_PREF_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function resolveEffectiveGlyphDevice(
  pref: ControllerGlyphPreference,
  pads: ConnectedPadSummary[]
): ControllerGlyphDevice {
  if (pref !== 'auto') return pref;
  if (pads.length > 0) return pads[0].device;
  return 'xbox';
}

function quantize8WayStick(axRaw: number, ayRaw: number): {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
} {
  const mag = Math.hypot(axRaw, ayRaw);
  if (mag < RADIAL_DEADZONE) {
    return { left: false, right: false, up: false, down: false };
  }
  // 8-way angular sectors (each 45 deg = PI/4; diagonals span ±22.5 deg)
  const angle = Math.atan2(ayRaw, axRaw); // -PI..PI, 0 = right, PI/2 = down
  const deg = (angle * 180) / Math.PI;
  const right = deg > -67.5 && deg < 67.5;
  const left = deg > 112.5 || deg < -112.5;
  const down = deg > 22.5 && deg < 157.5;
  const up = deg < -22.5 && deg > -157.5;
  return { left, right, up, down };
}

export function pollGamepadForSlot(slotOrder = 0): PolledFighterPadInput {
  const empty: PolledFighterPadInput = {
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
    throwMacro: false,
    toggleHitboxJustPressed: false,
    startJustPressed: false,
    active: false,
  };
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return empty;
  }
  const activePads = Array.from(navigator.getGamepads() || []).filter(
    (p): p is Gamepad => Boolean(p && p.connected)
  );
  const pad = activePads[slotOrder];
  if (!pad) return empty;

  const btn = (idx: number, threshold = 0.5): boolean => {
    const b = pad.buttons[idx];
    if (!b) return false;
    return Boolean(b.pressed || b.value >= threshold);
  };

  const stick = quantize8WayStick(pad.axes[0] || 0, pad.axes[1] || 0);
  const left = btn(14) || stick.left;
  const right = btn(15) || stick.right;
  const up = btn(12) || stick.up;
  const down = btn(13) || stick.down;

  const punch = btn(2); // West (X / □ / Y)
  const kick = btn(0); // South (A / × / B)
  const beast = btn(1); // East (B / ○ / A)
  const throwMacro = btn(3); // North (Y / △ / X)
  const guard = btn(4) || btn(6, TRIGGER_THRESHOLD); // LB/L1 or LT/L2
  const drive = btn(5); // RB/R1
  const special = btn(7, TRIGGER_THRESHOLD); // RT/R2 -> 1-Touch Signature Special

  const rawSelect = btn(8);
  const rawStart = btn(9);
  const prevSys = prevSystemButtons.get(pad.index) || { select: false, start: false };
  const toggleHitboxJustPressed = rawSelect && !prevSys.select;
  const startJustPressed = rawStart && !prevSys.start;
  prevSystemButtons.set(pad.index, { select: rawSelect, start: rawStart });

  const active =
    left ||
    right ||
    up ||
    down ||
    punch ||
    kick ||
    beast ||
    guard ||
    drive ||
    special ||
    throwMacro ||
    toggleHitboxJustPressed ||
    startJustPressed;

  return {
    left,
    right,
    up,
    down,
    punch,
    kick,
    beast,
    guard,
    drive,
    special,
    throwMacro,
    toggleHitboxJustPressed,
    startJustPressed,
    active,
  };
}

export function triggerGamepadRumble(events: string[], enabled = true): void {
  if (!enabled || !events || events.length === 0) return;
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;

  let duration = 0;
  let strongMagnitude = 0;
  let weakMagnitude = 0;

  for (const ev of events) {
    if (ev === 'ko' || ev === 'wallBreak' || ev === 'beast') {
      duration = Math.max(duration, 250);
      strongMagnitude = Math.max(strongMagnitude, 0.92);
      weakMagnitude = Math.max(weakMagnitude, 0.95);
    } else if (ev === 'heavy') {
      duration = Math.max(duration, 145);
      strongMagnitude = Math.max(strongMagnitude, 0.68);
      weakMagnitude = Math.max(weakMagnitude, 0.72);
    } else if (ev === 'hit') {
      duration = Math.max(duration, 70);
      strongMagnitude = Math.max(strongMagnitude, 0.22);
      weakMagnitude = Math.max(weakMagnitude, 0.42);
    } else if (ev === 'block') {
      duration = Math.max(duration, 55);
      strongMagnitude = Math.max(strongMagnitude, 0.14);
      weakMagnitude = Math.max(weakMagnitude, 0.26);
    }
  }

  if (duration <= 0) return;

  const pads = navigator.getGamepads() || [];
  for (let i = 0; i < pads.length; i += 1) {
    const pad = pads[i] as any;
    if (!pad || !pad.connected) continue;
    try {
      if (pad.vibrationActuator && typeof pad.vibrationActuator.playEffect === 'function') {
        pad.vibrationActuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration,
            weakMagnitude,
            strongMagnitude,
          })
          .catch(() => {});
      }
    } catch {
      /* ignore unsupported actuator */
    }
  }
}
