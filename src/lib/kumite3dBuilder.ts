import * as THREE from 'three';
import { getFighterVisualProfile } from '../../shared/fighterVisualProfiles.js';
import {
  ModelCalibration,
  ModelForm,
  getCustomModelEntry,
  prepareNormalizedModelRoot,
} from './customModelStore';

export interface RigJoints {
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  elbowL: THREE.Group;
  shoulderR: THREE.Group;
  elbowR: THREE.Group;
  hipL: THREE.Group;
  kneeL: THREE.Group;
  hipR: THREE.Group;
  kneeR: THREE.Group;
  tailRoot?: THREE.Group;
  wingL?: THREE.Group;
  wingR?: THREE.Group;
}

export interface Fighter3DSlot {
  root: THREE.Group;
  visualGroup: THREE.Group;
  fighterId: string;
  isBeast: boolean;
  isCustom: boolean;
  sourceVersion: string;
  joints: RigJoints | null;
  mixer: THREE.AnimationMixer | null;
  beastAuraMesh: THREE.Mesh;
  guardShieldMesh: THREE.Mesh;
  slashArcMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  hitFlashMeshes: THREE.MeshStandardMaterial[];
  baseHeights: { bodyCenter: number };
}

export interface VisualProfileShape {
  id: string;
  gender: 'male' | 'female';
  heightScale: number;
  muscleScale: number;
  skinColor: string;
  hairColor: string;
  hairStyle: string;
  outfitStyle: string;
  topColor: string;
  innerColor: string;
  pantsColor: string;
  gloveColor: string;
  bootColor: string;
  accentColor: string;
  faceDetail: string;
  beastArchetype: string;
  furPrimary: string;
  furSecondary: string;
  pattern: string;
  eyeGlowColor: string;
  tailCount: number;
  hasWings: boolean;
  clawStyle: string;
}

const textureCache = new Map<string, THREE.CanvasTexture>();

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') {
          m.dispose();
        }
      }
    }
  });
}

