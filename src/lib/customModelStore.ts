import * as THREE from 'three';
import { unzipSync } from 'fflate';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { inferFighterAndFormFromFilename } from '../../shared/fighterVisualProfiles.js';

export type ModelForm = 'human' | 'beast';

export interface ModelCalibration {
  yawDeg: number;
  pitchDeg: number;
  scaleMult: number;
  yOffset: number;
  unlitMode: boolean;
  doubleSided: boolean;
  alphaCutout: boolean;
}

export interface StoredCustomModelRecord {
  key: string; // `${fighterId}:${form}`
  fighterId: string;
  form: ModelForm;
  fileName: string;
  source: 'user' | 'server';
  buffer: ArrayBuffer;
  calibration: ModelCalibration;
  updatedAt: number;
}

export interface Parsed3DAsset {
  rawRoot: THREE.Group;
  animations: THREE.AnimationClip[];
  hasBothForms: boolean;
  autoPitchSuggestion: number;
  detectedMeshName: string;
}

const DB_NAME = 'br_3d_assets_v1';
const STORE_NAME = 'custom_models';

export const DEFAULT_MODEL_CALIBRATION: ModelCalibration = {
  yawDeg: 90,
  pitchDeg: 0,
  scaleMult: 1.0,
  yOffset: 0,
  unlitMode: false,
  doubleSided: true,
  alphaCutout: true,
};

const modelRecordMap = new Map<string, StoredCustomModelRecord>();
const parsedAssetCache = new Map<string, Parsed3DAsset>();
const listeners = new Set<() => void>();
let initPromise: Promise<void> | null = null;
let serverSynced = false;

export function makeModelKey(fighterId: string, form: ModelForm): string {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId;
  return `${cleanId}:${form}`;
}

function notifyListeners() {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeCustomModels(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveRecordToDb(rec: StoredCustomModelRecord): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteRecordFromDb(key: string): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function mimeForExt(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.bmp':
      return 'image/bmp';
    case '.bin':
      return 'application/octet-stream';
    case '.gltf':
      return 'model/gltf+json';
    case '.glb':
      return 'model/gltf-binary';
    case '.dae':
      return 'model/vnd.collada+xml';
    case '.fbx':
      return 'application/octet-stream';
    default:
      return 'application/octet-stream';
  }
}

function extPriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.glb')) return 4;
  if (lower.endsWith('.gltf')) return 3;
  if (lower.endsWith('.fbx')) return 3;
  if (lower.endsWith('.dae')) return 2;
  if (lower.endsWith('.obj')) return 1;
  return 0;
}

function isBeastFilename(pathStr: string): boolean {
  const stem = (pathStr.split('/').pop() || '').replace(/\.[^.]+$/, '');
  return (
    /\b(beast(\s*form)?|hyper\s*beast|mole|rabbit|wolf|tiger|lion|bat|insect|beetle|leopard|chameleon|chimera|phoenix|penguin|elephant|crow|dragon|boar|gorilla|unborn)\b/i.test(
      stem
    ) && !/\bhuman\b/i.test(stem)
  );
}

function pickBestModelFromZip(
  zipEntries: Record<string, Uint8Array>,
  requestedRole?: ModelForm
): { selectedPath: string; hasBothForms: boolean } {
  const allMeshPaths = Object.keys(zipEntries)
    .filter((p) => !p.startsWith('__MACOSX/') && !p.endsWith('/') && zipEntries[p].byteLength > 0)
    .filter((p) => extPriority(p) > 0);

  if (allMeshPaths.length === 0) {
    throw new Error('File .zip không chứa model 3D (.glb, .gltf, .fbx, .dae hoặc .obj).');
  }

  // Group candidates by top folder so multi-costume archives (Costume 2 / P2) do not collide
  const byDir = new Map<string, string[]>();
  for (const p of allMeshPaths) {
    const idx = p.lastIndexOf('/');
    const dir = idx >= 0 ? p.slice(0, idx) : '';
    const list = byDir.get(dir) || [];
    list.push(p);
    byDir.set(dir, list);
  }

  const rankedDirs = Array.from(byDir.entries()).sort(([dirA, listA], [dirB, listB]) => {
    const penaltyA = /\b(costume\s*[2-9]|p2|2p)\b/i.test(dirA) ? 10 : 0;
    const penaltyB = /\b(costume\s*[2-9]|p2|2p)\b/i.test(dirB) ? 10 : 0;
    const bestExtA = Math.max(...listA.map(extPriority));
    const bestExtB = Math.max(...listB.map(extPriority));
    if (penaltyA !== penaltyB) return penaltyA - penaltyB;
    if (bestExtA !== bestExtB) return bestExtB - bestExtA;
    return dirA.length - dirB.length;
  });

  const bestFiles = rankedDirs[0][1];
  const beastFiles = bestFiles.filter(isBeastFilename);
  const humanFiles = bestFiles.filter((f) => !isBeastFilename(f));
  const hasBothForms = beastFiles.length > 0 && humanFiles.length > 0;

  let pool = bestFiles;
  if (hasBothForms) {
    pool = requestedRole === 'beast' ? beastFiles : humanFiles;
  }

  pool.sort((a, b) => extPriority(b) - extPriority(a) || a.length - b.length);
  return { selectedPath: pool[0], hasBothForms };
}

