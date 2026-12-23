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
  jaw?: THREE.Object3D;
  earL?: THREE.Object3D;
  earR?: THREE.Object3D;
  tailRoot?: THREE.Object3D;
  tailSegs?: THREE.Object3D[];
  wingL?: THREE.Object3D;
  wingR?: THREE.Object3D;
  wingOuterL?: THREE.Object3D;
  wingOuterR?: THREE.Object3D;
  hipsBasePos?: { x: number; y: number; z: number };
}

export interface BeastLivingVfx {
  breathPuffs: THREE.Mesh[];
  eyeFlares: THREE.Mesh[];
  clawTalonsL: THREE.Group;
  clawTalonsR: THREE.Group;
}

export interface Fighter3DSlot {
  root: THREE.Group;
  visualGroup: THREE.Group;
  baseVisualScale?: THREE.Vector3;
  eyeGlowColor?: string;
  beastVfx?: BeastLivingVfx | null;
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

function getOrMakeCanvasTexture(
  key: string,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  size = 256
): THREE.CanvasTexture {
  const existing = textureCache.get(key);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

function makeSurfaceTexture(p: VisualProfileShape, isBeast: boolean): THREE.CanvasTexture {
  const size = isBeast ? 512 : 256;
  const key = `surf${size}_v2:${p.id}:${isBeast ? 'b' : 'h'}`;
  return getOrMakeCanvasTexture(
    key,
    (ctx) => {
      if (isBeast) {
        // Scale 256 coordinate space cleanly up to 512x512 crisp high-DPI fur & muscle detail
        ctx.save();
        ctx.scale(2, 2);
      }
      const base = isBeast ? p.furPrimary : p.topColor;
      const sec = isBeast ? p.furSecondary : p.innerColor;
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);

      // Cylindrical muscle & volume lighting gradient
      const shadeGrad = ctx.createLinearGradient(0, 0, 256, 256);
      shadeGrad.addColorStop(0, 'rgba(255,255,255,0.16)');
      shadeGrad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
      shadeGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = shadeGrad;
      ctx.fillRect(0, 0, 256, 256);

      if (isBeast) {
        // Soft natural counter-shaded underbelly / sternum pelt gradient
        const bellyGrad = ctx.createRadialGradient(128, 128, 10, 128, 132, 74);
        bellyGrad.addColorStop(0, `${sec}cc`);
        bellyGrad.addColorStop(0.58, `${sec}55`);
        bellyGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = bellyGrad;
        ctx.beginPath();
        ctx.ellipse(128, 128, 52, 92, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dense multi-layered directional guard-hair & undercoat fur strokes (420 strands!)
        if (p.pattern !== 'scales' && p.pattern !== 'carapace' && p.pattern !== 'metallic') {
          for (let i = 0; i < 420; i += 1) {
            const fx = ((i * 67 + (i % 7) * 19) % 248) + 4;
            const fy = ((i * 43 + Math.floor(i / 9) * 11) % 242) + 4;
            const flowX = ((fx - 128) / 128) * 5.5 + Math.sin(fy * 0.08 + i) * 1.6;
            const len = 7 + (i % 5) * 2.4;
            ctx.strokeStyle =
              i % 3 === 0
                ? 'rgba(255,255,255,0.16)'
                : i % 3 === 1
                ? 'rgba(12,7,6,0.24)'
                : `${sec}44`;
            ctx.lineWidth = i % 4 === 0 ? 1.35 : 0.85;
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            ctx.quadraticCurveTo(fx + flowX * 0.5, fy + len * 0.5, fx + flowX, fy + len);
            ctx.stroke();
          }
        }

        // Species pelt markings (tapered tiger stripes, jaguar rosettes, reptilian scales, chitin plates)
        if (p.pattern === 'tigerStripes') {
          ctx.fillStyle = '#141113';
          for (let y = 12; y < 248; y += 22) {
            const jag = (y % 44 === 12 ? 1 : -1) * 5;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.quadraticCurveTo(54, y + 4 + jag, 102, y + 11);
            ctx.quadraticCurveTo(50, y + 16 + jag, 0, y + 17);
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(256, y + 5);
            ctx.quadraticCurveTo(202, y + 9 - jag, 154, y + 15);
            ctx.quadraticCurveTo(206, y + 20 - jag, 256, y + 21);
            ctx.fill();
          }
        } else if (p.pattern === 'leopardRosettes') {
          for (let row = 0; row < 6; row += 1) {
            for (let col = 0; col < 6; col += 1) {
              const cx = 18 + col * 43 + (row % 2) * 19;
              const cy = 20 + row * 41;
              ctx.fillStyle = '#5c2d0c88';
              ctx.beginPath();
              ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#181311';
              ctx.lineWidth = 3.4;
              for (let a = 0; a < 3; a += 1) {
                const startA = a * 2.09 + (row + col) * 0.4;
                ctx.beginPath();
                ctx.arc(cx, cy, 9.5, startA, startA + 1.35);
                ctx.stroke();
              }
            }
          }
        } else if (p.pattern === 'calico') {
          ctx.fillStyle = sec;
          ctx.beginPath();
          ctx.arc(68, 78, 50, 0, Math.PI * 2);
          ctx.arc(194, 182, 46, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1f2430';
          ctx.beginPath();
          ctx.arc(186, 66, 34, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.pattern === 'scales' || p.pattern === 'carapace') {
          for (let y = 10; y < 256; y += 18) {
            for (let x = 10; x < 256; x += 22) {
              const sx = x + ((Math.floor(y / 18) % 2) * 11);
              ctx.strokeStyle = 'rgba(10, 6, 8, 0.48)';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.arc(sx, y, 10.5, 0.08 * Math.PI, 0.92 * Math.PI);
              ctx.stroke();
              ctx.strokeStyle = `${sec}88`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(sx, y - 1, 9.2, 0.2 * Math.PI, 0.8 * Math.PI);
              ctx.stroke();
            }
          }
        } else if (p.pattern === 'biolum') {
          ctx.strokeStyle = p.eyeGlowColor;
          ctx.lineWidth = 3.6;
          for (let i = 0; i < 7; i += 1) {
            ctx.beginPath();
            ctx.moveTo(22 + i * 34, 0);
            ctx.lineTo(44 + i * 34, 128);
            ctx.lineTo(18 + i * 34, 256);
            ctx.stroke();
          }
        }

        // Anatomical Zoanthrope Pectoral, Linea Alba & 6-Pack Muscle Definition
        ctx.strokeStyle = 'rgba(10, 6, 6, 0.42)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(101, 72, 25, 0.14, Math.PI - 0.14);
        ctx.arc(155, 72, 25, 0.14, Math.PI - 0.14);
        ctx.moveTo(128, 68);
        ctx.lineTo(128, 194);
        ctx.stroke();

        ctx.lineWidth = 2.2;
        for (const ay of [112, 140, 168]) {
          ctx.beginPath();
          ctx.arc(112, ay, 14, 0.2, Math.PI - 0.2);
          ctx.arc(144, ay, 14, 0.2, Math.PI - 0.2);
          ctx.stroke();
        }
        ctx.restore();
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

        ctx.fillStyle = p.accentColor;
        ctx.fillRect(86, 0, 8, 186);
        ctx.fillRect(162, 0, 8, 186);

        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(98, 66);
        ctx.lineTo(126, 74);
        ctx.lineTo(158, 66);
        ctx.stroke();

        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 198, 256, 30);
        ctx.fillStyle = p.accentColor;
        ctx.fillRect(0, 200, 256, 6);
        ctx.fillRect(108, 196, 40, 32);
        ctx.fillStyle = '#ffffff44';
        ctx.fillRect(114, 202, 28, 6);
      }
    },
    size
  );
}

function makeFaceTexture(p: VisualProfileShape, isBeast: boolean): THREE.CanvasTexture {
  const size = isBeast ? 512 : 256;
  const key = `face${size}_v2:${p.id}:${isBeast ? 'b' : 'h'}`;
  return getOrMakeCanvasTexture(
    key,
    (ctx) => {
      if (isBeast) {
        ctx.save();
        ctx.scale(2, 2);
      }
      ctx.fillStyle = isBeast ? p.furPrimary : p.skinColor;
      ctx.fillRect(0, 0, 256, 256);

      const fGrad = ctx.createRadialGradient(128, 118, 22, 128, 134, 122);
      fGrad.addColorStop(0, 'rgba(255,255,255,0.14)');
      fGrad.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = fGrad;
      ctx.fillRect(0, 0, 256, 256);

      if (isBeast) {
        // Radial facial fur strokes radiating from snout bridge
        for (let i = 0; i < 160; i += 1) {
          const ang = (i / 160) * Math.PI * 2;
          const r0 = 26 + (i % 5) * 16;
          const x0 = 128 + Math.cos(ang) * r0;
          const y0 = 126 + Math.sin(ang) * r0;
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.13)' : 'rgba(10,6,6,0.22)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 + Math.cos(ang) * 11, y0 + Math.sin(ang) * 11);
          ctx.stroke();
        }

        // Snarling nasal bridge wrinkles
        ctx.strokeStyle = 'rgba(12, 6, 6, 0.45)';
        ctx.lineWidth = 2.4;
        for (let w = 0; w < 3; w += 1) {
          ctx.beginPath();
          ctx.arc(128, 118 + w * 9, 16 - w * 2, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        }

        // Deep predator eye sockets + glowing tapetum iris + vertical slit pupil + twin catchlights
        for (const side of [-1, 1]) {
          const ex = 128 + side * 38;
          const ey = 106;
          ctx.fillStyle = '#070506';
          ctx.beginPath();
          ctx.ellipse(ex, ey, 22, 12, side * 0.24, 0, Math.PI * 2);
          ctx.fill();

          const irisGrad = ctx.createRadialGradient(ex, ey, 1.5, ex, ey, 13);
          irisGrad.addColorStop(0, '#fffef0');
          irisGrad.addColorStop(0.38, p.eyeGlowColor);
          irisGrad.addColorStop(1, '#7f1d1d');
          ctx.fillStyle = irisGrad;
          ctx.beginPath();
          ctx.ellipse(ex - side * 1.5, ey, 13, 7.5, side * 0.2, 0, Math.PI * 2);
          ctx.fill();

          // Fierce vertical predator slit pupil
          ctx.fillStyle = '#050203';
          ctx.beginPath();
          ctx.ellipse(ex - side * 1.5, ey, 2.2, 6.6, 0, 0, Math.PI * 2);
          ctx.fill();

          // Specular cornea catchlight
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex - side * 4.5, ey - 2.5, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Swept fierce predator brow crests
        ctx.fillStyle = p.furSecondary;
        ctx.beginPath();
        ctx.moveTo(64, 88);
        ctx.lineTo(112, 97);
        ctx.lineTo(110, 89);
        ctx.closePath();
        ctx.moveTo(192, 88);
        ctx.lineTo(144, 97);
        ctx.lineTo(146, 89);
        ctx.closePath();
        ctx.fill();

        // Crimson gumline & bared fangs texture backup
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(84, 165, 88, 18);
        ctx.fillStyle = '#fefce8';
        for (let i = 0; i < 5; i += 1) {
          const tx = 88 + i * 18;
          const fangLen = i === 0 || i === 4 ? 25 : 15;
          ctx.beginPath();
          ctx.moveTo(tx, 166);
          ctx.lineTo(tx + 6, 166 + fangLen);
          ctx.lineTo(tx + 12, 166);
          ctx.fill();
        }
        ctx.restore();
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
    },
    size
  );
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

function makeBeastFurBumpTexture(p: VisualProfileShape): THREE.CanvasTexture {
  const isReptile =
    p.pattern === 'scales' || p.beastArchetype === 'dragon' || p.beastArchetype === 'chameleon';
  const isChitin = p.pattern === 'chitin' || p.beastArchetype === 'beetle';
  const key = `beast_fur_bump_v1:${isReptile ? 'scale' : isChitin ? 'chitin' : 'fur'}`;
  const tex = getOrMakeCanvasTexture(
    key,
    (ctx, S) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, S, S);
      if (isReptile) {
        for (let row = 0; row < 20; row += 1) {
          const py = row * (S / 18);
          for (let col = 0; col < 18; col += 1) {
            const px = col * (S / 16) + (row % 2 === 0 ? S / 32 : 0);
            const g = ctx.createRadialGradient(px, py - 2, 1, px, py, 9);
            g.addColorStop(0, '#e5e5e5');
            g.addColorStop(0.75, '#787878');
            g.addColorStop(1, '#262626');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(px, py, 8.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (isChitin) {
        ctx.strokeStyle = '#242424';
        ctx.lineWidth = 4;
        for (let y = 24; y < S; y += 36) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.quadraticCurveTo(S * 0.5, y + 12, S, y);
          ctx.stroke();
          ctx.strokeStyle = '#d8d8d8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, y + 3);
          ctx.quadraticCurveTo(S * 0.5, y + 15, S, y + 3);
          ctx.stroke();
          ctx.strokeStyle = '#242424';
          ctx.lineWidth = 4;
        }
      } else {
        // Directional layered guard-hair & undercoat heightfield strands
        for (let i = 0; i < 620; i += 1) {
          const fx = ((i * 53) % (S - 8)) + 4;
          const fy = ((i * 89) % (S - 18)) + 6;
          const sway = (((i * 19) % 11) - 5) * 1.3;
          const len = 11 + (i % 4) * 4;
          ctx.strokeStyle = i % 3 === 0 ? 'rgba(242,242,242,0.72)' : i % 3 === 1 ? 'rgba(38,38,38,0.68)' : 'rgba(196,196,196,0.58)';
          ctx.lineWidth = i % 4 === 0 ? 2.1 : 1.35;
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.quadraticCurveTo(fx + sway * 0.6, fy + len * 0.5, fx + sway, fy + len);
          ctx.stroke();
        }
      }
    },
    256
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildBeastHeadAndAnatomy(
  head: THREE.Object3D,
  joints: RigJoints,
  p: VisualProfileShape,
  furMat: THREE.Material,
  secMat: THREE.Material,
  glowMat: THREE.Material,
  metalMat: THREE.Material,
  fangMat: THREE.Material,
  mawMat: THREE.Material,
  flatShading: boolean,
  isRealisticDcc = false
): void {
  const seg = flatShading ? 7 : 12;
  const eyeX = isRealisticDcc ? 0.041 : 0.056;
  const eyeY = isRealisticDcc ? 0.042 : 0.036;
  const eyeZ = isRealisticDcc ? 0.106 : 0.119;
  const cheekX = isRealisticDcc ? 0.092 : 0.126;

  // Predator 3D glowing eye orbs + fierce supraorbital brow ridges + lateral cheek fur tufts
  for (const s of [-1, 1]) {
    const eyeOrb = new THREE.Mesh(new THREE.SphereGeometry(isRealisticDcc ? 0.02 : 0.024, 9, 7), glowMat);
    eyeOrb.name = `${p.id}_beast_eye_orb`;
    eyeOrb.scale.set(1.22, 0.72, 0.92);
    eyeOrb.position.set(s * eyeX, eyeY, eyeZ);
    head.add(eyeOrb);

    const brow = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.098, 5), secMat);
    brow.name = `${p.id}_fur_brow`;
    brow.position.set(s * (eyeX + 0.004), eyeY + 0.028, eyeZ + 0.002);
    brow.rotation.z = s * 1.25;
    brow.rotation.x = 0.35;
    head.add(brow);

    if (p.beastArchetype !== 'beetle' && p.beastArchetype !== 'chameleon' && p.beastArchetype !== 'avian') {
      for (let k = 0; k < 2; k += 1) {
        const cheekTuft = new THREE.Mesh(new THREE.ConeGeometry(0.03 - k * 0.006, 0.115, 5), k === 0 ? furMat : secMat);
        cheekTuft.name = `${p.id}_fur_cheek`;
        cheekTuft.position.set(s * (cheekX + k * 0.014), -0.008 - k * 0.026, 0.03 - k * 0.02);
        cheekTuft.rotation.z = -s * (1.15 + k * 0.22);
        cheekTuft.rotation.y = -s * 0.35;
        head.add(cheekTuft);
      }
    }
  }

  // Layered Shoulder Fur Ruff + Cascading Dorsal Spine Hackles along upper back
  const furRuff = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.056, 8, seg), secMat);
  furRuff.name = `${p.id}_fur_ruff`;
  furRuff.rotation.x = Math.PI / 2 - 0.18;
  furRuff.position.set(0, 0.45, -0.01);
  joints.torso.add(furRuff);

  for (let h = 0; h < 4; h += 1) {
    const dorsalSpike = new THREE.Mesh(
      new THREE.ConeGeometry(0.038 - h * 0.005, 0.15 - h * 0.018, 5),
      p.beastArchetype === 'dragon' || p.beastArchetype === 'chameleon' ? glowMat : h % 2 === 0 ? furMat : secMat
    );
    dorsalSpike.name = `${p.id}_fur_dorsal`;
    dorsalSpike.position.set(0, 0.43 - h * 0.095, -0.145 + h * 0.012);
    dorsalSpike.rotation.x = -0.88;
    joints.torso.add(dorsalSpike);
  }

  // Articulated Two-Part Snout / Saber-Fang Hinged Jaw / Beak / Trunk
  if (p.beastArchetype === 'avian') {
    const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.21, seg), secMat);
    upperBeak.name = `${p.id}_claw_beak`;
    upperBeak.rotation.x = Math.PI * 0.52;
    upperBeak.position.set(0, 0.005, 0.18);
    head.add(upperBeak);

    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, -0.032, 0.08);
    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.16, seg), secMat);
    lowerBeak.name = `${p.id}_claw_beak_low`;
    lowerBeak.rotation.x = Math.PI * 0.55;
    lowerBeak.position.set(0, -0.008, 0.085);
    jawPivot.add(lowerBeak);
    head.add(jawPivot);
    joints.jaw = jawPivot;

