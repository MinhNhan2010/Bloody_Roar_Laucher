import * as THREE from 'three';

/**
 * Runtime player for the baked fight-motion library
 * (public/models/motion/br_motion_library.json, built by scripts/build-motion-library.mjs
 * from assets/motion/br_moves.spec.json).
 *
 * Each row = [hipsOffX, hipsY, hipsOffZ, hipsRX, hipsRY, hipsRZ, then XYZ Euler for
 * torso, neck, head, shoulderL, elbowL, shoulderR, elbowR, hipL, kneeL, hipR, kneeR].
 * hipsY is in "0.88 units" (multiply by yUnit). Hips use Euler order YXZ.
 *
 * After applying a row the hips are re-grounded per model (lowest support ankle on the
 * floor, airborne frames only lifted out of it) - the same hip-height solve the baker
 * uses, so different body proportions keep their feet on the floor.
 */

export type MotionStyle = 'library' | 'classic';

interface MotionClip {
  length: number;
  loop: boolean;
  clock: 'state' | 'time';
  contact: number | null;
  support: string;
  frames: number[][];
}

interface MotionLibrary {
  fps: number;
  baseHipsY: number;
  clips: Record<string, MotionClip>;
}

export interface MotionJoints {
  hips: THREE.Object3D;
  torso: THREE.Object3D;
  neck: THREE.Object3D;
  head: THREE.Object3D;
  shoulderL: THREE.Object3D;
  elbowL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  elbowR: THREE.Object3D;
  hipL: THREE.Object3D;
  kneeL: THREE.Object3D;
  hipR: THREE.Object3D;
  kneeR: THREE.Object3D;
}

const ORDER: (keyof MotionJoints)[] = ['torso', 'neck', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR'];
const STYLE_KEY = 'br.motionStyle';
const LIBRARY_URL = '/br-assets/motion/br_motion_library.json';
const FALLBACK_LIBRARY_URL = '/models/motion/br_motion_library.json';

let library: MotionLibrary | null = null;
let loadState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';

export function ensureMotionLibrary(): void {
  if (loadState !== 'idle' || typeof fetch === 'undefined') return;
  loadState = 'loading';
  fetch(LIBRARY_URL)
    .then((r) => (r.ok ? r.json() : fetch(FALLBACK_LIBRARY_URL).then((r2) => (r2.ok ? r2.json() : null))))
    .then((j) => {
      if (j && j.clips) {
        library = j as MotionLibrary;
        loadState = 'ready';
      } else {
        loadState = 'failed';
      }
    })
    .catch(() => {
      loadState = 'failed';
    });
}

export function isMotionLibraryReady(): boolean {
  return loadState === 'ready';
}

export function getMotionClipNames(): string[] {
  return library ? Object.keys(library.clips) : [];
}

export function getMotionStyle(): MotionStyle {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STYLE_KEY) === 'classic' ? 'classic' : 'library';
  } catch {
    return 'library';
  }
}

export function setMotionStyle(style: MotionStyle): void {
  try {
    localStorage.setItem(STYLE_KEY, style);
  } catch {
    /* ignore */
  }
}

export interface FighterPostureSignature {
  torsoPitch?: number;
  torsoYaw?: number;
  guardLift?: number;
  armSpread?: number;
  kneeFlex?: number;
  bobHz?: number;
}

export function resolveMotionClip(
  state: string,
  moveName?: string,
  moveClip?: string,
  idleClip?: string
): string | null {
  if (!library) return null;
  const has = (n: string) => Boolean(library && library.clips[n]);
  if (state === 'idle') {
    if (idleClip && has(idleClip)) return idleClip;
    return has('idle') ? 'idle' : null;
  }
  if (state === 'blockstun') return has('guard') ? 'guard' : null;
  if (state === 'attack') {
    if (moveClip && has(moveClip)) return moveClip;
    if (moveName && has(moveName)) return moveName;
    return has('PUNCH_1') ? 'PUNCH_1' : null;
  }
  if (state === 'drive') {
    if (moveClip && has(moveClip)) return moveClip;
    return has('BEAST_DRIVE') ? 'BEAST_DRIVE' : null;
  }
  return has(state) ? state : null;
}

function clipFrame(
  clip: MotionClip,
  fps: number,
  stateFrame: number,
  timeSec: number,
  moveStartup?: number,
  bobHz = 1.0
): number {
  if (clip.clock === 'time') return (timeSec * bobHz * fps) % clip.length;
  if (clip.loop) return stateFrame % clip.length;
  let f = stateFrame;
  if (clip.contact !== null && moveStartup && moveStartup > 0) {
    // land the authored contact key exactly on the engine's first active frame
    f = stateFrame < moveStartup ? (stateFrame * clip.contact) / moveStartup : clip.contact + (stateFrame - moveStartup);
  }
  return Math.max(0, Math.min(clip.length, f));
}

interface GroundCalib {
  groundY: number;
  thighL: number;
  thighR: number;
}

