#!/usr/bin/env node
// Generate per-fighter signature accessories with Sculta.
//
//   assets/accessories/br_accessories.spec.json   (what each fighter wears)
//   + public/models/realistic/<id>_<form>.glb     (body measured per bone)
//   -> assets/sculta/accessories/<id>_<form>.sculta (generated Sculta-Pipe, readable)
//   -> public/models/accessories/<id>_<form>.glb   (+ previews/, manifest.json)
//
// Fitting: every skinned vertex of the body/clothes is assigned to its dominant BR_*
// bone; rings (headband, wristband, belt...) are fitted to an elliptical slice of the
// mesh at an anatomical anchor (forehead, wrist, waist...). Every piece is authored in
// the LOCAL space of the bone it rides (BR_* rest rotations are identity), under a
// top-level glTF node named after that bone, so the runtime simply re-parents it.
// Sculta is Z-up: glTF (x, y, z) relative to the bone = Sculta (x, -z, y).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = path.join(ROOT, 'assets', 'accessories', 'br_accessories.spec.json');
const MODELS = path.join(ROOT, 'public', 'models', 'realistic');
const SRC_OUT = path.join(ROOT, 'assets', 'sculta', 'accessories');
const OUT = path.join(ROOT, 'public', 'models', 'accessories');
const exe = process.platform === 'win32' ? 'sculta.exe' : 'sculta';
const FIT_SUFFIXES = ['_skin', '_top', '_pants', '_gloves', '_boots'];
const HEAD_ONLY = new Set(['cap_nurse', 'beret', 'bowler', 'helmet', 'turban', 'glasses', 'visor', 'mask', 'hairbow', 'hairpin', 'earrings']);

function scultaCmd() {
  for (const c of [process.env.SCULTA_BIN, path.join(ROOT, 'runtimes', 'sculta', exe), path.join(os.homedir(), 'sculta', exe)]) {
    if (c && fs.existsSync(c)) return { cmd: c, pre: [] };
  }
  return { cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx', pre: ['-y', '-p', 'sculta-3d@0.4.7', 'sculta'] };
}

// ------------------------------------------------------------------ GLB measurement
function readGlb(file) {
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.slice(20, 20 + jl).toString('utf8'));
  const bs = 20 + jl;
  return { json, bin: b.slice(bs + 8, bs + 8 + b.readUInt32LE(bs)) };
}

function readAccessor(json, bin, idx) {
  const a = json.accessors[idx];
  const bv = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const csize = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
  const stride = bv.byteStride || comps * csize;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Array(a.count);
  for (let i = 0; i < a.count; i += 1) {
    const row = new Array(comps);
    for (let c = 0; c < comps; c += 1) {
      const o = base + i * stride + c * csize;
      let v;
      if (a.componentType === 5126) v = bin.readFloatLE(o);
      else if (a.componentType === 5125) v = bin.readUInt32LE(o);
      else if (a.componentType === 5123) v = bin.readUInt16LE(o) / (a.normalized ? 65535 : 1);
      else v = bin.readUInt8(o) / (a.normalized ? 255 : 1);
      row[c] = v;
    }
    out[i] = row;
  }
  return out;
}

function measure(id, form) {
  const { json, bin } = readGlb(path.join(MODELS, `${id}_${form}.glb`));
  const bones = {};
  const walk = (ni, acc) => {
    const n = json.nodes[ni];
    if (n.rotation && Math.abs(n.rotation[3] - 1) > 1e-4) throw new Error(`${id}_${form}: ${n.name} has a rest rotation`);
    const t = n.translation || [0, 0, 0];
    const p = [acc[0] + t[0], acc[1] + t[1], acc[2] + t[2]];
    if (n.name && n.name.startsWith('BR_')) bones[n.name] = { x: p[0], y: p[1], z: p[2], len: Math.hypot(...t) };
    for (const c of n.children || []) walk(c, p);
  };
  for (const r of json.scenes[json.scene || 0].nodes) walk(r, [0, 0, 0]);
  const verts = {};
  for (const n of json.nodes) {
    if (n.mesh === undefined || n.skin === undefined || !n.name) continue;
    if (!FIT_SUFFIXES.some((s) => n.name.endsWith(s))) continue;
    const jointNames = json.skins[n.skin].joints.map((j) => json.nodes[j].name);
    for (const prim of json.meshes[n.mesh].primitives) {
      const P = readAccessor(json, bin, prim.attributes.POSITION);
      const J = readAccessor(json, bin, prim.attributes.JOINTS_0);
      const W = readAccessor(json, bin, prim.attributes.WEIGHTS_0);
      for (let i = 0; i < P.length; i += 1) {
        let best = 0;
        for (let k = 1; k < 4; k += 1) if (W[i][k] > W[i][best]) best = k;
        const bn = jointNames[J[i][best]];
        (verts[bn] ||= []).push(P[i]);
      }
    }
  }
  const s = bones.BR_Hips.y / 0.93;
  return { id, form, bones, verts, s };
}