    for (let i = -1; i <= 1; i += 1) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 6), i === 0 ? glowMat : secMat);
      crest.position.set(i * 0.052, 0.18, -0.04);
      crest.rotation.x = -0.55;
      head.add(crest);
    }
  } else if (p.beastArchetype === 'elephant') {
    for (const s of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(s * 0.12, 0.04, -0.01);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.2, seg, 8), furMat);
      ear.name = `${p.id}_fur_ear`;
      ear.scale.set(0.22, 1.2, 0.9);
      ear.position.set(s * 0.08, -0.01, -0.01);
      ear.rotation.y = -s * 0.32;
      earPivot.add(ear);
      head.add(earPivot);
      if (s === 1) joints.earL = earPivot;
      else joints.earR = earPivot;
    }
    const trunkPivot = new THREE.Group();
    trunkPivot.position.set(0, 0.02, 0.12);
    const trunk1 = new THREE.Mesh(
      makeSculptedLimbGeom([[0.062, 0], [0.052, -0.12], [0.042, -0.24]], seg),
      furMat
    );
    trunk1.rotation.x = 0.72;
    const trunk2 = new THREE.Mesh(
      makeSculptedLimbGeom([[0.042, 0], [0.034, -0.12], [0.024, -0.22]], seg),
      furMat
    );
    trunk2.position.set(0, -0.15, 0.15);
    trunk2.rotation.x = 0.18;
    trunkPivot.add(trunk1, trunk2);
    head.add(trunkPivot);
    joints.jaw = trunkPivot;

    const rightTusk = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.28, 8), fangMat);
    rightTusk.name = `${p.id}_tusk`;
    rightTusk.position.set(-0.078, -0.055, 0.21);
    rightTusk.rotation.x = Math.PI * 0.4;
    const leftTuskBroken = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.12, 8), fangMat);
    leftTuskBroken.name = `${p.id}_tusk_broken`;
    leftTuskBroken.position.set(0.078, -0.05, 0.16);
    leftTuskBroken.rotation.x = Math.PI * 0.4;
    head.add(rightTusk, leftTuskBroken);
  } else {
    const snoutLen =
      p.beastArchetype === 'dragon' || p.beastArchetype === 'lupine' ? 0.21 : 0.155;
    // Sculpted tapered upper muzzle bridge + wet dark rhinarium nose + saber upper canines
    const upperMuzzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.064, snoutLen, 8),
      furMat
    );
    upperMuzzle.name = `${p.id}_fur_snout`;
    upperMuzzle.rotation.x = Math.PI / 2;
    upperMuzzle.scale.set(1.12, 1.0, 0.78);
    upperMuzzle.position.set(0, -0.004, 0.12 + snoutLen * 0.22);

    const noseLeather = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 7), mawMat);
    noseLeather.scale.set(1.18, 0.85, 0.9);
    noseLeather.position.set(0, 0.018, 0.12 + snoutLen * 0.68);
    head.add(upperMuzzle, noseLeather);

    // Upper curved saber canine fangs + incisors
    for (const s of [-1, 1]) {
      const upperFang = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.052, 6), fangMat);
      upperFang.name = `${p.id}_fang_upper`;
      upperFang.position.set(s * 0.036, -0.038, 0.115 + snoutLen * 0.45);
      upperFang.rotation.x = Math.PI * 0.96;
      upperFang.rotation.z = s * 0.08;
      head.add(upperFang);
    }

    // Articulated Hinged Lower Jaw with Crimson Inner Maw, Tongue & Lower Fangs
    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, -0.042, 0.065);

    const lowerJaw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.05, snoutLen * 0.88, 8),
      secMat
    );
    lowerJaw.name = `${p.id}_fur_jaw`;
    lowerJaw.rotation.x = Math.PI / 2;
    lowerJaw.scale.set(1.06, 1.0, 0.62);
    lowerJaw.position.set(0, -0.012, snoutLen * 0.42);

    const innerMaw = new THREE.Mesh(
      new THREE.BoxGeometry(0.066, 0.016, snoutLen * 0.72),
      mawMat
    );
    innerMaw.position.set(0, 0.004, snoutLen * 0.4);

    const chinTuft = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.075, 5), furMat);
    chinTuft.name = `${p.id}_fur_chin`;
    chinTuft.position.set(0, -0.034, snoutLen * 0.55);
    chinTuft.rotation.x = Math.PI * 0.82;

    jawPivot.add(lowerJaw, innerMaw, chinTuft);
    for (const s of [-1, 1]) {
      const lowerFang = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.036, 5), fangMat);
      lowerFang.name = `${p.id}_fang_lower`;
      lowerFang.position.set(s * 0.028, 0.014, snoutLen * 0.62);
      lowerFang.rotation.x = 0.14;
      jawPivot.add(lowerFang);
    }
    jawPivot.rotation.x = 0.14;
    head.add(jawPivot);
    joints.jaw = jawPivot;
  }

  // Articulated Ears / Horns / Royal Lion Mane / Beetle Y-Horn
  if (p.beastArchetype === 'lagomorph') {
    if (!isRealisticDcc) {
      for (const s of [-1, 1]) {
        const earPivot = new THREE.Group();
        earPivot.position.set(s * 0.068, 0.13, -0.01);
        const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.28, 4, 8), furMat);
        earOuter.name = `${p.id}_fur_ear`;
        earOuter.scale.set(0.88, 1.0, 0.52);
        earOuter.position.set(s * 0.012, 0.16, -0.01);
        const earInner = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.22, 4, 6), secMat);
        earInner.scale.set(0.85, 1.0, 0.35);
        earInner.position.set(s * 0.012, 0.16, 0.012);
        earPivot.add(earOuter, earInner);
        earPivot.rotation.z = -s * 0.12;
        earPivot.rotation.x = -0.14;
        head.add(earPivot);
        if (s === 1) joints.earL = earPivot;
        else joints.earR = earPivot;
      }
    }
  } else if (p.beastArchetype === 'beetle') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.044, 0.29, 8), metalMat);
    stem.name = `${p.id}_claw_horn`;
    stem.position.set(0, 0.16, 0.11);
    stem.rotation.x = 0.58;
    head.add(stem);
    for (const s of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.16, 7), glowMat);
      prong.position.set(s * 0.046, 0.29, 0.185);
      prong.rotation.z = -s * 0.48;
      prong.rotation.x = 0.42;
      head.add(prong);
    }
  } else if (p.id === 'gado') {
    // Royal Multi-Spike Sculpted Lion Mane Crown + Rounded Lion Ears
    const maneRing = new THREE.Mesh(new THREE.TorusGeometry(isRealisticDcc ? 0.165 : 0.185, 0.072, 9, 16), secMat);
    maneRing.name = `${p.id}_fur_mane`;
    maneRing.position.set(0, 0.02, -0.025);
    head.add(maneRing);
    for (let m = 0; m < 12; m += 1) {
      const ang = (m / 12) * Math.PI * 2;
      const rad = isRealisticDcc ? 0.18 : 0.2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.185, 5), m % 2 === 0 ? secMat : furMat);
      spike.name = `${p.id}_fur_mane_tuft`;
      spike.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad + 0.02, -0.038);
      spike.rotation.z = ang - Math.PI / 2;
      spike.rotation.x = -0.25;
      head.add(spike);
    }
    if (!isRealisticDcc) {
      for (const s of [-1, 1]) {
        const earPivot = new THREE.Group();
        earPivot.position.set(s * 0.12, 0.13, 0.01);
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), furMat);
        ear.scale.set(0.9, 1.0, 0.55);
        earPivot.add(ear);
        head.add(earPivot);
        if (s === 1) joints.earL = earPivot;
        else joints.earR = earPivot;
      }
    }
  } else if (p.beastArchetype === 'boar') {
    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.19, 8), fangMat);
      tusk.name = `${p.id}_tusk`;
      tusk.position.set(s * 0.068, -0.022, 0.178);
      tusk.rotation.z = -s * 0.36;
      tusk.rotation.x = 0.28;
      head.add(tusk);
    }
  } else if (p.beastArchetype === 'dragon' || p.beastArchetype === 'chimera' || p.beastArchetype === 'unborn') {
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.26, 7), fangMat);
      horn.name = `${p.id}_horn`;
      horn.position.set(s * 0.086, 0.175, -0.05);
      horn.rotation.x = -0.58;
      horn.rotation.z = -s * 0.28;
      const whisker = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.18, 5), glowMat);
      whisker.position.set(s * 0.062, -0.01, 0.205);
      whisker.rotation.z = -s * 0.85;
      whisker.rotation.x = 0.35;
      head.add(horn, whisker);
    }
  } else if (p.beastArchetype === 'chameleon') {
    const casque = new THREE.Mesh(new THREE.ConeGeometry(0.094, 0.26, 7), secMat);
    casque.name = `${p.id}_scale_casque`;
    casque.position.set(0, 0.17, -0.058);
    casque.rotation.x = -0.48;
    head.add(casque);
  }

  // Default Articulated Predator Ears (Wolf, Tiger, Leopard, Cat, Fox, Bat, Mole)
  if (
    !isRealisticDcc &&
    !joints.earL &&
    p.beastArchetype !== 'elephant' &&
    p.beastArchetype !== 'avian' &&
    p.beastArchetype !== 'beetle' &&
    p.beastArchetype !== 'chameleon'
  ) {
    const earH = p.beastArchetype === 'chiroptera' ? 0.24 : 0.175;
    for (const s of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(s * 0.088, 0.115, -0.01);
      const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.048, earH, 6), furMat);
      earOuter.name = `${p.id}_fur_ear`;
      earOuter.scale.set(0.92, 1.0, 0.58);
      earOuter.position.set(s * 0.01, earH * 0.46, 0);
      const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.028, earH * 0.72, 5), secMat);
      earInner.scale.set(0.85, 1.0, 0.32);
      earInner.position.set(s * 0.01, earH * 0.42, 0.014);
      earPivot.add(earOuter, earInner);
      earPivot.rotation.z = -s * 0.22;
      head.add(earPivot);
      if (s === 1) joints.earL = earPivot;
      else joints.earR = earPivot;
    }
  }

  // Forearm Fur Fringes & Curved 4-Talon Beast Claws / Mole Drills / Arm Scythes
  const bladeOffsetY = isRealisticDcc ? -0.43 : -0.37;
  for (const [idx, elbow] of [joints.elbowL, joints.elbowR].entries()) {
    const sideSign = idx === 0 ? 1 : -1;
    for (let fIdx = 0; fIdx < 2; fIdx += 1) {
      const fringe = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.11, 5), secMat);
      fringe.name = `${p.id}_fur_fringe`;
      fringe.position.set(sideSign * 0.032, -0.08 - fIdx * 0.075, -0.038);
      fringe.rotation.x = -2.35;
      elbow.add(fringe);
    }

    if (p.clawStyle === 'moleBlades' || p.clawStyle === 'armScythes') {
      const count = p.clawStyle === 'moleBlades' ? 3 : 1;
      const len = p.clawStyle === 'armScythes' ? 0.45 : 0.25;
      for (let i = 0; i < count; i += 1) {
        const blade = new THREE.Mesh(
          new THREE.ConeGeometry(0.026, len, 6),
          p.clawStyle === 'moleBlades' ? metalMat : glowMat
        );
        blade.name = `${p.id}_claw_blade`;
        blade.position.set((i - (count - 1) / 2) * 0.034, bladeOffsetY, 0.042);
        blade.rotation.x = Math.PI * 0.96;
        elbow.add(blade);
      }
    } else if (!isRealisticDcc) {
      for (let i = -1.5; i <= 1.5; i += 1) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.135, 5), fangMat);
        claw.name = `${p.id}_claw_talon`;
        claw.position.set(i * 0.021, -0.335, 0.036);
        claw.rotation.x = Math.PI * 0.91;
        elbow.add(claw);
      }
    }
  }

  // 2-Joint Biological Ribbed Wings (Jenny vampire bat, Cronos phoenix, Reiji crow, Uranus chimera)
  if (p.hasWings) {
    const isFiery = p.id === 'cronos' || p.id === 'uranus';
    const wingMembraneMat = isFiery ? glowMat : furMat;
    const wingY = isRealisticDcc ? 0.30 : 0.37;
    const createArticulatedWing = (dir: number) => {
      const innerPivot = new THREE.Group();
      innerPivot.position.set(dir * 0.105, wingY, -0.12);

      // Inner humerus bone spar + inner feather/membrane fan
      const innerBone = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.42, 7), secMat);
      innerBone.rotation.z = -dir * Math.PI * 0.38;
      innerBone.position.set(dir * 0.19, 0.08, -0.02);
      innerPivot.add(innerBone);

      for (let f = 0; f < 3; f += 1) {
        const innerFeather = new THREE.Mesh(
          new THREE.ConeGeometry(0.075, 0.42 - f * 0.05, 5),
          wingMembraneMat
        );
        innerFeather.name = `${p.id}_wing_inner`;
        innerFeather.scale.set(1.0, 1.0, 0.24);
        innerFeather.position.set(dir * (0.12 + f * 0.11), -0.08 + f * 0.04, -0.03);
        innerFeather.rotation.z = Math.PI + dir * 0.18;
        innerPivot.add(innerFeather);
      }

      // Outer Wing Wrist Joint + 4 Long Swept Primary Feathers / Bat Wing Fingers
      const outerPivot = new THREE.Group();
      outerPivot.position.set(dir * 0.38, 0.16, -0.04);
      const thumbClaw = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.09, 5), fangMat);
      thumbClaw.position.set(0, 0.06, 0.02);
      outerPivot.add(thumbClaw);

      for (let pIdx = 0; pIdx < 4; pIdx += 1) {
        const primLen = 0.56 - pIdx * 0.07;
        const primary = new THREE.Mesh(
          new THREE.ConeGeometry(0.068 - pIdx * 0.008, primLen, 5),
          pIdx === 0 ? secMat : wingMembraneMat
        );
        primary.name = `${p.id}_wing_primary`;
        primary.scale.set(1.0, 1.0, 0.22);
        primary.position.set(dir * (0.22 + pIdx * 0.04), 0.04 - pIdx * 0.09, -0.01);
        primary.rotation.z = -dir * (Math.PI * 0.44 + pIdx * 0.14);
        outerPivot.add(primary);
      }

      innerPivot.add(outerPivot);
      joints.torso.add(innerPivot);
      return { innerPivot, outerPivot };
    };

    const wL = createArticulatedWing(1);
    const wR = createArticulatedWing(-1);
    joints.wingL = wL.innerPivot;
    joints.wingR = wR.innerPivot;
    joints.wingOuterL = wL.outerPivot;
    joints.wingOuterR = wR.outerPivot;
  }

  // 3-Segment Articulated S-Curve Whip Tail (or 9 Individually Articulated Kitsune Tails for Mana!)
  if (p.tailCount > 0) {
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, isRealisticDcc ? -0.038 : -0.015, -0.118);
    const tailSegs: THREE.Object3D[] = [];

    if (p.tailCount === 9) {
      for (let i = -4; i <= 4; i += 1) {
        const tPivot = new THREE.Group();
        tPivot.position.set(i * 0.032, 0.02, 0);
        tPivot.rotation.y = i * 0.18;
        tPivot.rotation.x = 0.25 + Math.abs(i) * 0.05;
        const plume = new THREE.Mesh(
          makeSculptedLimbGeom([[0.026, 0], [0.058, -0.24], [0.044, -0.46], [0.01, -0.64]], 8),
          Math.abs(i) % 2 === 0 ? furMat : secMat
        );
        plume.name = `${p.id}_fur_tail`;
        plume.rotation.x = -Math.PI * 0.62;
        const tipGlow = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.15, 6), glowMat);
        tipGlow.position.set(0, 0.24, -0.58);
        tipGlow.rotation.x = -Math.PI * 0.62;
        tPivot.add(plume, tipGlow);
        tailRoot.add(tPivot);
        tailSegs.push(tPivot);
      }
    } else {
      const totalLen = p.beastArchetype === 'dragon' ? 0.96 : p.beastArchetype === 'lagomorph' ? 0.24 : 0.72;
      if (p.beastArchetype === 'lagomorph') {
        // Fluffy sculpted bunny cottontail puff
        const puffPivot = new THREE.Group();
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), furMat);
        puff.name = `${p.id}_fur_tail`;
        puff.position.set(0, 0.03, -0.07);
        puffPivot.add(puff);
        tailRoot.add(puffPivot);
        tailSegs.push(puffPivot);
      } else {
        const segLen = totalLen / 3;
        let parentNode: THREE.Object3D = tailRoot;
        for (let sIdx = 0; sIdx < 3; sIdx += 1) {
          const segPivot = new THREE.Group();
          if (sIdx > 0) {
            segPivot.position.set(0, 0, -segLen * 0.9);
          }
          const rad = 0.048 - sIdx * 0.01;
          const segCap = new THREE.Mesh(
            new THREE.CapsuleGeometry(rad, segLen * 0.72, 4, 8),
            sIdx === 2 && (p.id === 'yugo' || p.id === 'gado') ? secMat : furMat
          );
          segCap.name = `${p.id}_fur_tail_seg`;
          segCap.rotation.x = -Math.PI / 2;
          segCap.position.set(0, 0, -segLen * 0.46);
          segPivot.add(segCap);

          if (sIdx === 2) {
            if (p.beastArchetype === 'chameleon') {
              const coil = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.028, 7, 14), secMat);
              coil.position.set(0, 0.06, -segLen);
              coil.rotation.y = Math.PI / 2;
              segPivot.add(coil);
            } else if (p.beastArchetype === 'dragon') {
              const fin = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.2, 5), glowMat);
              fin.position.set(0, 0.02, -segLen - 0.06);
              fin.rotation.x = -Math.PI / 2;
              segPivot.add(fin);
            } else {
              // Plush organic teardrop fur brush tuft
              const tuftCore = new THREE.Mesh(new THREE.SphereGeometry(0.046, 9, 8), secMat);
              tuftCore.name = `${p.id}_fur_tail_tip`;
              tuftCore.scale.set(0.95, 0.95, 2.25);
              tuftCore.position.set(0, 0, -segLen - 0.045);
              segPivot.add(tuftCore);
              for (const side of [-1, 0, 1]) {
                const wisp = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.11, 5), secMat);
                wisp.name = `${p.id}_fur_tail_wisp`;
                wisp.position.set(side * 0.018, Math.abs(side) * 0.008, -segLen - 0.095);
                wisp.rotation.x = -Math.PI / 2 + 0.12;
                wisp.rotation.y = -side * 0.22;
                segPivot.add(wisp);
              }
            }
          }

          parentNode.add(segPivot);
          tailSegs.push(segPivot);
          parentNode = segPivot;
        }
      }
    }
    joints.hips.add(tailRoot);
    joints.tailRoot = tailRoot;
    joints.tailSegs = tailSegs;
  }
}

