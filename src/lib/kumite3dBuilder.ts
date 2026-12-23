import * as THREE from 'three';
import {
  EmissiveFlashMaterial,
  applyAnimeCelShadingToCharacter,
  getHumanoitAnimeLook,
} from './animeCelShader';
import { applyMotionLibrary, ensureMotionLibrary, getMotionStyle, resolveMotionClip } from './kumite3dMotion';
import { getFighterComboProfile } from '../../shared/fighterCombos.js';
import { getFighterVisualProfile } from '../../shared/fighterVisualProfiles.js';
import {
  ModelCalibration,
  ModelForm,
  getCustomModelEntry,
  prepareNormalizedModelRoot,
  requestBuiltInDccModel,
} from './customModelStore';

export interface RigJoints {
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
  tailRoot?: THREE.Object3D;
  wingL?: THREE.Object3D;
  wingR?: THREE.Object3D;
  hipsBasePos?: { x: number; y: number; z: number };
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
  beastAuraMesh: THREE.Object3D;
  guardShieldMesh: THREE.Object3D;
  slashArcMesh: THREE.Object3D;
  shadowMesh: THREE.Mesh;
  hitFlashMeshes: EmissiveFlashMaterial[];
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
    if (
      mesh.geometry &&
      !mesh.userData?.sharedGeometry &&
      !mesh.geometry.userData?.sharedCachedGeometry
    ) {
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
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

function makeSurfaceTexture(p: VisualProfileShape, isBeast: boolean): THREE.CanvasTexture {
  const key = `surf256:${p.id}:${isBeast ? 'b' : 'h'}`;
  return getOrMakeCanvasTexture(key, (ctx) => {
    const base = isBeast ? p.furPrimary : p.topColor;
    const sec = isBeast ? p.furSecondary : p.innerColor;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle muscle / lighting depth gradient across cylinder/lathe wrap
    const shadeGrad = ctx.createLinearGradient(0, 0, 256, 256);
    shadeGrad.addColorStop(0, 'rgba(255,255,255,0.14)');
    shadeGrad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
    shadeGrad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(0, 0, 256, 256);

    if (isBeast) {
      // Fine fur strand brush strokes
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 48; i += 1) {
        const fx = ((i * 53) % 244) + 6;
        const fy = ((i * 71) % 230) + 8;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + ((i % 3) - 1) * 4, fy + 16);
        ctx.stroke();
      }

      // Lighter belly/chest fur patch
      ctx.fillStyle = `${sec}55`;
      ctx.beginPath();
      ctx.ellipse(128, 122, 44, 78, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.pattern === 'tigerStripes') {
        ctx.fillStyle = '#18181b';
        for (let y = 14; y < 250; y += 28) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(96, y + 10);
          ctx.lineTo(0, y + 20);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(256, y + 6);
          ctx.lineTo(160, y + 16);
          ctx.lineTo(256, y + 26);
          ctx.fill();
        }
      } else if (p.pattern === 'leopardRosettes') {
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 5;
        for (let row = 0; row < 5; row += 1) {
          for (let col = 0; col < 5; col += 1) {
            const cx = 24 + col * 50 + (row % 2) * 20;
            const cy = 26 + row * 48;
            ctx.beginPath();
            ctx.arc(cx, cy, 12, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = `${sec}88`;
            ctx.beginPath();
            ctx.arc(cx, cy, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (p.pattern === 'calico') {
        ctx.fillStyle = sec;
        ctx.beginPath();
        ctx.arc(70, 82, 48, 0, Math.PI * 2);
        ctx.arc(196, 184, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(184, 68, 32, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.pattern === 'scales' || p.pattern === 'carapace') {
        ctx.strokeStyle = sec;
        ctx.lineWidth = 3;
        for (let y = 16; y < 256; y += 26) {
          for (let x = 16; x < 256; x += 30) {
            ctx.beginPath();
            ctx.arc(x + ((y / 26) % 2) * 15, y, 13, 0, Math.PI);
            ctx.stroke();
          }
        }
      } else if (p.pattern === 'biolum') {
        ctx.strokeStyle = p.eyeGlowColor;
        ctx.lineWidth = 5;
        for (let i = 0; i < 6; i += 1) {
          ctx.beginPath();
          ctx.moveTo(30 + i * 38, 0);
          ctx.lineTo(54 + i * 38, 128);
          ctx.lineTo(26 + i * 38, 256);
          ctx.stroke();
        }
      }

      // Pectoral & 6-pack ab contour lines in beast form
      ctx.strokeStyle = 'rgba(0,0,0,0.34)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(102, 74, 24, 0.15, Math.PI - 0.15);
      ctx.arc(154, 74, 24, 0.15, Math.PI - 0.15);
      ctx.stroke();
    } else {
      // Human torso outfit details (vest lapels / martial gi / glowing inner abs / obi belt)
      ctx.fillStyle = sec;
      ctx.beginPath();
      ctx.moveTo(92, 0);
      ctx.lineTo(164, 0);
      ctx.lineTo(146, 185);
      ctx.lineTo(110, 185);
      ctx.closePath();
      ctx.fill();

      // Collar lapels & metallic zipper/trim
      ctx.fillStyle = p.accentColor;
      ctx.fillRect(86, 0, 8, 186);
      ctx.fillRect(162, 0, 8, 186);

      // Pectoral shadow & abs shading on inner core
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(98, 66);
      ctx.lineTo(126, 74);
      ctx.lineTo(158, 66);
      ctx.stroke();

      // Waist obi/belt band + buckle highlight
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 198, 256, 30);
      ctx.fillStyle = p.accentColor;
      ctx.fillRect(0, 200, 256, 6);
      ctx.fillRect(108, 196, 40, 32);
      ctx.fillStyle = '#ffffff44';
      ctx.fillRect(114, 202, 28, 6);
    }
  });
}

function makeFaceTexture(p: VisualProfileShape, isBeast: boolean): THREE.CanvasTexture {
  const key = `face256:${p.id}:${isBeast ? 'b' : 'h'}`;
  return getOrMakeCanvasTexture(key, (ctx) => {
    ctx.fillStyle = isBeast ? p.furPrimary : p.skinColor;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle cheek / brow studio shading
    const fGrad = ctx.createRadialGradient(128, 118, 22, 128, 134, 120);
    fGrad.addColorStop(0, 'rgba(255,255,255,0.12)');
    fGrad.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, 0, 256, 256);

    if (isBeast) {
      // Intense glowing predator eye sockets
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.ellipse(90, 108, 20, 10, -0.26, 0, Math.PI * 2);
      ctx.ellipse(166, 108, 20, 10, 0.26, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = p.eyeGlowColor;
      ctx.beginPath();
      ctx.ellipse(92, 108, 10, 6, -0.2, 0, Math.PI * 2);
      ctx.ellipse(164, 108, 10, 6, 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(95, 106, 2.5, 0, Math.PI * 2);
      ctx.arc(161, 106, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Fur brow ridges & bared fangs
      ctx.fillStyle = p.furSecondary;
      ctx.fillRect(68, 86, 42, 7);
      ctx.fillRect(146, 86, 42, 7);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(88, 166, 80, 14);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo(92 + i * 22, 166);
        ctx.lineTo(100 + i * 22, 188);
        ctx.lineTo(108 + i * 22, 166);
        ctx.fill();
      }
    } else {
      // Crisp Anime / Arcade Eyes (sclera, colored iris, pupil, specular catchlight)
      const irisColor = p.id === 'cronos' ? '#14b8a6' : p.gender === 'female' ? '#2563eb' : '#9a3412';
      for (const ex of [92, 164]) {
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.ellipse(ex, 110, 20, 11, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.ellipse(ex, 111, 17, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = irisColor;
        ctx.beginPath();
        ctx.arc(ex, 111, 8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(ex, 111, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 3, 108, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Expressive fierce eyebrows
      ctx.fillStyle = p.hairColor;
      ctx.save();
      ctx.translate(92, 92);
      ctx.rotate(0.14);
      ctx.fillRect(-20, -4, 40, 6);
      ctx.restore();
      ctx.save();
      ctx.translate(164, 92);
      ctx.rotate(-0.14);
      ctx.fillRect(-20, -4, 40, 6);
      ctx.restore();

      // Nose shadow & determined mouth
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.moveTo(128, 120);
      ctx.lineTo(133, 142);
      ctx.lineTo(123, 144);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(110, 166);
      ctx.quadraticCurveTo(128, 162, 146, 167);
      ctx.stroke();

      // Canon facial markers
      if (p.faceDetail === 'xScar') {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(150, 126);
        ctx.lineTo(188, 162);
        ctx.moveTo(188, 126);
        ctx.lineTo(150, 162);
        ctx.stroke();
      } else if (p.faceDetail === 'eyepatch') {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(70, 96, 46, 30);
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(40, 88);
        ctx.lineTo(216, 120);
        ctx.stroke();
      } else if (p.faceDetail === 'cyberVisor') {
        ctx.fillStyle = p.id === 'busuzima' ? '#2dd4bfdd' : '#ef4444ee';
        ctx.fillRect(64, 96, 128, 28);
        ctx.fillStyle = '#ffffff66';
        ctx.fillRect(68, 100, 120, 5);
      } else if (p.faceDetail === 'mask') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(56, 138, 144, 88);
      } else if (p.faceDetail === 'tattoos') {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(128, 56, 16, 0, Math.PI * 2);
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

function makeSculptedLimbGeom(profile: Array<[number, number]>, seg: number): THREE.LatheGeometry {
  const ordered =
    profile.length >= 2 && profile[0][1] > profile[profile.length - 1][1]
      ? [...profile].reverse()
      : profile;
  const pts = ordered.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, seg);
}

function buildHumanHeadFeatures(
  head: THREE.Group,
  p: VisualProfileShape,
  skinMat: THREE.Material,
  hairMat: THREE.Material,
  accentMat: THREE.Material,
  flatShading: boolean
): void {
  const seg = flatShading ? 7 : 11;
  // Sculpted angular jaw + subtle nose bridge for authentic anime fighter silhouette
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.108, seg, 8), skinMat);
  jaw.scale.set(0.84, 0.92, 0.96);
  jaw.position.set(0, -0.042, 0.024);
  head.add(jaw);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.044, 5), skinMat);
  nose.position.set(0, -0.008, 0.136);
  nose.rotation.x = Math.PI * 0.36;
  head.add(nose);

  if (p.hairStyle === 'spiky') {
    for (let i = -3; i <= 3; i += 1) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.21, 7), hairMat);
      spike.position.set(i * 0.038, 0.145, -0.025 - Math.abs(i) * 0.018);
      spike.rotation.x = -0.58;
      spike.rotation.z = -i * 0.2;
      head.add(spike);
    }
    for (const s of [-1, 1]) {
      const bang = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 6), hairMat);
      bang.position.set(s * 0.085, 0.085, 0.095);
      bang.rotation.x = Math.PI * 0.72;
      bang.rotation.z = s * 0.25;
      head.add(bang);
    }
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.144, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    crown.position.y = 0.025;
    head.add(crown);
  } else if (p.hairStyle === 'ponytails') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.144, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    cap.position.y = 0.02;
    head.add(cap);
    for (const s of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.34, 8), hairMat);
      tail.position.set(s * 0.15, 0.0, -0.09);
      tail.rotation.z = s * 0.58;
      tail.rotation.x = -0.45;
      const sideLock = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.15, 6), hairMat);
      sideLock.position.set(s * 0.115, 0.01, 0.05);
      sideLock.rotation.x = Math.PI * 0.92;
      head.add(tail, sideLock);
    }
  } else if (p.hairStyle === 'braid') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    cap.position.y = 0.02;
    head.add(cap);
    const braid = new THREE.Mesh(
      makeSculptedLimbGeom([[0.038, 0], [0.044, -0.14], [0.032, -0.28], [0.016, -0.42]], 8),
      hairMat
    );
    braid.position.set(0, 0.04, -0.13);
    braid.rotation.x = 0.28;
    head.add(braid);
  } else if (p.hairStyle === 'tophat') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.022, 18), accentMat);
    brim.position.y = 0.13;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.21, 18), hairMat);
    cyl.position.y = 0.23;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.147, 0.147, 0.035, 18), accentMat);
    band.position.y = 0.155;
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.15, 10), hairMat);
    beard.position.set(0, -0.11, 0.085);
    beard.rotation.x = Math.PI;
    head.add(brim, cyl, band, beard);
  } else if (p.hairStyle === 'tuskBeard') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.144, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    cap.position.y = 0.02;
    head.add(cap);
    for (const s of [-1, 1]) {
      const tBeard = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.2, 8), hairMat);
      tBeard.position.set(s * 0.08, -0.09, 0.11);
      tBeard.rotation.x = Math.PI * 0.85;
      tBeard.rotation.z = s * 0.25;
      head.add(tBeard);
    }
  } else if (p.hairStyle === 'mohawk') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.26), hairMat);
    fin.position.set(0, 0.155, -0.01);
    head.add(fin);
  } else if (p.hairStyle === 'tufts') {
    for (const s of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), hairMat);
      tuft.position.set(s * 0.125, 0.06, -0.02);
      head.add(tuft);
    }
  } else if (p.hairStyle === 'miko') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.144, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
    cap.position.y = 0.02;
    const hime = new THREE.Mesh(
      new THREE.CylinderGeometry(0.142, 0.165, 0.28, 12, 1, false, Math.PI * 0.7, Math.PI * 0.6),
      hairMat
    );
    hime.position.set(0, -0.1, -0.04);
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.018, 6, 12), accentMat);
    ribbon.position.set(0, 0.14, -0.07);
    head.add(cap, hime, ribbon);
  } else {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.146, flatShading ? 8 : 14, flatShading ? 6 : 10, 0, Math.PI * 2, 0, Math.PI * 0.64),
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

  // Predator glowing eye accents & brow ridges on head
  for (const s of [-1, 1]) {
    const eyeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), glowMat);
    eyeOrb.scale.set(1.2, 0.75, 0.9);
    eyeOrb.position.set(s * 0.056, 0.036, 0.118);
    head.add(eyeOrb);
  }

  // Dorsal fur ruff / neck mane around beast shoulders
  const furRuff = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.052, 8, seg), secMat);
  furRuff.rotation.x = Math.PI / 2 - 0.18;
  furRuff.position.set(0, 0.45, -0.01);
  joints.torso.add(furRuff);

  // Snout / Two-part Jaw / Beak / Trunk
  if (p.beastArchetype === 'avian') {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.21, seg), secMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.01, 0.17);
    head.add(beak);
    for (let i = -1; i <= 1; i += 1) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.22, 6), glowMat);
      crest.position.set(i * 0.052, 0.175, -0.04);
      crest.rotation.x = -0.5;
      head.add(crest);
    }
  } else if (p.beastArchetype === 'elephant') {
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.2, seg, 8), furMat);
      ear.scale.set(0.24, 1.18, 0.88);
      ear.position.set(s * 0.19, 0.03, -0.02);
      ear.rotation.y = -s * 0.35;
      head.add(ear);
    }
    const trunk1 = new THREE.Mesh(
      makeSculptedLimbGeom([[0.06, 0], [0.05, -0.12], [0.042, -0.24]], seg),
      furMat
    );
    trunk1.position.set(0, 0.02, 0.13);
    trunk1.rotation.x = 0.72;
    const trunk2 = new THREE.Mesh(
      makeSculptedLimbGeom([[0.042, 0], [0.034, -0.11], [0.024, -0.21]], seg),
      furMat
    );
    trunk2.position.set(0, -0.13, 0.27);
    trunk2.rotation.x = 0.15;
    head.add(trunk1, trunk2);
    const rightTusk = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.26, 8), secMat);
    rightTusk.position.set(-0.075, -0.06, 0.21);
    rightTusk.rotation.x = Math.PI * 0.42;
    const leftTuskBroken = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.11, 8), secMat);
    leftTuskBroken.position.set(0.075, -0.05, 0.16);
    leftTuskBroken.rotation.x = Math.PI * 0.42;
    head.add(rightTusk, leftTuskBroken);
  } else {
    const snoutLen = p.beastArchetype === 'dragon' || p.beastArchetype === 'lupine' ? 0.21 : 0.15;
    const upperMuzzle = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.068, snoutLen), furMat);
    upperMuzzle.position.set(0, -0.005, 0.13);
    const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.042, snoutLen * 0.88), secMat);
    lowerJaw.position.set(0, -0.06, 0.12);
    lowerJaw.rotation.x = 0.18;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 7, 6), glowMat);
    nose.position.set(0, 0.024, 0.13 + snoutLen * 0.46);
    head.add(upperMuzzle, lowerJaw, nose);
  }

  // Ears / Horns / Lion Mane / Beetle Y-Horn
  if (p.beastArchetype === 'lagomorph') {
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.3, 4, 8), furMat);
      ear.position.set(s * 0.078, 0.28, -0.02);
      ear.rotation.z = s * 0.14;
      ear.rotation.x = -0.15;
      head.add(ear);
    }
  } else if (p.beastArchetype === 'beetle') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.042, 0.27, 8), secMat);
    stem.position.set(0, 0.19, 0.11);
    stem.rotation.x = 0.55;
    head.add(stem);
    for (const s of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.15, 7), glowMat);
      prong.position.set(s * 0.042, 0.31, 0.18);
      prong.rotation.z = -s * 0.45;
      prong.rotation.x = 0.4;
      head.add(prong);
    }
  } else if (p.id === 'gado') {
    const mane = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.076, 8, 16), secMat);
    mane.position.set(0, 0.01, -0.02);
    head.add(mane);
  } else if (p.beastArchetype === 'boar') {
    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.17, 8), secMat);
      tusk.position.set(s * 0.07, -0.02, 0.18);
      tusk.rotation.z = s * 0.4;
      head.add(tusk);
    }
  } else if (p.beastArchetype === 'dragon' || p.beastArchetype === 'chimera' || p.beastArchetype === 'unborn') {
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.26, 7), secMat);
      horn.position.set(s * 0.092, 0.18, -0.06);
      horn.rotation.x = -0.55;
      horn.rotation.z = -s * 0.28;
      head.add(horn);
    }
  } else if (p.beastArchetype === 'chameleon') {
    const casque = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.25, 7), secMat);
    casque.position.set(0, 0.18, -0.06);
    casque.rotation.x = -0.45;
    head.add(casque);
  } else if (p.beastArchetype !== 'elephant' && p.beastArchetype !== 'avian') {
    const earH = p.beastArchetype === 'chiroptera' ? 0.23 : 0.16;
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.048, earH, 6), furMat);
      ear.position.set(s * 0.098, 0.165, -0.01);
      ear.rotation.z = -s * 0.24;
      head.add(ear);
    }
  }

  // Claws / Mole Drills / Arm Scythes on sculpted beast gauntlets
  if (p.clawStyle === 'moleBlades' || p.clawStyle === 'armScythes') {
    const count = p.clawStyle === 'moleBlades' ? 3 : 1;
    const len = p.clawStyle === 'armScythes' ? 0.44 : 0.24;
    for (const elbow of [joints.elbowL, joints.elbowR]) {
      for (let i = 0; i < count; i += 1) {
        const blade = new THREE.Mesh(
          new THREE.ConeGeometry(0.026, len, 6),
          p.clawStyle === 'moleBlades' ? metalMat : glowMat
        );
        blade.position.set((i - (count - 1) / 2) * 0.034, -0.37, 0.04);
        blade.rotation.x = Math.PI;
        elbow.add(blade);
      }
    }
  } else {
    for (const elbow of [joints.elbowL, joints.elbowR]) {
      for (let i = -1; i <= 1; i += 1) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.125, 5), secMat);
        claw.position.set(i * 0.026, -0.33, 0.03);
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
      wg.position.set(dir * 0.12, 0.36, -0.14);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.03), wingMat);
      blade.position.set(dir * 0.38, 0.1, -0.05);
      blade.rotation.z = dir * 0.25;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.44, 6), secMat);
      tip.position.set(dir * 0.74, 0.22, -0.05);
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
    tailRoot.position.set(0, -0.02, -0.13);
    if (p.tailCount === 9) {
      for (let i = -4; i <= 4; i += 1) {
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.66, 7), i % 2 === 0 ? glowMat : furMat);
        t.position.set(i * 0.095, 0.19 + Math.cos(i * 0.4) * 0.12, -0.29);
        t.rotation.x = -Math.PI * 0.38;
        t.rotation.z = -i * 0.22;
        tailRoot.add(t);
      }
    } else {
      const tLen = p.beastArchetype === 'dragon' ? 0.98 : 0.66;
      const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.058, tLen, 8), furMat);
      tailMesh.position.set(0, 0.1, -tLen * 0.42);
      tailMesh.rotation.x = -Math.PI * 0.35;
      tailRoot.add(tailMesh);
      if (p.beastArchetype === 'chameleon') {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.034, 7, 14), secMat);
        coil.position.set(0, 0.22, -0.44);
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
  const seg = flatShading ? 8 : 14;

  const surfTex = makeSurfaceTexture(p, isBeast);
  const faceTex = makeFaceTexture(p, isBeast);

  const skinMat = makeStandardMat(isBeast ? p.furPrimary : p.skinColor, {
    roughness: isBeast ? 0.62 : 0.48,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  const torsoMat = makeStandardMat(isBeast ? p.furPrimary : p.topColor, {
    tex: surfTex,
    roughness: isBeast && p.pattern === 'metallic' ? 0.25 : 0.52,
    metalness: isBeast && p.pattern === 'metallic' ? 0.72 : 0.14,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  const pantsMat = makeStandardMat(isBeast ? p.furPrimary : p.pantsColor, { flatShading, trackFlash: hitFlashMeshes });
  const gloveMat = makeStandardMat(isBeast ? p.furSecondary : p.gloveColor, {
    roughness: 0.4,
    metalness: 0.18,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  const bootMat = makeStandardMat(isBeast ? p.furPrimary : p.bootColor, {
    roughness: 0.42,
    metalness: 0.2,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  const hairMat = makeStandardMat(p.hairColor, { roughness: 0.6, flatShading, trackFlash: hitFlashMeshes });
  const accentMat = makeStandardMat(p.accentColor, {
    roughness: 0.35,
    metalness: 0.38,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  const furMat = makeStandardMat(p.furPrimary, { tex: surfTex, roughness: 0.56, flatShading, trackFlash: hitFlashMeshes });
  const secMat = makeStandardMat(p.furSecondary, { roughness: 0.46, flatShading, trackFlash: hitFlashMeshes });
  const metalMat = makeStandardMat('#cbd5e1', { roughness: 0.2, metalness: 0.88, flatShading, trackFlash: hitFlashMeshes });
  const glowMat = makeStandardMat(p.eyeGlowColor, {
    emissive: p.eyeGlowColor,
    emissiveIntensity: 0.9,
    roughness: 0.28,
    trackFlash: hitFlashMeshes,
  });
  const headMat = makeStandardMat('#ffffff', { tex: faceTex, flatShading, trackFlash: hitFlashMeshes });

  const visualGroup = new THREE.Group();
  const hScale = p.heightScale * (isBeast ? 1.09 : 1.0);
  const mScale = p.muscleScale * (isBeast ? 1.14 : 1.0);
  visualGroup.scale.set(hScale * Math.sqrt(mScale), hScale, hScale * Math.sqrt(mScale));

  const hips = new THREE.Group();
  hips.position.set(0, 0.88, 0);
  visualGroup.add(hips);

  // Sculpted Pelvis + Belt Buckle
  const pelvisMesh = new THREE.Mesh(
    makeSculptedLimbGeom(
      [
        [0.132 * mScale, -0.075],
        [0.155 * mScale, 0.0],
        [0.14 * mScale, 0.08],
      ],
      seg
    ),
    pantsMat
  );
  pelvisMesh.scale.set(1.05, 1.0, 0.72);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.045), accentMat);
  beltBuckle.position.set(0, 0.06, 0.115 * mScale);
  hips.add(beltBuckle);

  // Sculpted Heroic V-Taper Torso via LatheGeometry
  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  hips.add(torso);

  const shoulderW = p.gender === 'female' ? 0.19 : 0.255;
  const waistW = p.gender === 'female' ? 0.105 : 0.135;
  const chestPoints = [
    new THREE.Vector2(waistW * mScale, 0.0),
    new THREE.Vector2((waistW + 0.032) * mScale, 0.14),
    new THREE.Vector2((shoulderW * 0.96) * mScale, 0.31),
    new THREE.Vector2(shoulderW * mScale, 0.4),
    new THREE.Vector2((shoulderW * 0.68) * mScale, 0.47),
    new THREE.Vector2(0.062, 0.5),
  ];
  const torsoGeom = new THREE.LatheGeometry(chestPoints, seg);
  torsoGeom.scale(1.08, 1.0, 0.68);
  const torsoMesh = new THREE.Mesh(torsoGeom, torsoMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // Pectoral / Vest Collar sculpt plates
  for (const s of [-1, 1]) {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.092 * mScale, 10, 8), isBeast ? furMat : torsoMat);
    pec.scale.set(1.15, 0.85, 0.62);
    pec.position.set(s * 0.082 * mScale, 0.34, 0.095 * mScale);
    torso.add(pec);
  }

  // Optional Outfit / Beast Shell adornments on torso
  if (!isBeast && p.outfitStyle === 'longCoat') {
    const coatSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155 * mScale, 0.255 * mScale, 0.5, seg, 1, true, Math.PI * 0.45, Math.PI * 1.1),
      torsoMat
    );
    coatSkirt.position.set(0, -0.16, -0.02);
    torso.add(coatSkirt);
  } else if (isBeast && p.beastArchetype === 'beetle') {
    const carapace = new THREE.Mesh(new THREE.SphereGeometry(0.25 * mScale, seg, 10), secMat);
    carapace.scale.set(0.92, 1.12, 0.56);
    carapace.position.set(0, 0.24, -0.11);
    torso.add(carapace);
  }

  // Neck & Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.49, 0);
  torso.add(neck);

  const neckMesh = new THREE.Mesh(
    makeSculptedLimbGeom([[0.068, 0], [0.056, 0.05], [0.054, 0.095]], 10),
    skinMat
  );
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.175, 0.01);
  neck.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.135, seg, seg), headMat);
  // Rotate so center of canvas texture faces +Z!
  cranium.rotation.y = -Math.PI / 2;
  cranium.castShadow = true;
  head.add(cranium);

  if (!isBeast) {
    buildHumanHeadFeatures(head, p, skinMat, hairMat, accentMat, flatShading);
  }

  // Sculpted Muscular Arms + Articulated Gauntlets
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (shoulderW * mScale + 0.052), 0.39, 0);
    torso.add(shoulder);

    const deltoid = new THREE.Mesh(
      new THREE.SphereGeometry(0.082 * Math.min(1.28, mScale), 10, 8),
      isBeast ? furMat : torsoMat
    );
    deltoid.scale.set(1.0, 1.1, 0.95);
    shoulder.add(deltoid);

    const bS = Math.min(1.28, mScale);
    const upperArm = new THREE.Mesh(
      makeSculptedLimbGeom(
        [
          [0.066 * bS, 0.0],
          [0.072 * bS, -0.09],
          [0.068 * bS, -0.17],
          [0.048 * bS, -0.27],
        ],
        seg
      ),
      isBeast ? furMat : p.outfitStyle === 'longCoat' || p.outfitStyle === 'gi' ? torsoMat : skinMat
    );
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbowCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.048 * bS, 9, 8),
      isBeast ? furMat : p.outfitStyle === 'longCoat' || p.outfitStyle === 'gi' ? torsoMat : skinMat
    );
    elbowCap.position.y = -0.27;
    shoulder.add(elbowCap);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      makeSculptedLimbGeom(
        [
          [0.049 * bS, 0.0],
          [0.057 * bS, -0.08],
          [0.048 * bS, -0.17],
          [0.036 * bS, -0.24],
        ],
        seg
      ),
      isBeast ? furMat : skinMat
    );
    forearm.castShadow = true;
    elbow.add(forearm);

    const bracer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046 * bS, 0.042 * bS, 0.07, seg),
      gloveMat
    );
    bracer.position.y = -0.2;
    elbow.add(bracer);

    // Sculpted gauntlet / fist (palm + finger curl + thumb)
    const fistGroup = new THREE.Group();
    fistGroup.position.y = -0.27;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.078, 0.082), gloveMat);
    const knuckles = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.076, 8), gloveMat);
    knuckles.rotation.z = Math.PI / 2;
    knuckles.position.set(0, -0.036, 0.012);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.048, 0.035), gloveMat);
    thumb.position.set(-side * 0.036, -0.01, 0.038);
    fistGroup.add(palm, knuckles, thumb);
    elbow.add(fistGroup);

    return { shoulder, elbow };
  };

  const armL = makeArm(1);
  const armR = makeArm(-1);

  // Sculpted Muscular Legs + Kneecaps + Combat Boots / Paws
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11 * Math.min(1.22, mScale), -0.05, 0);
    hips.add(hip);

    const lS = Math.min(1.26, mScale);
    const thigh = new THREE.Mesh(
      makeSculptedLimbGeom(
        [
          [0.092 * lS, 0.0],
          [0.104 * lS, -0.14],
          [0.088 * lS, -0.28],
          [0.062 * lS, -0.42],
        ],
        seg
      ),
      pantsMat
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.064 * lS, 10, 8), pantsMat);
    kneeCap.position.y = -0.42;
    hip.add(kneeCap);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(
      makeSculptedLimbGeom(
        [
          [0.062 * lS, 0.0],
          [0.072 * lS, -0.13],
          [0.056 * lS, -0.27],
          [0.044 * lS, -0.39],
        ],
        seg
      ),
      isBeast ? furMat : bootMat
    );
    shin.castShadow = true;
    knee.add(shin);

    const bootCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062 * lS, 0.056 * lS, 0.08, seg),
      isBeast ? secMat : accentMat
    );
    bootCuff.position.y = -0.33;
    knee.add(bootCuff);

    const footGroup = new THREE.Group();
    footGroup.position.set(0, -0.4, 0.03);
    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.076, 0.14), bootMat);
    const toeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.09, 10), bootMat);
    toeCap.rotation.x = Math.PI / 2;
    toeCap.position.set(0, -0.006, 0.09);
    footGroup.add(heel, toeCap);
    knee.add(footGroup);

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