function bbox(pts) {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [x, y, z] of pts) {
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
    if (z < b.minZ) b.minZ = z;
    if (z > b.maxZ) b.maxZ = z;
  }
  return b;
}

function slice(pts, y, half = 0.012) {
  let sel = [];
  for (let h = half; h < 0.2 && sel.length < 8; h *= 1.6) sel = pts.filter((p) => Math.abs(p[1] - y) < h);
  if (!sel.length) sel = pts;
  const b = bbox(sel);
  return { x: (b.minX + b.maxX) / 2, y, z: (b.minZ + b.maxZ) / 2, rx: (b.maxX - b.minX) / 2, rz: (b.maxZ - b.minZ) / 2, front: b.maxZ, back: b.minZ, left: b.maxX, right: b.minX };
}

function anchors(m) {
  const V = (...names) => names.flatMap((n) => m.verts[n] || []);
  const B = m.bones;
  const head = V('BR_Head');
  const hb = bbox(head);
  const H = hb.maxY - hb.minY;
  const side = (sd) => (sd === 'L' ? 'L' : 'R');
  return {
    headBox: hb,
    head: (f) => slice(head, hb.minY + f * H),
    wrist: (sd) => {
      const e = B[`BR_Elbow${side(sd)}`];
      return slice(V(`BR_Elbow${side(sd)}`), e.y - e.len * 1.0);
    },
    forearm: (sd) => {
      const e = B[`BR_Elbow${side(sd)}`];
      return slice(V(`BR_Elbow${side(sd)}`), e.y - e.len * 0.62);
    },
    hand: (sd) => {
      const e = B[`BR_Elbow${side(sd)}`];
      const pts = V(`BR_Elbow${side(sd)}`).filter((p) => p[1] < e.y - e.len * 1.05);
      return pts.length ? bbox(pts) : null;
    },
    upperArm: (sd) => {
      const sh = B[`BR_Shoulder${side(sd)}`];
      const e = B[`BR_Elbow${side(sd)}`];
      return slice(V(`BR_Shoulder${side(sd)}`), sh.y - e.len * 0.45);
    },
    shoulderTop: (sd) => {
      const pts = V(`BR_Shoulder${side(sd)}`, 'BR_Torso').filter((p) => (sd === 'L' ? p[0] > 0 : p[0] < 0));
      const sh = B[`BR_Shoulder${side(sd)}`];
      return { sh, box: bbox(pts.filter((p) => Math.abs(p[0] - sh.x) < 0.09 && p[1] > sh.y - 0.06)) };
    },
    ankle: (sd) => {
      const k = B[`BR_Knee${side(sd)}`];
      return slice(V(`BR_Knee${side(sd)}`), k.y - k.len * 0.86);
    },
    thigh: (sd) => {
      const hp = B[`BR_Hip${side(sd)}`];
      const k = B[`BR_Knee${side(sd)}`];
      return slice(V(`BR_Hip${side(sd)}`), hp.y - k.len * 0.4);
    },
    waist: () => slice(V('BR_Hips', 'BR_Torso', 'BR_HipL', 'BR_HipR'), B.BR_Hips.y + 0.07 * m.s, 0.015),
    neck: () => slice(V('BR_Neck', 'BR_Head', 'BR_Torso'), B.BR_Neck.y + 0.035 * m.s),
    neckBase: () => slice(V('BR_Neck', 'BR_Torso'), B.BR_Neck.y - 0.005 * m.s),
    chestFront: () => slice(V('BR_Torso'), B.BR_Neck.y - 0.16 * m.s),
  };
}

// ------------------------------------------------------------------ Sculta emit helpers
const f4 = (v) => (Math.abs(v) < 5e-5 ? '0' : v.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));
const col = (c) => `(${c.map((v) => f4(v)).join(', ')})`;