function graftZoanthropeBeastAnatomyOnRealisticDcc(
  joints: RigJoints,
  p: VisualProfileShape,
  flatShading: boolean,
  hitFlashMeshes: EmissiveFlashMaterial[]
): void {
  const surfTex = makeSurfaceTexture(p, true);
  const furBump = makeBeastFurBumpTexture(p);
  const localFlash: THREE.MeshStandardMaterial[] = [];

  const furMat = makeStandardMat(p.furPrimary, {
    tex: surfTex,
    roughness: 0.56,
    flatShading,
    trackFlash: localFlash,
  });
  furMat.name = `${p.id}_fur_graft`;
  furMat.bumpMap = furBump;
  furMat.bumpScale = 0.026;

  const secMat = makeStandardMat(p.furSecondary, {
    roughness: 0.48,
    flatShading,
    trackFlash: localFlash,
  });
  secMat.name = `${p.id}_fur_sec_graft`;
  secMat.bumpMap = furBump;
  secMat.bumpScale = 0.02;

  const metalMat = makeStandardMat('#cbd5e1', {
    roughness: 0.2,
    metalness: 0.88,
    flatShading,
    trackFlash: localFlash,
  });
  metalMat.name = `${p.id}_metal_graft`;

  const fangMat = makeStandardMat('#fef9e7', {
    roughness: 0.24,
    metalness: 0.22,
    flatShading,
    trackFlash: localFlash,
  });
  fangMat.name = `${p.id}_fang_graft`;

  const mawMat = makeStandardMat('#3f0d16', {
    roughness: 0.34,
    metalness: 0.05,
    flatShading,
    trackFlash: localFlash,
  });
  mawMat.name = `${p.id}_maw_graft`;

  const glowMat = new THREE.MeshStandardMaterial({
    name: `${p.id}_eyes_glow_graft`,
    color: new THREE.Color(p.eyeGlowColor),
    emissive: new THREE.Color(p.eyeGlowColor),
    emissiveIntensity: 0.85,
    roughness: 0.15,
    flatShading,
  });
  glowMat.userData = { preserveBeastGlow: true };

  hitFlashMeshes.push(...localFlash);

  buildBeastHeadAndAnatomy(
    joints.head,
    joints,
    p,
    furMat,
    secMat,
    glowMat,
    metalMat,
    fangMat,
    mawMat,
    flatShading,
    true
  );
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
  const furBump = isBeast ? makeBeastFurBumpTexture(p) : null;

  const skinMat = makeStandardMat(isBeast ? p.furPrimary : p.skinColor, {
    roughness: isBeast ? 0.62 : 0.48,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  skinMat.name = isBeast ? `${p.id}_fur_skin` : `${p.id}_skin`;
  if (furBump) {
    skinMat.bumpMap = furBump;
    skinMat.bumpScale = 0.022;
  }

  const torsoMat = makeStandardMat(isBeast ? p.furPrimary : p.topColor, {
    tex: surfTex,
    roughness: isBeast && p.pattern === 'metallic' ? 0.25 : 0.52,
    metalness: isBeast && p.pattern === 'metallic' ? 0.72 : 0.14,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  torsoMat.name = isBeast
    ? p.pattern === 'metallic'
      ? `${p.id}_metal_armor`
      : `${p.id}_fur_torso`
    : `${p.id}_cloth_top`;
  if (furBump && p.pattern !== 'metallic') {
    torsoMat.bumpMap = furBump;
    torsoMat.bumpScale = 0.026;
  }

  const pantsMat = makeStandardMat(isBeast ? p.furPrimary : p.pantsColor, {
    tex: isBeast ? surfTex : null,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  pantsMat.name = isBeast ? `${p.id}_fur_legs` : `${p.id}_cloth_pants`;
  if (furBump && p.pattern !== 'metallic') {
    pantsMat.bumpMap = furBump;
    pantsMat.bumpScale = 0.024;
  }

  const gloveMat = makeStandardMat(isBeast ? p.furSecondary : p.gloveColor, {
    roughness: 0.4,
    metalness: 0.18,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  gloveMat.name = isBeast ? `${p.id}_fur_paws` : `${p.id}_glove`;

  const bootMat = makeStandardMat(isBeast ? p.furPrimary : p.bootColor, {
    roughness: 0.42,
    metalness: 0.2,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  bootMat.name = isBeast ? `${p.id}_fur_hindpaw` : `${p.id}_boot`;

  const hairMat = makeStandardMat(p.hairColor, { roughness: 0.6, flatShading, trackFlash: hitFlashMeshes });
  hairMat.name = `${p.id}_hair`;

  const accentMat = makeStandardMat(p.accentColor, {
    roughness: 0.35,
    metalness: 0.38,
    flatShading,
    trackFlash: hitFlashMeshes,
  });
  accentMat.name = `${p.id}_metal_accent`;

  const furMat = makeStandardMat(p.furPrimary, { tex: surfTex, roughness: 0.54, flatShading, trackFlash: hitFlashMeshes });
  furMat.name = `${p.id}_fur_coat`;
  if (furBump) {
    furMat.bumpMap = furBump;
    furMat.bumpScale = 0.026;
  }

  const secMat = makeStandardMat(p.furSecondary, { roughness: 0.46, flatShading, trackFlash: hitFlashMeshes });
  secMat.name = `${p.id}_fur_undercoat`;
  if (furBump) {
    secMat.bumpMap = furBump;
    secMat.bumpScale = 0.02;
  }

  const metalMat = makeStandardMat('#cbd5e1', { roughness: 0.2, metalness: 0.88, flatShading, trackFlash: hitFlashMeshes });
  metalMat.name = `${p.id}_metal_blade`;

  const fangMat = makeStandardMat('#fef9e7', { roughness: 0.26, metalness: 0.22, flatShading, trackFlash: hitFlashMeshes });
  fangMat.name = `${p.id}_claw_fang`;

  const mawMat = makeStandardMat('#2c070a', { roughness: 0.36, metalness: 0.08, flatShading });
  mawMat.name = `${p.id}_maw`;

  // Note: Do NOT pass trackFlash to glowMat so glowing Beast eyes & bioluminescent crests stay blazing bright!
  const glowMat = makeStandardMat(p.eyeGlowColor, {
    emissive: p.eyeGlowColor,
    emissiveIntensity: 0.92,
    roughness: 0.24,
  });
  glowMat.name = `${p.id}_eyes_glow`;
  glowMat.userData.preserveBeastGlow = true;

  const headMat = makeStandardMat('#ffffff', { tex: faceTex, flatShading, trackFlash: hitFlashMeshes });
  headMat.name = isBeast ? `${p.id}_fur_head` : `${p.id}_skin_face`;

  const visualGroup = new THREE.Group();
  const hScale = p.heightScale * (isBeast ? 1.11 : 1.0);
  const mScale = p.muscleScale * (isBeast ? 1.16 : 1.0);
  visualGroup.scale.set(hScale * Math.sqrt(mScale), hScale, hScale * Math.sqrt(mScale));

  const hips = new THREE.Group();
  hips.position.set(0, 0.88, 0);
  visualGroup.add(hips);

  // Sculpted Pelvis + Seamless Lower Abdominal Bridge
  const pelvisMesh = new THREE.Mesh(
    makeSculptedLimbGeom(
      [
        [0.132 * mScale, -0.075],
        [0.155 * mScale, 0.0],
        [0.142 * mScale, 0.085],
        [0.122 * mScale, 0.125],
      ],
      seg
    ),
    pantsMat
  );
  pelvisMesh.scale.set(1.05, 1.0, 0.74);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  if (!isBeast) {
    const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.045), accentMat);
    beltBuckle.position.set(0, 0.06, 0.115 * mScale);
    hips.add(beltBuckle);
  }

  // Sculpted Heroic V-Taper Torso via LatheGeometry (with -0.06m abdominal ball-socket overlap!)
  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  hips.add(torso);

  const shoulderW = p.gender === 'female' ? 0.19 : 0.255;
  const waistW = p.gender === 'female' ? 0.105 : 0.135;
  const chestPoints = [
    new THREE.Vector2((waistW * 0.78) * mScale, -0.062),
    new THREE.Vector2(waistW * mScale, 0.0),
    new THREE.Vector2((waistW + 0.036) * mScale, 0.14),
    new THREE.Vector2((shoulderW * 0.98) * mScale, 0.31),
    new THREE.Vector2((shoulderW * (isBeast ? 1.05 : 1.0)) * mScale, 0.4),
    new THREE.Vector2((shoulderW * 0.68) * mScale, 0.47),
    new THREE.Vector2(0.064, 0.5),
  ];
  const torsoGeom = new THREE.LatheGeometry(chestPoints, seg);
  torsoGeom.scale(1.08, 1.0, isBeast ? 0.75 : 0.68);
  const torsoMesh = new THREE.Mesh(torsoGeom, torsoMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // Pectoral / Beast Chest Muscle Plates
  for (const s of [-1, 1]) {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.094 * mScale, 10, 8), isBeast ? furMat : torsoMat);
    pec.scale.set(1.16, 0.86, isBeast ? 0.68 : 0.62);
    pec.position.set(s * 0.082 * mScale, 0.34, 0.098 * mScale);
    torso.add(pec);
  }

  if (!isBeast && p.outfitStyle === 'longCoat') {
    const coatSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155 * mScale, 0.255 * mScale, 0.5, seg, 1, true, Math.PI * 0.45, Math.PI * 1.1),
      torsoMat
    );
    coatSkirt.position.set(0, -0.16, -0.02);
    torso.add(coatSkirt);
  } else if (isBeast && p.beastArchetype === 'beetle') {
    const carapace = new THREE.Mesh(new THREE.SphereGeometry(0.255 * mScale, seg, 10), secMat);
    carapace.name = `${p.id}_carapace_shell`;
    carapace.scale.set(0.94, 1.14, 0.6);
    carapace.position.set(0, 0.24, -0.115);
    torso.add(carapace);
  }

  // Muscular Neck & Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.49, 0);
  torso.add(neck);

  const neckScale = isBeast ? 1.18 : 1.0;
  const neckMesh = new THREE.Mesh(
    makeSculptedLimbGeom([[0.068 * neckScale, 0], [0.058 * neckScale, 0.05], [0.055 * neckScale, 0.095]], 10),
    skinMat
  );
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.175, isBeast ? 0.022 : 0.01);
  neck.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.135, seg, seg), headMat);
  cranium.rotation.y = -Math.PI / 2;
  cranium.castShadow = true;
  head.add(cranium);

  if (!isBeast) {
    buildHumanHeadFeatures(head, p, skinMat, hairMat, accentMat, flatShading);
  }

  // Sculpted Muscular Arms + Beast Shoulder Tufts / Gauntlets
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (shoulderW * mScale * 0.96 + 0.018), 0.385, 0);
    torso.add(shoulder);

    const bS = Math.min(1.3, mScale);
    const deltoid = new THREE.Mesh(
      new THREE.SphereGeometry(0.084 * bS, 10, 8),
      isBeast ? furMat : torsoMat
    );
    deltoid.scale.set(1.04, 1.12, 0.96);
    shoulder.add(deltoid);

    if (isBeast && p.beastArchetype !== 'beetle') {
      const shoulderTuft = new THREE.Mesh(new THREE.ConeGeometry(0.036 * bS, 0.13, 5), secMat);
      shoulderTuft.name = `${p.id}_fur_deltoid`;
      shoulderTuft.position.set(side * 0.068 * bS, 0.02, -0.02);
      shoulderTuft.rotation.z = -side * 0.88;
      shoulder.add(shoulderTuft);
    }

    const upperArm = new THREE.Mesh(
      makeSculptedLimbGeom(
        [
          [0.068 * bS, 0.0],
          [0.075 * bS, -0.09],
          [0.07 * bS, -0.17],
          [0.049 * bS, -0.27],
        ],
        seg
      ),
      isBeast ? furMat : p.outfitStyle === 'longCoat' || p.outfitStyle === 'gi' ? torsoMat : skinMat
    );
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbowCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.049 * bS, 9, 8),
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
          [0.05 * bS, 0.0],
          [0.06 * bS, -0.08],
          [0.05 * bS, -0.17],
          [0.038 * bS, -0.24],
        ],
        seg
      ),
      isBeast ? furMat : skinMat
    );
    forearm.castShadow = true;
    elbow.add(forearm);

    if (!isBeast) {
      const bracer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.046 * bS, 0.042 * bS, 0.07, seg),
        gloveMat
      );
      bracer.position.y = -0.2;
      elbow.add(bracer);
    }

    const fistGroup = new THREE.Group();
    fistGroup.position.y = -0.27;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.078, 0.084), gloveMat);
    const knuckles = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.078, 8), gloveMat);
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

  // Sculpted Muscular Legs + Digitigrade Clawed Beast Hind Paws (or Human Combat Boots)
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11 * Math.min(1.22, mScale), -0.05, 0);
    hips.add(hip);

    const lS = Math.min(1.28, mScale);
    const thigh = new THREE.Mesh(
      makeSculptedLimbGeom(
        [
          [0.094 * lS, 0.0],
          [0.108 * lS, -0.14],
          [0.09 * lS, -0.28],
          [0.063 * lS, -0.42],
        ],
        seg
      ),
      pantsMat
    );
    thigh.castShadow = true;
    hip.add(thigh);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.065 * lS, 10, 8), pantsMat);
    kneeCap.position.y = -0.42;
    hip.add(kneeCap);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(
      makeSculptedLimbGeom(
        isBeast
          ? [
              [0.064 * lS, 0.0],
              [0.076 * lS, -0.12],
              [0.048 * lS, -0.26],
              [0.042 * lS, -0.39],
            ]
          : [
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

    const footGroup = new THREE.Group();
    footGroup.position.set(0, -0.4, 0.03);

    if (isBeast) {
      // Digitigrade Hock Fur Spur + 3-Toe Clawed Predator Hind Paw
      const hockSpur = new THREE.Mesh(new THREE.ConeGeometry(0.026 * lS, 0.11, 5), secMat);
      hockSpur.name = `${p.id}_fur_hock`;
      hockSpur.position.set(0, -0.27, -0.048);
      hockSpur.rotation.x = -2.35;
      knee.add(hockSpur);

      const pawBase = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), gloveMat);
      pawBase.scale.set(0.96, 0.62, 1.35);
      pawBase.position.set(0, -0.004, 0.035);
      footGroup.add(pawBase);

      for (const tOff of [-0.032, 0, 0.032]) {
        const toeDigit = new THREE.Mesh(new THREE.SphereGeometry(0.024, 7, 6), furMat);
        toeDigit.scale.set(0.85, 0.72, 1.35);
        toeDigit.position.set(tOff, -0.012, 0.095);
        const talon = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.065, 5), fangMat);
        talon.name = `${p.id}_claw_hind`;
        talon.position.set(tOff, -0.016, 0.135);
        talon.rotation.x = Math.PI * 0.46;
        footGroup.add(toeDigit, talon);
      }
    } else {
      const bootCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062 * lS, 0.056 * lS, 0.08, seg),
        accentMat
      );
      bootCuff.position.y = -0.33;
      knee.add(bootCuff);

      const heel = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.076, 0.14), bootMat);
      const toeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.09, 10), bootMat);
      toeCap.rotation.x = Math.PI / 2;
      toeCap.position.set(0, -0.006, 0.09);
      footGroup.add(heel, toeCap);
    }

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
    buildBeastHeadAndAnatomy(
      head,
      joints,
      p,
      furMat,
      secMat,
      glowMat,
      metalMat,
      fangMat,
      mawMat,
      flatShading
    );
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

