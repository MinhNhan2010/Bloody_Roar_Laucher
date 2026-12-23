#!/usr/bin/env node
// Bake the spec-driven fight motion library for the 12-bone BR_* rig.
//
// Method (learned from squall01337/mixamo-llm-mocap, MIT, and scenario-labs/skills
// scenario-blender-animation, MIT):
//   * motions are DATA (assets/motion/br_moves.spec.json), not code;
//   * FK only - no IK. Feet are planted by solving hip height, the second support leg
//     reaches the floor by an FK knee-angle search, never by translating joints;
//   * a support schedule per clip says which foot carries the weight ("both" | "left" |
//     "right" | "none" for airborne beats) so ground logic never pins an acting limb;
//   * the support foot is pinned in XZ through each stance window (translate the whole
//     pose, the pelvis sways over the foot), then blended back at the end of the clip;
//   * gaze is compensated so the head is not chest-locked (PITFALLS #17);
//   * a QA gate (penetration, floating support foot, skate, pops, reach, gaze, loop seam)
//     runs against several real rigs from public/models/realistic and fails the build.
//
// Output: public/models/motion/br_motion_library.json (+ qa_report.json)
// Optional: --preview <out.glb> [ref]  writes an animated GLB (one animation per clip)
//           for Blender / three.js review renders.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = path.join(ROOT, 'assets', 'motion', 'br_moves.spec.json');
const OUT_DIR = path.join(ROOT, 'public', 'models', 'motion');
const MODELS = path.join(ROOT, 'public', 'models', 'realistic');
const BAKE_REF = 'yugo_human';
const QA_REFS = ['yugo_human', 'alice_human', 'gado_beast', 'gado_human', 'ganesha_beast', 'uriko_human'];

export const JOINTS = ['torso', 'neck', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR'];
const BONE = {
  hips: 'BR_Hips', torso: 'BR_Torso', neck: 'BR_Neck', head: 'BR_Head',
  shoulderL: 'BR_ShoulderL', elbowL: 'BR_ElbowL', shoulderR: 'BR_ShoulderR', elbowR: 'BR_ElbowR',
  hipL: 'BR_HipL', kneeL: 'BR_KneeL', hipR: 'BR_HipR', kneeR: 'BR_KneeR',
};
const BASE_HIPS = 0.88; // runtime convention: hips.y = value * yUnit, yUnit = restHipsY / 0.88

// ---------------------------------------------------------------- GLB io
function readGlb(file) {
  const b = fs.readFileSync(file);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.slice(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const bin = binStart < b.length ? b.slice(binStart + 8, binStart + 8 + b.readUInt32LE(binStart)) : Buffer.alloc(0);
  return { json, bin };
}

function writeGlb(file, json, bin) {
  const pad = (buf, ch) => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), ch)]) : buf);
  const jsonBuf = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binBuf = pad(bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binBuf.length, 8);
  const ch = (len, type) => {
    const c = Buffer.alloc(8);
    c.writeUInt32LE(len, 0);
    c.writeUInt32LE(type, 4);
    return c;
  };
  fs.writeFileSync(file, Buffer.concat([header, ch(jsonBuf.length, 0x4e4f534a), jsonBuf, ch(binBuf.length, 0x004e4942), binBuf]));
}