class Emitter {
  constructor(m) {
    this.m = m;
    this.lines = [];
    this.n = 0;
    this.mats = new Map();
  }
  // glTF model-space point -> Sculta coordinates relative to bone head
  S(bone, x, y, z) {
    const b = this.m.bones[bone];
    return [x - b.x, -(z - b.z), y - b.y];
  }
  mat(name, color, o = {}) {
    const key = `${name}`;
    const parts = [`"${key}"`, `color=${col(color)}`, `metallic=${f4(o.metal ? 0.85 : 0)}`, `roughness=${f4(o.rough ?? (o.metal ? 0.3 : 0.7))}`];
    if (o.emissive) parts.push(`emissive=${col(o.emissive)}`);
    if (o.alpha) parts.push(`alpha=${f4(o.alpha)}`);
    return `mat(${parts.join(', ')})`;
  }
  part(piece, bone, expr, mat) {
    this.n += 1;
    const nm = `${piece.replace(/[^a-z0-9_]/gi, '_')}_${this.n}`;
    this.lines.push(`${nm} = ${expr} | ${mat} | group("${bone}/${piece}")`);
  }
  ellipse(cx, cy, rx, ry, n = 40, a0 = 0, a1 = Math.PI * 2, closed = true) {
    const pts = [];
    const cnt = closed ? n : n + 1;
    for (let i = 0; i < cnt; i += 1) {
      const t = a0 + ((a1 - a0) * i) / n;
      pts.push(`(${f4(cx + rx * Math.cos(t))}, ${f4(cy + ry * Math.sin(t))})`);
    }
    return pts;
  }
  // ring band around a slice (glTF space), extruded along bone-local Sculta Z
  ring(piece, bone, sl, h, t, gap, mat, dy = 0) {
    const [cx, cy, cz] = this.S(bone, sl.x, sl.y + dy, sl.z);
    const outer = this.ellipse(cx, cy, sl.rx + gap + t, sl.rz + gap + t);
    const inner = this.ellipse(cx, cy, sl.rx + gap, sl.rz + gap);
    this.part(piece, bone, `extrude2d([${outer.join(', ')}], ${f4(cz - h / 2)}, ${f4(cz + h / 2)}, holes=[[${inner.join(', ')}]])`, mat);
  }
  // open arc band (front-facing visor / mask), angles in glTF XZ plane (0 = +X, pi/2 = +Z front)
  arc(piece, bone, sl, h, t, gap, a0, a1, mat, dy = 0) {
    const [cx, cy, cz] = this.S(bone, sl.x, sl.y + dy, sl.z);
    // Sculta y = -glTF z, so the glTF angle a maps to Sculta angle -a
    const outer = this.ellipse(cx, cy, sl.rx + gap + t, sl.rz + gap + t, 28, -a1, -a0, false);
    const inner = this.ellipse(cx, cy, sl.rx + gap, sl.rz + gap, 28, -a1, -a0, false).reverse();
    this.part(piece, bone, `extrude2d([${[...outer, ...inner].join(', ')}], ${f4(cz - h / 2)}, ${f4(cz + h / 2)})`, mat);
  }
  box(piece, bone, x, y, z, w, d, hgt, mat, extra = '') {
    const [sx, sy, sz] = this.S(bone, x, y, z);
    // glTF size (w along x, hgt along y, d along z) -> Sculta box(w, d, hgt)
    this.part(piece, bone, `box(${f4(w)}, ${f4(d)}, ${f4(hgt)}, at=(${f4(sx)}, ${f4(sy)}, ${f4(sz)}))${extra}`, mat);
  }
  sphere(piece, bone, x, y, z, r, mat, extra = '') {
    const [sx, sy, sz] = this.S(bone, x, y, z);
    this.part(piece, bone, `sphere(${f4(r)}, segs=14, at=(${f4(sx)}, ${f4(sy)}, ${f4(sz)}))${extra}`, mat);
  }
  tube(piece, bone, pts, r, mat) {
    const sp = pts.map(([x, y, z]) => {
      const [a, b, c] = this.S(bone, x, y, z);
      return `(${f4(a)}, ${f4(b)}, ${f4(c)})`;
    });
    this.part(piece, bone, `tube([${sp.join(', ')}], r=${f4(r)})`, mat);
  }
  raw(piece, bone, expr, mat) {
    this.part(piece, bone, expr, mat);
  }
}

const sidesOf = (p) => (p.side === 'both' ? ['L', 'R'] : p.side === 'L' || p.side === 'R' ? [p.side] : ['L', 'R']);