function measureRawBoxPitchSuggestion(group: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return 0;
  const size = box.getSize(new THREE.Vector3());
  if (size.y < size.z * 0.55 && size.z > 0.2) {
    return -90;
  }
  return 0;
}

function sanitizeMtlText(mtlText: string): string {
  // Some PS2/GC exporters output d 0.0000 which hides every face unless clamped
  return mtlText.replace(/^\s*d\s+0(\.0+)?\s*$/gim, 'd 1.0');
}

export async function parse3DAssetBytes(
  buffer: ArrayBuffer,
  fileName: string,
  requestedRole?: ModelForm
): Promise<Parsed3DAsset> {
  const lower = fileName.toLowerCase();
  const blobUrlsToRevoke: string[] = [];
  const manager = new THREE.LoadingManager();

  const waitTexturesLoaded = () =>
    new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const prevOnLoad = manager.onLoad;
      manager.onLoad = () => {
        prevOnLoad?.();
        done();
      };
      // If textures were already cached/embedded or none triggered onStart, resolve promptly
      setTimeout(done, 400);
    });

  try {
    if (lower.endsWith('.zip')) {
      const entries = unzipSync(new Uint8Array(buffer));
      const { selectedPath, hasBothForms } = pickBestModelFromZip(entries, requestedRole);

      const urlByExactPath = new Map<string, string>();
      const urlByBaseLower = new Map<string, string>();

      for (const [entryPath, bytes] of Object.entries(entries)) {
        if (entryPath.startsWith('__MACOSX/') || entryPath.endsWith('/') || bytes.byteLength === 0) {
          continue;
        }
        const dotIdx = entryPath.lastIndexOf('.');
        const ext = dotIdx >= 0 ? entryPath.slice(dotIdx).toLowerCase() : '';
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const url = URL.createObjectURL(new Blob([copy], { type: mimeForExt(ext) }));
        blobUrlsToRevoke.push(url);
        const normPath = entryPath.replace(/\\/g, '/').replace(/^\.\//, '');
        urlByExactPath.set(normPath, url);
        urlByExactPath.set(normPath.toLowerCase(), url);
        const base = normPath.split('/').pop() || normPath;
        if (!urlByBaseLower.has(base.toLowerCase())) {
          urlByBaseLower.set(base.toLowerCase(), url);
        }
      }

      const selectedDir = selectedPath.includes('/')
        ? selectedPath.slice(0, selectedPath.lastIndexOf('/') + 1)
        : '';

      manager.setURLModifier((rawUrl: string) => {
        if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return rawUrl;
        let decoded = rawUrl;
        try {
          decoded = decodeURIComponent(rawUrl);
        } catch {
          // ignore malformed URI encoding
        }
        const norm = decoded.replace(/\\/g, '/').replace(/^\.\//, '');
        const withDir = `${selectedDir}${norm}`.replace(/\/+/g, '/');
        if (urlByExactPath.has(norm)) return urlByExactPath.get(norm)!;
        if (urlByExactPath.has(norm.toLowerCase())) return urlByExactPath.get(norm.toLowerCase())!;
        if (urlByExactPath.has(withDir)) return urlByExactPath.get(withDir)!;
        if (urlByExactPath.has(withDir.toLowerCase())) return urlByExactPath.get(withDir.toLowerCase())!;
        const base = (norm.split('/').pop() || norm).split('?')[0].toLowerCase();
        if (urlByBaseLower.has(base)) return urlByBaseLower.get(base)!;
        return rawUrl;
      });

      const selectedBytes = entries[selectedPath];
      const texLoadPromise = waitTexturesLoaded();
      const selLower = selectedPath.toLowerCase();
      let rootGroup = new THREE.Group();
      let clips: THREE.AnimationClip[] = [];

      if (selLower.endsWith('.glb') || selLower.endsWith('.gltf')) {
        const loader = new GLTFLoader(manager);
        const dataCopy = selectedBytes.buffer.slice(
          selectedBytes.byteOffset,
          selectedBytes.byteOffset + selectedBytes.byteLength
        ) as ArrayBuffer;
        const payload = selLower.endsWith('.gltf')
          ? new TextDecoder().decode(selectedBytes)
          : dataCopy;
        const gltf = await loader.parseAsync(payload, selectedDir);
        rootGroup.add(gltf.scene);
        clips = gltf.animations || [];
      } else if (selLower.endsWith('.fbx')) {
        const loader = new FBXLoader(manager);
        const dataCopy = selectedBytes.buffer.slice(
          selectedBytes.byteOffset,
          selectedBytes.byteOffset + selectedBytes.byteLength
        ) as ArrayBuffer;
        const fbxGroup = loader.parse(dataCopy, selectedDir);
        rootGroup.add(fbxGroup);
        clips = fbxGroup.animations || [];
      } else if (selLower.endsWith('.dae')) {
        const loader = new ColladaLoader(manager);
        const daeText = new TextDecoder().decode(selectedBytes);
        const collada = loader.parse(daeText, selectedDir);
        if (collada?.scene) rootGroup.add(collada.scene);
        const maybeClips = (collada as unknown as { animations?: THREE.AnimationClip[] })?.animations;
        if (Array.isArray(maybeClips)) clips = maybeClips;
      } else if (selLower.endsWith('.obj')) {
        const objText = new TextDecoder().decode(selectedBytes);
        const mtlCandidateSameStem = selectedPath.replace(/\.obj$/i, '.mtl');
        const mtlPath =
          entries[mtlCandidateSameStem]
            ? mtlCandidateSameStem
            : Object.keys(entries).find(
                (p) => p.startsWith(selectedDir) && p.toLowerCase().endsWith('.mtl')
              ) || '';
        const objLoader = new OBJLoader(manager);
        if (mtlPath && entries[mtlPath]) {
          const mtlLoader = new MTLLoader(manager);
          const mtlText = sanitizeMtlText(new TextDecoder().decode(entries[mtlPath]));
          const materials = mtlLoader.parse(mtlText, selectedDir);
          materials.preload();
          objLoader.setMaterials(materials);
        }
        rootGroup = objLoader.parse(objText);
      }

      await texLoadPromise;
      const autoPitchSuggestion = measureRawBoxPitchSuggestion(rootGroup);
      return {
        rawRoot: rootGroup,
        animations: clips,
        hasBothForms,
        autoPitchSuggestion,
        detectedMeshName: selectedPath.split('/').pop() || selectedPath,
      };
    }

    // Direct single mesh upload (.glb / .gltf / .fbx / .dae / .obj)
    const texLoadPromise = waitTexturesLoaded();
    let rootGroup = new THREE.Group();
    let clips: THREE.AnimationClip[] = [];

    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
      const loader = new GLTFLoader(manager);
      const gltf = await loader.parseAsync(
        lower.endsWith('.gltf') ? new TextDecoder().decode(buffer) : buffer,
        ''
      );
      rootGroup.add(gltf.scene);
      clips = gltf.animations || [];
    } else if (lower.endsWith('.fbx')) {
      const loader = new FBXLoader(manager);
      const fbxGroup = loader.parse(buffer, '');
      rootGroup.add(fbxGroup);
      clips = fbxGroup.animations || [];
    } else if (lower.endsWith('.dae')) {
      const loader = new ColladaLoader(manager);
      const daeText = new TextDecoder().decode(buffer);
      const collada = loader.parse(daeText, '');
      if (collada?.scene) rootGroup.add(collada.scene);
      const maybeClips = (collada as unknown as { animations?: THREE.AnimationClip[] })?.animations;
      if (Array.isArray(maybeClips)) clips = maybeClips;
    } else if (lower.endsWith('.obj')) {
      const objLoader = new OBJLoader(manager);
      rootGroup = objLoader.parse(new TextDecoder().decode(buffer));
    } else {
      throw new Error('Định dạng không hỗ trợ. Hãy chọn file .zip, .glb, .gltf, .fbx, .dae hoặc .obj.');
    }

    await texLoadPromise;
    return {
      rawRoot: rootGroup,
      animations: clips,
      hasBothForms: false,
      autoPitchSuggestion: measureRawBoxPitchSuggestion(rootGroup),
      detectedMeshName: fileName,
    };
  } finally {
    if (blobUrlsToRevoke.length > 0) {
      setTimeout(() => {
        for (const url of blobUrlsToRevoke) {
          URL.revokeObjectURL(url);
        }
      }, 2000);
    }
  }
}