function makeBreathVaporTexture(auraColor: string): THREE.CanvasTexture {
  const key = `beast_breath_vapor:${auraColor}`;
  return getOrMakeCanvasTexture(
    key,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      const cx = S / 2;
      const cy = S / 2;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, S * 0.46);
      g.addColorStop(0, 'rgba(255, 252, 244, 0.85)');
      g.addColorStop(0.38, `${auraColor}88`);
      g.addColorStop(0.72, 'rgba(226, 232, 240, 0.24)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, S * 0.46, 0, Math.PI * 2);
      ctx.fill();
    },
    128
  );
}

function attachBeastLivingVfx(
  joints: RigJoints,
  auraColor: string,
  isRealisticDcc: boolean
): BeastLivingVfx {
  const vaporTex = makeBreathVaporTexture(auraColor);
  const breathPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i += 1) {
    const puff = new THREE.Mesh(
      new THREE.PlaneGeometry(0.13, 0.095),
      new THREE.MeshBasicMaterial({
        map: vaporTex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    puff.name = `beast_breath_puff_${i}`;
    puff.position.set((i - 1) * 0.024, -0.014, 0.21 + i * 0.03);
    joints.head.add(puff);
    breathPuffs.push(puff);
  }

  const eyeFlares: THREE.Mesh[] = [];
  const eyeX = isRealisticDcc ? 0.042 : 0.056;
  const eyeY = isRealisticDcc ? 0.042 : 0.036;
  const eyeZ = isRealisticDcc ? 0.122 : 0.136;
  for (const s of [-1, 1]) {
    const flare = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.019, 0),
      new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flare.name = 'beast_eye_spirit_flare';
    flare.scale.set(2.15, 0.48, 0.45);
    flare.position.set(s * eyeX, eyeY, eyeZ);
    flare.rotation.z = s * 0.16;
    joints.head.add(flare);
    eyeFlares.push(flare);
  }

  const buildClawEnergyTalons = (elbow: THREE.Object3D): THREE.Group => {
    const grp = new THREE.Group();
    const handY = isRealisticDcc ? -0.43 : -0.34;
    for (let c = -1; c <= 1; c += 1) {
      const talon = new THREE.Mesh(
        new THREE.ConeGeometry(0.012, 0.165, 5),
        new THREE.MeshBasicMaterial({
          color: c === 0 ? '#fffbeb' : auraColor,
          transparent: true,
          opacity: 0.44,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      talon.position.set(c * 0.026, handY, 0.048);
      talon.rotation.x = Math.PI * 0.9;
      grp.add(talon);
    }
    elbow.add(grp);
    return grp;
  };

  const clawTalonsL = buildClawEnergyTalons(joints.elbowL);
  const clawTalonsR = buildClawEnergyTalons(joints.elbowR);

  return {
    breathPuffs,
    eyeFlares,
    clawTalonsL,
    clawTalonsR,
  };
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
  let isRealisticDccBeast = false;
  const animeLook = getHumanoitAnimeLook();
  const headPropTag = animeCel && !flatShading ? `:hp${animeLook.headProportion.toFixed(2)}` : '';
  const shadeTag = `${flatShading ? 'ps1' : animeCel ? 'anime' : 'hd'}${headPropTag}`;
  let sourceVersion = `${cleanId}:${form}:${shadeTag}:proc`;
  const auraColor = p.eyeGlowColor || p.furSecondary || '#f59e0b';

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
            const std = clonedMat as THREE.MeshStandardMaterial;
            if (!/eye/i.test(std.name || '') && !std.userData?.preserveBeastGlow) {
              hitFlashMeshes.push(std);
            }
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
    isRealisticDccBeast = isBeast && builtInStyle === 'realistic';
    const accCount = Number(dccRoot.userData.accessories || 0);
    const widen = builtInStyle === 'realistic' ? (isBeast ? 1.06 : 1.0) : Math.sqrt(mScale);
    visualGroup = new THREE.Group();
    visualGroup.scale.set(hScale * widen, hScale, hScale * widen);
    visualGroup.add(dccRoot);
    sourceVersion = `${cleanId}:${form}:${shadeTag}:blender-glb:${builtInStyle}:acc${accCount}:zb2`;

    const furBump = isBeast ? makeBeastFurBumpTexture(p) : null;
    const meshesToPrune: THREE.Mesh[] = [];

    dccRoot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (isRealisticDccBeast) {
          const isFlatWingPlate =
            mats.length === 1 && /_wing([._]\d+)?$/i.test(mats[0]?.name || '');
          const isRigidTailStub =
            !Array.isArray(m.material) &&
            /_beast_top[._]\d+$/i.test(m.name || '') &&
            /_fur$/i.test(mats[0]?.name || '') &&
            p.tailCount > 0;
          if (isFlatWingPlate || isRigidTailStub) {
            meshesToPrune.push(m);
            return;
          }
        }

        m.castShadow = true;
        const cloned = mats.map((mt) => {
          const clonedMat = mt.clone();
          if ((clonedMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = clonedMat as THREE.MeshStandardMaterial;
            if (flatShading) {
              std.flatShading = true;
              std.needsUpdate = true;
            }
            const matTag = `${m.name || ''} ${std.name || ''}`.toLowerCase();
            if (isBeast && /\b(eye|eyes|cornea|iris)\b/.test(matTag)) {
              std.emissive = new THREE.Color(auraColor);
              std.emissiveIntensity = 0.72;
              std.userData = { ...std.userData, preserveBeastGlow: true };
            } else {
              if (
                furBump &&
                !std.bumpMap &&
                p.pattern !== 'metallic' &&
                /\b(fur|skin|torso_chest|beast_head)\b/.test(matTag)
              ) {
                std.bumpMap = furBump;
                std.bumpScale = 0.025;
                std.needsUpdate = true;
              }
              hitFlashMeshes.push(std);
            }
          }
          return clonedMat;
        });
        m.material = Array.isArray(m.material) ? cloned : cloned[0];
      }
    });

    for (const staleMesh of meshesToPrune) {
      staleMesh.removeFromParent();
    }

    joints = extractRigJointsFromObject3D(dccRoot);
    if (isRealisticDccBeast && joints) {
      graftZoanthropeBeastAnatomyOnRealisticDcc(joints, p, flatShading, hitFlashMeshes);
    }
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
        rimColor: isBeast ? auraColor : '#fff0cf',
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

  // Attach additive living Beast VFX AFTER cel-shading so vapor, eye flares & energy claws never get black outlines
  const beastVfx =
    isBeast && joints ? attachBeastLivingVfx(joints, auraColor, isRealisticDccBeast) : null;
  const baseVisualScale = visualGroup.scale.clone();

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
    baseVisualScale,
    eyeGlowColor: auraColor,
    beastVfx,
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
  const isRoarState = f.state === 'roar';

  slot.beastAuraMesh.visible = f.isBeast;
  if (f.isBeast) {
    slot.beastAuraMesh.rotation.y = timeSec * (isRoarState || f.state === 'transform' ? 4.2 : 2.1);
    const boost = isRoarState || f.state === 'transform' || f.state === 'drive' ? 1.18 : 1.0;
    const pulse = boost + Math.sin(timeSec * 9) * 0.08;
    slot.beastAuraMesh.scale.set(pulse, (0.92 + Math.sin(timeSec * 12) * 0.16) * boost, pulse);
  }

  slot.guardShieldMesh.visible = f.state === 'guard' || f.state === 'blockstun';
  slot.guardShieldMesh.position.x = dir * 0.36;
  slot.guardShieldMesh.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;

  const isHitFlash = f.state === 'hitstun' && Math.floor(f.stateFrame / 2) % 2 === 0;
  const isTransformBioFlash = f.state === 'transform' && f.stateFrame <= 4;
  for (const m of slot.hitFlashMeshes) {
    if (isTransformBioFlash) {
      m.emissive.set(slot.eyeGlowColor || '#fbbf24');
      m.emissiveIntensity = 0.72;
    } else {
      m.emissive.set(isHitFlash ? '#fb923c' : slot.isBeast ? '#2a0808' : '#000000');
      m.emissiveIntensity = isHitFlash ? 0.32 : slot.isBeast ? 0.12 : 0;
    }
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
    } else if (f.state === 'transform' || isRoarState) {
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
    if (slot.baseVisualScale) {
      slot.visualGroup.scale.copy(slot.baseVisualScale);
    }
    j.hips.position.set(bx, by, bz);
    j.hips.rotation.set(0, targetFaceYaw, 0);
    j.torso.rotation.set(0, 0, 0);
    j.torso.scale.set(1, 1, 1);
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
    if (j.jaw) j.jaw.rotation.set(0.12, 0, 0);
    if (j.earL) j.earL.rotation.set(0, 0, -0.2);
    if (j.earR) j.earR.rotation.set(0, 0, 0.2);
    if (j.tailRoot) j.tailRoot.rotation.set(0, 0, 0);
    if (j.wingL) j.wingL.rotation.set(0, 0, 0);
    if (j.wingR) j.wingR.rotation.set(0, 0, 0);
    if (j.wingOuterL) j.wingOuterL.rotation.set(0, 0, 0);
    if (j.wingOuterR) j.wingOuterR.rotation.set(0, 0, 0);
  };

  resetJoints();

  const move = f.moveClip || f.moveName || '';
  const t = f.stateFrame;

  // 60fps Living Zoanthrope Secondary Biomechanics (runs on BOTH Realistic/Stylized GLBs and Procedural rigs!)
  const applyBeastLivingKinematics = () => {
    if (!f.isBeast && !slot.isBeast) return;

    const heavyExertion =
      f.state === 'attack' || f.state === 'drive' || f.state === 'transform' || isRoarState;
    const breathRate = heavyExertion ? 7.6 : 4.2;
    const breath = 0.5 + 0.5 * Math.sin(timeSec * breathRate);

    // 1. Heavy Predator Ribcage Breathing & Broadened Beast Chest
    j.torso.scale.set(
      1.0 + breath * 0.048,
      1.0 + breath * 0.022,
      1.0 + breath * 0.062
    );

    // 2. Feral Predator Prowl Offset & Stalking Head Micro-Roll
    if (f.state === 'idle' || f.state === 'walk') {
      j.torso.rotation.x += 0.12;
      j.hips.position.y -= 0.025 * yUnit;
      j.shoulderL.rotation.z -= 0.13;
      j.shoulderR.rotation.z += 0.13;
      j.head.rotation.z += Math.sin(timeSec * 2.35) * 0.048;
      j.head.rotation.x -= 0.06;
    }

    // 3. Dedicated Ferocious Beast Roar Showcase ('roar') & 3-Phase Muscular BEASTORIZE! Morph Surge ('transform')
    if (isRoarState) {
      const roarOsc = Math.sin(timeSec * 14) * 0.05;
      j.hips.position.y = (by - 0.05 * yUnit);
      j.torso.rotation.x = -0.28 + roarOsc * 0.4;
      j.neck.rotation.x = -0.14;
      j.head.rotation.x = -0.26 + roarOsc;
      j.head.rotation.z = Math.sin(timeSec * 9) * 0.05;
      j.shoulderL.rotation.set(0.18, -0.25, -0.92);
      j.elbowL.rotation.set(-0.68, 0, -0.22);
      j.shoulderR.rotation.set(0.18, 0.25, 0.92);
      j.elbowR.rotation.set(-0.68, 0, 0.22);
      if (slot.baseVisualScale) {
        slot.visualGroup.scale.set(
          slot.baseVisualScale.x * 1.09,
          slot.baseVisualScale.y * 1.06,
          slot.baseVisualScale.z * 1.09
        );
      }
    } else if (f.state === 'transform' && slot.baseVisualScale) {
      if (t <= 3) {
        // Phase 1: Coiled bio-compression crouch
        slot.visualGroup.scale.set(
          slot.baseVisualScale.x * 0.94,
          slot.baseVisualScale.y * 1.06,
          slot.baseVisualScale.z * 0.94
        );
        j.torso.rotation.x += 0.28;
      } else if (t <= 14) {
        // Phase 2: Explosive 1.14x muscular expansion & skyward roar!
        const surge = Math.sin(((t - 3) / 11) * Math.PI);
        slot.visualGroup.scale.set(
          slot.baseVisualScale.x * (1.0 + surge * 0.14),
          slot.baseVisualScale.y * (1.0 + surge * 0.09),
          slot.baseVisualScale.z * (1.0 + surge * 0.14)
        );
        j.torso.rotation.x = -0.32 * surge;
        j.head.rotation.x = -0.28 * surge;
        j.shoulderL.rotation.z = -0.96 * surge;
        j.shoulderR.rotation.z = 0.96 * surge;
      }
    }

    // 4. Articulated Snarling / Panting / Roaring Lower Jaw & Alert Asymmetric Ear Twitches
    const isRoaringMouth =
      isRoarState ||
      f.state === 'drive' ||
      (f.state === 'transform' && t >= 4 && t <= 16);
    if (j.jaw) {
      if (isRoaringMouth) {
        j.jaw.rotation.x = 0.58 + Math.sin(timeSec * 24) * 0.065;
      } else if (inAttackWindow) {
        j.jaw.rotation.x = 0.44;
      } else if (f.state === 'hitstun') {
        j.jaw.rotation.x = 0.5;
      } else {
        j.jaw.rotation.x = 0.12 + breath * 0.11;
      }
    }

    if (j.earL && j.earR) {
      if (isRoaringMouth || inAttackWindow) {
        // Predator ears pinned back aggressively during roars & attacks
        j.earL.rotation.x = -0.38;
        j.earR.rotation.x = -0.38;
        j.earL.rotation.z = -0.32;
        j.earR.rotation.z = 0.32;
      } else {
        const twitchL = Math.sin(timeSec * 3.1) > 0.86 ? 0.22 : 0;
        const twitchR = Math.sin(timeSec * 2.7 + 1.9) > 0.88 ? -0.22 : 0;
        j.earL.rotation.x = -0.06 + breath * 0.05;
        j.earR.rotation.x = -0.06 + breath * 0.05;
        j.earL.rotation.z = -0.2 + twitchL;
        j.earR.rotation.z = 0.2 + twitchR;
      }
    }

    // 5. Traveling-Wave S-Curve Spine Tail (and Mana's 9 Kitsune Spirit Tails!)
    if (j.tailRoot) {
      if (move === 'TAIL_SWEEP' || move === 'LOW_SWEEP') {
        j.tailRoot.rotation.set(0.12, Math.sin(t * 0.55) * 1.15, 0);
      } else if (isRoaringMouth) {
        j.tailRoot.rotation.set(-0.18, Math.sin(timeSec * 9) * 0.34, 0);
      } else if (f.state === 'walk') {
        j.tailRoot.rotation.set(-0.24, Math.sin(t * 0.34) * 0.42, 0);
      } else if (inAttackWindow) {
        j.tailRoot.rotation.set(-0.08, -j.torso.rotation.y * 1.1, 0);
      } else {
        j.tailRoot.rotation.set(
          -0.16 + Math.sin(timeSec * 2.4) * 0.07,
          Math.sin(timeSec * 3.6) * 0.28,
          0
        );
      }

      if (j.tailSegs && j.tailSegs.length > 0) {
        if (j.tailSegs.length === 9) {
          // Mana's 9 Kitsune Spirit Tails fan & ripple hypnotically
          for (let idx = 0; idx < 9; idx += 1) {
            const fanIdx = idx - 4;
            const seg = j.tailSegs[idx];
            const spread = isRoaringMouth ? 0.24 : 0.17;
            seg.rotation.y = fanIdx * spread + Math.sin(timeSec * 3.8 + idx * 0.7) * 0.12;
            seg.rotation.x =
              0.24 + Math.abs(fanIdx) * 0.05 + Math.cos(timeSec * 3.2 + idx * 0.55) * 0.11;
          }
        } else {
          const waveSpeed = heavyExertion ? 7.8 : 4.1;
          const waveAmp = heavyExertion ? 0.32 : 0.22;
          const sCurveLift = [0.28, 0.36, 0.22];
          for (let idx = 0; idx < j.tailSegs.length; idx += 1) {
            const seg = j.tailSegs[idx];
            seg.rotation.y = Math.sin(timeSec * waveSpeed - idx * 0.92) * waveAmp;
            seg.rotation.x =
              (sCurveLift[idx] ?? 0.24) +
              Math.cos(timeSec * (waveSpeed * 0.7) - idx * 0.8) * (waveAmp * 0.42);
          }
        }
      }
    }

    // 6. 2-Joint Biological Wing Dynamics (Flight Flap, Guard Cloak, Roar/Drive Flare)
    if (j.wingL && j.wingR) {
      if (f.state === 'jump' || move === 'WING_ASCENSION' || move === 'AIR_KICK') {
        const flap = Math.sin(timeSec * 13.5) * 0.64;
        j.wingL.rotation.set(0.14, flap, -0.18 * flap);
        j.wingR.rotation.set(0.14, -flap, 0.18 * flap);
        if (j.wingOuterL) j.wingOuterL.rotation.y = -flap * 0.55;
        if (j.wingOuterR) j.wingOuterR.rotation.y = flap * 0.55;
      } else if (f.state === 'guard' || f.state === 'blockstun') {
        // Protective wing cloak wrap forward
        j.wingL.rotation.set(0.1, 0.74, -0.15);
        j.wingR.rotation.set(0.1, -0.74, 0.15);
        if (j.wingOuterL) j.wingOuterL.rotation.y = 0.52;
        if (j.wingOuterR) j.wingOuterR.rotation.y = -0.52;
      } else if (isRoaringMouth || inAttackWindow) {
        // Wide majestic predator wing flare
        const flare = 0.72 + Math.sin(timeSec * 10) * 0.12;
        j.wingL.rotation.set(-0.14, -flare * 0.45, 0.22);
        j.wingR.rotation.set(-0.14, flare * 0.45, -0.22);
        if (j.wingOuterL) j.wingOuterL.rotation.y = -0.28;
        if (j.wingOuterR) j.wingOuterR.rotation.y = 0.28;
      } else {
        const breatheWing = Math.sin(timeSec * 4.2) * 0.22;
        j.wingL.rotation.set(0.05, breatheWing, 0);
        j.wingR.rotation.set(0.05, -breatheWing, 0);
        if (j.wingOuterL) j.wingOuterL.rotation.y = -breatheWing * 0.45;
        if (j.wingOuterR) j.wingOuterR.rotation.y = breatheWing * 0.45;
      }
    }

    // 7. Living Beast VFX: Warm Muzzle Breath Vapor, Eye Spirit Flares & Razor Claw Energy Talons
    if (slot.beastVfx) {
      const { breathPuffs, eyeFlares, clawTalonsL, clawTalonsR } = slot.beastVfx;
      const vaporBoost = isRoaringMouth ? 1.85 : inAttackWindow ? 1.35 : 1.0;
      for (let i = 0; i < breathPuffs.length; i += 1) {
        const puff = breathPuffs[i];
        const cyc = (timeSec * (isRoaringMouth ? 2.4 : 1.15) + i * 0.33) % 1;
        puff.position.set(
          (i - 1) * (0.025 + cyc * 0.055),
          -0.016 + cyc * 0.085,
          0.195 + cyc * (0.18 * vaporBoost)
        );
        puff.scale.setScalar((0.55 + cyc * 1.35) * vaporBoost);
        const mat = puff.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.sin(cyc * Math.PI) * (isRoaringMouth ? 0.62 : 0.36);
      }

      const eyePulse =
        isRoaringMouth || inAttackWindow
          ? 1.35 + Math.sin(timeSec * 22) * 0.25
          : 0.88 + breath * 0.28;
      for (const [idx, flare] of eyeFlares.entries()) {
        const s = idx === 0 ? -1 : 1;
        flare.scale.set(2.1 * eyePulse, 0.48 * eyePulse, 0.45);
        flare.rotation.z = s * 0.16;
        (flare.material as THREE.MeshBasicMaterial).opacity = Math.min(0.96, 0.56 * eyePulse);
      }

      const clawIgnited = isRoaringMouth || inAttackWindow;
      const clawScale = clawIgnited ? 1.28 : 0.88 + breath * 0.12;
      clawTalonsL.scale.setScalar(clawScale);
      clawTalonsR.scale.setScalar(clawScale);
      for (const grp of [clawTalonsL, clawTalonsR]) {
        for (const child of grp.children) {
          const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (mat) mat.opacity = clawIgnited ? 0.82 : 0.28;
        }
      }
    }
  };

  // Spec-driven 47-clip motion library (FK + foot planting + per-fighter posture signature)
  ensureMotionLibrary();
  if (!isRoarState && getMotionStyle() === 'library') {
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
      applyBeastLivingKinematics();
      return;
    }
  }

  // Distinct Classic / Offline Procedural Kinematics with Per-Fighter Martial-Art Posture
  if (f.state === 'idle' || isRoarState) {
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

  applyBeastLivingKinematics();
}