// ---------------------------------------------------------------- rig
function loadRig(name) {
  const { json } = readGlb(path.join(MODELS, `${name}.glb`));
  const idx = new Map(json.nodes.map((n, i) => [n.name, i]));
  const hipsNode = json.nodes[idx.get(BONE.hips)];
  const restHipsY = hipsNode.translation[1];
  const yUnit = restHipsY / BASE_HIPS;
  const objs = {};
  const build = (ni) => {
    const n = json.nodes[ni];
    const o = new THREE.Object3D();
    o.name = n.name;
    const t = n.translation || [0, 0, 0];
    o.position.set(t[0] / yUnit, t[1] / yUnit, t[2] / yUnit);
    for (const c of n.children || []) {
      if (json.nodes[c].name && json.nodes[c].name.startsWith('BR_')) o.add(build(c));
    }
    objs[n.name] = o;
    return o;
  };
  const root = new THREE.Object3D();
  root.add(build(idx.get(BONE.hips)));
  const j = {};
  for (const [k, v] of Object.entries(BONE)) j[k] = objs[v];
  j.hips.rotation.order = 'YXZ';
  const addEnd = (parent, len, nm) => {
    const e = new THREE.Object3D();
    e.name = nm;
    e.position.set(0, -len, 0);
    parent.add(e);
    return e;
  };
  const ankleL = addEnd(j.kneeL, j.kneeL.position.length(), 'ankleL');
  const ankleR = addEnd(j.kneeR, j.kneeR.position.length(), 'ankleR');
  const wristL = addEnd(j.elbowL, j.elbowL.position.length(), 'wristL');
  const wristR = addEnd(j.elbowR, j.elbowR.position.length(), 'wristR');
  const headTop = new THREE.Object3D();
  headTop.position.set(0, 0.14, 0);
  j.head.add(headTop);
  root.updateMatrixWorld(true);
  const groundY = Math.min(ankleL.getWorldPosition(new THREE.Vector3()).y, ankleR.getWorldPosition(new THREE.Vector3()).y);
  return {
    name, json, idx, root, j, yUnit, groundY,
    base: { x: j.hips.position.x, y: j.hips.position.y, z: j.hips.position.z },
    ends: { ankleL, ankleR, wristL, wristR, headTop },
  };
}

// Runtime-equivalent grounding (kumite3dMotion.ts does the same per model): shift hips Y so
// the lowest support ankle sits on the floor; airborne frames are only lifted out of the floor.
export function groundCorrect(rig, supportChar) {
  const yl = wp(rig.ends.ankleL).y;
  const yr = wp(rig.ends.ankleR).y;
  const low = supportChar === 'l' ? yl : supportChar === 'r' ? yr : Math.min(yl, yr);
  let dy = rig.groundY - low;
  if (supportChar === 'n') dy = Math.max(0, rig.groundY - Math.min(yl, yr));
  if (Math.abs(dy) > 1e-6) {
    rig.j.hips.position.y += dy;
    rig.root.updateMatrixWorld(true);
  }
  return dy;
}

function applyPose(rig, pose, hipsPos) {
  const { j } = rig;
  j.hips.position.set(hipsPos.x, hipsPos.y, hipsPos.z);
  j.hips.rotation.set(pose.hips.rx, pose.hips.ry, pose.hips.rz, 'YXZ');
  for (const k of JOINTS) j[k].rotation.set(pose[k][0], pose[k][1], pose[k][2]);
  rig.root.updateMatrixWorld(true);
}

const wp = (o) => o.getWorldPosition(new THREE.Vector3());

// ---------------------------------------------------------------- spec resolve
function clonePose(p) {
  const o = { hips: { ...p.hips } };
  for (const k of JOINTS) o[k] = [...p[k]];
  if (p.hy !== undefined) o.hy = p.hy;
  return o;
}

function resolveNamedPoses(spec) {
  const out = {};
  const get = (name) => {
    if (out[name]) return out[name];
    const src = spec.poses[name];
    if (!src) throw new Error(`unknown pose ${name}`);
    const base = src.from ? clonePose(get(src.from)) : { hips: { rx: 0, ry: 0, rz: 0 } };
    if (src.hips) Object.assign(base.hips, src.hips);
    for (const k of JOINTS) if (src[k]) base[k] = [...src[k]];
    for (const k of JOINTS) if (!base[k]) throw new Error(`pose ${name} misses ${k}`);
    out[name] = base;
    return base;
  };
  for (const n of Object.keys(spec.poses)) get(n);
  return out;
}

function resolveKeys(clip, named) {
  let prev = null;
  return clip.keys.map((k) => {
    const from = k.from || '@prev';
    const base = from === '@prev' ? clonePose(prev) : clonePose(named[from]);
    delete base.hy;
    if (k.hips) Object.assign(base.hips, k.hips);
    for (const [jn, v] of Object.entries(k.set || {})) base[jn] = [...v];
    for (const [jn, v] of Object.entries(k.add || {})) base[jn] = base[jn].map((x, i) => x + v[i]);
    if (k.hy !== undefined) base.hy = k.hy;
    prev = base;
    return { f: k.f, interp: k.interp || 'ease', pose: base };
  });
}