export function prepareNormalizedModelRoot(
  parsed: Parsed3DAsset,
  calibration: ModelCalibration,
  targetHeight: number
): THREE.Group {
  const cloned = cloneSkinned(parsed.rawRoot) as THREE.Group;

  // Inner group rotates around X/Y; outer container positions & scales floor origin cleanly
  const rotGroup = new THREE.Group();
  rotGroup.add(cloned);
  rotGroup.rotation.order = 'YXZ';
  rotGroup.rotation.y = THREE.MathUtils.degToRad(calibration.yawDeg);
  rotGroup.rotation.x = THREE.MathUtils.degToRad(calibration.pitchDeg);
  rotGroup.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rotGroup);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const safeHeight = Math.max(0.01, size.y);
  const uniformScale = (targetHeight / safeHeight) * calibration.scaleMult;

  const normalizedWrapper = new THREE.Group();
  rotGroup.scale.setScalar(uniformScale);
  rotGroup.position.set(
    -center.x * uniformScale,
    -box.min.y * uniformScale + calibration.yOffset,
    -center.z * uniformScale
  );
  normalizedWrapper.add(rotGroup);

  normalizedWrapper.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (bone.isBone) {
      bone.userData.restQuat = bone.quaternion.clone();
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const replaced = mats.map((m) => {
        if (!m) return m;
        const std = m as THREE.MeshStandardMaterial;
        let outMat: THREE.Material = std;
        if (calibration.unlitMode) {
          outMat = new THREE.MeshBasicMaterial({
            color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
            map: std.map || null,
            vertexColors: std.vertexColors,
            transparent: std.transparent,
            opacity: std.opacity > 0.02 ? std.opacity : 1.0,
          });
        } else {
          outMat = std.clone();
          const clonedStd = outMat as THREE.MeshStandardMaterial;
          if (clonedStd.opacity <= 0.02) clonedStd.opacity = 1.0;
          if (typeof clonedStd.roughness === 'number') {
            clonedStd.roughness = Math.min(0.85, Math.max(0.35, clonedStd.roughness));
          }
        }
        outMat.side = calibration.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
        if (calibration.alphaCutout && (std.map || outMat.transparent)) {
          outMat.alphaTest = 0.35;
          outMat.transparent = false;
          outMat.depthWrite = true;
        }
        outMat.needsUpdate = true;
        return outMat;
      });
      mesh.material = Array.isArray(mesh.material) ? replaced : replaced[0];
    }
  });

  return normalizedWrapper;
}

