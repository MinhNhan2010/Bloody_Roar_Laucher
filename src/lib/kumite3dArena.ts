import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ARENA_LEFT, ARENA_RIGHT, GROUND_Y } from '../../shared/kumiteEngine.js';
import { subscribeCustomModels } from './customModelStore';
import {
  Fighter3DSlot,
  createFighterSlot3D,
  disposeObject3D,
  poseFighterSlot3D,
} from './kumite3dBuilder';

export type ArenaRenderMode = '3d-hd' | '3d-ps1' | '2d';
export type ArenaCameraPreset = 'arcade' | 'close' | 'wide';
export type ArenaStageId = 'cage' | 'shrine' | 'tylon';

interface DebrisPiece {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

export interface Kumite3DController {
  setMode: (mode: ArenaRenderMode) => void;
  setCameraPreset: (preset: ArenaCameraPreset) => void;
  setStage: (stageId: ArenaStageId) => void;
  resize: (width: number, height: number) => void;
  renderFrame: (match: any) => void;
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

function makeFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 265);
    grad.addColorStop(0, '#2a2023');
    grad.addColorStop(1, '#151012');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Metallic stone grid tiles
    ctx.strokeStyle = '#3b3033';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Center Zoanthrope Crimson Ring & Emblem
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(256, 256, 154, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b99';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 256, 112, 0, Math.PI * 2);
    ctx.stroke();

    // Triple Beast Claw emblem in center
    ctx.strokeStyle = '#ef4444cc';
    ctx.lineWidth = 6;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(196 + i * 26, 190);
      ctx.lineTo(262 + i * 26, 322);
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
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 3;
    for (let i = -128; i <= 256; i += 24) {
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
  tex.repeat.set(3, 2);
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
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#120b0d');
  scene.fog = new THREE.Fog('#120b0d', 11, 28);

  // PMREM Studio Reflections for crisp armor/claws/wet floor highlights
  let pmremGenerator: THREE.PMREMGenerator | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  try {
    pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.65;
  } catch {
    // Graceful fallback without PMREM if environment texture allocation fails
  }

  // Close-Up Arcade Framing Camera
  const camera = new THREE.PerspectiveCamera(34, 860 / 330, 0.1, 80);
  camera.position.set(0, 1.16, 4.4);

  // Studio Fighting Stage Lighting
  const hemiLight = new THREE.HemisphereLight('#f8fafc', '#1c1210', 1.25);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff7ed', 2.25);
  keyLight.position.set(2.2, 8.5, 6.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 22;
  keyLight.shadow.camera.left = -6.0;
  keyLight.shadow.camera.right = 6.0;
  keyLight.shadow.camera.top = 4.5;
  keyLight.shadow.camera.bottom = -2.5;
  scene.add(keyLight);

  const rimCrimson = new THREE.DirectionalLight('#ef4444', 1.25);
  rimCrimson.position.set(-6, 4, -4);
  scene.add(rimCrimson);

  const rimAmber = new THREE.DirectionalLight('#f59e0b', 1.05);
  rimAmber.position.set(6, 4, -4);
  scene.add(rimAmber);

  const p1Light = new THREE.PointLight('#f59e0b', 0, 4.5);
  const p2Light = new THREE.PointLight('#ef4444', 0, 4.5);
  scene.add(p1Light, p2Light);

  // Elevated Reflective Fighting Stage Platform
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const floorTex = makeFloorTexture();
  const chainlinkTex = makeChainlinkTexture();

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_HALF_SPAN * 2 + 0.65, 0.36, 5.2),
    [
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.55, metalness: 0.25 }),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.55, metalness: 0.25 }),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.34, metalness: 0.28 }),
      new THREE.MeshStandardMaterial({ color: '#09090b' }),
      new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.45, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.55 }),
    ]
  );
  deck.position.y = -0.18;
  deck.receiveShadow = true;
  stageGroup.add(deck);

  // Deep Sub-Floor
  const abyss = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 42),
    new THREE.MeshStandardMaterial({ color: '#090708', roughness: 0.92 })
  );
  abyss.rotation.x = -Math.PI / 2;
  abyss.position.y = -2.4;
  stageGroup.add(abyss);

  // Hazard floor perimeter strips
  for (const zEdge of [-2.48, 2.48]) {
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(WORLD_HALF_SPAN * 2 + 0.65, 0.055, 0.14),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#b45309',
        emissiveIntensity: 0.4,
        roughness: 0.3,
        metalness: 0.5,
      })
    );
    trim.position.set(0, 0.015, zEdge);
    stageGroup.add(trim);
  }

  // === Stage 1: Lồng Thép Ngầm BR3 ('cage') ===
  const stageCageGroup = new THREE.Group();
  for (let i = -3; i <= 3; i += 1) {
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 7.2, 0.42),
      new THREE.MeshStandardMaterial({ color: '#272022', roughness: 0.5, metalness: 0.55 })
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
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  backFence.position.set(0, 1.75, -2.52);
  stageCageGroup.add(backFence);

  const trussBeam = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 0.24, 0.28),
    new THREE.MeshStandardMaterial({ color: '#3f3f46', metalness: 0.8, roughness: 0.35 })
  );
  trussBeam.position.set(0, 3.55, -2.5);
  trussBeam.userData.scultaReplace = true;
  stageCageGroup.add(trussBeam);

  for (const fx of [-2.4, 0, 2.4]) {
    const spotCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 3.6, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: fx === 0 ? '#ef4444' : '#fbbf24',
        transparent: true,
        opacity: 0.09,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    spotCone.position.set(fx, 1.9, -1.6);
    stageCageGroup.add(spotCone);
  }
  scene.add(stageCageGroup);

  // === Stage 2: Võ Đường Đêm Trăng BR2 ('shrine') ===
  const stageShrineGroup = new THREE.Group();
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.65, 32),
    new THREE.MeshBasicMaterial({ color: '#fef3c7' })
  );
  moonDisc.position.set(0, 3.0, -7.2);
  stageShrineGroup.add(moonDisc);

  const moonGlow = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 32),
    new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  moonGlow.position.set(0, 3.0, -7.25);
  stageShrineGroup.add(moonGlow);

  // Torii / Dojo Pillars & Warm Lanterns
  for (const sx of [-2.8, 2.8]) {
    const woodPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 5.2, 12),
      new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.5 })
    );
    woodPillar.position.set(sx, 2.4, -3.4);
    woodPillar.userData.scultaReplace = true;
    stageShrineGroup.add(woodPillar);

    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.36, 0.24),
      new THREE.MeshBasicMaterial({ color: '#fbbf24' })
    );
    lantern.position.set(sx * 0.72, 1.65, -2.55);
    lantern.userData.scultaReplace = true;
    stageShrineGroup.add(lantern);
  }
  const toriiTop = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.28, 0.32),
    new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45 })
  );
  toriiTop.position.set(0, 4.35, -3.4);
  toriiTop.userData.scultaReplace = true;
  stageShrineGroup.add(toriiTop);
  stageShrineGroup.visible = false;
  scene.add(stageShrineGroup);

  // === Stage 3: Phòng Thí Nghiệm Tylon BR4 ('tylon') ===
  const stageTylonGroup = new THREE.Group();
  for (let i = -2; i <= 2; i += 1) {
    if (i === 0) continue;
    const tubeGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 3.4, 16),
      new THREE.MeshBasicMaterial({
        color: '#2dd4bf',
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
      })
    );
    tubeGlass.position.set(i * 1.9, 1.7, -3.6);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.85, roughness: 0.25 })
    );
    cap.position.set(i * 1.9, 3.45, -3.6);
    tubeGlass.userData.scultaReplace = true;
    cap.userData.scultaReplace = true;
    stageTylonGroup.add(tubeGlass, cap);
  }
  const bioRing = new THREE.Mesh(
    new THREE.BoxGeometry(10.8, 0.1, 0.12),
    new THREE.MeshBasicMaterial({ color: '#14b8a6' })
  );
  bioRing.position.set(0, 2.75, -2.55);
  stageTylonGroup.add(bioRing);
  stageTylonGroup.visible = false;
  scene.add(stageTylonGroup);

  // Sculta-generated stage props (assets/sculta/*.sculta -> public/models/arena/*.glb).
  // Loaded asynchronously; when a set loads, the primitive placeholders it replaces are
  // hidden while effects (spot cones, moon, chain-link, bio ring) stay. Silent fallback.
  let arenaDisposed = false;
  const scultaLoader = new GLTFLoader();
  const loadScultaStageProps = (group: THREE.Group, stageId: ArenaStageId) => {
    scultaLoader.load(
      `/models/arena/stage_${stageId}.glb`,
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
          for (const mt of mats) {
            const std = mt as THREE.MeshStandardMaterial;
            if (std && std.transparent) std.depthWrite = false;
          }
        });
        for (const child of [...group.children]) {
          if (child.userData.scultaReplace) child.visible = false;
        }
        group.add(gltf.scene);
      },
      undefined,
      () => {
        /* keep primitive placeholders */
      }
    );
  };
  loadScultaStageProps(stageCageGroup, 'cage');
  loadScultaStageProps(stageShrineGroup, 'shrine');
  loadScultaStageProps(stageTylonGroup, 'tylon');

  // Destructible Cage Walls (Left & Right)
  const buildWallGroup = (xPos: number) => {
    const grp = new THREE.Group();
    grp.position.set(xPos, 0, 0);
    for (const zPost of [-1.85, 0, 1.85]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.115, 2.6, 10),
        new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.8, roughness: 0.28 })
      );
      post.position.set(0, 1.3, zPost);
      post.castShadow = true;
      grp.add(post);
    }
    const barMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.45,
      metalness: 0.55,
      roughness: 0.3,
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
        opacity: 0.32,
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
  const debrisPieces: DebrisPiece[] = [];

  const spawnWallDebris = (xWorld: number) => {
    const dir = xWorld < 0 ? -1 : 1;
    for (let i = 0; i < 14; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.22, 0.22),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? '#78716c' : '#f59e0b',
          roughness: 0.5,
          metalness: 0.4,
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

  // 3D Impact Spark Pool
  const sparkPool: THREE.Mesh[] = [];
  const sparkGeom = new THREE.OctahedronGeometry(0.085, 0);
  for (let i = 0; i < 40; i += 1) {
    const m = new THREE.Mesh(
      sparkGeom,
      new THREE.MeshBasicMaterial({ color: '#f59e0b', blending: THREE.AdditiveBlending })
    );
    m.visible = false;
    scene.add(m);
    sparkPool.push(m);
  }

  let renderMode: ArenaRenderMode = '3d-hd';
  let cameraPreset: ArenaCameraPreset = 'arcade';
  let activeStage: ArenaStageId = 'cage';
  let viewWidth = 860;
  let viewHeight = 330;
  let dirtyForceRebuild = false;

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
    const cleanId = fighter.fighterId === 'bakuryu2' ? 'bakuryu' : fighter.fighterId;
    const nextSig = `${cleanId}:${fighter.isBeast ? 'b' : 'h'}:${flat ? 'ps1' : 'hd'}`;
    if (!current || prevSig !== nextSig || dirtyForceRebuild) {
      if (current) {
        scene.remove(current.root);
        disposeObject3D(current.root);
      }
      const next = createFighterSlot3D(cleanId, Boolean(fighter.isBeast), flat);
      scene.add(next.root);
      return { slot: next, sig: nextSig };
    }
    return { slot: current, sig: prevSig };
  };

  return {
    setMode: (mode: ArenaRenderMode) => {
      if (mode === renderMode) return;
      const flatChanged = (mode === '3d-ps1') !== (renderMode === '3d-ps1');
      renderMode = mode;
      if (flatChanged) dirtyForceRebuild = true;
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

      // Dynamic Beast / Stage Lighting & Super-Freeze
      p1Light.position.set(x1, y1 + 1.2, 1.0);
      p1Light.intensity = match.p1.isBeast ? 2.5 : 0.4;
      p2Light.position.set(x2, y2 + 1.2, 1.0);
      p2Light.intensity = match.p2.isBeast ? 2.5 : 0.4;

      const inSuper = (match.superFreeze || 0) > 0;
      const stageBg =
        activeStage === 'shrine' ? '#0b1124' : activeStage === 'tylon' ? '#06181e' : '#120b0d';
      (scene.background as THREE.Color).set(inSuper ? '#040103' : stageBg);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set(inSuper ? '#040103' : stageBg);
      }
      hemiLight.intensity = inSuper ? 0.45 : 1.25;
      keyLight.intensity = inSuper ? 0.8 : 2.25;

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
        d.vy -= 0.008;
        d.mesh.rotation.x += d.rx;
        d.mesh.rotation.y += d.ry;
        d.life -= 1;
        if (d.life <= 0) {
          scene.remove(d.mesh);
          disposeObject3D(d.mesh);
          debrisPieces.splice(i, 1);
        }
      }

      // Sync 3D Sparks
      const sparks = Array.isArray(match.sparks) ? match.sparks : [];
      for (let i = 0; i < sparkPool.length; i += 1) {
        const sm = sparkPool[i];
        if (i < sparks.length) {
          const s = sparks[i];
          sm.visible = true;
          sm.position.set(mapX(s.x), mapY(s.y), ((i % 3) - 1) * 0.18);
          (sm.material as THREE.MeshBasicMaterial).color.set(s.color || '#f59e0b');
          const sc = 0.65 + (s.life / 18) * 1.15;
          sm.scale.setScalar(sc);
          sm.rotation.x += 0.2;
          sm.rotation.y += 0.3;
        } else {
          sm.visible = false;
        }
      }

      // Close-Up Arcade Camera Tracking + Shake
      const midX = (x1 + x2) * 0.5;
      const dist = Math.abs(x1 - x2);
      const baseZ = cameraPreset === 'close' ? 3.25 : cameraPreset === 'wide' ? 6.2 : 4.05;
      const targetZ = Math.min(7.0, Math.max(3.15, baseZ + dist * 0.42)) - (inSuper ? 0.85 : 0);
      const targetY = cameraPreset === 'close' ? 1.04 : 1.16;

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
      floorTex.dispose();
      chainlinkTex.dispose();
      sparkGeom.dispose();
      envRT?.dispose();
      pmremGenerator?.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    },
  };
}