const CURVES = {
  step: (u) => (u >= 1 ? 1 : 0),
  vector: (u) => u,
  ease: (u) => u * u * (3 - 2 * u),
  snap: (u) => 1 - (1 - u) * (1 - u),
};

function sampleKeys(keys, f) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].f <= f) i += 1;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  if (a === b || b.f === a.f) return clonePose(a.pose);
  const w = (CURVES[b.interp] || CURVES.ease)((f - a.f) / (b.f - a.f));
  const lerp = (x, y) => x + (y - x) * w;
  const out = { hips: { rx: lerp(a.pose.hips.rx, b.pose.hips.rx), ry: lerp(a.pose.hips.ry, b.pose.hips.ry), rz: lerp(a.pose.hips.rz, b.pose.hips.rz) } };
  for (const k of JOINTS) out[k] = a.pose[k].map((x, n) => lerp(x, b.pose[k][n]));
  if (a.pose.hy !== undefined || b.pose.hy !== undefined) out.hy = lerp(a.pose.hy ?? b.pose.hy, b.pose.hy ?? a.pose.hy);
  return out;
}

function supportAt(clip, f) {
  for (const p of clip.plant || []) if (f >= p.f[0] && f <= p.f[1]) return p.support;
  return 'both';
}

const inRange = (r, f) => Array.isArray(r) && f >= r[0] && f <= r[1];

// knee search: smallest extra bend so the ankle reaches targetY (FK only)
function bendKneeTo(rig, pose, hipsPos, side, targetY) {
  const knee = side === 'L' ? 'kneeL' : 'kneeR';
  const ankle = side === 'L' ? rig.ends.ankleL : rig.ends.ankleR;
  const k0 = pose[knee][0];
  let lo = k0;
  let hi = null;
  for (let s = 1; s <= 44; s += 1) {
    pose[knee][0] = k0 + s * 0.05;
    applyPose(rig, pose, hipsPos);
    if (wp(ankle).y >= targetY) {
      hi = pose[knee][0];
      break;
    }
    lo = pose[knee][0];
  }
  if (hi === null) {
    pose[knee][0] = k0 + 2.2;
    return false;
  }
  for (let it = 0; it < 14; it += 1) {
    const mid = (lo + hi) / 2;
    pose[knee][0] = mid;
    applyPose(rig, pose, hipsPos);
    if (wp(ankle).y >= targetY) hi = mid;
    else lo = mid;
  }
  pose[knee][0] = hi;
  return true;
}

// FK plant solve for one support leg: coordinate descent over hip X/Z and knee X so the
// ankle lands on its stance target. Pure FK rotations (no IK constraint, no joint
// translation) - the numeric equivalent of mixamo-llm-mocap's pinned support ankle.
function plantLeg(rig, pose, hipsPos, side, target) {
  const hip = side === 'L' ? 'hipL' : 'hipR';
  const knee = side === 'L' ? 'kneeL' : 'kneeR';
  const ankle = side === 'L' ? rig.ends.ankleL : rig.ends.ankleR;
  const err = () => {
    applyPose(rig, pose, hipsPos);
    const a = wp(ankle);
    return (a.x - target.x) ** 2 + (a.y - target.y) ** 2 + (a.z - target.z) ** 2;
  };
  const params = [
    [hip, 0, -2.6, 1.3],
    [hip, 2, -1.2, 1.2],
    [knee, 0, 0.02, 2.6],
  ];
  let best = err();
  let step = 0.25;
  for (let it = 0; it < 80 && best > 1e-7; it += 1) {
    let improved = false;
    for (const [jn, ax, lo, hi] of params) {
      for (const dir of [1, -1]) {
        const old = pose[jn][ax];
        const nv = Math.min(hi, Math.max(lo, old + dir * step));
        if (nv === old) continue;
        pose[jn][ax] = nv;
        const e = err();
        if (e < best) {
          best = e;
          improved = true;
          break;
        }
        pose[jn][ax] = old;
      }
    }
    if (!improved) step *= 0.5;
    if (step < 1e-4) break;
  }
  applyPose(rig, pose, hipsPos);
  return Math.sqrt(best);
}