function getOrMakeCanvasTexture(key: string, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const existing = textureCache.get(key);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

function makeSurfaceTexture(p: VisualProfileShape, isBeast: boolean): THREE.CanvasTexture {
  const key = `surf:${p.id}:${isBeast ? 'b' : 'h'}`;
  return getOrMakeCanvasTexture(key, (ctx) => {
    const base = isBeast ? p.furPrimary : p.topColor;
    const sec = isBeast ? p.furSecondary : p.innerColor;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);

    if (isBeast) {
      if (p.pattern === 'tigerStripes') {
        ctx.fillStyle = '#18181b';
        for (let y = 6; y < 128; y += 16) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(54, y + 6);
          ctx.lineTo(0, y + 12);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(128, y + 4);
          ctx.lineTo(74, y + 10);
          ctx.lineTo(128, y + 16);
          ctx.fill();
        }
      } else if (p.pattern === 'leopardRosettes') {
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 3;
        for (let row = 0; row < 5; row += 1) {
          for (let col = 0; col < 5; col += 1) {
            const cx = 14 + col * 24 + (row % 2) * 10;
            const cy = 14 + row * 24;
            ctx.beginPath();
            ctx.arc(cx, cy, 6, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      } else if (p.pattern === 'calico') {
        ctx.fillStyle = sec;
        ctx.beginPath();
        ctx.arc(36, 40, 26, 0, Math.PI * 2);
        ctx.arc(98, 92, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(92, 34, 16, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.pattern === 'scales' || p.pattern === 'carapace') {
        ctx.strokeStyle = sec;
        ctx.lineWidth = 2;
        for (let y = 8; y < 128; y += 14) {
          for (let x = 8; x < 128; x += 16) {
            ctx.beginPath();
            ctx.arc(x + ((y / 14) % 2) * 8, y, 7, 0, Math.PI);
            ctx.stroke();
          }
        }
      } else if (p.pattern === 'biolum') {
        ctx.strokeStyle = p.eyeGlowColor;
        ctx.lineWidth = 3;
        for (let i = 0; i < 6; i += 1) {
          ctx.beginPath();
          ctx.moveTo(16 + i * 18, 0);
          ctx.lineTo(28 + i * 18, 64);
          ctx.lineTo(14 + i * 18, 128);
          ctx.stroke();
        }
      } else {
        // Subtle fur highlight band
        const grad = ctx.createLinearGradient(0, 0, 128, 128);
        grad.addColorStop(0, `${sec}44`);
        grad.addColorStop(0.5, 'transparent');
        grad.addColorStop(1, '#00000044');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 128);
      }
    } else {
      // Human torso outfit details (V-neck / lapels / belt accent)
      ctx.fillStyle = sec;
      ctx.fillRect(46, 0, 36, 90);
      ctx.fillStyle = p.accentColor;
      ctx.fillRect(0, 102, 128, 14);
      ctx.fillRect(44, 0, 4, 92);
      ctx.fillRect(80, 0, 4, 92);
    }
  });
}

function makeFaceTexture(p: VisualProfileShape, isBeast: boolean): THREE.CanvasTexture {
  const key = `face:${p.id}:${isBeast ? 'b' : 'h'}`;
  return getOrMakeCanvasTexture(key, (ctx) => {
    ctx.fillStyle = isBeast ? p.furPrimary : p.skinColor;
    ctx.fillRect(0, 0, 128, 128);

    // Eyes (positioned along front hemisphere UV ~x=42..86, y=54)
    if (isBeast) {
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.ellipse(46, 56, 10, 5, -0.25, 0, Math.PI * 2);
      ctx.ellipse(82, 56, 10, 5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.eyeGlowColor;
      ctx.beginPath();
      ctx.ellipse(47, 56, 5, 3, -0.2, 0, Math.PI * 2);
      ctx.ellipse(81, 56, 5, 3, 0.2, 0, Math.PI * 2);
      ctx.fill();
      // Bared fangs line
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo(46 + i * 11, 86);
        ctx.lineTo(50 + i * 11, 96);
        ctx.lineTo(54 + i * 11, 86);
        ctx.fill();
      }
    } else {
      // Whites + Irises
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(38, 52, 18, 9);
      ctx.fillRect(72, 52, 18, 9);
      ctx.fillStyle = p.id === 'cronos' ? '#14b8a6' : '#3b2416';
      ctx.fillRect(44, 52, 8, 9);
      ctx.fillRect(76, 52, 8, 9);
      // Brows
      ctx.fillStyle = p.hairColor;
      ctx.fillRect(36, 44, 21, 4);
      ctx.fillRect(71, 44, 21, 4);
      // Nose & firm mouth
      ctx.fillStyle = '#00000033';
      ctx.fillRect(62, 62, 4, 10);
      ctx.fillRect(54, 82, 20, 3);

      // Canon facial markers
      if (p.faceDetail === 'xScar') {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(74, 62);
        ctx.lineTo(94, 80);
        ctx.moveTo(94, 62);
        ctx.lineTo(74, 80);
        ctx.stroke();
      } else if (p.faceDetail === 'eyepatch') {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(35, 48, 24, 16);
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(20, 44);
        ctx.lineTo(108, 60);
        ctx.stroke();
      } else if (p.faceDetail === 'cyberVisor') {
        ctx.fillStyle = p.id === 'busuzima' ? '#2dd4bfcc' : '#ef4444ee';
        ctx.fillRect(32, 48, 64, 14);
      } else if (p.faceDetail === 'mask') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(28, 68, 72, 44);
      } else if (p.faceDetail === 'tattoos') {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(64, 28, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function makeStandardMat(
  colorHex: string,
  options: {
    tex?: THREE.Texture | null;
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    flatShading?: boolean;
    side?: THREE.Side;
    trackFlash?: THREE.MeshStandardMaterial[];
  } = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: options.tex ? '#ffffff' : colorHex,
    map: options.tex || null,
    roughness: options.roughness ?? 0.52,
    metalness: options.metalness ?? 0.12,
    emissive: options.emissive ? new THREE.Color(options.emissive) : new THREE.Color('#000000'),
    emissiveIntensity: options.emissiveIntensity ?? 0,
    flatShading: options.flatShading ?? false,
    side: options.side ?? THREE.FrontSide,
  });
  if (options.trackFlash) {
    options.trackFlash.push(mat);
  }
  return mat;
}

function buildHumanHeadFeatures(
  head: THREE.Group,
  p: VisualProfileShape,
  hairMat: THREE.Material,
  accentMat: THREE.Material,
  flatShading: boolean
): void {
  if (p.hairStyle === 'spiky') {
    for (let i = -2; i <= 2; i += 1) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.18, 7), hairMat);
      spike.position.set(i * 0.045, 0.15, -0.02 - Math.abs(i) * 0.02);
      spike.rotation.x = -0.55;
      spike.rotation.z = -i * 0.22;
      head.add(spike);
    }
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    crown.position.y = 0.025;
    head.add(crown);
  } else if (p.hairStyle === 'ponytails') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    cap.position.y = 0.02;
    head.add(cap);
    for (const s of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.28, 8), hairMat);
      tail.position.set(s * 0.14, 0.02, -0.08);
      tail.rotation.z = s * 0.55;
      tail.rotation.x = -0.45;
      head.add(tail);
    }
  } else if (p.hairStyle === 'braid') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    cap.position.y = 0.02;
    head.add(cap);
    const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.022, 0.38, 8), hairMat);
    braid.position.set(0, -0.1, -0.15);
    braid.rotation.x = 0.32;
    head.add(braid);
  } else if (p.hairStyle === 'tophat') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 16), accentMat);
    brim.position.y = 0.13;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.2, 16), hairMat);
    cyl.position.y = 0.23;
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 10), hairMat);
    beard.position.set(0, -0.1, 0.08);
    beard.rotation.x = Math.PI;
    head.add(brim, cyl, beard);
  } else if (p.hairStyle === 'tuskBeard') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    cap.position.y = 0.02;
    head.add(cap);
    for (const s of [-1, 1]) {
      const tBeard = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.19, 8), hairMat);
      tBeard.position.set(s * 0.08, -0.09, 0.11);
      tBeard.rotation.x = Math.PI * 0.85;
      tBeard.rotation.z = s * 0.25;
      head.add(tBeard);
    }
  } else if (p.hairStyle === 'mohawk') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.24), hairMat);
    fin.position.set(0, 0.15, -0.01);
    head.add(fin);
  } else if (p.hairStyle === 'tufts') {
    for (const s of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), hairMat);
      tuft.position.set(s * 0.12, 0.06, -0.02);
      head.add(tuft);
    }
  } else if (p.hairStyle === 'miko') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
    cap.position.y = 0.02;
    const hime = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 12, 1, false, Math.PI * 0.7, Math.PI * 0.6), hairMat);
    hime.position.set(0, -0.08, -0.04);
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 12), accentMat);
    ribbon.position.set(0, 0.14, -0.07);
    head.add(cap, hime, ribbon);
  } else {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.144, flatShading ? 8 : 14, flatShading ? 6 : 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    dome.position.y = 0.025;
    head.add(dome);
  }
}

