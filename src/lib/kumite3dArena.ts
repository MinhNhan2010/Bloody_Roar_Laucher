import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ARENA_HEIGHT,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_WIDTH,
  GROUND_Y,
} from '../../shared/kumiteEngine.js';
import {
  classifyMeshPart,
  convertToAnimeCelMaterial,
  createAnimeOutlineMaterial,
  getHumanoitAnimeLook,
} from './animeCelShader';
import { subscribeCustomModels } from './customModelStore';
import {
  Fighter3DSlot,
  createFighterSlot3D,
  disposeObject3D,
  poseFighterSlot3D,
} from './kumite3dBuilder';

export type ArenaRenderMode = 'anime' | '3d-hd' | '3d-ps1' | '2d';
export type ArenaCameraPreset = 'arcade' | 'close' | 'wide';
export type ArenaStageId = 'cage' | 'shrine' | 'tylon';

export interface ArenaBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
  hitLevel?: string;
}

interface DebrisPiece {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  gravity?: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface BeastPillar {
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

export interface Kumite3DController {
  setMode: (mode: ArenaRenderMode) => void;
  setCameraPreset: (preset: ArenaCameraPreset) => void;
  setStage: (stageId: ArenaStageId) => void;
  resize: (width: number, height: number) => void;
  renderFrame: (match: any) => void;
  projectBox: (box: ArenaBoxRect, worldZ?: number) => ArenaBoxRect;
  dispose: () => void;
}

const WORLD_HALF_SPAN = 4.3;

function mapX(x: number): number {
  const norm = (x - (ARENA_LEFT + ARENA_RIGHT) / 2) / (ARENA_RIGHT - ARENA_LEFT);
  return norm * WORLD_HALF_SPAN * 2;
}

function mapY(y: number): number {
  return Math.max(-2.4, (GROUND_Y - y) / 48);
}

/**
 * Hand-painted style classic 90s anime panoramic backdrops (1024x512) for the 3 iconic stages.
 */
function makeAnimeBackdropTexture(stageId: ArenaStageId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (stageId === 'cage') {
      // Neo-Tokyo Underground Zoanthrope Steel Viaduct & Midnight Skyline (BR3 style)
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#100a14');
      sky.addColorStop(0.45, '#241118');
      sky.addColorStop(0.82, '#2d1616');
      sky.addColorStop(1, '#0f090b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Distant Neo-Tokyo skyscraper silhouettes + warm amber/crimson anime window grids
      const buildings = [
        [20, 130, 88],
        [116, 86, 104],
        [232, 148, 76],
        [320, 74, 118],
        [454, 118, 112],
        [580, 68, 124],
        [716, 122, 92],
        [820, 92, 108],
        [936, 142, 74],
      ];
      for (const [bx, by, bw] of buildings) {
        ctx.fillStyle = '#140d13';
        ctx.fillRect(bx, by, bw, 380);
        ctx.strokeStyle = '#070406';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(bx, by, bw, 380);

        for (let wy = by + 16; wy < 410; wy += 18) {
          for (let wx = bx + 10; wx < bx + bw - 12; wx += 16) {
            if (((wx * 13 + wy * 7) % 11) < 5) {
              ctx.fillStyle = ((wx + wy) % 3 === 0) ? '#f59e0b88' : '#ef444466';
              ctx.fillRect(wx, wy, 8, 5);
            }
          }
        }
      }

      // Dramatic diagonal anime searchlight beams
      for (const [sx, tx, col] of [
        [180, 420, 'rgba(245, 158, 11, 0.11)'],
        [840, 560, 'rgba(220, 38, 38, 0.12)'],
        [512, 512, 'rgba(255, 240, 200, 0.08)'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(sx - 90, 0);
        ctx.lineTo(sx + 90, 0);
        ctx.lineTo(tx + 30, 512);
        ctx.lineTo(tx - 30, 512);
        ctx.closePath();
        ctx.fill();
      }

      // Heavy industrial viaduct arch & hazard caution band along lower wall
      ctx.fillStyle = '#191316';
      ctx.fillRect(0, 388, 1024, 124);
      ctx.fillStyle = '#d4a13a';
      ctx.fillRect(0, 388, 1024, 12);
      ctx.fillStyle = '#140c0d';
      for (let hx = -20; hx < 1060; hx += 36) {
        ctx.beginPath();
        ctx.moveTo(hx, 388);
        ctx.lineTo(hx + 18, 388);
        ctx.lineTo(hx + 6, 400);
        ctx.lineTo(hx - 12, 400);
        ctx.closePath();
        ctx.fill();
      }
    } else if (stageId === 'shrine') {
      // Classic 90s Anime Crimson Blood-Moon & Misty Mountain Pagoda Dojo (BR2 style)
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#0c0f24');
      sky.addColorStop(0.45, '#1d1734');
      sky.addColorStop(0.8, '#3d1924');
      sky.addColorStop(1, '#140b10');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Giant cel-painted Full Moon with crater shading
      const moonGrad = ctx.createRadialGradient(512, 168, 20, 512, 168, 138);
      moonGrad.addColorStop(0, '#fff9e6');
      moonGrad.addColorStop(0.72, '#fcd34d');
      moonGrad.addColorStop(0.95, '#ea580c');
      moonGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(512, 168, 138, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#1a0d12';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(512, 168, 108, 0, Math.PI * 2);
      ctx.stroke();

      // Stylized 90s anime horizontal cloud bands drifting across the moon
      ctx.fillStyle = 'rgba(24, 17, 36, 0.78)';
      for (const [cx, cy, cw, ch] of [
        [340, 142, 210, 18],
        [520, 198, 250, 22],
        [160, 220, 220, 16],
        [680, 126, 210, 16],
      ]) {
        ctx.beginPath();
        ctx.roundRect(cx, cy, cw, ch, 9);
        ctx.fill();
      }

      // Layered mountain & five-story pagoda silhouettes
      ctx.fillStyle = '#141020';
      ctx.beginPath();
      ctx.moveTo(0, 420);
      ctx.lineTo(140, 290);
      ctx.lineTo(290, 360);
      ctx.lineTo(440, 310);
      ctx.lineTo(610, 355);
      ctx.lineTo(790, 276);
      ctx.lineTo(920, 340);
      ctx.lineTo(1024, 300);
      ctx.lineTo(1024, 512);
      ctx.lineTo(0, 512);
      ctx.closePath();
      ctx.fill();

      // Pagoda silhouette on right peak
      ctx.fillStyle = '#0b0812';
      for (let tier = 0; tier < 4; tier += 1) {
        const tw = 96 - tier * 16;
        const ty = 280 - tier * 26;
        ctx.beginPath();
        ctx.moveTo(790 - tw * 0.65, ty);
        ctx.lineTo(790 + tw * 0.65, ty);
        ctx.lineTo(790 + tw * 0.42, ty - 12);
        ctx.lineTo(790 - tw * 0.42, ty - 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(790 - tw * 0.34, ty, tw * 0.68, 16);
      }
    } else {
      // Classic 90s Cyberpunk Bio-Genetics Lab Mural (Tylon Lab — Akira / BR4 style)
      const labBg = ctx.createLinearGradient(0, 0, 0, 512);
      labBg.addColorStop(0, '#051319');
      labBg.addColorStop(0.55, '#0b222b');
      labBg.addColorStop(1, '#060e12');
      ctx.fillStyle = labBg;
      ctx.fillRect(0, 0, 1024, 512);

      // Inked bulkhead ribs & glowing bio-conduit pipes
      for (let rx = 64; rx < 1024; rx += 128) {
        ctx.fillStyle = '#0f1e26';
        ctx.fillRect(rx - 18, 0, 36, 512);
        ctx.strokeStyle = '#04090c';
        ctx.lineWidth = 3;
        ctx.strokeRect(rx - 18, 0, 36, 512);

        ctx.fillStyle = '#14b8a666';
        ctx.fillRect(rx - 4, 40, 8, 340);
      }

      // Central Tylon DNA / Zoanthrope monitor display grid
      ctx.fillStyle = 'rgba(13, 148, 136, 0.16)';
      ctx.fillRect(352, 84, 320, 180);
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 3;
      ctx.strokeRect(352, 84, 320, 180);

      // DNA helix wave on lab screen
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 2.5;
      for (const phase of [0, Math.PI]) {
        ctx.beginPath();
        for (let x = 370; x <= 654; x += 8) {
          const y = 174 + Math.sin((x - 370) * 0.045 + phase) * 44;
          if (x === 370) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 265);
    grad.addColorStop(0, '#312325');
    grad.addColorStop(0.7, '#1d1517');
    grad.addColorStop(1, '#110c0e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Bold inked anime floor slab seams
    ctx.strokeStyle = '#0b0708';
    ctx.lineWidth = 3.5;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Painted cel highlights along slab edges
    ctx.strokeStyle = 'rgba(255, 236, 209, 0.09)';
    ctx.lineWidth = 1.5;
    for (let i = 2; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Outer & Inner Zoanthrope Tournament Crest Rings (ink-bordered)
    ctx.strokeStyle = '#0c0607';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(256, 256, 158, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(256, 256, 158, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 256, 118, 0, Math.PI * 2);
    ctx.stroke();

    // Sharp Triple Beast Claw Slash Crest in Center
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(188 + i * 28, 182);
      ctx.quadraticCurveTo(226 + i * 28, 252, 268 + i * 28, 332);
      ctx.strokeStyle = '#0b0506';
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeChainlinkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(18, 12, 14, 0.85)';
    ctx.lineWidth = 5;
    for (let i = -128; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.moveTo(i, 128);
      ctx.lineTo(i + 128, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(214, 206, 198, 0.42)';
    ctx.lineWidth = 2;
    for (let i = -128; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.moveTo(i, 128);
      ctx.lineTo(i + 128, 0);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createKumite3DArena(canvas: HTMLCanvasElement): Kumite3DController {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#120a0d');
  scene.fog = new THREE.Fog('#120a0d', 13, 30);

  // PMREM Studio Reflections (lowered in Anime Cel mode so cel steps stay razor-sharp)
  let pmremGenerator: THREE.PMREMGenerator | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  try {
    pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.22;
  } catch {
    // Graceful fallback without PMREM
  }

  // Close-Up Arcade Framing Camera
  const camera = new THREE.PerspectiveCamera(34, 860 / 345, 0.1, 80);
  camera.position.set(0, 1.16, 4.35);

  // Art-Directed Anime Cel Stage Lighting (Crisp key + warm/cool dual rim lights)
  const hemiLight = new THREE.HemisphereLight('#fff5ea', '#241318', 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff8eb', 2.45);
  keyLight.position.set(2.4, 8.2, 6.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 22;
  keyLight.shadow.camera.left = -6.0;
  keyLight.shadow.camera.right = 6.0;
  keyLight.shadow.camera.top = 4.5;
  keyLight.shadow.camera.bottom = -2.5;
  scene.add(keyLight);

  const rimCrimson = new THREE.DirectionalLight('#ef4444', 1.45);
  rimCrimson.position.set(-6, 4.2, -4.2);
  scene.add(rimCrimson);

  const rimAmber = new THREE.DirectionalLight('#fbbf24', 1.25);
  rimAmber.position.set(6, 4.2, -4.2);
  scene.add(rimAmber);

  const p1Light = new THREE.PointLight('#f59e0b', 0, 4.8);
  const p2Light = new THREE.PointLight('#ef4444', 0, 4.8);
  scene.add(p1Light, p2Light);

  // Stage Platform & Painted Anime Panoramic Mural Backdrops
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const floorTex = makeFloorTexture();
  const chainlinkTex = makeChainlinkTexture();
  const backdropCageTex = makeAnimeBackdropTexture('cage');
  const backdropShrineTex = makeAnimeBackdropTexture('shrine');
  const backdropTylonTex = makeAnimeBackdropTexture('tylon');

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_HALF_SPAN * 2 + 0.65, 0.36, 5.2),
    [
      new THREE.MeshToonMaterial({ color: '#5c2415' }),
      new THREE.MeshToonMaterial({ color: '#5c2415' }),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.22 }),
      new THREE.MeshBasicMaterial({ color: '#080607' }),
      new THREE.MeshToonMaterial({ color: '#7f1d1d' }),
      new THREE.MeshToonMaterial({ color: '#3b150c' }),
    ]
  );
  deck.position.y = -0.18;
  deck.receiveShadow = true;
  stageGroup.add(deck);

  // Inked black anime trim around the fighting ring edge
  const deckOutline = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_HALF_SPAN * 2 + 0.69, 0.38, 5.24),
    createAnimeOutlineMaterial(0.012, '#0b0506')
  );
  deckOutline.position.y = -0.18;
  stageGroup.add(deckOutline);

  const abyss = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 42),
    new THREE.MeshBasicMaterial({ color: '#070506' })
  );
  abyss.rotation.x = -Math.PI / 2;
  abyss.position.y = -2.4;
  stageGroup.add(abyss);

  for (const zEdge of [-2.48, 2.48]) {
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(WORLD_HALF_SPAN * 2 + 0.65, 0.055, 0.14),
      new THREE.MeshToonMaterial({
        color: '#eab308',
        emissive: '#9a5806',
        emissiveIntensity: 0.35,
      })
    );
    trim.position.set(0, 0.015, zEdge);
    stageGroup.add(trim);
  }

  // Panoramic curved/wide anime painted backdrop plane
  const makeBackdropPlane = (tex: THREE.CanvasTexture, zPos: number) => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10.5),
      new THREE.MeshBasicMaterial({ map: tex, fog: false })
    );
    plane.position.set(0, 3.2, zPos);
    return plane;
  };

  // === Stage 1: Lồng Thép Ngầm Neo-Tokyo BR3 ('cage') ===
  const stageCageGroup = new THREE.Group();
  stageCageGroup.add(makeBackdropPlane(backdropCageTex, -8.4));
  for (let i = -3; i <= 3; i += 1) {
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 7.2, 0.42),
      new THREE.MeshToonMaterial({ color: '#272024' })
    );
    col.position.set(i * 1.95, 2.8, -4.1);
    col.userData.scultaReplace = true;
    stageCageGroup.add(col);

    const strobe = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.45, 0.09),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#dc2626' : '#f59e0b' })
    );
    strobe.position.set(i * 1.95, 2.15, -3.85);
    strobe.userData.scultaReplace = true;
    stageCageGroup.add(strobe);
  }
  const backFence = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: chainlinkTex,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  backFence.position.set(0, 1.75, -2.55);
  stageCageGroup.add(backFence);

  const trussBeam = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 0.24, 0.28),
    new THREE.MeshToonMaterial({ color: '#3f383c' })
  );
  trussBeam.position.set(0, 3.55, -2.5);
  trussBeam.userData.scultaReplace = true;
  stageCageGroup.add(trussBeam);
  scene.add(stageCageGroup);