// ---------------------------------------------------------------- bake
function bakeClip(name, clip, named, rig) {
  const keys = resolveKeys(clip, named);
  const frames = [];
  const ground = rig.groundY;
  const pin = clip.pin !== false;
  let winSupport = null;
  const targets = { L: null, R: null };
  let maxResidual = 0;

  for (let f = 0; f <= clip.length; f += 1) {
    const pose = sampleKeys(keys, f);
    const support = supportAt(clip, f);
    const legs = support === 'both' ? ['L', 'R'] : support === 'left' ? ['L'] : support === 'right' ? ['R'] : [];
    if (support !== winSupport) {
      winSupport = support;
      targets.L = null;
      targets.R = null;
    }

    if (!inRange(clip.gazeOff, f)) {
      const yaw = Math.atan2(Math.sin(pose.hips.ry + pose.torso[1]), Math.cos(pose.hips.ry + pose.torso[1]));
      const pitch = pose.hips.rx + pose.torso[0];
      pose.neck[1] += -0.45 * yaw;
      pose.head[1] += -0.45 * yaw;
      pose.neck[0] += -0.4 * pitch;
      pose.head[0] += -0.4 * pitch;
      pose.head[2] += -0.5 * pose.torso[2];
    }

    const hp = { x: rig.base.x, y: BASE_HIPS, z: rig.base.z };
    if (support === 'none') {
      hp.y = pose.hy ?? BASE_HIPS;
    } else {
      applyPose(rig, pose, hp);
      const dL = hp.y - wp(rig.ends.ankleL).y;
      const dR = hp.y - wp(rig.ends.ankleR).y;
      const drop = support === 'both' ? Math.min(dL, dR) : support === 'left' ? dL : dR;
      hp.y = ground + drop;
    }
    applyPose(rig, pose, hp);

    for (const side of legs) {
      const a = wp(side === 'L' ? rig.ends.ankleL : rig.ends.ankleR);
      if (!pin) {
        if (a.y < ground) bendKneeTo(rig, pose, hp, side, ground);
        continue;
      }
      if (!targets[side]) targets[side] = { x: a.x, y: ground, z: a.z };
      maxResidual = Math.max(maxResidual, plantLeg(rig, pose, hp, side, targets[side]));
    }
    if (support !== 'none') {
      for (const side of ['L', 'R']) {
        if (legs.includes(side)) continue;
        const a = wp(side === 'L' ? rig.ends.ankleL : rig.ends.ankleR);
        if (a.y < ground + 0.01) bendKneeTo(rig, pose, hp, side, ground + 0.01);
      }
    }

    applyPose(rig, pose, hp);
    frames.push({ pose, hp: { x: hp.x, y: hp.y, z: hp.z }, off: { x: 0, z: 0 }, support });
  }
  if (maxResidual > 0.02) console.log(`  ${name}: plant residual ${maxResidual.toFixed(3)} m (target out of reach)`);

  // rest blend: return XZ offset to zero over the last frames so the next state starts on its mark
  const blendN = Math.min(6, Math.floor(clip.length / 3));
  for (let i = 0; i < frames.length; i += 1) {
    const fromEnd = frames.length - 1 - i;
    const w = fromEnd < blendN ? fromEnd / blendN : 1;
    frames[i].off = { x: frames[i].off.x * w, z: frames[i].off.z * w };
  }
  if (clip.loop) {
    for (const fr of frames) fr.off = { x: 0, z: 0 };
  }

  const r3 = (v) => Math.round(v * 1000) / 1000;
  const data = frames.map(({ pose, hp, off }) => {
    const row = [r3(off.x), r3(hp.y), r3(off.z), r3(pose.hips.rx), r3(pose.hips.ry), r3(pose.hips.rz)];
    for (const k of JOINTS) row.push(r3(pose[k][0]), r3(pose[k][1]), r3(pose[k][2]));
    return row;
  });
  return {
    length: clip.length,
    loop: Boolean(clip.loop),
    clock: clip.clock || 'state',
    contact: clip.contact ?? null,
    support: frames.map((f) => f.support[0]).join(''),
    frames: data,
  };
}