function buildBeastHeadAndAnatomy(
  head: THREE.Group,
  joints: RigJoints,
  p: VisualProfileShape,
  furMat: THREE.Material,
  secMat: THREE.Material,
  glowMat: THREE.Material,
  metalMat: THREE.Material,
  flatShading: boolean
): void {
  const seg = flatShading ? 7 : 12;

  // Snout / Muzzle / Beak
  if (p.beastArchetype === 'avian') {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, seg), secMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.01, 0.16);
    head.add(beak);
    for (let i = -1; i <= 1; i += 1) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 6), glowMat);
      crest.position.set(i * 0.05, 0.17, -0.04);
      crest.rotation.x = -0.5;
      head.add(crest);
    }
  } else if (p.beastArchetype === 'elephant') {
    // Ganesha's Huge Fanned Ears, S-curved Trunk, Whole Right Tusk & Broken Left Tusk!
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, seg, 8), furMat);
      ear.scale.set(0.25, 1.15, 0.85);
      ear.position.set(s * 0.18, 0.03, -0.02);
      ear.rotation.y = -s * 0.35;
      head.add(ear);
    }
    const trunk1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.22, seg), furMat);
    trunk1.position.set(0, -0.05, 0.18);
    trunk1.rotation.x = 0.85;
    const trunk2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.025, 0.2, seg), furMat);
    trunk2.position.set(0, -0.17, 0.27);
    trunk2.rotation.x = 0.2;
    head.add(trunk1, trunk2);
    // Right tusk intact, left tusk canonically broken
    const rightTusk = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.24, 8), secMat);
    rightTusk.position.set(-0.075, -0.06, 0.2);
    rightTusk.rotation.x = Math.PI * 0.42;
    const leftTuskBroken = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.11, 8), secMat);
    leftTuskBroken.position.set(0.075, -0.05, 0.15);
    leftTuskBroken.rotation.x = Math.PI * 0.42;
    head.add(rightTusk, leftTuskBroken);
  } else {
    const snoutLen = p.beastArchetype === 'dragon' || p.beastArchetype === 'lupine' ? 0.19 : 0.13;
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, snoutLen), furMat);
    muzzle.position.set(0, -0.02, 0.12);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 7, 6), glowMat);
    nose.position.set(0, 0.015, 0.12 + snoutLen * 0.46);
    head.add(muzzle, nose);
  }

  // Ears / Horns / Lion Mane / Beetle Y-Horn
  if (p.beastArchetype === 'lagomorph') {
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.28, 4, 8), furMat);
      ear.position.set(s * 0.075, 0.27, -0.02);
      ear.rotation.z = s * 0.14;
      ear.rotation.x = -0.15;
      head.add(ear);
    }
  } else if (p.beastArchetype === 'beetle') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.26, 8), secMat);
    stem.position.set(0, 0.19, 0.11);
    stem.rotation.x = 0.55;
    head.add(stem);
    for (const s of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.14, 7), glowMat);
      prong.position.set(s * 0.04, 0.31, 0.18);
      prong.rotation.z = -s * 0.45;
      prong.rotation.x = 0.4;
      head.add(prong);
    }
  } else if (p.id === 'gado') {
    const mane = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.068, 8, 16), secMat);
    mane.position.set(0, 0.01, -0.02);
    head.add(mane);
  } else if (p.beastArchetype === 'boar') {
    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.16, 8), secMat);
      tusk.position.set(s * 0.07, -0.02, 0.17);
      tusk.rotation.z = s * 0.4;
      head.add(tusk);
    }
  } else if (p.beastArchetype === 'dragon' || p.beastArchetype === 'chimera' || p.beastArchetype === 'unborn') {
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.24, 7), secMat);
      horn.position.set(s * 0.09, 0.18, -0.06);
      horn.rotation.x = -0.55;
      horn.rotation.z = -s * 0.28;
      head.add(horn);
    }
  } else if (p.beastArchetype === 'chameleon') {
    const casque = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 7), secMat);
    casque.position.set(0, 0.18, -0.06);
    casque.rotation.x = -0.45;
    head.add(casque);
  } else if (p.beastArchetype !== 'elephant' && p.beastArchetype !== 'avian') {
    const earH = p.beastArchetype === 'chiroptera' ? 0.22 : 0.15;
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, earH, 6), furMat);
      ear.position.set(s * 0.095, 0.16, -0.01);
      ear.rotation.z = -s * 0.24;
      head.add(ear);
    }
  }

  // Claws / Mole Drills / Arm Scythes on hands/forearms
  if (p.clawStyle === 'moleBlades' || p.clawStyle === 'armScythes') {
    const count = p.clawStyle === 'moleBlades' ? 3 : 1;
    const len = p.clawStyle === 'armScythes' ? 0.42 : 0.22;
    for (const elbow of [joints.elbowL, joints.elbowR]) {
      for (let i = 0; i < count; i += 1) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.025, len, 6), p.clawStyle === 'moleBlades' ? metalMat : glowMat);
        blade.position.set((i - (count - 1) / 2) * 0.032, -0.34, 0.04);
        blade.rotation.x = Math.PI;
        elbow.add(blade);
      }
    }
  } else {
    for (const elbow of [joints.elbowL, joints.elbowR]) {
      for (let i = -1; i <= 1; i += 1) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.11, 5), secMat);
        claw.position.set(i * 0.025, -0.3, 0.02);
        claw.rotation.x = Math.PI;
        elbow.add(claw);
      }
    }
  }

  // Wings (Jenny vampire bat, Cronos phoenix, Reiji crow, Uranus chimera)
  if (p.hasWings) {
    const wingMat = p.id === 'cronos' ? glowMat : furMat;
    const createWing = (dir: number) => {
      const wg = new THREE.Group();
      wg.position.set(dir * 0.12, 0.34, -0.14);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.03), wingMat);
      blade.position.set(dir * 0.36, 0.1, -0.05);
      blade.rotation.z = dir * 0.25;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 6), secMat);
      tip.position.set(dir * 0.72, 0.22, -0.05);
      tip.rotation.z = -dir * Math.PI * 0.42;
      wg.add(blade, tip);
      joints.torso.add(wg);
      return wg;
    };
    joints.wingL = createWing(1);
    joints.wingR = createWing(-1);
  }

  // Tail(s) (1 standard / dragon serpent / chameleon curl, or 9 for Mana!)
  if (p.tailCount > 0) {
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, -0.02, -0.12);
    if (p.tailCount === 9) {
      for (let i = -4; i <= 4; i += 1) {
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.62, 7), i % 2 === 0 ? glowMat : furMat);
        t.position.set(i * 0.09, 0.18 + Math.cos(i * 0.4) * 0.12, -0.28);
        t.rotation.x = -Math.PI * 0.38;
        t.rotation.z = -i * 0.22;
        tailRoot.add(t);
      }
    } else {
      const tLen = p.beastArchetype === 'dragon' ? 0.95 : 0.62;
      const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.055, tLen, 8), furMat);
      tailMesh.position.set(0, 0.1, -tLen * 0.42);
      tailMesh.rotation.x = -Math.PI * 0.35;
      tailRoot.add(tailMesh);
      if (p.beastArchetype === 'chameleon') {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 7, 14), secMat);
        coil.position.set(0, 0.22, -0.42);
        coil.rotation.y = Math.PI / 2;
        tailRoot.add(coil);
      }
    }
    joints.hips.add(tailRoot);
    joints.tailRoot = tailRoot;
  }
}