export async function ensureCustomModelsInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const db = await openAssetDb();
    if (db) {
      const records = await new Promise<StoredCustomModelRecord[]>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = () => resolve((req.result || []) as StoredCustomModelRecord[]);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
      for (const rec of records) {
        modelRecordMap.set(rec.key, rec);
        try {
          const parsed = await parse3DAssetBytes(rec.buffer, rec.fileName, rec.form);
          parsedAssetCache.set(rec.key, parsed);
        } catch {
          // Ignore corrupt stored record cleanly
        }
      }
      if (records.length > 0) notifyListeners();
    }
    await syncServerModelsFolder();
  })();
  return initPromise;
}

export async function syncServerModelsFolder(force = false): Promise<void> {
  if ((!force && serverSynced) || typeof fetch === 'undefined') return;
  serverSynced = true;
  try {
    const resp = await fetch('/api/fighter-vault');
    if (!resp.ok) return;
    const data = (await resp.json()) as {
      files?: Array<{ name: string; fighterId: string | null; form: 'human' | 'beast' | 'both' }>;
    };
    const files = data.files || [];
    for (const f of files) {
      const inferred = inferFighterAndFormFromFilename(f.name);
      const fighterId = f.fighterId || inferred.fighterId;
      if (!fighterId) continue;
      const forms: ModelForm[] =
        f.form === 'both' ? ['human', 'beast'] : [f.form === 'beast' ? 'beast' : 'human'];

      // Do not overwrite explicit user overrides; load newly added or forced server files
      const needsLoad = forms.some((fm) => {
        const existing = modelRecordMap.get(makeModelKey(fighterId, fm));
        if (!existing) return true;
        return force && existing.source === 'server' && existing.fileName !== f.name;
      });
      if (!needsLoad) continue;

      const fileResp = await fetch(`/api/fighter-vault/file/${encodeURIComponent(f.name)}`);
      if (!fileResp.ok) continue;
      const buf = await fileResp.arrayBuffer();
      for (const fm of forms) {
        const key = makeModelKey(fighterId, fm);
        const existing = modelRecordMap.get(key);
        if (existing && (!force || existing.source === 'user' || existing.fileName === f.name)) continue;
        const parsed = await parse3DAssetBytes(buf, f.name, fm);
        const rec: StoredCustomModelRecord = {
          key,
          fighterId,
          form: fm,
          fileName: f.name,
          source: 'server',
          buffer: buf,
          calibration: {
            ...DEFAULT_MODEL_CALIBRATION,
            pitchDeg: parsed.autoPitchSuggestion,
          },
          updatedAt: Date.now(),
        };
        modelRecordMap.set(key, rec);
        parsedAssetCache.set(key, parsed);
      }
      notifyListeners();
    }
  } catch {
    // Offline or non-server mode
  }
}