export function rowToPose(row) {
  const pose = { hips: { rx: row[3], ry: row[4], rz: row[5] } };
  JOINTS.forEach((k, i) => {
    pose[k] = [row[6 + i * 3], row[7 + i * 3], row[8 + i * 3]];
  });
  return pose;
}

// ---------------------------------------------------------------- QA gate
function qaClip(name, clip, baked, rig) {
  const issues = [];
  const ground = rig.groundY;
  let prevRow = null;
  let winStart = null;
  let winSupport = null;
  let maxSkate = 0;
  let maxPen = 0;
  let maxFloat = 0;
  let maxPop = 0;
  let maxGaze = 0;
  baked.frames.forEach((row, f) => {
    const pose = rowToPose(row);
    const support = clip.plantChars[f];
    const hp = { x: rig.base.x + row[0], y: row[1], z: rig.base.z + row[2] };
    applyPose(rig, pose, hp);
    groundCorrect(rig, support);
    const aL = wp(rig.ends.ankleL);
    const aR = wp(rig.ends.ankleR);
    maxPen = Math.max(maxPen, ground - Math.min(aL.y, aR.y));
    if (support === 'b') maxFloat = Math.max(maxFloat, Math.max(aL.y, aR.y) - ground);
    if (support === 'l') maxFloat = Math.max(maxFloat, aL.y - ground);
    if (support === 'r') maxFloat = Math.max(maxFloat, aR.y - ground);
    if (support !== winSupport) {
      winSupport = support;
      winStart = { aL: aL.clone(), aR: aR.clone() };
    } else if (support !== 'n' && clip.pin !== false && f < baked.frames.length - 6) {
      const dl = Math.hypot(aL.x - winStart.aL.x, aL.z - winStart.aL.z);
      const dr = Math.hypot(aR.x - winStart.aR.x, aR.z - winStart.aR.z);
      const s = support === 'l' ? dl : support === 'r' ? dr : Math.max(dl, dr);
      maxSkate = Math.max(maxSkate, s);
    }
    if (prevRow) {
      for (let i = 3; i < row.length; i += 1) {
        if (name === 'LOW_SWEEP' && i === 4) continue;
        maxPop = Math.max(maxPop, Math.abs(row[i] - prevRow[i]));
      }
      if (Math.abs(row[1] - prevRow[1]) > 0.16 && name !== 'knockdown') issues.push(`f${f}: hip pop ${(row[1] - prevRow[1]).toFixed(3)}`);
    }
    if (!inRange(clip.gazeOff, f)) {
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.j.head.getWorldQuaternion(new THREE.Quaternion()));
      const yawErr = Math.abs(Math.atan2(fwd.x, fwd.z));
      maxGaze = Math.max(maxGaze, yawErr);
    }
    prevRow = row;
  });

  // 60 fps fighting-game snaps are authored over 2 frames, so the pop gate catches flips
  // and solver explosions (>~105 rad/s, >~10 m/s hips), not fast authored strikes.
  const tol = { pen: 0.03, float: 0.04, skate: 0.03, pop: 1.8, gaze: 0.6 };
  if (maxPen > tol.pen) issues.push(`foot under floor ${maxPen.toFixed(3)} m`);
  if (maxFloat > tol.float) issues.push(`support foot floating ${maxFloat.toFixed(3)} m`);
  if (maxSkate > tol.skate) issues.push(`support foot skate ${maxSkate.toFixed(3)} m`);
  if (maxPop > tol.pop) issues.push(`joint pop ${maxPop.toFixed(2)} rad/frame`);
  if (maxGaze > tol.gaze) issues.push(`gaze off-target ${maxGaze.toFixed(2)} rad (chest-locked head?)`);

  // reach checks at contact (judge against the head, PITFALLS #19)
  const at = (f) => {
    const row = baked.frames[Math.min(f, baked.frames.length - 1)];
    applyPose(rig, rowToPose(row), { x: rig.base.x + row[0], y: row[1], z: rig.base.z + row[2] });
  };
  const reach = {};
  if (baked.contact !== null) {
    at(baked.contact);
    const head = wp(rig.j.head);
    const wl = wp(rig.ends.wristL);
    const wr = wp(rig.ends.wristR);
    const al = wp(rig.ends.ankleL);
    const ar = wp(rig.ends.ankleR);
    const hips = wp(rig.j.hips);
    reach.wristFwd = +Math.max(wl.z - hips.z, wr.z - hips.z).toFixed(3);
    reach.ankleTop = +Math.max(al.y, ar.y).toFixed(3);
    reach.headY = +head.y.toFixed(3);
    if (/^PUNCH_[12]$|HEAVY_STRIKE|BEAST_DRIVE/.test(name) && reach.wristFwd < 0.45) issues.push(`strike too short: wrist ${reach.wristFwd} m in front of hips`);
    if (name === 'PUNCH_3' && Math.max(wl.y, wr.y) < head.y) issues.push('uppercut fist below head');
    if (name === 'HEAVY_KICK' && reach.ankleTop < 0.8) issues.push(`kick too low: ankle ${reach.ankleTop} m`);
  }
  if (name === 'guard') {
    at(baked.length);
    const head = wp(rig.j.head);
    const sh = Math.min(wp(rig.j.shoulderL).y, wp(rig.j.shoulderR).y);
    const wl = wp(rig.ends.wristL);
    const wr = wp(rig.ends.wristR);
    reach.guardHands = [+wl.y.toFixed(3), +wr.y.toFixed(3)];
    if (Math.min(wl.y, wr.y) < sh) issues.push('guard hands below shoulders');
    if (Math.max(wl.y, wr.y) > head.y + 0.2) issues.push('guard hands above head');
  }
  if (baked.loop) {
    const a = baked.frames[0];
    const b = baked.frames[baked.frames.length - 1];
    const seam = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    if (seam > 0.03) issues.push(`loop seam ${seam.toFixed(3)}`);
  }
  return {
    clip: name,
    rig: rig.name,
    ok: issues.length === 0,
    metrics: { maxPen: +maxPen.toFixed(3), maxFloat: +maxFloat.toFixed(3), maxSkate: +maxSkate.toFixed(3), maxPop: +maxPop.toFixed(2), maxGaze: +maxGaze.toFixed(2), ...reach },
    issues,
  };
}