export function buildProceduralFighterRig(
  fighterId: string,
  isBeast: boolean,
  flatShading = false
): { visualGroup: THREE.Group; joints: RigJoints; hitFlashMeshes: THREE.MeshStandardMaterial[] } {
  const p = getFighterVisualProfile(fighterId) as VisualProfileShape;
  const hitFlashMeshes: THREE.MeshStandardMaterial[] = [];
  const seg = flatShading ? 7 : 12;

  const surfTex = makeSurfaceTexture(p, isBeast);
  const faceTex = makeFaceTexture(p, isBeast);

  const skinMat = makeStandardMat(isBeast ? p.furPrimary : p.skinColor, { flatShading, trackFlash: hitFlashMeshes });
  const torsoMat = makeStandardMat(isBeast ? p.furPrimary : p.topColor, {
    tex: surfTex,
    roughness: isBeast && p.pattern === 'metallic' ? 0.25 : 0.55,
    metalness: isBeast && p.pattern === 'metallic' ? 0.72 : 0.1,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  const pantsMat = makeStandardMat(isBeast ? p.furPrimary : p.pantsColor, { flatShading, trackFlash: hitFlashMeshes });
  const gloveMat = makeStandardMat(isBeast ? p.furSecondary : p.gloveColor, { flatShading, trackFlash: hitFlashMeshes });
  const bootMat = makeStandardMat(isBeast ? p.furPrimary : p.bootColor, { flatShading, trackFlash: hitFlashMeshes });
  const hairMat = makeStandardMat(p.hairColor, { roughness: 0.65, flatShading, trackFlash: hitFlashMeshes });
  const accentMat = makeStandardMat(p.accentColor, { roughness: 0.4, metalness: 0.25, flatShading, trackFlash: hitFlashMeshes });
  const furMat = makeStandardMat(p.furPrimary, { tex: surfTex, roughness: 0.55, flatShading, trackFlash: hitFlashMeshes });
  const secMat = makeStandardMat(p.furSecondary, { roughness: 0.45, flatShading, trackFlash: hitFlashMeshes });
  const metalMat = makeStandardMat('#cbd5e1', { roughness: 0.22, metalness: 0.85, flatShading, trackFlash: hitFlashMeshes });
  const glowMat = makeStandardMat(p.eyeGlowColor, {
    emissive: p.eyeGlowColor,
    emissiveIntensity: 0.9,
    roughness: 0.3,
    trackFlash: hitFlashMeshes,
  });
  const headMat = makeStandardMat('#ffffff', { tex: faceTex, flatShading, trackFlash: hitFlashMeshes });

  const visualGroup = new THREE.Group();
  const hScale = p.heightScale * (isBeast ? 1.08 : 1.0);
  const mScale = p.muscleScale * (isBeast ? 1.12 : 1.0);
  visualGroup.scale.set(hScale * Math.sqrt(mScale), hScale, hScale * Math.sqrt(mScale));

  const hips = new THREE.Group();
  hips.position.set(0, 0.88, 0);
  visualGroup.add(hips);

  // Pelvis / Belt
  const pelvisMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145 * mScale, 0.125 * mScale, 0.16, seg),
    pantsMat
  );
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Sculpted Anatomical Torso via LatheGeometry
  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  hips.add(torso);

  const shoulderW = p.gender === 'female' ? 0.18 : 0.23;
  const waistW = p.gender === 'female' ? 0.11 : 0.135;
  const chestPoints = [
    new THREE.Vector2(waistW * mScale, 0.0),
    new THREE.Vector2((waistW + 0.025) * mScale, 0.14),
    new THREE.Vector2(shoulderW * mScale, 0.34),
    new THREE.Vector2((shoulderW * 0.72) * mScale, 0.44),
    new THREE.Vector2(0.06, 0.48),
  ];
  const torsoGeom = new THREE.LatheGeometry(chestPoints, seg);
  torsoGeom.scale(1.06, 1.0, 0.68);
  const torsoMesh = new THREE.Mesh(torsoGeom, torsoMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // Optional Outfit / Beast Shell adornments on torso
  if (!isBeast && p.outfitStyle === 'longCoat') {
    const coatSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15 * mScale, 0.24 * mScale, 0.48, seg, 1, true, Math.PI * 0.45, Math.PI * 1.1),
      torsoMat
    );
    coatSkirt.position.set(0, -0.16, -0.02);
    torso.add(coatSkirt);
  } else if (isBeast && p.beastArchetype === 'beetle') {
    const carapace = new THREE.Mesh(new THREE.SphereGeometry(0.24 * mScale, seg, 10), secMat);
    carapace.scale.set(0.9, 1.1, 0.55);
    carapace.position.set(0, 0.24, -0.11);
    torso.add(carapace);
  }

  // Neck & Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.48, 0);
  torso.add(neck);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.09, 8), skinMat);
  neckMesh.position.y = 0.04;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.17, 0.01);
  neck.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.135, seg, seg), headMat);
  // Rotate so center of canvas texture faces +Z!
  cranium.rotation.y = -Math.PI / 2;
  cranium.castShadow = true;
  head.add(cranium);

  if (!isBeast) {
    buildHumanHeadFeatures(head, p, hairMat, accentMat, flatShading);
  }

  // Arms
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (shoulderW * mScale + 0.045), 0.38, 0);
    torso.add(shoulder);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.072 * Math.min(1.25, mScale), 9, 8), isBeast ? furMat : torsoMat);
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056 * Math.min(1.25, mScale), 0.048 * Math.min(1.25, mScale), 0.26, seg),
      isBeast ? furMat : p.outfitStyle === 'longCoat' || p.outfitStyle === 'gi' ? torsoMat : skinMat
    );
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046 * Math.min(1.25, mScale), 0.038 * Math.min(1.25, mScale), 0.24, seg),
      isBeast ? furMat : skinMat
    );
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    elbow.add(forearm);

    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.09), gloveMat);
    fist.position.y = -0.26;
    elbow.add(fist);

    return { shoulder, elbow };
  };

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Legs
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105 * Math.min(1.2, mScale), -0.05, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082 * Math.min(1.25, mScale), 0.062 * Math.min(1.25, mScale), 0.42, seg),
      pantsMat
    );
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058 * Math.min(1.2, mScale), 0.042, 0.4, seg),
      isBeast ? furMat : bootMat
    );
    shin.position.y = -0.2;
    shin.castShadow = true;
    knee.add(shin);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, 0.21), bootMat);
    foot.position.set(0, -0.39, 0.05);
    knee.add(foot);

    return { hip, knee };
  };

  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  const joints: RigJoints = {
    hips,
    torso,
    neck,
    head,
    shoulderL: armL.shoulder,
    elbowL: armL.elbow,
    shoulderR: armR.shoulder,
    elbowR: armR.elbow,
    hipL: legL.hip,
    kneeL: legL.knee,
    hipR: legR.hip,
    kneeR: legR.knee,
  };

  if (isBeast) {
    buildBeastHeadAndAnatomy(head, joints, p, furMat, secMat, glowMat, metalMat, flatShading);
  }

  return { visualGroup, joints, hitFlashMeshes };
}