export function extractRigJointsFromObject3D(root: THREE.Object3D): RigJoints | null {
  const byExact = new Map<string, THREE.Object3D>();
  const byLower = new Map<string, THREE.Object3D>();
  root.traverse((obj) => {
    if (!obj.name) return;
    const raw = obj.name.trim();
    const cleaned = raw.replace(/\.\d{3}$/, '');
    if (!byExact.has(raw)) byExact.set(raw, obj);
    if (!byExact.has(cleaned)) byExact.set(cleaned, obj);
    const low = cleaned.toLowerCase();
    if (!byLower.has(low)) byLower.set(low, obj);
  });

  const findJoint = (...candidates: string[]): THREE.Object3D | undefined => {
    for (const c of candidates) {
      const exact = byExact.get(c);
      if (exact) return exact;
      const lower = byLower.get(c.toLowerCase());
      if (lower) return lower;
    }
    return undefined;
  };

  const hips = findJoint(
    'BR_Hips',
    'pelvis',
    'mixamorigHips',
    'Bip01_Pelvis',
    'J_Bip_C_Hips',
    'DEF-spine',
    'Hips',
    'Pelvis'
  );
  const torso = findJoint(
    'BR_Torso',
    'spine_02',
    'spine_03',
    'spine_01',
    'mixamorigSpine1',
    'mixamorigSpine',
    'Bip01_Spine1',
    'Bip01_Spine',
    'J_Bip_C_Chest',
    'J_Bip_C_Spine',
    'DEF-spine.002',
    'Spine1',
    'Spine'
  );
  const head = findJoint(
    'BR_Head',
    'head',
    'mixamorigHead',
    'Bip01_Head',
    'J_Bip_C_Head',
    'DEF-spine.006',
    'Head'
  );
  const shoulderL = findJoint(
    'BR_ShoulderL',
    'upperarm_l',
    'mixamorigLeftArm',
    'Bip01_L_UpperArm',
    'J_Bip_L_UpperArm',
    'DEF-upper_arm.L',
    'LeftArm',
    'UpperArm_L'
  );
  const shoulderR = findJoint(
    'BR_ShoulderR',
    'upperarm_r',
    'mixamorigRightArm',
    'Bip01_R_UpperArm',
    'J_Bip_R_UpperArm',
    'DEF-upper_arm.R',
    'RightArm',
    'UpperArm_R'
  );
  const hipL = findJoint(
    'BR_HipL',
    'thigh_l',
    'mixamorigLeftUpLeg',
    'Bip01_L_Thigh',
    'J_Bip_L_UpperLeg',
    'DEF-thigh.L',
    'LeftUpLeg',
    'Thigh_L'
  );
  const hipR = findJoint(
    'BR_HipR',
    'thigh_r',
    'mixamorigRightUpLeg',
    'Bip01_R_Thigh',
    'J_Bip_R_UpperLeg',
    'DEF-thigh.R',
    'RightUpLeg',
    'Thigh_R'
  );

  if (!hips || !torso || !head || !shoulderL || !shoulderR || !hipL || !hipR) {
    return null;
  }

  const noop = new THREE.Group();
  const neck =
    findJoint('BR_Neck', 'neck_01', 'mixamorigNeck', 'Bip01_Neck', 'J_Bip_C_Neck', 'DEF-spine.004', 'Neck') ||
    noop;
  const elbowL =
    findJoint(
      'BR_ElbowL',
      'lowerarm_l',
      'mixamorigLeftForeArm',
      'Bip01_L_Forearm',
      'J_Bip_L_LowerArm',
      'DEF-forearm.L',
      'LeftForeArm',
      'Forearm_L'
    ) || noop;
  const elbowR =
    findJoint(
      'BR_ElbowR',
      'lowerarm_r',
      'mixamorigRightForeArm',
      'Bip01_R_Forearm',
      'J_Bip_R_LowerArm',
      'DEF-forearm.R',
      'RightForeArm',
      'Forearm_R'
    ) || noop;
  const kneeL =
    findJoint(
      'BR_KneeL',
      'calf_l',
      'mixamorigLeftLeg',
      'Bip01_L_Calf',
      'J_Bip_L_LowerLeg',
      'DEF-shin.L',
      'LeftLeg',
      'Shin_L'
    ) || noop;
  const kneeR =
    findJoint(
      'BR_KneeR',
      'calf_r',
      'mixamorigRightLeg',
      'Bip01_R_Calf',
      'J_Bip_R_LowerLeg',
      'DEF-shin.R',
      'RightLeg',
      'Shin_R'
    ) || noop;
  const tailRoot = findJoint('BR_TailRoot', 'TailRoot', 'Tail', 'tail_01');
  const wingL = findJoint('BR_WingL', 'WingL', 'wing_l');
  const wingR = findJoint('BR_WingR', 'WingR', 'wing_r');

  return {
    hips,
    torso,
    neck,
    head,
    shoulderL,
    elbowL,
    shoulderR,
    elbowR,
    hipL,
    kneeL,
    hipR,
    kneeR,
    tailRoot,
    wingL,
    wingR,
    hipsBasePos: {
      x: hips.position.x,
      y: hips.position.y,
      z: hips.position.z,
    },
  };
}