  // === Stage 2: Võ Đường Đêm Trăng Máu BR2 ('shrine') ===
  const stageShrineGroup = new THREE.Group();
  stageShrineGroup.add(makeBackdropPlane(backdropShrineTex, -8.4));
  for (const sx of [-2.8, 2.8]) {
    const woodPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 5.2, 12),
      new THREE.MeshToonMaterial({ color: '#991b1b' })
    );
    woodPillar.position.set(sx, 2.4, -3.4);
    woodPillar.userData.scultaReplace = true;
    stageShrineGroup.add(woodPillar);

    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.36, 0.24),
      new THREE.MeshBasicMaterial({ color: '#fde047' })
    );
    lantern.position.set(sx * 0.72, 1.65, -2.55);
    lantern.userData.scultaReplace = true;
    stageShrineGroup.add(lantern);
  }
  const toriiTop = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.28, 0.32),
    new THREE.MeshToonMaterial({ color: '#b91c1c' })
  );
  toriiTop.position.set(0, 4.35, -3.4);
  toriiTop.userData.scultaReplace = true;
  stageShrineGroup.add(toriiTop);

  // Drifting Anime Sakura / Crimson Ember Petals in Shrine & Arena
  const petalCount = 42;
  const petalPositions = new Float32Array(petalCount * 3);
  for (let i = 0; i < petalCount; i += 1) {
    petalPositions[i * 3] = (Math.random() - 0.5) * 11;
    petalPositions[i * 3 + 1] = 0.2 + Math.random() * 3.8;
    petalPositions[i * 3 + 2] = -3.2 + Math.random() * 4.4;
  }
  const petalGeom = new THREE.BufferGeometry();
  petalGeom.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
  const petalPoints = new THREE.Points(
    petalGeom,
    new THREE.PointsMaterial({
      color: '#fda4af',
      size: 0.085,
      transparent: true,
      opacity: 0.75,
    })
  );
  stageShrineGroup.add(petalPoints);
  stageShrineGroup.visible = false;
  scene.add(stageShrineGroup);

  // === Stage 3: Phòng Thí Nghiệm Tylon BR4 ('tylon') ===
  const stageTylonGroup = new THREE.Group();
  stageTylonGroup.add(makeBackdropPlane(backdropTylonTex, -8.4));
  for (let i = -2; i <= 2; i += 1) {
    if (i === 0) continue;
    const tubeGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 3.4, 16),
      new THREE.MeshBasicMaterial({
        color: '#2dd4bf',
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
      })
    );
    tubeGlass.position.set(i * 1.9, 1.7, -3.6);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.22, 16),
      new THREE.MeshToonMaterial({ color: '#334155' })
    );
    cap.position.set(i * 1.9, 3.45, -3.6);
    tubeGlass.userData.scultaReplace = true;
    cap.userData.scultaReplace = true;
    stageTylonGroup.add(tubeGlass, cap);
  }
  const bioRing = new THREE.Mesh(
    new THREE.BoxGeometry(10.8, 0.1, 0.12),
    new THREE.MeshBasicMaterial({ color: '#2dd4bf' })
  );
  bioRing.position.set(0, 2.75, -2.55);
  stageTylonGroup.add(bioRing);
  stageTylonGroup.visible = false;
  scene.add(stageTylonGroup);

  // Sculta-generated stage props with clean cel-shaded appearance
  let arenaDisposed = false;
  const scultaLoader = new GLTFLoader();
  const loadScultaStageProps = (group: THREE.Group, stageId: ArenaStageId, useFallback = false) => {
    const assetUrl = useFallback
      ? `/models/arena/stage_${stageId}.glb`
      : `/br-assets/arena/stage_${stageId}.glb`;
    scultaLoader.load(
      assetUrl,
      (gltf) => {
        if (arenaDisposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        gltf.scene.name = `sculta_${stageId}`;
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          const nextMats = mats.map((mt) => {
            const std = mt as THREE.MeshStandardMaterial;
            if (std && std.transparent && (std.opacity ?? 1) < 0.85) {
              std.depthWrite = false;
              return std;
            }
            return convertToAnimeCelMaterial(
              mt,
              classifyMeshPart(
                m.name || '',
                mt.name || '',
                typeof std?.metalness === 'number' ? std.metalness : 0,
                false
              ),
              { rimColor: '#fde68a', outlineScale: 0 }
            );
          });
          m.material = Array.isArray(m.material) ? nextMats : nextMats[0];
        });
        for (const child of [...group.children]) {
          if (child.userData.scultaReplace) child.visible = false;
        }
        group.add(gltf.scene);
      },
      undefined,
      () => {
        if (!useFallback) {
          loadScultaStageProps(group, stageId, true);
        }
      }
    );
  };
  loadScultaStageProps(stageCageGroup, 'cage');
  loadScultaStageProps(stageShrineGroup, 'shrine');
  loadScultaStageProps(stageTylonGroup, 'tylon');

  // Destructible Left & Right Cage Walls (Cel-Shaded + Ink Rim)
  const buildWallGroup = (xPos: number) => {
    const grp = new THREE.Group();
    grp.position.set(xPos, 0, 0);
    for (const zPost of [-1.85, 0, 1.85]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.115, 2.6, 10),
        new THREE.MeshToonMaterial({ color: '#52525b' })
      );
      post.position.set(0, 1.3, zPost);
      post.castShadow = true;
      grp.add(post);
    }
    const barMat = new THREE.MeshToonMaterial({
      color: '#f59e0b',
      emissive: '#b45309',
      emissiveIntensity: 0.4,
    });
    for (let h = 0.5; h <= 2.25; h += 0.56) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.9), barMat);
      rail.position.set(0, h, 0);
      grp.add(rail);
    }
    const barrierGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 2.5),
      new THREE.MeshBasicMaterial({
        map: chainlinkTex,
        color: '#fbbf24',
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    barrierGlass.rotation.y = Math.PI / 2;
    barrierGlass.position.set(0, 1.25, 0);
    grp.add(barrierGlass);
    scene.add(grp);
    return { grp, barMat };
  };

  const leftWall = buildWallGroup(-WORLD_HALF_SPAN - 0.24);
  const rightWall = buildWallGroup(WORLD_HALF_SPAN + 0.24);
  let wasLeftBroken = false;
  let wasRightBroken = false;
  let wasP1Beast = false;
  let wasP2Beast = false;
  const debrisPieces: DebrisPiece[] = [];
  const shockwaves: ShockwaveRing[] = [];
  const beastPillars: BeastPillar[] = [];

  const spawnShockwaveRing = (wx: number, wy: number, hexColor: string, vertical = false) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.34, 24),
      new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.position.set(wx, wy, 0.16);
    if (!vertical) {
      ring.rotation.x = -Math.PI / 2;
    }
    scene.add(ring);
    shockwaves.push({ mesh: ring, life: 16, maxLife: 16 });
  };

  const spawnBeastorizeBurst = (wx: number, wy: number, auraHex: string) => {
    spawnShockwaveRing(wx, wy + 0.06, auraHex, false);
    spawnShockwaveRing(wx, wy + 1.05, '#fffbeb', true);

    const grp = new THREE.Group();
    grp.position.set(wx, wy + 1.75, 0.04);
    const outerMat = new THREE.MeshBasicMaterial({
      color: auraHex,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#fffbeb',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.76, 3.6, 20, 1, true),
      outerMat
    );
    const coreCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.34, 3.6, 16, 1, true),
      coreMat
    );
    grp.add(outerCol, coreCol);
    scene.add(grp);
    beastPillars.push({ group: grp, outerMat, coreMat, life: 24, maxLife: 24 });

    // 14 Zero-Gravity Rising Bio-Spirit Embers
    for (let i = 0; i < 14; i += 1) {
      const ang = (i / 14) * Math.PI * 2;
      const rad = 0.25 + Math.random() * 0.42;
      const ember = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055, 0),
        new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? '#fffbeb' : auraHex,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ember.position.set(
        wx + Math.cos(ang) * rad,
        wy + 0.15 + Math.random() * 1.1,
        Math.sin(ang) * rad
      );
      scene.add(ember);
      debrisPieces.push({
        mesh: ember,
        vx: Math.cos(ang) * 0.014,
        vy: 0.055 + Math.random() * 0.065,
        vz: Math.sin(ang) * 0.014,
        rx: 0.12,
        ry: 0.18,
        life: 32,
        gravity: 0,
      });
    }
  };

  const spawnWallDebris = (xWorld: number) => {
    const dir = xWorld < 0 ? -1 : 1;
    spawnShockwaveRing(xWorld, 1.15, '#fbbf24', true);
    for (let i = 0; i < 16; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.22, 0.22),
        new THREE.MeshToonMaterial({
          color: i % 2 === 0 ? '#57534e' : '#f59e0b',
        })
      );
      mesh.position.set(xWorld, 0.5 + Math.random() * 1.9, (Math.random() - 0.5) * 2.5);
      scene.add(mesh);
      debrisPieces.push({
        mesh,
        vx: dir * (0.04 + Math.random() * 0.08),
        vy: 0.05 + Math.random() * 0.09,
        vz: (Math.random() - 0.5) * 0.07,
        rx: (Math.random() - 0.5) * 0.25,
        ry: (Math.random() - 0.5) * 0.25,
        life: 65,
      });
    }
  };

  // Sharp 4-Point Anime Cross-Star Hitspark Pool
  const sparkPool: THREE.Group[] = [];
  const spikeGeomH = new THREE.OctahedronGeometry(0.06, 0);
  spikeGeomH.scale(3.4, 0.42, 0.42);
  const spikeGeomV = new THREE.OctahedronGeometry(0.06, 0);
  spikeGeomV.scale(0.42, 3.4, 0.42);

  for (let i = 0; i < 40; i += 1) {
    const starGrp = new THREE.Group();
    const matOuter = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const matCore = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const hMesh = new THREE.Mesh(spikeGeomH, matOuter);
    const vMesh = new THREE.Mesh(spikeGeomV, matOuter);
    const coreMesh = new THREE.Mesh(spikeGeomH, matCore);
    coreMesh.scale.setScalar(0.55);
    coreMesh.rotation.z = Math.PI / 4;
    starGrp.add(hMesh, vMesh, coreMesh);
    starGrp.userData.outerMat = matOuter;
    starGrp.visible = false;
    scene.add(starGrp);
    sparkPool.push(starGrp);
  }

  let renderMode: ArenaRenderMode = 'anime';
  let cameraPreset: ArenaCameraPreset = 'arcade';
  let activeStage: ArenaStageId = 'cage';
  let viewWidth = 860;
  let viewHeight = 345;
  let dirtyForceRebuild = false;
  let prevSparkCount = 0;

  let p1Slot: Fighter3DSlot | null = null;
  let p2Slot: Fighter3DSlot | null = null;
  let p1StateSig = '';
  let p2StateSig = '';
  let lastWallTime = performance.now();

  const unsubscribeModels = subscribeCustomModels(() => {
    dirtyForceRebuild = true;
  });

  const applyStageVisuals = () => {
    stageCageGroup.visible = activeStage === 'cage';
    stageShrineGroup.visible = activeStage === 'shrine';
    stageTylonGroup.visible = activeStage === 'tylon';
  };

  const applyRendererSizing = () => {
    scene.environmentIntensity = renderMode === 'anime' ? 0.2 : 0.62;
    if (renderMode === '3d-ps1') {
      renderer.setPixelRatio(1);
      renderer.setSize(384, 160, false);
      canvas.style.imageRendering = 'pixelated';
    } else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(Math.max(320, viewWidth), Math.max(180, viewHeight), false);
      canvas.style.imageRendering = 'auto';
    }
  };
  applyRendererSizing();

  const syncSlot = (
    current: Fighter3DSlot | null,
    prevSig: string,
    fighter: any
  ): { slot: Fighter3DSlot; sig: string } => {
    const flat = renderMode === '3d-ps1';
    const anime = renderMode === 'anime';
    const cleanId = fighter.fighterId === 'bakuryu2' ? 'bakuryu' : fighter.fighterId;
    const hpTag = anime ? `:hp${getHumanoitAnimeLook().headProportion.toFixed(2)}` : '';
    const modeTag = `${flat ? 'ps1' : anime ? 'anime' : 'hd'}${hpTag}`;
    const nextSig = `${cleanId}:${fighter.isBeast ? 'b' : 'h'}:${modeTag}`;
    if (!current || prevSig !== nextSig || dirtyForceRebuild) {
      if (current) {
        scene.remove(current.root);
        disposeObject3D(current.root);
      }
      const next = createFighterSlot3D(
        cleanId,
        Boolean(fighter.isBeast),
        flat,
        undefined,
        anime
      );
      scene.add(next.root);
      return { slot: next, sig: nextSig };
    }
    return { slot: current, sig: prevSig };
  };

  return {
    setMode: (mode: ArenaRenderMode) => {
      if (mode === renderMode) return;
      renderMode = mode;
      dirtyForceRebuild = true;
      applyRendererSizing();
    },
    setCameraPreset: (preset: ArenaCameraPreset) => {
      cameraPreset = preset;
    },
    setStage: (stageId: ArenaStageId) => {
      activeStage = stageId;
      applyStageVisuals();
    },
    resize: (width: number, height: number) => {
      viewWidth = width;
      viewHeight = height;
      camera.aspect = Math.max(0.5, width / Math.max(1, height));
      camera.updateProjectionMatrix();
      applyRendererSizing();
    },
    renderFrame: (match: any) => {
      if (!match || renderMode === '2d') return;
      const now = performance.now();
      const dtSec = Math.min(0.05, (now - lastWallTime) / 1000);
      lastWallTime = now;
      const timeSec = now / 1000;

      const s1 = syncSlot(p1Slot, p1StateSig, match.p1);
      p1Slot = s1.slot;
      p1StateSig = s1.sig;
      const s2 = syncSlot(p2Slot, p2StateSig, match.p2);
      p2Slot = s2.slot;
      p2StateSig = s2.sig;
      dirtyForceRebuild = false;

      const x1 = mapX(match.p1.x);
      const y1 = mapY(match.p1.y);
      const x2 = mapX(match.p2.x);
      const y2 = mapY(match.p2.y);

      p1Slot.root.position.set(x1, y1, 0.08);
      p2Slot.root.position.set(x2, y2, -0.08);
      p1Slot.shadowMesh.position.y = Math.max(-2, -y1 + 0.014);
      p2Slot.shadowMesh.position.y = Math.max(-2, -y2 + 0.014);
      p1Slot.shadowMesh.visible = Math.abs(x1) <= WORLD_HALF_SPAN + 0.1;
      p2Slot.shadowMesh.visible = Math.abs(x2) <= WORLD_HALF_SPAN + 0.1;

      poseFighterSlot3D(p1Slot, match.p1, timeSec, dtSec);
      poseFighterSlot3D(p2Slot, match.p2, timeSec, dtSec);

      // Animate drifting petals in Shrine stage
      if (activeStage === 'shrine') {
        const posAttr = petalGeom.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < petalCount; i += 1) {
          let py = posAttr.getY(i) - dtSec * 0.45;
          let px = posAttr.getX(i) + Math.sin(timeSec * 1.6 + i) * dtSec * 0.35;
          if (py < 0.05) {
            py = 3.9;
            px = (Math.random() - 0.5) * 11;
          }
          posAttr.setXY(i, px, py);
        }
        posAttr.needsUpdate = true;
      }

      // Trigger 3D BEASTORIZE! Bio-Energy Pillar & Rising Embers on fresh transformation
      const p1NowBeast = Boolean(match.p1.isBeast);
      const p2NowBeast = Boolean(match.p2.isBeast);
      if ((p1NowBeast && !wasP1Beast) || (match.p1.state === 'transform' && match.p1.stateFrame === 1)) {
        spawnBeastorizeBurst(x1, y1, p1Slot.eyeGlowColor || '#f59e0b');
      }
      if ((p2NowBeast && !wasP2Beast) || (match.p2.state === 'transform' && match.p2.stateFrame === 1)) {
        spawnBeastorizeBurst(x2, y2, p2Slot.eyeGlowColor || '#ef4444');
      }
      wasP1Beast = p1NowBeast;
      wasP2Beast = p2NowBeast;

      // Dynamic Beast Lighting & Super-Freeze Dimming
      p1Light.color.set(p1Slot.eyeGlowColor || '#f59e0b');
      p1Light.position.set(x1, y1 + 1.2, 1.0);
      p1Light.intensity = p1NowBeast ? (match.p1.state === 'transform' ? 4.4 : 2.8) : 0.45;
      p2Light.color.set(p2Slot.eyeGlowColor || '#ef4444');
      p2Light.position.set(x2, y2 + 1.2, 1.0);
      p2Light.intensity = p2NowBeast ? (match.p2.state === 'transform' ? 4.4 : 2.8) : 0.45;

      const inSuper = (match.superFreeze || 0) > 0;
      const stageBg =
        activeStage === 'shrine' ? '#0c0f24' : activeStage === 'tylon' ? '#051319' : '#120a0d';
      (scene.background as THREE.Color).set(inSuper ? '#040103' : stageBg);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set(inSuper ? '#040103' : stageBg);
      }
      hemiLight.intensity = inSuper ? 0.45 : 1.15;
      keyLight.intensity = inSuper ? 0.9 : 2.45;

      // Destructible Left/Right Walls + Debris
      leftWall.grp.visible = !match.leftWallBroken;
      rightWall.grp.visible = !match.rightWallBroken;
      if (!match.leftWallBroken) {
        const lRatio = (match.leftWallHp ?? 256) / 256;
        leftWall.barMat.color.set(lRatio > 0.5 ? '#f59e0b' : '#ef4444');
        leftWall.grp.rotation.z = lRatio < 0.6 ? (1 - lRatio) * 0.14 : 0;
      } else if (!wasLeftBroken) {
        spawnWallDebris(-WORLD_HALF_SPAN - 0.22);
      }
      wasLeftBroken = Boolean(match.leftWallBroken);

      if (!match.rightWallBroken) {
        const rRatio = (match.rightWallHp ?? 256) / 256;
        rightWall.barMat.color.set(rRatio > 0.5 ? '#f59e0b' : '#ef4444');
        rightWall.grp.rotation.z = rRatio < 0.6 ? -(1 - rRatio) * 0.14 : 0;
      } else if (!wasRightBroken) {
        spawnWallDebris(WORLD_HALF_SPAN + 0.22);
      }
      wasRightBroken = Boolean(match.rightWallBroken);

      for (let i = debrisPieces.length - 1; i >= 0; i -= 1) {
        const d = debrisPieces[i];
        d.mesh.position.x += d.vx;
        d.mesh.position.y += d.vy;
        d.mesh.position.z += d.vz;
        d.vy -= d.gravity ?? 0.008;
        d.mesh.rotation.x += d.rx;
        d.mesh.rotation.y += d.ry;
        d.life -= 1;
        if (d.life <= 0) {
          scene.remove(d.mesh);
          disposeObject3D(d.mesh);
          debrisPieces.splice(i, 1);
        }
      }

      for (let i = beastPillars.length - 1; i >= 0; i -= 1) {
        const bp = beastPillars[i];
        bp.life -= 1;
        const prog = 1 - bp.life / bp.maxLife;
        bp.group.rotation.y += 0.22;
        bp.group.scale.set(0.75 + prog * 1.65, 1.0 + prog * 0.35, 0.75 + prog * 1.65);
        bp.outerMat.opacity = Math.max(0, (1 - prog) * 0.62);
        bp.coreMat.opacity = Math.max(0, (1 - prog * 1.15) * 0.88);
        if (bp.life <= 0) {
          scene.remove(bp.group);
          disposeObject3D(bp.group);
          beastPillars.splice(i, 1);
        }
      }

      // Sync Anime Cross-Star Hitsparks + Burst Shockwave Ring on Fresh Heavy Impact
      const sparks = Array.isArray(match.sparks) ? match.sparks : [];
      if (sparks.length >= prevSparkCount + 6 && sparks[0]) {
        const first = sparks[sparks.length - 1];
        spawnShockwaveRing(mapX(first.x), Math.max(0.2, mapY(first.y)), first.color || '#fbbf24', true);
      }
      prevSparkCount = sparks.length;

      for (let i = 0; i < sparkPool.length; i += 1) {
        const sg = sparkPool[i];
        if (i < sparks.length) {
          const s = sparks[i];
          sg.visible = true;
          sg.position.set(mapX(s.x), mapY(s.y), ((i % 3) - 1) * 0.14 + 0.12);
          (sg.userData.outerMat as THREE.MeshBasicMaterial).color.set(s.color || '#f59e0b');
          const sc = 0.72 + (s.life / 18) * 1.35;
          sg.scale.setScalar(sc);
          sg.rotation.z = (i * 0.55) + s.life * 0.14;
        } else {
          sg.visible = false;
        }
      }

      for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = shockwaves[i];
        sw.life -= 1;
        const progress = 1 - sw.life / sw.maxLife;
        sw.mesh.scale.setScalar(1 + progress * 4.2);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - progress) * 0.85);
        if (sw.life <= 0) {
          scene.remove(sw.mesh);
          disposeObject3D(sw.mesh);
          shockwaves.splice(i, 1);
        }
      }

      // Close-Up Arcade Camera Tracking + Shake
      const midX = (x1 + x2) * 0.5;
      const dist = Math.abs(x1 - x2);
      const baseZ = cameraPreset === 'close' ? 3.2 : cameraPreset === 'wide' ? 6.1 : 3.98;
      const targetZ = Math.min(6.9, Math.max(3.1, baseZ + dist * 0.42)) - (inSuper ? 0.85 : 0);
      const targetY = cameraPreset === 'close' ? 1.04 : 1.15;

      const shakeX = (match.shakeFrames || 0) > 0 ? (Math.random() - 0.5) * 0.2 : 0;
      const shakeY = (match.shakeFrames || 0) > 0 ? (Math.random() - 0.5) * 0.14 : 0;

      camera.position.x += (midX * 0.9 - camera.position.x) * 0.16;
      camera.position.y += (targetY - camera.position.y) * 0.16;
      camera.position.z += (targetZ - camera.position.z) * 0.16;
      camera.position.x += shakeX;
      camera.position.y += shakeY;
      camera.lookAt(midX * 0.88, 0.98, 0);

      renderer.render(scene, camera);
    },
    projectBox: (box: ArenaBoxRect, worldZ = 0) => {
      if (!box || renderMode === '2d') return box;
      camera.updateMatrixWorld();
      const v0 = new THREE.Vector3(mapX(box.x), mapY(box.y), worldZ).project(camera);
      const v1 = new THREE.Vector3(mapX(box.x + box.w), mapY(box.y + box.h), worldZ).project(camera);
      const sx0 = (v0.x * 0.5 + 0.5) * ARENA_WIDTH;
      const sy0 = (-v0.y * 0.5 + 0.5) * ARENA_HEIGHT;
      const sx1 = (v1.x * 0.5 + 0.5) * ARENA_WIDTH;
      const sy1 = (-v1.y * 0.5 + 0.5) * ARENA_HEIGHT;
      return {
        x: Math.round(Math.min(sx0, sx1)),
        y: Math.round(Math.min(sy0, sy1)),
        w: Math.max(2, Math.round(Math.abs(sx1 - sx0))),
        h: Math.max(2, Math.round(Math.abs(sy1 - sy0))),
        hitLevel: box.hitLevel,
      };
    },
    dispose: () => {
      arenaDisposed = true;
      unsubscribeModels();
      if (p1Slot) {
        scene.remove(p1Slot.root);
        disposeObject3D(p1Slot.root);
      }
      if (p2Slot) {
        scene.remove(p2Slot.root);
        disposeObject3D(p2Slot.root);
      }
      for (const d of debrisPieces) {
        scene.remove(d.mesh);
        disposeObject3D(d.mesh);
      }
      for (const sw of shockwaves) {
        scene.remove(sw.mesh);
        disposeObject3D(sw.mesh);
      }
      for (const bp of beastPillars) {
        scene.remove(bp.group);
        disposeObject3D(bp.group);
      }
      floorTex.dispose();
      chainlinkTex.dispose();
      backdropCageTex.dispose();
      backdropShrineTex.dispose();
      backdropTylonTex.dispose();
      petalGeom.dispose();
      spikeGeomH.dispose();
      spikeGeomV.dispose();
      envRT?.dispose();
      pmremGenerator?.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    },
  };
}