const calibCache = new WeakMap<THREE.Object3D, GroundCalib | null>();
const tmpV = new THREE.Vector3();

function ankleLocal(j: MotionJoints, knee: THREE.Object3D, len: number): number {
  tmpV.set(0, -len, 0);
  knee.localToWorld(tmpV);
  const parent = j.hips.parent;
  if (parent) parent.worldToLocal(tmpV);
  return tmpV.y;
}

function getCalib(j: MotionJoints, base: { x: number; y: number; z: number }): GroundCalib | null {
  if (calibCache.has(j.hips)) return calibCache.get(j.hips) ?? null;
  const legsOk = j.kneeL.parent && j.kneeR.parent && j.kneeL.position.lengthSq() > 1e-6 && j.kneeR.position.lengthSq() > 1e-6;
  if (!legsOk) {
    calibCache.set(j.hips, null);
    return null;
  }
  const saved = new Map<THREE.Object3D, THREE.Euler>();
  const all: THREE.Object3D[] = [j.hips, ...ORDER.map((k) => j[k])];
  for (const o of all) saved.set(o, o.rotation.clone());
  const savedPos = j.hips.position.clone();
  for (const o of all) o.rotation.set(0, 0, 0);
  j.hips.position.set(base.x, base.y, base.z);
  j.hips.updateMatrixWorld(true);
  const calib: GroundCalib = {
    thighL: j.kneeL.position.length(),
    thighR: j.kneeR.position.length(),
    groundY: 0,
  };
  calib.groundY = Math.min(ankleLocal(j, j.kneeL, calib.thighL), ankleLocal(j, j.kneeR, calib.thighR));
  for (const o of all) o.rotation.copy(saved.get(o) as THREE.Euler);
  j.hips.position.copy(savedPos);
  calibCache.set(j.hips, calib);
  return calib;
}

/** Returns false when the library (or the clip) is unavailable so the caller can fall back. */
export function applyMotionLibrary(
  j: MotionJoints,
  clipName: string,
  stateFrame: number,
  timeSec: number,
  moveStartup: number | undefined,
  faceYaw: number,
  base: { x: number; y: number; z: number },
  yUnit: number,
  posture?: FighterPostureSignature,
  state?: string
): boolean {
  if (!library) return false;
  const clip = library.clips[clipName];
  if (!clip || clip.frames.length === 0) return false;
  const calib = getCalib(j, base);

  const f = clipFrame(clip, library.fps, stateFrame, timeSec, moveStartup, posture?.bobHz ?? 1.0);
  const i0 = Math.floor(f);
  const i1 = Math.min(clip.frames.length - 1, i0 + 1);
  const w = f - i0;
  const a = clip.frames[Math.min(i0, clip.frames.length - 1)];
  const b = clip.frames[i1];
  const v = (n: number) => a[n] + (b[n] - a[n]) * w;

  const ox = v(0) * yUnit;
  const oz = v(2) * yUnit;
  const c = Math.cos(faceYaw);
  const s = Math.sin(faceYaw);
  j.hips.rotation.order = 'YXZ';
  j.hips.position.set(base.x + ox * c + oz * s, v(1) * yUnit, base.z - ox * s + oz * c);
  j.hips.rotation.set(v(3), faceYaw + v(4), v(5), 'YXZ');
  ORDER.forEach((k, n) => {
    j[k].rotation.set(v(6 + n * 3), v(7 + n * 3), v(8 + n * 3));
  });

  // Apply per-fighter biomechanical posture signature so no two fighters share identical stance silhouettes
  if (posture && (state === 'idle' || state === 'walk' || state === 'guard' || !state)) {
    const wStance = state === 'walk' ? 0.55 : 0.85;
    j.torso.rotation.x += (posture.torsoPitch ?? 0) * 0.35 * wStance;
    j.torso.rotation.y += (posture.torsoYaw ?? 0) * 0.42 * wStance;
    j.shoulderL.rotation.x -= (posture.guardLift ?? 0) * 0.45 * wStance;
    j.shoulderR.rotation.x -= (posture.guardLift ?? 0) * 0.45 * wStance;
    j.shoulderL.rotation.z -= (posture.armSpread ?? 0) * 0.42 * wStance;
    j.shoulderR.rotation.z += (posture.armSpread ?? 0) * 0.42 * wStance;
  }

  if (calib) {
    j.hips.updateMatrixWorld(true);
    const yl = ankleLocal(j, j.kneeL, calib.thighL);
    const yr = ankleLocal(j, j.kneeR, calib.thighR);
    const sc = clip.support[Math.min(clip.support.length - 1, Math.round(f))] || 'b';
    const low = sc === 'l' ? yl : sc === 'r' ? yr : Math.min(yl, yr);
    let dy = calib.groundY - low;
    if (sc === 'n') dy = Math.max(0, calib.groundY - Math.min(yl, yr));
    // keep the correction bounded so a broken rig never launches the model
    j.hips.position.y += Math.max(-0.35 * yUnit, Math.min(0.35 * yUnit, dy));
  }
  return true;
}