function makeBeastKiRingTexture(auraColor: string): THREE.CanvasTexture {
  const key = `beast_ki_ring:${auraColor}`;
  return getOrMakeCanvasTexture(key, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    const cx = 128;
    const cy = 128;

    // 16 jagged outward anime Ki flame teeth
    ctx.beginPath();
    for (let i = 0; i < 32; i += 1) {
      const ang = (i / 32) * Math.PI * 2;
      const rad = i % 2 === 0 ? 122 : 84;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy, 52, cx, cy, 124);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.55, `${auraColor}`);
    grad.addColorStop(0.92, '#ffffff');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp inner anime shockwave ring
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 66, 0, Math.PI * 2);
    ctx.stroke();
  });
}

export function createFighterSlot3D(
  fighterId: string,
  isBeast: boolean,
  flatShading = false,
  overrideCalibration?: Partial<ModelCalibration>,
  animeCel = !flatShading
): Fighter3DSlot {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId;
  const p = getFighterVisualProfile(cleanId) as VisualProfileShape;
  const form: ModelForm = isBeast ? 'beast' : 'human';
  const custom = getCustomModelEntry(cleanId, form);
  const dccRoot = custom ? null : requestBuiltInDccModel(cleanId, form);

  const root = new THREE.Group();
  let visualGroup: THREE.Group;
  let joints: RigJoints | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  const hitFlashMeshes: EmissiveFlashMaterial[] = [];
  let isCustom = false;
  const animeLook = getHumanoitAnimeLook();
  const headPropTag = animeCel && !flatShading ? `:hp${animeLook.headProportion.toFixed(2)}` : '';
  const shadeTag = `${flatShading ? 'ps1' : animeCel ? 'anime' : 'hd'}${headPropTag}`;
  let sourceVersion = `${cleanId}:${form}:${shadeTag}:proc`;

  if (custom) {
    isCustom = true;
    const cal: ModelCalibration = { ...custom.record.calibration, ...overrideCalibration };
    const targetHeight = 1.72 * p.heightScale * (isBeast ? 1.1 : 1.0);
    visualGroup = prepareNormalizedModelRoot(custom.parsed, cal, targetHeight);
    sourceVersion = `${cleanId}:${form}:${shadeTag}:${custom.record.updatedAt}:${JSON.stringify(cal)}`;
    visualGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const cloned = mats.map((mt) => {
          const clonedMat = mt.clone();
          if ((clonedMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            hitFlashMeshes.push(clonedMat as THREE.MeshStandardMaterial);
          }
          return clonedMat;
        });
        m.material = Array.isArray(m.material) ? cloned : cloned[0];
      }
    });
    if (custom.parsed.animations.length > 0) {
      mixer = new THREE.AnimationMixer(visualGroup);
      mixer.clipAction(custom.parsed.animations[0]).play();
    } else {
      joints = extractRigJointsFromObject3D(visualGroup);
    }
  } else if (dccRoot) {
    const hScale = p.heightScale * (isBeast ? 1.09 : 1.0);
    const mScale = p.muscleScale * (isBeast ? 1.14 : 1.0);
    const builtInStyle = dccRoot.userData.builtInStyle === 'realistic' ? 'realistic' : 'stylized';
    const accCount = Number(dccRoot.userData.accessories || 0);
    const widen = builtInStyle === 'realistic' ? 1.0 : Math.sqrt(mScale);
    visualGroup = new THREE.Group();
    visualGroup.scale.set(hScale * widen, hScale, hScale * widen);
    visualGroup.add(dccRoot);
    sourceVersion = `${cleanId}:${form}:${shadeTag}:blender-glb:${builtInStyle}:acc${accCount}`;

    dccRoot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) {
        m.castShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const cloned = mats.map((mt) => {
          const clonedMat = mt.clone();
          if ((clonedMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = clonedMat as THREE.MeshStandardMaterial;
            if (flatShading) {
              std.flatShading = true;
              std.needsUpdate = true;
            }
            hitFlashMeshes.push(std);
          }
          return clonedMat;
        });
        m.material = Array.isArray(m.material) ? cloned : cloned[0];
      }
    });
    joints = extractRigJointsFromObject3D(dccRoot);
  } else {
    const built = buildProceduralFighterRig(cleanId, isBeast, flatShading);
    visualGroup = built.visualGroup;
    joints = built.joints;
    hitFlashMeshes.push(...built.hitFlashMeshes);
  }

  // Apply Classic Commercial Japanese Anime Cel-Shading + Inked Outlines + Humanoit Stylized Head Proportion
  if (animeCel && !flatShading) {
    const allowCel = !isCustom || !(custom?.record.calibration.unlitMode);
    if (allowCel) {
      hitFlashMeshes.length = 0;
      const celMats = applyAnimeCelShadingToCharacter(visualGroup, {
        isBeast,
        rimColor: isBeast ? p.eyeGlowColor || '#ff9e3d' : '#fff0cf',
        outlineScale: isCustom ? 0.85 : 1.0,
      });
      hitFlashMeshes.push(...celMats);
    }
    if (joints?.head && !isCustom) {
      const headBoost = isBeast
        ? 1.0 + (animeLook.headProportion - 1.0) * 0.45
        : animeLook.headProportion;
      joints.head.scale.setScalar(headBoost);
    }
  }

  root.add(visualGroup);

  // Dark inked elliptical floor shadow beneath fighter
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 22),
    new THREE.MeshBasicMaterial({ color: '#050203', transparent: true, opacity: 0.52, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  root.add(shadowMesh);

  // Classic Anime Beast Spirit Ki Aura (Jagged Ground Shockwave Ring + Rising Cel Flame Wisps)
  const auraColor = p.eyeGlowColor || p.furSecondary || '#f59e0b';
  const beastAuraGroup = new THREE.Group();
  const kiRingTex = makeBeastKiRingTexture(auraColor);
  const groundKiDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.48, 1.48),
    new THREE.MeshBasicMaterial({
      map: kiRingTex,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  groundKiDisc.rotation.x = -Math.PI / 2;
  groundKiDisc.position.y = 0.022;
  beastAuraGroup.add(groundKiDisc);

  // 6 subtle rising Ki flame blades around lower stance (never obscures fighter face!)
  for (let k = 0; k < 6; k += 1) {
    const ang = (k / 6) * Math.PI * 2;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.52, 4),
      new THREE.MeshBasicMaterial({
        color: k % 2 === 0 ? auraColor : '#fde68a',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flame.position.set(Math.cos(ang) * 0.44, 0.28 + (k % 2) * 0.08, Math.sin(ang) * 0.44);
    flame.rotation.z = -Math.cos(ang) * 0.14;
    flame.rotation.x = Math.sin(ang) * 0.14;
    beastAuraGroup.add(flame);
  }
  beastAuraGroup.visible = false;
  root.add(beastAuraGroup);

  // Anime Ki Guard Crest
  const guardShieldGroup = new THREE.Group();
  const guardArc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 1.38, 14, 1, true, -0.68, 1.36),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const guardRim = new THREE.Mesh(
    new THREE.RingGeometry(0.54, 0.62, 18),
    new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  guardRim.rotation.y = Math.PI / 2;
  guardShieldGroup.add(guardArc, guardRim);
  guardShieldGroup.position.y = 0.94;
  guardShieldGroup.visible = false;
  root.add(guardShieldGroup);

  // Dual-Layer Anime Cel Crescent Slash Wave (Vivid Beast Outer Trail + White-Hot Core Blade)
  const slashGroup = new THREE.Group();
  const outerSlash = new THREE.Mesh(
    new THREE.RingGeometry(0.44, 0.82, 24, 1, -0.92, 1.84),
    new THREE.MeshBasicMaterial({
      color: p.eyeGlowColor || '#ef4444',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const innerCoreSlash = new THREE.Mesh(
    new THREE.RingGeometry(0.66, 0.79, 24, 1, -0.82, 1.64),
    new THREE.MeshBasicMaterial({
      color: '#fffef5',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  innerCoreSlash.position.z = 0.01;
  slashGroup.add(outerSlash, innerCoreSlash);
  slashGroup.position.set(0.28, 1.05, 0.08);
  slashGroup.visible = false;
  root.add(slashGroup);

  return {
    root,
    visualGroup,
    fighterId: cleanId,
    isBeast,
    isCustom,
    sourceVersion,
    joints,
    mixer,
    beastAuraMesh: beastAuraGroup,
    guardShieldMesh: guardShieldGroup,
    slashArcMesh: slashGroup,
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
  moveClip?: string;
  moveHitLevel?: string;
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
  const comboProfile = getFighterComboProfile(slot.fighterId);
  const posture = comboProfile?.posture;

  slot.beastAuraMesh.visible = f.isBeast;
  if (f.isBeast) {
    slot.beastAuraMesh.rotation.y = timeSec * 2.1;
    const pulse = 1 + Math.sin(timeSec * 9) * 0.08;
    slot.beastAuraMesh.scale.set(pulse, 0.92 + Math.sin(timeSec * 12) * 0.14, pulse);
  }

  slot.guardShieldMesh.visible = f.state === 'guard' || f.state === 'blockstun';
  slot.guardShieldMesh.position.x = dir * 0.36;
  slot.guardShieldMesh.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;

  const isHitFlash = f.state === 'hitstun' && Math.floor(f.stateFrame / 2) % 2 === 0;
  for (const m of slot.hitFlashMeshes) {
    m.emissive.set(isHitFlash ? '#fb923c' : slot.isBeast ? '#2a0808' : '#000000');
    m.emissiveIntensity = isHitFlash ? 0.32 : slot.isBeast ? 0.12 : 0;
  }

  const inAttackWindow =
    (f.state === 'attack' || f.state === 'drive' || f.state === 'transform') &&
    f.stateFrame >= (f.moveStartup || 0) &&
    f.stateFrame <= (f.moveStartup || 0) + (f.moveActive || 8);
  slot.slashArcMesh.visible = inAttackWindow;
  if (inAttackWindow) {
    const move = f.moveClip || f.moveName || '';
    const isLow = f.moveHitLevel === 'LOW' || move.includes('LOW') || move.includes('SWEEP') || move.includes('QUAKE');
    const isHigh = f.moveHitLevel === 'HIGH' || move.includes('UPPER') || move.includes('ASCENSION') || move.includes('DRILL') || move.includes('FLIP');
    const isKick = move.includes('KICK') || move.includes('SCYTHE') || move.includes('HEEL') || move.includes('CRESCENT');
    slot.slashArcMesh.position.set(
      dir * 0.34,
      isLow ? 0.3 : isHigh ? 1.28 : isKick ? 0.98 : 1.12,
      0.1
    );
    const sweepPhase = ((f.stateFrame - (f.moveStartup || 0)) % 12) * 0.07;
    if (isLow) {
      slot.slashArcMesh.rotation.set(Math.PI / 2, 0, dir === 1 ? sweepPhase : Math.PI - sweepPhase);
    } else if (move.includes('UPPER') || move.includes('DRILL') || move.includes('ASCENSION') || move.includes('HEEL')) {
      slot.slashArcMesh.rotation.set(0.05, dir === 1 ? 0 : Math.PI, Math.PI * 0.42 + sweepPhase);
    } else {
      slot.slashArcMesh.rotation.set(0.16, dir === 1 ? 0 : Math.PI, -0.22 + sweepPhase);
    }
    const s = f.state === 'drive' ? 1.38 : 0.96;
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
      const m = f.moveClip || f.moveName || '';
      if (m === 'LOW_SWEEP' || m === 'TAIL_SWEEP' || m === 'SPIN_SCYTHE' || m === 'RISING_DRILL') {
        slot.visualGroup.rotation.y += dir * f.stateFrame * 0.36;
        if (m.includes('SWEEP')) slot.visualGroup.scale.set(1.05, 0.75, 1.05);
      } else {
        slot.visualGroup.position.x = dir * 0.24;
        slot.visualGroup.rotation.z = -dir * (f.state === 'drive' ? 0.32 : 0.16);
      }
    } else if (f.state === 'transform') {
      const pScale = 1 + Math.sin(f.stateFrame * 0.4) * 0.14;
      slot.visualGroup.scale.setScalar(pScale);
    } else {
      slot.visualGroup.position.y = Math.sin(timeSec * 3.8 * (posture?.bobHz ?? 1)) * 0.025;
    }
    return;
  }

  // Sculpted 15-joint Rigged Zoanthrope Kinematics (Blender GLB / Maya & 3dsMax FBX / Procedural)
  const j = slot.joints;
  const bx = j.hipsBasePos?.x ?? 0;
  const by = j.hipsBasePos?.y ?? 0.88;
  const bz = j.hipsBasePos?.z ?? 0;
  const yUnit = by > 0.01 ? by / 0.88 : 1;

  const resetJoints = () => {
    j.hips.position.set(bx, by, bz);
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

  const move = f.moveClip || f.moveName || '';
  const t = f.stateFrame;

  // Spec-driven 47-clip motion library (FK + foot planting + per-fighter posture signature)
  ensureMotionLibrary();
  if (getMotionStyle() === 'library') {
    const clipName = resolveMotionClip(f.state, f.moveName, f.moveClip, comboProfile?.idleClip);
    if (
      clipName &&
      applyMotionLibrary(
        j,
        clipName,
        t,
        timeSec,
        f.moveStartup,
        targetFaceYaw,
        { x: bx, y: by, z: bz },
        yUnit,
        posture,
        f.state
      )
    ) {
      return;
    }
  }

  // Distinct Classic / Offline Procedural Kinematics with Per-Fighter Martial-Art Posture
  if (f.state === 'idle') {
    const bob = Math.sin(timeSec * 4.5 * (posture?.bobHz ?? 1));
    const flex = posture?.kneeFlex ?? 0.08;
    j.hips.position.y = (0.86 - flex * 0.35 + bob * 0.028) * yUnit;
    j.torso.rotation.x = (posture?.torsoPitch ?? 0.14) + bob * 0.03;
    j.torso.rotation.y = posture?.torsoYaw ?? 0;
    j.shoulderL.rotation.set(-0.9 - (posture?.guardLift ?? 0) + bob * 0.07, 0.18, -0.22 - (posture?.armSpread ?? 0));
    j.shoulderR.rotation.set(-1.02 - (posture?.guardLift ?? 0) - bob * 0.07, -0.18, 0.22 + (posture?.armSpread ?? 0));
    j.kneeL.rotation.x = 0.32 + flex * 1.4;
    j.kneeR.rotation.x = 0.34 + flex * 1.4;
  } else if (f.state === 'walk') {
    const cyc = Math.sin(t * 0.34);
    j.hips.position.y = (0.84 + Math.abs(cyc) * 0.05) * yUnit;
    j.torso.rotation.x = 0.22 + (posture?.torsoPitch ?? 0) * 0.4;
    j.hipL.rotation.x = cyc * 0.58;
    j.hipR.rotation.x = -cyc * 0.58;
    j.kneeL.rotation.x = cyc > 0 ? 0.65 : 0.25;
    j.kneeR.rotation.x = cyc < 0 ? 0.65 : 0.25;
    j.shoulderL.rotation.x = -0.6 - cyc * 0.45;
    j.shoulderR.rotation.x = -0.6 + cyc * 0.45;
  } else if (f.state === 'crouch') {
    j.hips.position.y = 0.56 * yUnit;
    j.torso.rotation.x = 0.38;
    j.hipL.rotation.x = -1.05;
    j.kneeL.rotation.x = 1.65;
    j.hipR.rotation.x = -0.95;
    j.kneeR.rotation.x = 1.6;
  } else if (f.state === 'jump') {
    j.hips.position.y = 0.94 * yUnit;
    j.torso.rotation.x = 0.2;
    j.hipL.rotation.x = -0.95;
    j.kneeL.rotation.x = 1.4;
    j.hipR.rotation.x = -0.65;
    j.kneeR.rotation.x = 1.25;
  } else if (f.state === 'guard' || f.state === 'blockstun') {
    j.hips.position.y = 0.82 * yUnit;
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
    j.hips.position.y = 0.16 * yUnit;
    j.hips.rotation.x = -Math.PI / 2;
    j.shoulderL.rotation.z = 0.8;
    j.shoulderR.rotation.z = -0.8;
  } else if (f.state === 'transform') {
    const burst = Math.min(1, t / 12);
    j.hips.position.y = 0.92 * yUnit;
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
    if (move === 'PUNCH_1' || move === 'KENPO_PALM') {
      j.torso.rotation.y = move === 'KENPO_PALM' ? -0.38 : 0.48;
      j.torso.rotation.x = 0.22;
      j.shoulderL.rotation.set(-1.56, 0, -0.04);
      j.elbowL.rotation.x = -0.08;
    } else if (move === 'PUNCH_2' || move === 'BOX_HOOK' || move === 'GRAPPLER_LARIAT') {
      j.torso.rotation.y = 0.5;
      j.torso.rotation.x = 0.25;
      j.shoulderR.rotation.set(-1.52, 0.35, 0.25);
      j.elbowR.rotation.x = move === 'BOX_HOOK' ? -1.05 : -0.15;
    } else if (move === 'PUNCH_3' || move === 'UPPER_FANG') {
      j.hips.position.y = 0.95 * yUnit;
      j.torso.rotation.x = -0.22;
      j.torso.rotation.y = 0.35;
      j.shoulderR.rotation.set(-2.35, 0, 0.12);
      j.elbowR.rotation.x = -0.45;
    } else if (move === 'BAJI_SHOULDER' || move === 'BOAR_STAMPEDE' || move === 'HORN_GORE') {
      j.torso.rotation.x = move === 'HORN_GORE' ? -0.26 : 0.48;
      j.torso.rotation.y = move === 'BAJI_SHOULDER' ? -0.52 : 0;
      j.shoulderL.rotation.set(-1.1, 0.55, -0.2);
      j.elbowL.rotation.x = -1.9;
    } else if (move === 'RISING_DRILL' || move === 'WING_ASCENSION') {
      j.hips.position.y = 1.02 * yUnit;
      if (move === 'RISING_DRILL') j.hips.rotation.y = targetFaceYaw + dir * t * 0.42;
      j.shoulderL.rotation.set(-2.2, 0.25, move === 'WING_ASCENSION' ? -0.78 : -0.15);
      j.shoulderR.rotation.set(-2.2, -0.25, move === 'WING_ASCENSION' ? 0.78 : 0.15);
      j.elbowL.rotation.x = -0.22;
      j.elbowR.rotation.x = -0.22;
    } else if (move === 'HEAVY_KICK' || move === 'AIR_KICK' || move === 'SAVATE_CRESCENT' || move === 'AXE_HEEL') {
      j.torso.rotation.x = move === 'AXE_HEEL' ? 0.18 : -0.25;
      j.torso.rotation.z = -0.24;
      j.hipL.rotation.set(move === 'AXE_HEEL' ? -1.85 : -1.68, 0, 0.32);
      j.kneeL.rotation.x = 0.08;
    } else if (move === 'ACROBAT_FLIP_KICK') {
      j.hips.position.y = 1.04 * yUnit;
      j.hips.rotation.x = -0.48;
      j.torso.rotation.x = -0.36;
      j.hipL.rotation.set(-1.92, 0, 0.18);
      j.kneeL.rotation.x = 0.08;
    } else if (move === 'LOW_SWEEP' || move === 'TAIL_SWEEP' || move === 'SPIN_SCYTHE') {
      j.hips.position.y = (move === 'SPIN_SCYTHE' ? 0.84 : 0.46) * yUnit;
      j.hips.rotation.y = targetFaceYaw + dir * t * 0.35;
      j.hipR.rotation.set(-1.45, 0, -0.48);
      j.kneeR.rotation.x = 0.06;
    } else if (move === 'GROUND_QUAKE') {
      j.hips.position.y = 0.52 * yUnit;
      j.torso.rotation.x = 0.6;
      j.shoulderL.rotation.set(-1.35, 0, -0.15);
      j.shoulderR.rotation.set(-1.35, 0, 0.15);
      j.elbowL.rotation.x = -0.18;
      j.elbowR.rotation.x = -0.18;
    } else if (move === 'TONGUE_SNATCH' || move === 'SHINOBI_SLASH') {
      j.torso.rotation.x = 0.4;
      j.torso.rotation.y = 0.35;
      j.shoulderR.rotation.set(-1.6, 0.25, 0.08);
      j.elbowR.rotation.x = -0.08;
      j.shoulderL.rotation.set(0.42, 0.15, -0.4);
    } else {
      // TIGER_REND / DRAGON_TWIN_PALM / CAT_FLURRY / DIVE_CLAW / BEAST_CLAW / HEAVY_STRIKE / THROW
      j.torso.rotation.x = 0.38;
      j.shoulderL.rotation.set(-1.52, 0.15, -0.15);
      j.elbowL.rotation.x = -0.16;
      j.shoulderR.rotation.set(-1.52, -0.15, 0.15);
      j.elbowR.rotation.x = -0.16;
    }
  }
}