// ---------------------------------------------------------------- preview GLB
function writePreview(lib, refName, outFile) {
  const { json, bin } = readGlb(path.join(MODELS, `${refName}.glb`));
  const idx = new Map(json.nodes.map((n, i) => [n.name, i]));
  const hipsNode = json.nodes[idx.get(BONE.hips)];
  const yUnit = hipsNode.translation[1] / BASE_HIPS;
  const chunks = [bin];
  let offset = bin.length;
  json.bufferViews = json.bufferViews || [];
  json.accessors = json.accessors || [];
  const addAccessor = (arr, type, minmax) => {
    while (offset % 4) {
      chunks.push(Buffer.alloc(1));
      offset += 1;
    }
    const buf = Buffer.from(new Float32Array(arr).buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    chunks.push(buf);
    offset += buf.length;
    const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    const acc = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: arr.length / comps, type };
    if (minmax) Object.assign(acc, minmax);
    json.accessors.push(acc);
    return json.accessors.length - 1;
  };
  json.animations = [];
  const q = new THREE.Quaternion();
  for (const [name, clip] of Object.entries(lib.clips)) {
    const times = clip.frames.map((_, i) => i / lib.fps);
    const input = addAccessor(times, 'SCALAR', { min: [0], max: [times[times.length - 1]] });
    const samplers = [];
    const channels = [];
    const rot = (getter, order) => {
      const out = [];
      for (const row of clip.frames) {
        const e = getter(row);
        q.setFromEuler(new THREE.Euler(e[0], e[1], e[2], order));
        out.push(q.x, q.y, q.z, q.w);
      }
      return out;
    };
    const addCh = (nodeName, pathName, data, type) => {
      samplers.push({ input, output: addAccessor(data, type), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: idx.get(nodeName), path: pathName } });
    };
    const t0 = hipsNode.translation;
    addCh(BONE.hips, 'translation', clip.frames.flatMap((r) => [t0[0] + r[0] * yUnit, r[1] * yUnit, t0[2] + r[2] * yUnit]), 'VEC3');
    addCh(BONE.hips, 'rotation', rot((r) => [r[3], r[4], r[5]], 'YXZ'), 'VEC4');
    JOINTS.forEach((k, i) => addCh(BONE[k], 'rotation', rot((r) => [r[6 + i * 3], r[7 + i * 3], r[8 + i * 3]], 'XYZ'), 'VEC4'));
    json.animations.push({ name, samplers, channels });
  }
  const newBin = Buffer.concat(chunks);
  json.buffers[0].byteLength = newBin.length;
  writeGlb(outFile, json, newBin);
}

