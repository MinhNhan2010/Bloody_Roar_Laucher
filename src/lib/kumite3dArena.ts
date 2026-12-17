import * as THREE from 'three';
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
  resize: (width: number, height: number) => void;
  renderFrame: (match: any) => void;
  dispose: () => void;
}

const WORLD_HALF_SPAN = 5.4;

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
    ctx.fillStyle = '#181415';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle stone grid tiles
    ctx.strokeStyle = '#2d2526';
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
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 150, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b88';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(256, 256, 108, 0, Math.PI * 2);
    ctx.stroke();

    // Scratch / Beast claw marks in center
    ctx.strokeStyle = '#dc2626aa';
    ctx.lineWidth = 5;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(200 + i * 24, 195);
      ctx.lineTo(260 + i * 24, 315);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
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
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c090a');
  scene.fog = new THREE.Fog('#0c090a', 14, 34);

  const camera = new THREE.PerspectiveCamera(42, 860 / 330, 0.1, 80);
  camera.position.set(0, 2.25, 8.8);

  // Studio Fighting Stage Lighting
  const hemiLight = new THREE.HemisphereLight('#f8fafc', '#1c1210', 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff7ed', 2.1);
  keyLight.position.set(2.5, 9.5, 6.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 25;
  keyLight.shadow.camera.left = -7.5;
  keyLight.shadow.camera.right = 7.5;
  keyLight.shadow.camera.top = 5;
  keyLight.shadow.camera.bottom = -3;
  scene.add(keyLight);

  const rimCrimson = new THREE.DirectionalLight('#ef4444', 1.15);
  rimCrimson.position.set(-7, 4, -5);
  scene.add(rimCrimson);

  const rimAmber = new THREE.DirectionalLight('#f59e0b', 0.95);
  rimAmber.position.set(7, 4, -5);
  scene.add(rimAmber);

  const p1Light = new THREE.PointLight('#f59e0b', 0, 4.5);
  const p2Light = new THREE.PointLight('#ef4444', 0, 4.5);
  scene.add(p1Light, p2Light);

  // Octagonal Elevated Arena Platform
  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  const floorTex = makeFloorTexture();
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(11.3, 0.36, 5.8),
    [
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.45, metalness: 0.15 }),
      new THREE.MeshStandardMaterial({ color: '#09090b' }),
      new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.6 }),
    ]
  );
  deck.position.y = -0.18;
  deck.receiveShadow = true;
  stageGroup.add(deck);

  // Deep Abyssal Sub-Floor
  const abyss = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 40),
    new THREE.MeshStandardMaterial({ color: '#070506', roughness: 0.95 })
  );
  abyss.rotation.x = -Math.PI / 2;
  abyss.position.y = -2.8;
  stageGroup.add(abyss);

  // Background Colosseum / Cage Pillars + Glowing Strips
  for (let i = -3; i <= 3; i += 1) {
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 7.5, 0.45),
      new THREE.MeshStandardMaterial({ color: '#272022', roughness: 0.7, metalness: 0.2 })
    );
    pillar.position.set(i * 2.35, 3.0, -4.6);
    stageGroup.add(pillar);

    const torch = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.4, 0.08),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#dc2626' : '#f59e0b' })
    );
    torch.position.set(i * 2.35, 2.3, -4.35);
    stageGroup.add(torch);
  }

  // Hazard floor perimeter strips
  for (const zEdge of [-2.75, 2.75]) {
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(11.3, 0.05, 0.14),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#b45309', emissiveIntensity: 0.35 })
    );
    trim.position.set(0, 0.01, zEdge);
    stageGroup.add(trim);
  }

  // Destructible Cage Walls (Left & Right)
  const buildWallGroup = (xPos: number) => {
    const grp = new THREE.Group();
    grp.position.set(xPos, 0, 0);
    for (const zPost of [-2.0, 0, 2.0]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.12, 2.9, 10),
        new THREE.MeshStandardMaterial({ color: '#52525b', metalness: 0.75, roughness: 0.3 })
      );
      post.position.set(0, 1.45, zPost);
      post.castShadow = true;
      grp.add(post);
    }
    const barMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.35,
    });
    for (let h = 0.55; h <= 2.4; h += 0.6) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 4.2), barMat);
      rail.position.set(0, h, 0);
      grp.add(rail);
    }
    const barrierGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(4.1, 2.7),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    barrierGlass.rotation.y = Math.PI / 2;
    barrierGlass.position.set(0, 1.35, 0);
    grp.add(barrierGlass);
    scene.add(grp);
    return { grp, barMat };
  };

  const leftWall = buildWallGroup(-WORLD_HALF_SPAN - 0.28);
  const rightWall = buildWallGroup(WORLD_HALF_SPAN + 0.28);
  let wasLeftBroken = false;
  let wasRightBroken = false;
  const debrisPieces: DebrisPiece[] = [];

  const spawnWallDebris = (xWorld: number) => {
    const dir = xWorld < 0 ? -1 : 1;
    for (let i = 0; i < 14; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.24, 0.24),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#78716c' : '#f59e0b', roughness: 0.6 })
      );
      mesh.position.set(xWorld, 0.5 + Math.random() * 2.0, (Math.random() - 0.5) * 2.8);
      scene.add(mesh);
      debrisPieces.push({
        mesh,
        vx: dir * (0.04 + Math.random() * 0.09),
        vy: 0.05 + Math.random() * 0.1,
        vz: (Math.random() - 0.5) * 0.08,
        rx: (Math.random() - 0.5) * 0.25,
        ry: (Math.random() - 0.5) * 0.25,
        life: 65,
      });
    }
  };

  // 3D Impact Spark Pool
  const sparkPool: THREE.Mesh[] = [];
  const sparkGeom = new THREE.OctahedronGeometry(0.09, 0);
  for (let i = 0; i < 40; i += 1) {
    const m = new THREE.Mesh(sparkGeom, new THREE.MeshBasicMaterial({ color: '#f59e0b' }));
    m.visible = false;
    scene.add(m);
    sparkPool.push(m);
  }

  let renderMode: ArenaRenderMode = '3d-hd';
  let cameraPreset: ArenaCameraPreset = 'arcade';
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

      p1Slot.root.position.set(x1, y1, 0.1);
      p2Slot.root.position.set(x2, y2, -0.1);
      // Keep floor shadows anchored at Y=0 even while jumping unless knocked out of bounds
      p1Slot.shadowMesh.position.y = Math.max(-2, -y1 + 0.014);
      p2Slot.shadowMesh.position.y = Math.max(-2, -y2 + 0.014);
      p1Slot.shadowMesh.visible = Math.abs(x1) <= WORLD_HALF_SPAN + 0.1;
      p2Slot.shadowMesh.visible = Math.abs(x2) <= WORLD_HALF_SPAN + 0.1;

      poseFighterSlot3D(p1Slot, match.p1, timeSec, dtSec);
      poseFighterSlot3D(p2Slot, match.p2, timeSec, dtSec);

      // Dynamic Beast / Clash lighting
      p1Light.position.set(x1, y1 + 1.2, 1.0);
      p1Light.intensity = match.p1.isBeast ? 2.4 : 0.35;
      p2Light.position.set(x2, y2 + 1.2, 1.0);
      p2Light.intensity = match.p2.isBeast ? 2.4 : 0.35;

      // Super-Freeze Beast Drive blackout
      const inSuper = (match.superFreeze || 0) > 0;
      (scene.background as THREE.Color).set(inSuper ? '#040103' : '#0c090a');
      hemiLight.intensity = inSuper ? 0.35 : 1.15;
      keyLight.intensity = inSuper ? 0.65 : 2.1;

      // Destructible Left/Right Walls + Debris
      leftWall.grp.visible = !match.leftWallBroken;
      rightWall.grp.visible = !match.rightWallBroken;
      if (!match.leftWallBroken) {
        const lRatio = (match.leftWallHp ?? 256) / 256;
        leftWall.barMat.color.set(lRatio > 0.5 ? '#f59e0b' : '#ef4444');
        leftWall.grp.rotation.z = lRatio < 0.6 ? (1 - lRatio) * 0.14 : 0;
      } else if (!wasLeftBroken) {
        spawnWallDebris(-WORLD_HALF_SPAN - 0.25);
      }
      wasLeftBroken = Boolean(match.leftWallBroken);

      if (!match.rightWallBroken) {
        const rRatio = (match.rightWallHp ?? 256) / 256;
        rightWall.barMat.color.set(rRatio > 0.5 ? '#f59e0b' : '#ef4444');
        rightWall.grp.rotation.z = rRatio < 0.6 ? -(1 - rRatio) * 0.14 : 0;
      } else if (!wasRightBroken) {
        spawnWallDebris(WORLD_HALF_SPAN + 0.25);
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

      // Sync 3D Sparks with simulation sparks
      const sparks = Array.isArray(match.sparks) ? match.sparks : [];
      for (let i = 0; i < sparkPool.length; i += 1) {
        const sm = sparkPool[i];
        if (i < sparks.length) {
          const s = sparks[i];
          sm.visible = true;
          sm.position.set(mapX(s.x), mapY(s.y), (i % 3 - 1) * 0.18);
          (sm.material as THREE.MeshBasicMaterial).color.set(s.color || '#f59e0b');
          const sc = 0.6 + (s.life / 18) * 1.1;
          sm.scale.setScalar(sc);
          sm.rotation.x += 0.2;
          sm.rotation.y += 0.3;
        } else {
          sm.visible = false;
        }
      }

      // Dynamic Arcade Camera Tracking + Shake
      const midX = (x1 + x2) * 0.5;
      const dist = Math.abs(x1 - x2);
      const baseZ = cameraPreset === 'close' ? 5.6 : cameraPreset === 'wide' ? 9.8 : 6.4;
      const targetZ = Math.min(12.2, Math.max(4.8, baseZ + dist * 0.58)) - (inSuper ? 1.4 : 0);
      const targetY = cameraPreset === 'close' ? 1.35 : 1.75;

      const shakeX = (match.shakeFrames || 0) > 0 ? (Math.random() - 0.5) * 0.24 : 0;
      const shakeY = (match.shakeFrames || 0) > 0 ? (Math.random() - 0.5) * 0.18 : 0;

      camera.position.x += (midX * 0.85 - camera.position.x) * 0.14;
      camera.position.y += (targetY - camera.position.y) * 0.14;
      camera.position.z += (targetZ - camera.position.z) * 0.14;
      camera.position.x += shakeX;
      camera.position.y += shakeY;
      camera.lookAt(midX * 0.72, 1.05, 0);

      renderer.render(scene, camera);
    },
    dispose: () => {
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
      sparkGeom.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    },
  };
}