export function createFighterSlot3D(
  fighterId: string,
  isBeast: boolean,
  flatShading = false,
  overrideCalibration?: Partial<ModelCalibration>
): Fighter3DSlot {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId;
  const p = getFighterVisualProfile(cleanId) as VisualProfileShape;
  const form: ModelForm = isBeast ? 'beast' : 'human';
  const custom = getCustomModelEntry(cleanId, form);

  const root = new THREE.Group();
  let visualGroup: THREE.Group;
  let joints: RigJoints | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  const hitFlashMeshes: THREE.MeshStandardMaterial[] = [];
  let isCustom = false;
  let sourceVersion = `${cleanId}:${form}:${flatShading ? 'ps1' : 'hd'}:proc`;

  if (custom) {
    isCustom = true;
    const cal: ModelCalibration = { ...custom.record.calibration, ...overrideCalibration };
    const targetHeight = 1.72 * p.heightScale * (isBeast ? 1.1 : 1.0);
    visualGroup = prepareNormalizedModelRoot(custom.parsed, cal, targetHeight);
    sourceVersion = `${cleanId}:${form}:${custom.record.updatedAt}:${JSON.stringify(cal)}`;
    visualGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) {
          if ((mt as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            hitFlashMeshes.push(mt as THREE.MeshStandardMaterial);
          }
        }
      }
    });
    if (custom.parsed.animations.length > 0) {
      mixer = new THREE.AnimationMixer(visualGroup);
      mixer.clipAction(custom.parsed.animations[0]).play();
    }
  } else {
    const built = buildProceduralFighterRig(cleanId, isBeast, flatShading);
    visualGroup = built.visualGroup;
    joints = built.joints;
    hitFlashMeshes.push(...built.hitFlashMeshes);
  }

  root.add(visualGroup);

  // Dark elliptical floor shadow beneath fighter
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 20),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.42, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  root.add(shadowMesh);

  // Beast Aura Shell
  const beastAuraMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 16, 12),
    new THREE.MeshBasicMaterial({
      color: p.furSecondary || '#f59e0b',
      transparent: true,
      opacity: 0.16,
      wireframe: true,
      depthWrite: false,
    })
  );
  beastAuraMesh.scale.set(0.85, 1.35, 0.85);
  beastAuraMesh.position.y = 0.95;
  beastAuraMesh.visible = false;
  root.add(beastAuraMesh);

  // Guard 3D Energy Shield
  const guardShieldMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.65, 1.45, 12, 1, true, -0.7, 1.4),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  guardShieldMesh.position.y = 0.92;
  guardShieldMesh.rotation.y = Math.PI / 2;
  guardShieldMesh.visible = false;
  root.add(guardShieldMesh);

  // Attack / Beast Drive Crescent Slash Arc
  const slashArcMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.78, 0.08, 6, 18, Math.PI * 1.15),
    new THREE.MeshBasicMaterial({
      color: p.eyeGlowColor || '#f59e0b',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  slashArcMesh.position.set(0.45, 1.0, 0);
  slashArcMesh.visible = false;
  root.add(slashArcMesh);

  return {
    root,
    visualGroup,
    fighterId: cleanId,
    isBeast,
    isCustom,
    sourceVersion,
    joints,
    mixer,
    beastAuraMesh,
    guardShieldMesh,
    slashArcMesh,
    shadowMesh,
    hitFlashMeshes,
    baseHeights: { bodyCenter: 0.95 * p.heightScale },
  };
}

export interface FighterPoseInput {
  facing: number;
  state: string;
  stateFrame: number;
  moveName?: string;
  moveStartup?: number;
  moveActive?: number;
  isBeast: boolean;
}

export function poseFighterSlot3D(
  slot: Fighter3DSlot,
  f: FighterPoseInput,
  timeSec: number,
  dtSec = 1 / 60
): void {
  const dir = f.facing >= 0 ? 1 : -1;
  const targetFaceYaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;

  slot.beastAuraMesh.visible = f.isBeast;
  if (f.isBeast) {
    slot.beastAuraMesh.rotation.y = timeSec * 2.4;
    const pulse = 1 + Math.sin(timeSec * 8) * 0.06;
    slot.beastAuraMesh.scale.set(0.82 * pulse, 1.35 * pulse, 0.82 * pulse);
  }

  slot.guardShieldMesh.visible = f.state === 'guard';
  slot.guardShieldMesh.position.x = dir * 0.36;
  slot.guardShieldMesh.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;

  const isHitFlash = f.state === 'hitstun' && Math.floor(f.stateFrame / 2) % 2 === 0;
  for (const m of slot.hitFlashMeshes) {
    m.emissive.set(isHitFlash ? '#ffffff' : slot.isBeast ? '#2a0808' : '#000000');
    m.emissiveIntensity = isHitFlash ? 0.85 : slot.isBeast ? 0.14 : 0;
  }

  const inAttackWindow =
    (f.state === 'attack' || f.state === 'drive' || f.state === 'transform') &&
    f.stateFrame >= (f.moveStartup || 0) &&
    f.stateFrame <= (f.moveStartup || 0) + (f.moveActive || 8) + 4;
  slot.slashArcMesh.visible = inAttackWindow;
  if (inAttackWindow) {
    const move = f.moveName || '';
    slot.slashArcMesh.position.set(dir * 0.65, move.includes('LOW') ? 0.38 : move.includes('KICK') ? 0.85 : 1.08, 0);
    slot.slashArcMesh.rotation.set(
      move.includes('LOW') ? Math.PI / 2 : 0.35,
      dir === 1 ? 0 : Math.PI,
      f.stateFrame * 0.35
    );
    const s = f.state === 'drive' ? 1.45 : 0.95;
    slot.slashArcMesh.scale.setScalar(s);
  }

  // Custom Imported Model animation (safe root combat kinematics + clip mixer)
  if (!slot.joints) {
    if (slot.mixer) {
      slot.mixer.update(dtSec);
    }
    slot.visualGroup.rotation.set(0, f.facing >= 0 ? 0 : Math.PI, 0);
    slot.visualGroup.position.set(0, 0, 0);
    slot.visualGroup.scale.set(1, 1, 1);

    if (f.state === 'walk') {
      slot.visualGroup.position.y = Math.abs(Math.sin(f.stateFrame * 0.25)) * 0.06;
      slot.visualGroup.rotation.z = -dir * 0.12;
    } else if (f.state === 'crouch') {
      slot.visualGroup.scale.set(1.06, 0.72, 1.06);
    } else if (f.state === 'knockdown') {
      slot.visualGroup.rotation.z = -dir * (Math.PI * 0.48);
      slot.visualGroup.position.y = 0.22;
    } else if (f.state === 'hitstun') {
      slot.visualGroup.rotation.z = dir * 0.22;
    } else if (f.state === 'attack' || f.state === 'drive') {
      const m = f.moveName || '';
      if (m === 'LOW_SWEEP') {
        slot.visualGroup.rotation.y += dir * f.stateFrame * 0.36;
        slot.visualGroup.scale.set(1.05, 0.75, 1.05);
      } else {
        slot.visualGroup.position.x = dir * 0.24;
        slot.visualGroup.rotation.z = -dir * (f.state === 'drive' ? 0.32 : 0.16);
      }
    } else if (f.state === 'transform') {
      const pScale = 1 + Math.sin(f.stateFrame * 0.4) * 0.14;
      slot.visualGroup.scale.setScalar(pScale);
    } else {
      slot.visualGroup.position.y = Math.sin(timeSec * 3.8) * 0.025;
    }
    return;
  }

  // Sculpted 18-joint Procedural Zoanthrope Kinematics
  const j = slot.joints;
  const resetJoints = () => {
    j.hips.position.set(0, 0.88, 0);
    j.hips.rotation.set(0, targetFaceYaw, 0);
    j.torso.rotation.set(0, 0, 0);
    j.neck.rotation.set(0, 0, 0);
    j.head.rotation.set(0, 0, 0);
    j.shoulderL.rotation.set(-0.35, 0, 0.22);
    j.elbowL.rotation.set(-1.35, 0, 0);
    j.shoulderR.rotation.set(-0.55, 0, -0.22);
    j.elbowR.rotation.set(-1.45, 0, 0);
    j.hipL.rotation.set(-0.22, 0, 0.08);
    j.kneeL.rotation.set(0.32, 0, 0);
    j.hipR.rotation.set(0.22, 0, -0.08);
    j.kneeR.rotation.set(0.28, 0, 0);
    if (j.tailRoot) j.tailRoot.rotation.set(0, Math.sin(timeSec * 5) * 0.22, 0);
    if (j.wingL) j.wingL.rotation.y = Math.sin(timeSec * 6) * 0.25;
    if (j.wingR) j.wingR.rotation.y = -Math.sin(timeSec * 6) * 0.25;
  };

  resetJoints();

  const move = f.moveName || '';
  const t = f.stateFrame;

  if (f.state === 'idle') {
    const bob = Math.sin(timeSec * 4.5);
    j.hips.position.y = 0.86 + bob * 0.03;
    j.torso.rotation.x = 0.14 + bob * 0.03;
    j.shoulderL.rotation.x = -0.85 + bob * 0.08;
    j.shoulderR.rotation.x = -1.05 - bob * 0.08;
  } else if (f.state === 'walk') {
    const cyc = Math.sin(t * 0.34);
    j.hips.position.y = 0.84 + Math.abs(cyc) * 0.05;
    j.torso.rotation.x = 0.22;
    j.hipL.rotation.x = cyc * 0.58;
    j.hipR.rotation.x = -cyc * 0.58;
    j.kneeL.rotation.x = cyc > 0 ? 0.65 : 0.25;
    j.kneeR.rotation.x = cyc < 0 ? 0.65 : 0.25;
    j.shoulderL.rotation.x = -0.6 - cyc * 0.45;
    j.shoulderR.rotation.x = -0.6 + cyc * 0.45;
  } else if (f.state === 'crouch') {
    j.hips.position.y = 0.56;
    j.torso.rotation.x = 0.38;
    j.hipL.rotation.x = -1.05;
    j.kneeL.rotation.x = 1.65;
    j.hipR.rotation.x = -0.95;
    j.kneeR.rotation.x = 1.6;
  } else if (f.state === 'jump') {
    j.hips.position.y = 0.94;
    j.torso.rotation.x = 0.2;
    j.hipL.rotation.x = -0.95;
    j.kneeL.rotation.x = 1.4;
    j.hipR.rotation.x = -0.65;
    j.kneeR.rotation.x = 1.25;
  } else if (f.state === 'guard') {
    j.hips.position.y = 0.82;
    j.torso.rotation.x = -0.05;
    j.shoulderL.rotation.set(-1.35, 0.3, -0.35);
    j.elbowL.rotation.x = -1.55;
    j.shoulderR.rotation.set(-1.35, -0.3, 0.35);
    j.elbowR.rotation.x = -1.55;
  } else if (f.state === 'hitstun') {
    j.torso.rotation.x = -0.45;
    j.head.rotation.x = -0.3;
    j.shoulderL.rotation.z = 0.7;
    j.shoulderR.rotation.z = -0.7;
  } else if (f.state === 'knockdown') {
    j.hips.position.y = 0.16;
    j.hips.rotation.x = -Math.PI / 2;
    j.shoulderL.rotation.z = 0.8;
    j.shoulderR.rotation.z = -0.8;
  } else if (f.state === 'transform') {
    const burst = Math.min(1, t / 12);
    j.hips.position.y = 0.92;
    j.torso.rotation.x = -0.32 * burst;
    j.head.rotation.x = -0.4 * burst;
    j.shoulderL.rotation.set(0.3, 0, 1.1 * burst);
    j.shoulderR.rotation.set(0.3, 0, -1.1 * burst);
    j.elbowL.rotation.x = -0.4;
    j.elbowR.rotation.x = -0.4;
  } else if (f.state === 'drive') {
    j.torso.rotation.x = 0.45;
    j.torso.rotation.y = Math.sin(t * 0.7) * 0.55;
    j.shoulderL.rotation.x = -1.65;
    j.elbowL.rotation.x = -0.15;
    j.shoulderR.rotation.x = -1.65;
    j.elbowR.rotation.x = -0.15;
    if (j.wingL) j.wingL.rotation.y = 0.7;
    if (j.wingR) j.wingR.rotation.y = -0.7;
  } else if (f.state === 'attack') {
    if (move === 'PUNCH_1' || move === 'PUNCH_3') {
      j.torso.rotation.y = 0.48;
      j.torso.rotation.x = 0.2;
      j.shoulderL.rotation.set(-1.55, 0, 0.05);
      j.elbowL.rotation.x = -0.1;
    } else if (move === 'PUNCH_2') {
      j.torso.rotation.y = -0.52;
      j.torso.rotation.x = 0.22;
      j.shoulderR.rotation.set(-1.55, 0, -0.05);
      j.elbowR.rotation.x = -0.1;
    } else if (move === 'HEAVY_KICK' || move === 'AIR_KICK') {
      j.torso.rotation.x = -0.25;
      j.torso.rotation.z = -0.22;
      j.hipL.rotation.set(-1.68, 0, 0.25);
      j.kneeL.rotation.x = 0.08;
    } else if (move === 'LOW_SWEEP') {
      j.hips.position.y = 0.44;
      j.hips.rotation.y = targetFaceYaw + dir * t * 0.35;
      j.hipR.rotation.set(-1.35, 0, -0.45);
      j.kneeR.rotation.x = 0.05;
    } else {
      // BEAST_CLAW / HEAVY_STRIKE / THROW
      j.torso.rotation.x = 0.38;
      j.shoulderL.rotation.set(-1.45, 0, 0.2);
      j.elbowL.rotation.x = -0.2;
      j.shoulderR.rotation.set(-1.45, 0, -0.2);
      j.elbowR.rotation.x = -0.2;
    }
  }
}