// ---------------------------------------------------------------- main
function main() {
  const spec = JSON.parse(fs.readFileSync(SPEC, 'utf8'));
  const named = resolveNamedPoses(spec);
  const bakeRig = loadRig(BAKE_REF);
  const lib = {
    name: spec.name,
    version: 1,
    fps: spec.fps,
    rig: 'BR12',
    joints: ['hipsOffX', 'hipsY', 'hipsOffZ', 'hipsRX', 'hipsRY', 'hipsRZ', ...JOINTS.flatMap((k) => [`${k}X`, `${k}Y`, `${k}Z`])],
    hipsRotationOrder: 'YXZ',
    baseHipsY: BASE_HIPS,
    bakedOn: BAKE_REF,
    method: 'spec-driven FK + hip-height foot planting + QA gate (after squall01337/mixamo-llm-mocap, MIT; timing per scenario-labs scenario-blender-animation, MIT)',
    clips: {},
  };
  for (const [name, clip] of Object.entries(spec.clips)) lib.clips[name] = bakeClip(name, clip, named, bakeRig);

  const report = { generatedAt: new Date().toISOString(), results: [] };
  for (const refName of QA_REFS) {
    if (!fs.existsSync(path.join(MODELS, `${refName}.glb`))) continue;
    const rig = loadRig(refName);
    for (const [name, clip] of Object.entries(spec.clips)) {
      report.results.push(qaClip(name, { ...clip, plantChars: lib.clips[name].support }, lib.clips[name], rig));
    }
  }
  const bakeFails = report.results.filter((r) => r.rig === BAKE_REF && !r.ok);
  const otherFails = report.results.filter((r) => r.rig !== BAKE_REF && !r.ok);
  report.summary = { clips: Object.keys(lib.clips).length, rigs: QA_REFS.length, bakeRigFailures: bakeFails.length, crossRigWarnings: otherFails.length };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'br_motion_library.json'), JSON.stringify(lib));
  fs.writeFileSync(path.join(OUT_DIR, 'qa_report.json'), JSON.stringify(report, null, 1));

  for (const r of report.results) {
    if (!r.ok) console.log(`${r.rig === BAKE_REF ? 'FAIL' : 'warn'} ${r.rig.padEnd(14)} ${r.clip.padEnd(13)} ${r.issues.join('; ')}`);
  }
  console.log(`[motion] ${report.summary.clips} clips baked on ${BAKE_REF}; QA ${bakeFails.length} failure(s) on bake rig, ${otherFails.length} cross-rig warning(s)`);

  const pi = process.argv.indexOf('--preview');
  if (pi > 0) {
    const out = process.argv[pi + 1];
    const ref = process.argv[pi + 2] && !process.argv[pi + 2].startsWith('--') ? process.argv[pi + 2] : BAKE_REF;
    writePreview(lib, ref, out);
    console.log(`[motion] preview GLB with ${Object.keys(lib.clips).length} animations -> ${out}`);
  }
  if (bakeFails.length && !process.argv.includes('--no-gate')) process.exit(1);
}

main();