export class SketchfabImportError extends Error {
  isDownloadable?: boolean;
  requiresToken?: boolean;
  embedUrl?: string;
  viewerUrl?: string;

  constructor(
    message: string,
    extra: {
      isDownloadable?: boolean;
      requiresToken?: boolean;
      embedUrl?: string;
      viewerUrl?: string;
    } = {}
  ) {
    super(message);
    this.isDownloadable = extra.isDownloadable;
    this.requiresToken = extra.requiresToken;
    this.embedUrl = extra.embedUrl;
    this.viewerUrl = extra.viewerUrl;
  }
}

export async function importModelFromArrayBuffer(
  fighterId: string,
  form: ModelForm,
  buffer: ArrayBuffer,
  fileName: string,
  source: 'user' | 'server' = 'user'
): Promise<{ importedForms: ModelForm[]; detectedMeshName: string }> {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId;
  const primary = await parse3DAssetBytes(buffer, fileName, form);
  const importedForms: ModelForm[] = [form];

  const storeForm = async (targetForm: ModelForm, parsed: Parsed3DAsset) => {
    const key = makeModelKey(cleanId, targetForm);
    const existingCal = modelRecordMap.get(key)?.calibration;
    const cal: ModelCalibration = existingCal
      ? { ...existingCal }
      : {
          ...DEFAULT_MODEL_CALIBRATION,
          pitchDeg: parsed.autoPitchSuggestion,
        };
    const rec: StoredCustomModelRecord = {
      key,
      fighterId: cleanId,
      form: targetForm,
      fileName,
      source,
      buffer,
      calibration: cal,
      updatedAt: Date.now(),
    };
    modelRecordMap.set(key, rec);
    parsedAssetCache.set(key, parsed);
    await saveRecordToDb(rec);
  };

  await storeForm(form, primary);

  // If the ZIP contained a dual Human+Beast PS2 BR4 pack, auto-populate the sibling slot too
  if (primary.hasBothForms) {
    const otherForm: ModelForm = form === 'human' ? 'beast' : 'human';
    const sibling = await parse3DAssetBytes(buffer, fileName, otherForm);
    await storeForm(otherForm, sibling);
    importedForms.push(otherForm);
  }

  notifyListeners();
  return { importedForms, detectedMeshName: primary.detectedMeshName };
}

export async function importModelFileForFighter(
  fighterId: string,
  form: ModelForm,
  file: File
): Promise<{ importedForms: ModelForm[]; detectedMeshName: string }> {
  const buffer = await file.arrayBuffer();
  return importModelFromArrayBuffer(fighterId, form, buffer, file.name, 'user');
}