// ------------------------------------------------------------------ piece builders
function build(piece, e, A, m, idx) {
  const c = piece.color;
  const acc = piece.accent || c;
  const tag = `${piece.type}${idx}`;
  const M = e.mat(`${m.id}_${tag}`, c, { metal: piece.metal });
  const MA = e.mat(`${m.id}_${tag}_accent`, acc, { metal: true, rough: 0.35, emissive: piece.type === 'visor' || piece.type === 'helmet' ? acc : undefined });
  const s = m.s;
  const hb = A.headBox;
  const H = hb.maxY - hb.minY;
  const limbBone = (anchor, sd) => ({ wrist: `BR_Elbow${sd}`, forearm: `BR_Elbow${sd}`, upperArm: `BR_Shoulder${sd}`, ankle: `BR_Knee${sd}`, thigh: `BR_Hip${sd}` })[anchor];

  switch (piece.type) {
    case 'band': {
      for (const sd of sidesOf(piece)) e.ring(tag, limbBone(piece.anchor, sd), A[piece.anchor](sd), (piece.h || 0.04) * s, 0.007 * s, 0.004 * s, M);
      break;
    }
    case 'wraps': {
      for (const sd of sidesOf(piece)) {
        const base = A[piece.anchor](sd);
        const bone = limbBone(piece.anchor, sd);
        for (let k = 0; k < 4; k += 1) {
          const sl = A[piece.anchor](sd);
          e.ring(tag, bone, { ...sl, rx: base.rx * (1 - k * 0.03), rz: base.rz * (1 - k * 0.03) }, 0.022 * s, 0.006 * s, 0.003 * s, M, (k - 1.5) * 0.024 * s * (piece.anchor === 'ankle' ? -1 : 1));
        }
      }
      break;
    }
    case 'headband': {
      const sl = A.head(0.74);
      e.ring(tag, 'BR_Head', sl, 0.035 * s, 0.006 * s, 0.003 * s, M);
      if (piece.tails) {
        const bx = sl.x;
        const by = sl.y;
        const bz = sl.back - 0.01 * s;
        for (const dx of [-0.025, 0.025]) e.tube(tag, 'BR_Head', [[bx + dx * s, by, bz], [bx + dx * 2 * s, by - 0.06 * s, bz - 0.05 * s], [bx + dx * 3 * s, by - 0.16 * s, bz - 0.08 * s]], 0.008 * s, M);
      }
      break;
    }
    case 'circlet': {
      const sl = A.head(0.72);
      e.ring(tag, 'BR_Head', sl, 0.022 * s, 0.006 * s, 0.003 * s, M);
      const fz = sl.front + 0.01 * s;
      const [gx, gy, gz] = e.S('BR_Head', sl.x, sl.y + 0.02 * s, fz);
      e.raw(tag, 'BR_Head', `cone(${f4(0.018 * s)}, 0.0, ${f4(0.05 * s)}, segs=4, z0=${f4(gz)}) | move(${f4(gx)}, ${f4(gy)}, 0)`, M);
      e.sphere(tag, 'BR_Head', sl.x, sl.y + 0.008 * s, fz + 0.004 * s, 0.011 * s, MA);
      break;
    }
    case 'cap_nurse': {
      const top = hb.maxY;
      const sl = A.head(0.82);
      e.box(tag, 'BR_Head', sl.x, top - 0.005 * s, sl.z + sl.rz * 0.35, 0.15 * s, 0.07 * s, 0.05 * s, M, ` | bevel(all, ${f4(0.006 * s)})`);
      e.box(tag, 'BR_Head', sl.x, top - 0.005 * s, sl.z + sl.rz * 0.35 + 0.036 * s, 0.13 * s, 0.004 * s, 0.012 * s, MA);
      break;
    }
    case 'beret': {
      const sl = A.head(0.86);
      const [x, y, z] = e.S('BR_Head', sl.x + 0.01 * s, hb.maxY - 0.02 * s, sl.z - 0.005 * s);
      e.raw(tag, 'BR_Head', `sphere(1.0, segs=24) | scale(${f4(sl.rx * 1.25)}, ${f4(sl.rz * 1.2)}, ${f4(0.045 * s)}) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, M);
      e.ring(tag, 'BR_Head', A.head(0.8), 0.014 * s, 0.006 * s, 0.002 * s, M);
      break;
    }
    case 'bowler': {
      const sl = A.head(0.8);
      const [x, y, z] = e.S('BR_Head', sl.x, sl.y, sl.z);
      e.raw(tag, 'BR_Head', `cyl(1.0, ${f4(0.008 * s)}, segs=32, z0=${f4(z)}) | scale(${f4(sl.rx + 0.05 * s)}, ${f4(sl.rz + 0.05 * s)}, 1) | move(${f4(x)}, ${f4(y)}, 0)`, M);
      e.raw(tag, 'BR_Head', `sphere(1.0, segs=24) | scale(${f4(sl.rx + 0.008 * s)}, ${f4(sl.rz + 0.008 * s)}, ${f4(hb.maxY - sl.y + 0.035 * s)}) | cut(box(4, 4, 4, at=(0, 0, -2))) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, M);
      e.ring(tag, 'BR_Head', sl, 0.016 * s, 0.004 * s, 0.009 * s, MA, 0.012 * s);
      break;
    }
    case 'turban': {
      const sl = A.head(0.72);
      for (let k = 0; k < 3; k += 1) e.ring(tag, 'BR_Head', { ...sl, rx: sl.rx * (1 - k * 0.07), rz: sl.rz * (1 - k * 0.07) }, 0.03 * s, 0.014 * s, 0.004 * s, M, k * 0.026 * s);
      const [x, y, z] = e.S('BR_Head', sl.x, hb.maxY, sl.z);
      e.raw(tag, 'BR_Head', `sphere(1.0, segs=24) | scale(${f4(sl.rx * 0.9)}, ${f4(sl.rz * 0.9)}, ${f4(0.05 * s)}) | move(${f4(x)}, ${f4(y)}, ${f4(z - 0.01 * s)})`, M);
      e.sphere(tag, 'BR_Head', sl.x, sl.y + 0.04 * s, sl.front + 0.012 * s, 0.014 * s, MA);
      break;
    }
    case 'helmet': {
      const sl = A.head(0.62);
      const [x, y, z] = e.S('BR_Head', sl.x, sl.y, sl.z);
      e.raw(tag, 'BR_Head', `sphere(1.0, segs=28) | scale(${f4(sl.rx + 0.018 * s)}, ${f4(sl.rz + 0.018 * s)}, ${f4(hb.maxY - sl.y + 0.02 * s)}) | cut(box(4, 4, 4, at=(0, 0, -2))) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, M);
      e.ring(tag, 'BR_Head', sl, 0.03 * s, 0.008 * s, 0.016 * s, M);
      if (piece.visor) e.arc(tag, 'BR_Head', A.head(0.55), 0.018 * s, 0.004 * s, 0.02 * s, Math.PI * 0.28, Math.PI * 0.72, MA);
      break;
    }
    case 'glasses': {
      const sl = A.head(0.56);
      const fz = sl.front + 0.006 * s;
      const eyeDx = Math.min(0.034 * s, sl.rx * 0.42);
      const lensR = piece.style === 'goggles' ? 0.022 * s : 0.019 * s;
      for (const dx of [-eyeDx, eyeDx]) {
        const [x, y, z] = e.S('BR_Head', sl.x + dx, sl.y, fz);
        const lensMat = e.mat(`${m.id}_${tag}_lens`, piece.style === 'goggles' ? acc : [0.03, 0.03, 0.04], { rough: 0.08, metal: false, alpha: 0.85 });
        e.raw(tag, 'BR_Head', `cyl(${f4(lensR)}, ${f4(0.004 * s)}, segs=24, z0=${f4(-0.002 * s)}) | rot(90, 0, 0) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, lensMat);
        if (piece.style === 'goggles') e.raw(tag, 'BR_Head', `cyl(${f4(lensR + 0.005 * s)}, ${f4(0.012 * s)}, segs=24, z0=${f4(-0.012 * s)}) | shell(${f4(0.003 * s)}, open_top=true) | rot(90, 0, 0) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, M);
      }
      e.box(tag, 'BR_Head', sl.x, sl.y + 0.006 * s, fz, 2 * eyeDx - lensR * 1.6, 0.004 * s, 0.004 * s, M);
      e.arc(tag, 'BR_Head', sl, 0.006 * s, 0.003 * s, 0.004 * s, -Math.PI * 0.05, Math.PI * 0.32, M);
      e.arc(tag, 'BR_Head', sl, 0.006 * s, 0.003 * s, 0.004 * s, Math.PI * 0.68, Math.PI * 1.05, M);
      if (piece.style === 'goggles') e.ring(tag, 'BR_Head', sl, 0.014 * s, 0.004 * s, 0.003 * s, M);
      break;
    }
    case 'visor': {
      const sl = A.head(0.56);
      e.arc(tag, 'BR_Head', sl, 0.032 * s, 0.005 * s, 0.006 * s, Math.PI * 0.18, Math.PI * 0.82, MA);
      e.ring(tag, 'BR_Head', sl, 0.012 * s, 0.004 * s, 0.003 * s, M, 0.0);
      break;
    }
    case 'mask': {
      const sl = A.head(0.34);
      e.ring(tag, 'BR_Head', sl, 0.075 * s, 0.006 * s, 0.003 * s, M);
      break;
    }
    case 'hairbow': {
      const sl = A.head(0.9);
      const spots = piece.side === 'back' ? [[sl.x, sl.y, sl.back - 0.01 * s]] : [[sl.left - 0.01 * s, sl.y, sl.z - 0.01 * s], [sl.right + 0.01 * s, sl.y, sl.z - 0.01 * s]];
      for (const [x, y, z] of spots) {
        const [sx, sy, sz] = e.S('BR_Head', x, y, z);
        for (const a of [0, 180]) e.raw(tag, 'BR_Head', `cone(${f4(0.026 * s)}, ${f4(0.006 * s)}, ${f4(0.05 * s)}, segs=10, z0=0) | scale(1, 0.45, 1) | rot(0, ${a + 90}, 0) | move(${f4(sx)}, ${f4(sy)}, ${f4(sz)})`, M);
        e.sphere(tag, 'BR_Head', x, y, z, 0.012 * s, M);
      }
      break;
    }
    case 'hairpin': {
      const sl = A.head(0.88);
      const z = sl.back + 0.01 * s;
      e.tube(tag, 'BR_Head', [[sl.x - 0.07 * s, sl.y - 0.02 * s, z], [sl.x + 0.08 * s, sl.y + 0.04 * s, z]], 0.0035 * s, M);
      e.tube(tag, 'BR_Head', [[sl.x - 0.06 * s, sl.y + 0.03 * s, z], [sl.x + 0.08 * s, sl.y - 0.01 * s, z]], 0.0035 * s, M);
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2;
        e.sphere(tag, 'BR_Head', sl.x + 0.085 * s + Math.cos(a) * 0.014 * s, sl.y + 0.045 * s + Math.sin(a) * 0.014 * s, z, 0.009 * s, MA);
      }
      break;
    }
    case 'earrings': {
      const sl = A.head(0.42);
      for (const sd of sidesOf(piece)) {
        const x = sd === 'L' ? sl.left + 0.004 * s : sl.right - 0.004 * s;
        if (piece.style === 'hoop') {
          const pts = [];
          for (let k = 0; k <= 16; k += 1) {
            const a = (k / 16) * Math.PI * 2;
            pts.push([x, sl.y - 0.022 * s + Math.cos(a) * 0.018 * s, sl.z + Math.sin(a) * 0.018 * s]);
          }
          e.tube(tag, 'BR_Head', pts, 0.0022 * s, M);
        } else {
          e.sphere(tag, 'BR_Head', x, sl.y - 0.012 * s, sl.z, 0.006 * s, M);
        }
      }
      break;
    }
    case 'choker': {
      const sl = A.neck();
      e.ring(tag, 'BR_Neck', sl, 0.02 * s, 0.005 * s, 0.002 * s, M);
      if (piece.gem) e.sphere(tag, 'BR_Neck', sl.x, sl.y - 0.012 * s, sl.front + 0.008 * s, 0.009 * s, MA);
      if (piece.spikes) {
        for (let k = 0; k < 10; k += 1) {
          const a = (k / 10) * Math.PI * 2;
          const px = sl.x + Math.cos(a) * (sl.rx + 0.007 * s);
          const pz = sl.z + Math.sin(a) * (sl.rz + 0.007 * s);
          const [sx, sy, sz] = e.S('BR_Neck', px, sl.y, pz);
          e.raw(tag, 'BR_Neck', `cone(${f4(0.006 * s)}, 0.0, ${f4(0.018 * s)}, segs=8, z0=0) | rot(0, 90, ${f4((-a * 180) / Math.PI)}) | move(${f4(sx)}, ${f4(sy)}, ${f4(sz)})`, MA);
        }
      }
      break;
    }
    case 'scarf': {
      const sl = A.neck();
      e.ring(tag, 'BR_Neck', { ...sl, y: sl.y - 0.01 * s }, 0.05 * s, 0.016 * s, 0.004 * s, M);
      if (piece.tails) {
        const z = sl.back - 0.012 * s;
        e.tube(tag, 'BR_Torso', [[sl.x + 0.02 * s, sl.y - 0.02 * s, z], [sl.x + 0.05 * s, sl.y - 0.15 * s, z - 0.06 * s], [sl.x + 0.07 * s, sl.y - 0.34 * s, z - 0.1 * s]], 0.017 * s, M);
        e.tube(tag, 'BR_Torso', [[sl.x - 0.02 * s, sl.y - 0.02 * s, z], [sl.x - 0.03 * s, sl.y - 0.13 * s, z - 0.05 * s], [sl.x - 0.02 * s, sl.y - 0.27 * s, z - 0.08 * s]], 0.015 * s, M);
      }
      break;
    }
    case 'dogtags':
    case 'necklace': {
      const nb = A.neckBase();
      const ch = A.chestFront();
      const big = piece.large ? 1.35 : 1.12;
      const rx = A.neck().rx * big + 0.01 * s;
      const rz = A.neck().rz * big + 0.01 * s;
      const pts = [];
      const N = piece.type === 'necklace' ? Math.max(14, Math.round((Math.PI * (rx + rz)) / ((piece.bead || 0.015) * 2.2))) : 24;
      for (let k = 0; k < N; k += 1) {
        const a = (k / N) * Math.PI * 2;
        const frontness = Math.max(0, Math.sin(a));
        const dropFrac = frontness * (piece.large ? 0.95 : 0.6);
        const drop = dropFrac * (nb.y - ch.y);
        const zRing = nb.z + Math.sin(a) * rz + frontness * 0.012 * s;
        const zChest = nb.z + dropFrac * (ch.front + 0.009 * s - nb.z);
        pts.push([nb.x + Math.cos(a) * rx, nb.y - drop, frontness > 0 ? Math.max(zRing, zChest) : zRing]);
      }
      if (piece.type === 'dogtags') {
        e.tube(tag, 'BR_Torso', [...pts, pts[0]], 0.0018 * s, M);
        const tipZ = Math.max(ch.front, pts[6][2]) + 0.006 * s;
        e.box(tag, 'BR_Torso', nb.x - 0.008 * s, nb.y - (nb.y - ch.y) * 0.6 - 0.025 * s, tipZ, 0.022 * s, 0.003 * s, 0.035 * s, M, ` | bevel(vertical, ${f4(0.004 * s)})`);
        e.box(tag, 'BR_Torso', nb.x + 0.01 * s, nb.y - (nb.y - ch.y) * 0.6 - 0.03 * s, tipZ + 0.003 * s, 0.022 * s, 0.003 * s, 0.035 * s, M, ` | bevel(vertical, ${f4(0.004 * s)})`);
      } else {
        const r = (piece.bead || 0.015) * s;
        for (const p of pts) e.sphere(tag, 'BR_Torso', p[0], p[1], p[2], r, M);
      }
      break;
    }
    case 'bowtie': {
      const sl = A.neck();
      const x = sl.x;
      const y = sl.y - 0.03 * s;
      const z = sl.front + 0.012 * s;
      const [sx, sy, sz] = e.S('BR_Neck', x, y, z);
      for (const a of [0, 180]) e.raw(tag, 'BR_Neck', `cone(${f4(0.026 * s)}, ${f4(0.006 * s)}, ${f4(0.045 * s)}, segs=10, z0=0) | scale(1, 0.4, 1) | rot(0, ${a + 90}, 0) | move(${f4(sx)}, ${f4(sy)}, ${f4(sz)})`, M);
      e.sphere(tag, 'BR_Neck', x, y, z, 0.011 * s, M);
      break;
    }
    case 'belt':
    case 'sash':
    case 'chainbelt': {
      const sl = A.waist();
      const wide = piece.wide ? 0.11 : piece.type === 'sash' ? 0.06 : 0.04;
      if (piece.type === 'chainbelt') {
        const pts = [];
        for (let k = 0; k < 26; k += 1) {
          const a = (k / 26) * Math.PI * 2;
          pts.push([sl.x + Math.cos(a) * (sl.rx + 0.012 * s), sl.y - 0.02 * s - Math.max(0, Math.sin(a)) * 0.04 * s, sl.z + Math.sin(a) * (sl.rz + 0.012 * s)]);
        }
        for (const p of pts) e.sphere(tag, 'BR_Hips', p[0], p[1], p[2], 0.008 * s, M);
        e.ring(tag, 'BR_Hips', sl, 0.03 * s, 0.006 * s, 0.004 * s, e.mat(`${m.id}_${tag}_leather`, [0.08, 0.07, 0.07]));
        break;
      }
      e.ring(tag, 'BR_Hips', sl, wide * s, piece.type === 'sash' ? 0.012 * s : 0.007 * s, 0.004 * s, M);
      if (piece.type === 'belt') e.box(tag, 'BR_Hips', sl.x, sl.y, sl.front + 0.012 * s, 0.05 * s, 0.008 * s, 0.04 * s, MA, ` | bevel(vertical, ${f4(0.004 * s)})`);
      if (piece.tails) {
        const x = sl.x + sl.rx * 0.55;
        const z = sl.front - 0.005 * s;
        e.tube(tag, 'BR_Hips', [[x, sl.y, z], [x + 0.02 * s, sl.y - 0.12 * s, z + 0.02 * s], [x + 0.03 * s, sl.y - 0.26 * s, z + 0.01 * s]], 0.012 * s, M);
        e.tube(tag, 'BR_Hips', [[x - 0.03 * s, sl.y, z], [x - 0.02 * s, sl.y - 0.1 * s, z + 0.025 * s], [x - 0.01 * s, sl.y - 0.21 * s, z + 0.015 * s]], 0.01 * s, M);
      }
      if (piece.bow) {
        const [sx, sy, sz] = e.S('BR_Hips', sl.x, sl.y, sl.back - 0.03 * s);
        e.raw(tag, 'BR_Hips', `box(${f4(0.2 * s)}, ${f4(0.05 * s)}, ${f4(0.09 * s)}) | bevel(all, ${f4(0.01 * s)}) | move(${f4(sx)}, ${f4(sy)}, ${f4(sz)})`, M);
      }
      break;
    }
    case 'pouch': {
      const sl = A.waist();
      e.box(tag, 'BR_Hips', sl.x + sl.rx * 0.72, sl.y - 0.03 * s, sl.z + sl.rz * 0.5 + 0.02 * s, 0.07 * s, 0.04 * s, 0.07 * s, M, ` | bevel(all, ${f4(0.008 * s)})`);
      break;
    }
    case 'sheath': {
      for (const sd of sidesOf(piece)) {
        const sl = A.thigh(sd);
        const x = sd === 'L' ? sl.left + 0.016 * s : sl.right - 0.016 * s;
        e.box(tag, `BR_Hip${sd}`, x, sl.y, sl.z, 0.025 * s, 0.05 * s, 0.2 * s, M, ` | bevel(vertical, ${f4(0.008 * s)})`);
        e.box(tag, `BR_Hip${sd}`, x, sl.y + 0.12 * s, sl.z, 0.02 * s, 0.03 * s, 0.05 * s, MA);
        e.ring(tag, `BR_Hip${sd}`, sl, 0.02 * s, 0.005 * s, 0.003 * s, M, 0.04 * s);
      }
      break;
    }
    case 'pauldron': {
      for (const sd of sidesOf(piece)) {
        const { sh, box } = A.shoulderTop(sd);
        const bone = `BR_Shoulder${sd}`;
        const cx = (box.minX + box.maxX) / 2;
        const cz = (box.minZ + box.maxZ) / 2;
        const [x, y, z] = e.S(bone, cx, box.maxY - 0.03 * s, cz);
        e.raw(tag, bone, `sphere(1.0, segs=24) | scale(${f4((box.maxX - box.minX) / 2 + 0.02 * s)}, ${f4((box.maxZ - box.minZ) / 2 + 0.02 * s)}, ${f4(0.07 * s)}) | cut(box(4, 4, 4, at=(0, 0, 2))) | shell(${f4(0.006 * s)}) | rot(180, 0, 0) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, M);
        void sh;
      }
      break;
    }
    case 'gauntlet': {
      for (const sd of sidesOf(piece)) {
        const bone = `BR_Elbow${sd}`;
        const w = A.wrist(sd);
        const f = A.forearm(sd);
        e.ring(tag, bone, { ...w, rx: (w.rx + f.rx) / 2, rz: (w.rz + f.rz) / 2 }, 0.09 * s, 0.007 * s, 0.004 * s, M, 0.05 * s);
        const hb2 = A.hand(sd);
        if (hb2) {
          const outX = sd === 'L' ? hb2.maxX + 0.004 * s : hb2.minX - 0.004 * s;
          const midY = hb2.maxY - (hb2.maxY - hb2.minY) * 0.3;
          const midZ = (hb2.minZ + hb2.maxZ) / 2;
          e.box(tag, bone, outX, midY, midZ, 0.008 * s, Math.max(0.04 * s, (hb2.maxZ - hb2.minZ) * 0.8), 0.06 * s, M, ` | bevel(all, ${f4(0.003 * s)})`);
          if (piece.claws) {
            for (const dz of [-0.018, 0, 0.018]) {
              const [x, y, z] = e.S(bone, outX, midY - 0.03 * s, midZ + dz * s);
              e.raw(tag, bone, `cone(${f4(0.005 * s)}, 0.0, ${f4(0.12 * s)}, segs=4, z0=${f4(-0.12 * s)}) | scale(0.5, 1, 1) | move(${f4(x)}, ${f4(y)}, ${f4(z)})`, MA);
            }
          }
        }
      }
      break;
    }
    default:
      throw new Error(`unknown accessory type ${piece.type}`);
  }
}