export async function importBatchModelFiles(
  files: File[],
  fallbackFighterId: string,
  fallbackForm: ModelForm
): Promise<{ totalFiles: number; importedSlots: number; fightersUpdated: string[] }> {
  let importedSlots = 0;
  const fightersSet = new Set<string>();

  for (const file of files) {
    const inferred = inferFighterAndFormFromFilename(file.name);
    const targetFighterId = inferred.fighterId || fallbackFighterId;
    const targetForm: ModelForm =
      inferred.form === 'beast' ? 'beast' : inferred.form === 'human' ? 'human' : fallbackForm;
    const buffer = await file.arrayBuffer();

    if (typeof fetch !== 'undefined') {
      try {
        const qs = new URLSearchParams({
          fileName: file.name,
          fighterId: targetFighterId,
          form: inferred.form || targetForm,
        });
        await fetch(`/api/fighter-vault/batch-upload?${qs.toString()}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: buffer,
        });
      } catch {
        // Offline mode: local IndexedDB import still succeeds
      }
    }

    const res = await importModelFromArrayBuffer(targetFighterId, targetForm, buffer, file.name, 'user');
    importedSlots += res.importedForms.length;
    if (inferred.form === 'both' && res.importedForms.length === 1) {
      const siblingForm: ModelForm = targetForm === 'human' ? 'beast' : 'human';
      const siblingRes = await importModelFromArrayBuffer(
        targetFighterId,
        siblingForm,
        buffer,
        file.name,
        'user'
      );
      importedSlots += siblingRes.importedForms.length;
    }
    fightersSet.add(targetFighterId);
  }

  return {
    totalFiles: files.length,
    importedSlots,
    fightersUpdated: Array.from(fightersSet),
  };
}

export async function syncModelsFromLocalDownloads(directory?: string): Promise<{
  directory: string;
  importedCount: number;
  imported: Array<{ fileName: string; fighterId: string; form: string }>;
  message?: string;
}> {
  const resp = await fetch('/api/fighter-vault/sync-downloads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(directory ? { directory } : {}),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    directory?: string;
    importedCount?: number;
    imported?: Array<{ fileName: string; fighterId: string; form: string }>;
    message?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Không thể đồng bộ thư mục Downloads.');
  }
  await syncServerModelsFolder(true);
  return {
    directory: data.directory || '',
    importedCount: data.importedCount || 0,
    imported: data.imported || [],
    message: data.message,
  };
}

export async function importOriginalModelFolder(directory: string): Promise<{
  directory: string;
  scanned: number;
  importedCount: number;
  imported: Array<{ fileName: string; fighterId: string; form: string }>;
  skipped: Array<{ file: string; reason: string }>;
}> {
  const resp = await fetch('/api/fighter-vault/import-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ directory }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    directory?: string;
    scanned?: number;
    importedCount?: number;
    imported?: Array<{ fileName: string; fighterId: string; form: string }>;
    skipped?: Array<{ file: string; reason: string }>;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Không thể nhập thư mục model gốc.');
  }
  await syncServerModelsFolder(true);
  return {
    directory: data.directory || directory,
    scanned: data.scanned || 0,
    importedCount: data.importedCount || 0,
    imported: data.imported || [],
    skipped: data.skipped || [],
  };
}

export async function importFromSketchfabApi(params: {
  uidOrUrl: string;
  fighterId: string;
  form: ModelForm;
  apiToken?: string;
}): Promise<{
  importedForms: ModelForm[];
  detectedMeshName: string;
  fileName: string;
  modelName: string;
  author: string;
}> {
  const cleanId = params.fighterId === 'bakuryu2' ? 'bakuryu' : params.fighterId;
  const resp = await fetch('/api/fighter-vault/sketchfab-import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uidOrUrl: params.uidOrUrl,
      fighterId: cleanId,
      form: params.form,
      apiToken: params.apiToken || '',
    }),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    error?: string;
    isDownloadable?: boolean;
    requiresToken?: boolean;
    embedUrl?: string;
    viewerUrl?: string;
    fileName?: string;
    modelName?: string;
    author?: string;
  };
  if (!resp.ok || !payload.fileName) {
    throw new SketchfabImportError(
      payload.error || 'Không thể tải model từ Sketchfab.',
      {
        isDownloadable: payload.isDownloadable,
        requiresToken: payload.requiresToken,
        embedUrl: payload.embedUrl,
        viewerUrl: payload.viewerUrl,
      }
    );
  }

  const dlResp = await fetch(`/api/fighter-vault/file/${encodeURIComponent(payload.fileName)}`);
  if (!dlResp.ok) {
    throw new Error('Đã tải từ Sketchfab nhưng không đọc được file trong thư mục models.');
  }
  const buffer = await dlResp.arrayBuffer();
  const imported = await importModelFromArrayBuffer(
    cleanId,
    params.form,
    buffer,
    payload.fileName,
    'server'
  );
  return {
    ...imported,
    fileName: payload.fileName,
    modelName: payload.modelName || payload.fileName,
    author: payload.author || '',
  };
}

export async function updateCustomModelCalibration(
  fighterId: string,
  form: ModelForm,
  patch: Partial<ModelCalibration>
): Promise<void> {
  const key = makeModelKey(fighterId, form);
  const rec = modelRecordMap.get(key);
  if (!rec) return;
  rec.calibration = { ...rec.calibration, ...patch };
  rec.updatedAt = Date.now();
  await saveRecordToDb(rec);
  notifyListeners();
}

export async function removeCustomModel(fighterId: string, form: ModelForm): Promise<void> {
  const key = makeModelKey(fighterId, form);
  modelRecordMap.delete(key);
  parsedAssetCache.delete(key);
  await deleteRecordFromDb(key);
  notifyListeners();
}

export function getCustomModelEntry(
  fighterId: string,
  form: ModelForm
): { record: StoredCustomModelRecord; parsed: Parsed3DAsset } | null {
  const key = makeModelKey(fighterId, form);
  const record = modelRecordMap.get(key);
  const parsed = parsedAssetCache.get(key);
  if (!record || !parsed) return null;
  return { record, parsed };
}

export function listCustomModelRecords(): StoredCustomModelRecord[] {
  return Array.from(modelRecordMap.values());
}

const builtInDccCache = new Map<string, THREE.Group>();
const builtInDccPending = new Set<string>();

export type BuiltInModelStyle = 'realistic' | 'stylized';
const MODEL_STYLE_KEY = 'br.builtInModelStyle';

export function getBuiltInModelStyle(): BuiltInModelStyle {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(MODEL_STYLE_KEY) === 'stylized') {
      return 'stylized';
    }
  } catch {
    // storage unavailable (private mode) – keep default
  }
  return 'realistic';
}

export function setBuiltInModelStyle(style: BuiltInModelStyle): void {
  try {
    localStorage.setItem(MODEL_STYLE_KEY, style);
  } catch {
    // ignore
  }
  notifyListeners();
}

function prepareBuiltInScene(scene: THREE.Group, realistic: boolean): THREE.Group {
  scene.userData.builtInStyle = realistic ? 'realistic' : 'stylized';
  scene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh || m.isMesh) {
      obj.frustumCulled = false;
      obj.castShadow = true;
      if (m.geometry) {
        m.geometry.userData.sharedCachedGeometry = true;
      }
    }
  });
  return scene;
}

// ---------------------------------------------------------------- signature accessories
// public/models/accessories/<id>_<form>.glb is generated with Sculta by
// scripts/build-accessories.mjs. Each top-level node is named after a BR_* bone and its
// children are bone-local (the realistic rig has identity rest rotations).
const ACCESSORIES_KEY = 'br.accessories';

export function getAccessoriesEnabled(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(ACCESSORIES_KEY) === 'off') return false;
  } catch {
    // storage unavailable – keep default
  }
  return true;
}

export function setAccessoriesEnabled(on: boolean): void {
  try {
    localStorage.setItem(ACCESSORIES_KEY, on ? 'on' : 'off');
  } catch {
    // ignore
  }
  notifyListeners();
}

const BR_ACCESSORY_BONE_ALIASES: Record<string, string[]> = {
  BR_Hips: ['pelvis', 'mixamorigHips', 'J_Bip_C_Hips', 'Hips'],
  BR_Torso: ['spine_02', 'spine_03', 'mixamorigSpine1', 'J_Bip_C_Chest', 'Spine1'],
  BR_Neck: ['neck_01', 'mixamorigNeck', 'J_Bip_C_Neck', 'Neck'],
  BR_Head: ['head', 'mixamorigHead', 'J_Bip_C_Head', 'Head'],
  BR_ShoulderL: ['upperarm_l', 'mixamorigLeftArm', 'J_Bip_L_UpperArm', 'LeftArm'],
  BR_ShoulderR: ['upperarm_r', 'mixamorigRightArm', 'J_Bip_R_UpperArm', 'RightArm'],
  BR_ElbowL: ['lowerarm_l', 'mixamorigLeftForeArm', 'J_Bip_L_LowerArm', 'LeftForeArm'],
  BR_ElbowR: ['lowerarm_r', 'mixamorigRightForeArm', 'J_Bip_R_LowerArm', 'RightForeArm'],
  BR_HipL: ['thigh_l', 'mixamorigLeftUpLeg', 'J_Bip_L_UpperLeg', 'LeftUpLeg'],
  BR_HipR: ['thigh_r', 'mixamorigRightUpLeg', 'J_Bip_R_UpperLeg', 'RightUpLeg'],
  BR_KneeL: ['calf_l', 'mixamorigLeftLeg', 'J_Bip_L_LowerLeg', 'LeftLeg'],
  BR_KneeR: ['calf_r', 'mixamorigRightLeg', 'J_Bip_R_LowerLeg', 'RightLeg'],
};

export function attachAccessoriesToRig(rig: THREE.Object3D, accessories: THREE.Object3D): number {
  rig.updateMatrixWorld(true);
  accessories.updateMatrixWorld(true);
  const tops = [...accessories.children];
  let n = 0;
  const tmp = new THREE.Vector3();
  for (const top of tops) {
    const boneName = top.name.replace(/\.\d{3}$/, '');
    if (!boneName.startsWith('BR_')) continue;
    const candidates = [boneName, ...(BR_ACCESSORY_BONE_ALIASES[boneName] || [])].map((s) =>
      s.toLowerCase()
    );
    let bone: THREE.Object3D | undefined;
    rig.traverse((o) => {
      if (
        !bone &&
        o.name &&
        candidates.includes(o.name.replace(/\.\d{3}$/, '').toLowerCase()) &&
        ((o as THREE.Bone).isBone || o.type === 'Object3D')
      ) {
        bone = o;
      }
    });
    if (!bone) continue;
    // Place the node at the bone head (rig space) then re-parent keeping its world transform.
    bone.getWorldPosition(tmp);
    rig.worldToLocal(tmp);
    top.position.copy(tmp);
    top.quaternion.identity();
    top.scale.set(1, 1, 1);
    rig.add(top);
    top.updateMatrixWorld(true);
    bone.attach(top);
    top.name = `ACC_${boneName.slice(3)}`;
    top.userData.isAccessory = true;
    top.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        o.userData.isAccessory = true;
        if (m.geometry) {
          m.geometry.userData.sharedCachedGeometry = true;
        }
      }
    });
    n += 1;
  }
  return n;
}

export function requestBuiltInDccModel(fighterId: string, form: ModelForm): THREE.Group | null {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId;
  const style = getBuiltInModelStyle();
  const withAcc = style === 'realistic' && getAccessoriesEnabled();
  const key = `${style}:${cleanId}:${form}:${withAcc ? 'acc' : 'plain'}`;
  const cached = builtInDccCache.get(key);
  if (cached) {
    const clone = cloneSkinned(cached) as THREE.Group;
    clone.userData.builtInStyle = cached.userData.builtInStyle;
    clone.userData.accessories = cached.userData.accessories || 0;
    return clone;
  }

  if (
    !builtInDccPending.has(key) &&
    typeof window !== 'undefined' &&
    typeof fetch !== 'undefined'
  ) {
    builtInDccPending.add(key);
    const loader = new GLTFLoader();
    const file = `${encodeURIComponent(cleanId)}_${form}.glb`;
    const loadWithFallback = (subDir: string) =>
      loader
        .loadAsync(`/br-assets/${subDir}/${file}`)
        .catch(() => loader.loadAsync(`/models/${subDir}/${file}`));
    const loadStylized = () =>
      loadWithFallback('dcc').then((gltf) => ({ gltf, realistic: false }));
    const attempt =
      style === 'realistic'
        ? loadWithFallback('realistic')
            .then((gltf) => ({ gltf, realistic: true }))
            .catch(loadStylized)
        : loadStylized();
    attempt
      .then(async ({ gltf, realistic }) => {
        if (gltf?.scene) {
          const scene = prepareBuiltInScene(gltf.scene, realistic);
          if (realistic && withAcc) {
            try {
              const acc = await loadWithFallback('accessories');
              scene.userData.accessories = attachAccessoriesToRig(scene, acc.scene);
            } catch {
              // accessories are optional – keep the bare model
            }
          }
          builtInDccCache.set(key, scene);
          notifyListeners();
        }
      })
      .catch(() => {
        // Fallback silently to procedural rig if offline or GLB missing
      });
  }
  return null;
}

export async function exportObjectToGlbArrayBuffer(object: THREE.Object3D): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      object,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const jsonText = JSON.stringify(result);
          const enc = new TextEncoder().encode(jsonText);
          resolve(enc.buffer);
        }
      },
      (err) => {
        reject(err instanceof Error ? err : new Error('Không thể xuất file .GLB'));
      },
      { binary: true }
    );
  });
}