// ------------------------------------------------------------------ main
function main() {
  const spec = JSON.parse(fs.readFileSync(SPEC, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(MODELS, 'manifest.json'), 'utf8'));
  const entries = ((manifest.assets || manifest.models || manifest.entries || manifest) || [])
    .map((x) => x && { ...x, id: x.id || x.fighterId })
    .filter((x) => x && x.id && x.form);
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const doRender = !process.argv.includes('--no-render');
  fs.mkdirSync(SRC_OUT, { recursive: true });
  fs.mkdirSync(path.join(OUT, 'previews'), { recursive: true });
  const sc = scultaCmd();
  const out = [];
  for (const ent of entries) {
    const key = `${ent.id}_${ent.form}`;
    if (only.length && !only.some((o) => key.includes(o))) continue;
    const pieces = (spec.fighters[ent.id] || []).filter((p) => {
      const forms = p.forms || (HEAD_ONLY.has(p.type) ? ['human'] : ['human', 'beast']);
      return forms.includes(ent.form);
    });
    if (!pieces.length) continue;
    const m = measure(ent.id, ent.form);
    const A = anchors(m);
    const e = new Emitter(m);
    pieces.forEach((p, i) => build(p, e, A, m, i));
    const header = [
      `# ${key} - signature accessories (generated by scripts/build-accessories.mjs; edit the spec, not this file)`,
      '# Inspired by the classic look; original geometry, no logos. Top-level groups = BR_* bones (bone-local, metres, Z-up).',
      'smooth(35)',
    ];
    const srcFile = path.join(SRC_OUT, `${key}.sculta`);
    fs.writeFileSync(srcFile, [...header, ...e.lines, ''].join('\n'));
    const glb = path.join(OUT, `${key}.glb`);
    const args = [...sc.pre, 'eval', '--scene', '--out', glb, srcFile];
    if (doRender) args.splice(args.length - 1, 0, '--render', path.join(OUT, 'previews', `${key}.png`), '--view', 'front', '--size', '360');
    const log = execFileSync(sc.cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (!log.startsWith('OK')) throw new Error(`${key}: ${log}`);
    out.push({ id: ent.id, form: ent.form, glb: `/models/accessories/${key}.glb`, pieces: pieces.map((p) => p.type), parts: e.n, bytes: fs.statSync(glb).size });
    console.log(`[accessories] ${key.padEnd(18)} ${pieces.map((p) => p.type).join(', ')} (${e.n} parts, ${(fs.statSync(glb).size / 1024).toFixed(0)} KB)`);
  }
  const mf = path.join(OUT, 'manifest.json');
  const prev = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')).items || [] : [];
  const map = new Map(prev.map((x) => [`${x.id}_${x.form}`, x]));
  for (const x of out) map.set(`${x.id}_${x.form}`, x);
  fs.writeFileSync(mf, JSON.stringify({ generator: 'sculta 0.4.7 via scripts/build-accessories.mjs', attach: 'top-level node name = BR_* bone; children are bone-local', items: [...map.values()] }, null, 1) + '\n');
  console.log(`[accessories] ${out.length} accessory sets built`);
}

main();
