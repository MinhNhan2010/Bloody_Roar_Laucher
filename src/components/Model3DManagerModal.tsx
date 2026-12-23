import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FolderSearch,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { KUMITE_FIGHTERS } from '../../shared/kumiteEngine.js';
import { getFighterComboProfile } from '../../shared/fighterCombos.js';
import {
  EXTERNAL_MODEL_CATALOG,
  WIKI_ROSTER_BREAKDOWN,
  extractSketchfabUid,
  getFighterWikiRef,
} from '../../shared/fighterVisualProfiles.js';
import {
  DEFAULT_MODEL_CALIBRATION,
  ModelForm,
  SketchfabImportError,
  ensureCustomModelsInitialized,
  exportObjectToGlbArrayBuffer,
  getAccessoriesEnabled,
  getBuiltInModelStyle,
  getCustomModelEntry,
  importBatchModelFiles,
  importOriginalModelFolder,
  importFromSketchfabApi,
  listCustomModelRecords,
  removeCustomModel,
  setAccessoriesEnabled,
  setBuiltInModelStyle,
  subscribeCustomModels,
  syncModelsFromLocalDownloads,
  updateCustomModelCalibration,
} from '../lib/customModelStore';
import {
  HumanoitAnimeLookSettings,
  applyHumanoitAnimePreset,
  getHumanoitAnimeLook,
  setHumanoitAnimeLook,
} from '../lib/animeCelShader';
import { getAnimePortraitDataUrl } from '../lib/animePortraits';
import {
  Fighter3DSlot,
  createFighterSlot3D,
  disposeObject3D,
  poseFighterSlot3D,
} from '../lib/kumite3dBuilder';
import {
  MotionStyle,
  ensureMotionLibrary,
  getMotionStyle,
  setMotionStyle,
} from '../lib/kumite3dMotion';

interface Model3DManagerModalProps {
  isOpen: boolean;
  initialFighterId?: string;
  onClose: () => void;
}

type PreviewPose = 'idle' | 'punch' | 'kick' | 'roar' | 'beastorize' | 'drive';

interface ExternalCatalogItem {
  fighterId: string;
  source: string;
  label: string;
  forms: string[];
  url: string;
  license: string;
  format: string;
  downloadable?: boolean;
  sketchfabUid?: string;
  embedUrl?: string;
}

const SKETCHFAB_TOKEN_KEY = 'br_sketchfab_api_token';

export const Model3DManagerModal: React.FC<Model3DManagerModalProps> = ({
  isOpen,
  initialFighterId,
  onClose,
}) => {
  const normalizedInit = initialFighterId === 'bakuryu2' ? 'bakuryu' : initialFighterId || 'yugo';
  const [selectedFighterId, setSelectedFighterId] = useState<string>(normalizedInit);
  const [selectedForm, setSelectedForm] = useState<ModelForm>('human');
  const [poseMode, setPoseMode] = useState<PreviewPose>('idle');
  const [autoRotate, setAutoRotate] = useState(true);
  const [recordsTick, setRecordsTick] = useState(0);
  const [uploadStatus, setUploadStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busyImport, setBusyImport] = useState(false);
  const [byodFolder, setByodFolder] = useState<string>('');
  const [modelStyle, setModelStyle] = useState(getBuiltInModelStyle());
  const [motionStyle, setMotionStyleState] = useState<MotionStyle>(getMotionStyle());
  const [accessoriesOn, setAccessoriesOn] = useState<boolean>(getAccessoriesEnabled());
  const [animeShading, setAnimeShading] = useState<boolean>(true);
  const [humanoitLook, setHumanoitLookState] = useState<HumanoitAnimeLookSettings>(() =>
    getHumanoitAnimeLook()
  );
  const [serverModelFiles, setServerModelFiles] = useState<
    Array<{ name: string; sizeBytes: number; fighterId?: string; form?: string }>
  >([]);
  const [scultaInspectBusy, setScultaInspectBusy] = useState<string | null>(null);
  const [scultaInspectError, setScultaInspectError] = useState<string | null>(null);
  const [scultaInspectResult, setScultaInspectResult] = useState<{
    name: string;
    summary: {
      tris: number;
      verts: number;
      components: number;
      watertight: boolean;
      nonManifoldEdges: number;
      heightMeters: number;
    };
    hints: string[];
  } | null>(null);

  const [previewTab, setPreviewTab] = useState<'local' | 'sketchfab'>('local');
  const [closeUpHead, setCloseUpHead] = useState<boolean>(false);
  const [vaultTab, setVaultTab] = useState<'import' | 'calibrate' | 'dcc'>('import');
  const [activeEmbedUrl, setActiveEmbedUrl] = useState<string>('');
  const [sketchfabUrlInput, setSketchfabUrlInput] = useState<string>('');
  const [sketchfabTokenInput, setSketchfabTokenInput] = useState<string>(() => {
    try {
      return localStorage.getItem(SKETCHFAB_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });

  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dragStateRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
    yaw: number;
    pitch: number;
    zoom: number;
  }>({
    active: false,
    lastX: 0,
    lastY: 0,
    yaw: 0.42,
    pitch: 0.14,
    zoom: 1.0,
  });

  const refreshServerModelsList = async () => {
    try {
      const resp = await fetch('/api/fighter-vault');
      if (resp.ok) {
        const data = await resp.json();
        setServerModelFiles(Array.isArray(data?.files) ? data.files : []);
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    if (isOpen && initialFighterId) {
      setSelectedFighterId(initialFighterId === 'bakuryu2' ? 'bakuryu' : initialFighterId);
    }
  }, [isOpen, initialFighterId]);

  useEffect(() => {
    if (!isOpen) return;
    ensureCustomModelsInitialized().catch(() => {});
    void ensureMotionLibrary();
    void refreshServerModelsList();
    const unsub = subscribeCustomModels(() => setRecordsTick((n) => n + 1));
    return unsub;
  }, [isOpen]);

  const cleanFighterId = selectedFighterId === 'bakuryu2' ? 'bakuryu' : selectedFighterId;
  const customEntry = getCustomModelEntry(cleanFighterId, selectedForm);
  const activeCal = customEntry?.record.calibration || DEFAULT_MODEL_CALIBRATION;

  const catalogEntries = (EXTERNAL_MODEL_CATALOG as ExternalCatalogItem[]).filter(
    (item) => item.fighterId === cleanFighterId
  );
  const defaultSketchfabEntry =
    catalogEntries.find((item) => item.sketchfabUid && item.forms.includes(selectedForm)) ||
    catalogEntries.find((item) => item.sketchfabUid) ||
    null;
  const pastedUid = extractSketchfabUid(sketchfabUrlInput);
  const resolvedEmbedUrl =
    activeEmbedUrl ||
    defaultSketchfabEntry?.embedUrl ||
    (pastedUid ? `https://sketchfab.com/models/${pastedUid}/embed?autostart=1&ui_theme=dark` : '');

  // Keep Sketchfab embed URL synced when switching fighters
  useEffect(() => {
    setActiveEmbedUrl('');
    if (!defaultSketchfabEntry && !pastedUid) {
      setPreviewTab('local');
    }
  }, [cleanFighterId, selectedForm]);

  // Interactive 360 Three.js Turntable Preview
  useEffect(() => {
    if (!isOpen || previewTab !== 'local') return;
    const canvas = previewCanvasRef.current;
    const box = previewBoxRef.current;
    if (!canvas || !box) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
    } catch {
      return;
    }

    const updateSize = () => {
      const r = box.getBoundingClientRect();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(Math.max(280, r.width), Math.max(180, r.height), false);
    };
    updateSize();

    const scene = new THREE.Scene();
    const initRect = box.getBoundingClientRect();
    const initAspect = Math.max(0.5, initRect.width / Math.max(1, initRect.height));
    const camera = new THREE.PerspectiveCamera(36, initAspect, 0.1, 40);

    let pmremGen: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      pmremGen = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envTarget = pmremGen.fromScene(envScene, 0.04);
      envScene.dispose();
      scene.environment = envTarget.texture;
      scene.environmentIntensity = animeShading ? 0.2 : 0.65;
    } catch {
      // Optional PMREM
    }

    const hemi = new THREE.HemisphereLight('#ffffff', '#1e1617', 1.3);
    const key = new THREE.DirectionalLight('#fff7ed', 2.15);
    key.position.set(2.5, 5, 4);
    const rim = new THREE.DirectionalLight('#ef4444', 1.2);
    rim.position.set(-3, 3, -3);
    scene.add(hemi, key, rim);

    const effectiveIsBeast =
      selectedForm === 'beast' ||
      poseMode === 'roar' ||
      poseMode === 'beastorize' ||
      poseMode === 'drive';

    // Pedestal ring
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.25, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.35, metalness: 0.5 })
    );
    baseDisc.position.y = -0.06;
    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.11, 0.02, 8, 40),
      new THREE.MeshBasicMaterial({ color: effectiveIsBeast ? '#f59e0b' : '#da221b' })
    );
    neonRing.rotation.x = Math.PI / 2;
    scene.add(baseDisc, neonRing);

    const slot: Fighter3DSlot = createFighterSlot3D(
      cleanFighterId,
      effectiveIsBeast,
      false,
      undefined,
      animeShading
    );
    scene.add(slot.root);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const r = box.getBoundingClientRect();
            camera.aspect = Math.max(0.5, r.width / Math.max(1, r.height));
            camera.updateProjectionMatrix();
            updateSize();
          })
        : null;
    if (ro) ro.observe(box);

    let rafId = 0;
    let lastTs = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      frame += 1;

      if (autoRotate && !dragStateRef.current.active) {
        dragStateRef.current.yaw += dt * 0.72;
      }

      const yaw = dragStateRef.current.yaw;
      const pitch = dragStateRef.current.pitch;
      const zoom = dragStateRef.current.zoom;
      const heightScale = slot.baseHeights.bodyCenter / 0.95;
      const baseRadius = closeUpHead
        ? 1.32
        : (effectiveIsBeast ? 3.82 : 3.32) * Math.max(0.95, heightScale);
      const radius = baseRadius * zoom;
      const lookY = closeUpHead
        ? (effectiveIsBeast ? 1.62 : 1.52) * heightScale
        : (effectiveIsBeast ? 1.03 : 0.94) * Math.max(0.95, heightScale);
      camera.position.set(
        Math.sin(yaw) * radius,
        lookY + pitch * (closeUpHead ? 0.45 : 0.95),
        Math.cos(yaw) * radius
      );
      camera.lookAt(0, lookY, 0);

      const fCombo = getFighterComboProfile(cleanFighterId);
      const uniquePunchClip = fCombo?.qcfSpecial?.clip || 'PUNCH_2';
      const uniqueKickClip = fCombo?.openers?.K?.clip || 'HEAVY_KICK';
      const poseState =
        poseMode === 'punch'
          ? { facing: 1, state: 'attack', stateFrame: frame % 22, moveName: uniquePunchClip, moveClip: uniquePunchClip, moveStartup: 5, moveActive: 7, isBeast: effectiveIsBeast }
          : poseMode === 'kick'
          ? { facing: 1, state: 'attack', stateFrame: frame % 22, moveName: uniqueKickClip, moveClip: uniqueKickClip, moveStartup: 5, moveActive: 7, isBeast: effectiveIsBeast }
          : poseMode === 'roar'
          ? { facing: 1, state: 'roar', stateFrame: frame, moveName: 'BEAST_ROAR', moveClip: 'roar', moveStartup: 0, moveActive: 0, isBeast: true }
          : poseMode === 'beastorize'
          ? { facing: 1, state: 'transform', stateFrame: (frame % 24) + 3, moveName: 'BEAST_SHOCKWAVE', moveClip: 'transform', moveStartup: 2, moveActive: 10, isBeast: true }
          : poseMode === 'drive'
          ? { facing: 1, state: 'drive', stateFrame: (frame % 28) + 4, moveName: 'BEAST_DRIVE', moveClip: 'BEAST_DRIVE', moveStartup: 4, moveActive: 14, isBeast: true }
          : { facing: 1, state: 'idle', stateFrame: frame, moveName: '', moveStartup: 0, moveActive: 0, isBeast: effectiveIsBeast };

      poseFighterSlot3D(slot, poseState, now / 1000, dt);
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      envTarget?.dispose();
      pmremGen?.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [
    isOpen,
    previewTab,
    cleanFighterId,
    selectedForm,
    poseMode,
    autoRotate,
    closeUpHead,
    recordsTick,
    motionStyle,
    accessoriesOn,
    animeShading,
    humanoitLook.headProportion,
  ]);

  if (!isOpen) return null;

  const customRecordsCount = listCustomModelRecords().length;
  const wikiRef = getFighterWikiRef(cleanFighterId);
  const inspectableServerFiles = serverModelFiles.filter((f) =>
    /\.(glb|obj|stl)$/i.test(f.name)
  );

  const handleScultaInspect = async (fileName: string) => {
    setScultaInspectBusy(fileName);
    setScultaInspectError(null);
    try {
      const resp = await fetch(`/api/sculta/inspect/${encodeURIComponent(fileName)}`);
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setScultaInspectError(data.error || 'Không kiểm tra được model bằng Sculta.');
        return;
      }
      setScultaInspectResult({
        name: data.name,
        summary: data.summary,
        hints: data.hints || [],
      });
    } catch (err) {
      setScultaInspectError(err instanceof Error ? err.message : 'Lỗi gọi Sculta Inspect.');
    } finally {
      setScultaInspectBusy(null);
    }
  };

  const handleFileUpload = async (fileList?: FileList | null) => {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length === 0) return;
    setBusyImport(true);
    setUploadStatus(null);
    try {
      const res = await importBatchModelFiles(files, cleanFighterId, selectedForm);
      setPreviewTab('local');
      void refreshServerModelsList();
      setUploadStatus({
        ok: true,
        msg: `Đã nạp ${res.totalFiles} gói model (${res.importedSlots} slot Human/Beast) cho ${res.fightersUpdated.join(', ')} và lưu vào thư mục models\\!`,
      });
    } catch (err) {
      setUploadStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Không đọc được file model 3D.',
      });
    } finally {
      setBusyImport(false);
    }
  };

  const handleImportOriginalFolder = async () => {
    if (!byodFolder.trim()) {
      setUploadStatus({ ok: false, msg: 'Hãy dán đường dẫn thư mục chứa model gốc bạn đã trích xuất từ đĩa game của mình.' });
      return;
    }
    setBusyImport(true);
    setUploadStatus(null);
    try {
      const res = await importOriginalModelFolder(byodFolder.trim());
      setPreviewTab('local');
      void refreshServerModelsList();
      setUploadStatus({
        ok: res.importedCount > 0,
        msg:
          res.importedCount > 0
            ? `Đã nhập ${res.importedCount}/${res.scanned} model gốc từ ${res.directory} (${res.imported.map((x) => `${x.fighterId}:${x.form}`).join(', ')}).${res.skipped.length ? ` Bỏ qua ${res.skipped.length} file không nhận ra tên đấu sĩ.` : ''}`
            : `Đã quét ${res.scanned} file trong ${res.directory} nhưng chưa nhận ra đấu sĩ nào. Hãy đặt tên file/thư mục theo dạng yugo_human, alice_beast...`,
      });
    } catch (err) {
      setUploadStatus({ ok: false, msg: err instanceof Error ? err.message : 'Lỗi nhập thư mục model gốc.' });
    } finally {
      setBusyImport(false);
    }
  };

  const handleSyncDownloadsModels = async () => {
    setBusyImport(true);
    setUploadStatus(null);
    try {
      const res = await syncModelsFromLocalDownloads();
      void refreshServerModelsList();
      if (res.importedCount > 0) {
        setPreviewTab('local');
        setUploadStatus({
          ok: true,
          msg: `Đã đồng bộ ${res.importedCount} gói model Bloody Roar từ ${res.directory} (${res.imported.map((x) => `${x.fighterId}:${x.form}`).join(', ')})!`,
        });
      } else {
        setUploadStatus({
          ok: true,
          msg: res.message || `Đã quét ${res.directory} nhưng chưa thấy file .zip model Bloody Roar nào mới.`,
        });
      }
    } catch (err) {
      setUploadStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Lỗi đồng bộ thư mục Downloads.',
      });
    } finally {
      setBusyImport(false);
    }
  };

  const handleExportGlbForDcc = async () => {
    setBusyImport(true);
    setUploadStatus(null);
    let slotToDispose: Fighter3DSlot | null = null;
    try {
      slotToDispose = createFighterSlot3D(
        cleanFighterId,
        selectedForm === 'beast',
        false,
        undefined,
        false
      );
      const glbBuffer = await exportObjectToGlbArrayBuffer(slotToDispose.visualGroup);
      const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const dlName = `${cleanFighterId}_${selectedForm}_BR_Rig.glb`;
      const a = document.createElement('a');
      a.href = url;
      a.download = dlName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setUploadStatus({
        ok: true,
        msg: `Đã xuất ${dlName} (${(glbBuffer.byteLength / 1024).toFixed(1)} KB, đủ khớp BR_*) sẵn sàng mở trong Blender / Maya / 3ds Max!`,
      });
    } catch (err) {
      setUploadStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Không thể xuất file .GLB.',
      });
    } finally {
      if (slotToDispose) disposeObject3D(slotToDispose.root);
      setBusyImport(false);
    }
  };

  const handleSketchfabAutoImport = async (uidOverride?: string, targetFormOverride?: ModelForm) => {
    const targetUrl = (uidOverride || sketchfabUrlInput).trim();
    if (!targetUrl) {
      setUploadStatus({ ok: false, msg: 'Hãy dán link Sketchfab hoặc mã UID 32 ký tự trước khi tải.' });
      return;
    }
    const targetForm = targetFormOverride || selectedForm;
    setBusyImport(true);
    setUploadStatus(null);
    try {
      try {
        if (sketchfabTokenInput.trim()) {
          localStorage.setItem(SKETCHFAB_TOKEN_KEY, sketchfabTokenInput.trim());
        } else {
          localStorage.removeItem(SKETCHFAB_TOKEN_KEY);
        }
      } catch {
        // ignore storage restrictions
      }

      const res = await importFromSketchfabApi({
        uidOrUrl: targetUrl,
        fighterId: cleanFighterId,
        form: targetForm,
        apiToken: sketchfabTokenInput.trim(),
      });
      setSelectedForm(targetForm);
      setPreviewTab('local');
      setUploadStatus({
        ok: true,
        msg: `Đã tải từ Sketchfab "${res.modelName}" (${res.author || 'CC'}) → gắn vào ${targetForm === 'beast' ? 'Dạng Thú' : 'Dạng Người'} (${res.fileName})!`,
      });
    } catch (err) {
      if (err instanceof SketchfabImportError && err.embedUrl) {
        setActiveEmbedUrl(`${err.embedUrl}${err.embedUrl.includes('?') ? '&' : '?'}autostart=1&ui_theme=dark`);
      }
      setUploadStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Không tải được model từ Sketchfab.',
      });
    } finally {
      setBusyImport(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tủ Model 3D Đấu Sĩ"
    >
      <div className="modal-card model-modal-card">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <Sparkles size={15} style={{ color: 'var(--accent-amber)' }} />
              Tủ Model 3D Đấu Sĩ (25 Nhân Vật)
            </h3>
            <div className="panel-sub">
              50 model Thực Tế + 50 phụ kiện Sculta • Đã nạp {customRecordsCount} model tùy chỉnh
            </div>
          </div>
          <button type="button" id="btn-close-3d-models" className="btn btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="grid-equal" style={{ gap: 16 }}>
          {/* Left Column: 360° Fighter Turntable + Pose + Style/Motion Bar */}
          <div className="stack-sm">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <img
                src={getAnimePortraitDataUrl(cleanFighterId, selectedForm === 'beast')}
                alt=""
                className="anime-avatar"
                style={{ width: 32, height: 32 }}
              />
              <select
                id="model-manager-fighter-select"
                className="select-compact"
                style={{ flex: 1, minWidth: 180 }}
                aria-label="Chọn đấu sĩ 3D"
                value={cleanFighterId}
                onChange={(e) => {
                  setSelectedFighterId(e.target.value);
                  setUploadStatus(null);
                }}
              >
                {KUMITE_FIGHTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.beast} • {f.era})
                  </option>
                ))}
              </select>

              <div className="segmented">
                <button
                  type="button"
                  id="btn-model-form-human"
                  className={`seg-btn ${selectedForm === 'human' ? 'active' : ''}`}
                  onClick={() => setSelectedForm('human')}
                >
                  Dạng Người
                </button>
                <button
                  type="button"
                  id="btn-model-form-beast"
                  className={`seg-btn ${selectedForm === 'beast' ? 'active-amber' : ''}`}
                  onClick={() => setSelectedForm('beast')}
                >
                  Dạng Thú
                </button>
              </div>
            </div>

            {resolvedEmbedUrl && (
              <div className="segmented" style={{ alignSelf: 'flex-start' }}>
                <button
                  type="button"
                  id="btn-preview-tab-local"
                  className={`seg-btn ${previewTab === 'local' ? 'active' : ''}`}
                  onClick={() => setPreviewTab('local')}
                >
                  <Box size={11} /> Engine Sàn Đấu
                </button>
                <button
                  type="button"
                  id="btn-preview-tab-sketchfab"
                  className={`seg-btn ${previewTab === 'sketchfab' ? 'active-amber' : ''}`}
                  onClick={() => setPreviewTab('sketchfab')}
                >
                  <Eye size={11} /> Sketchfab 3D
                </button>
              </div>
            )}

            <div
              ref={previewBoxRef}
              className="preview-3d-box"
              onPointerDown={(e) => {
                if (previewTab !== 'local') return;
                dragStateRef.current.active = true;
                dragStateRef.current.lastX = e.clientX;
                dragStateRef.current.lastY = e.clientY;
              }}
              onPointerMove={(e) => {
                if (previewTab !== 'local' || !dragStateRef.current.active) return;
                const dx = e.clientX - dragStateRef.current.lastX;
                const dy = e.clientY - dragStateRef.current.lastY;
                dragStateRef.current.lastX = e.clientX;
                dragStateRef.current.lastY = e.clientY;
                dragStateRef.current.yaw += dx * 0.014;
                dragStateRef.current.pitch = Math.max(
                  -0.32,
                  Math.min(0.52, dragStateRef.current.pitch + dy * 0.008)
                );
              }}
              onPointerUp={() => {
                dragStateRef.current.active = false;
              }}
              onPointerLeave={() => {
                dragStateRef.current.active = false;
              }}
              onWheel={(e) => {
                if (previewTab !== 'local') return;
                e.preventDefault();
                dragStateRef.current.zoom = Math.max(
                  0.48,
                  Math.min(1.55, dragStateRef.current.zoom + (e.deltaY > 0 ? 0.08 : -0.08))
                );
              }}
            >
              {previewTab === 'sketchfab' && resolvedEmbedUrl ? (
                <iframe
                  title="Sketchfab 3D Viewer"
                  src={resolvedEmbedUrl}
                  allow="autoplay; fullscreen; xr-spatial-tracking"
                  style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
                />
              ) : (
                <>
                  <canvas
                    ref={previewCanvasRef}
                    id="model-preview-3d-canvas"
                    style={{ width: '100%', height: '100%', display: 'block' }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: 10,
                      bottom: 8,
                      pointerEvents: 'none',
                    }}
                  >
                    <span className={`tag mono ${customEntry ? 'ok' : ''}`}>
                      <Box size={10} />
                      {customEntry ? customEntry.record.fileName : 'Model Tích Hợp'}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="btn-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <div className="segmented">
                {(
                  [
                    ['idle', 'Thủ'],
                    ['punch', 'Đấm'],
                    ['kick', 'Đá'],
                    ['roar', 'Gầm Thú'],
                    ['beastorize', 'Hóa Thú'],
                    ['drive', 'Beast Drive'],
                  ] as Array<[PreviewPose, string]>
                ).map(([pKey, label]) => (
                  <button
                    key={pKey}
                    id={`btn-pose-${pKey}`}
                    type="button"
                    className={`seg-btn ${poseMode === pKey ? 'active' : ''}`}
                    onClick={() => {
                      setPoseMode(pKey);
                      if (pKey === 'roar' || pKey === 'beastorize' || pKey === 'drive') {
                        setSelectedForm('beast');
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  id="btn-turntable-closeup"
                  className={`btn btn-sm ${closeUpHead ? 'btn-amber' : ''}`}
                  onClick={() => {
                    dragStateRef.current.zoom = 1.0;
                    setCloseUpHead((c) => !c);
                  }}
                >
                  <Eye size={11} />
                  {closeUpHead ? 'Cận Mặt' : 'Toàn Thân'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${autoRotate ? 'btn-emerald' : ''}`}
                  onClick={() => setAutoRotate((r) => !r)}
                >
                  <RefreshCw size={11} />
                  {autoRotate ? '360°' : 'Tĩnh'}
                </button>
              </div>
            </div>

            {/* Clean Built-in Style, Anime Cel, Accessories & FK Motion Controls */}
            <div className="spec-box stack-sm" id="panel-model-style">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <span className="spec-label" style={{ marginBottom: 0 }}>Đổ Bóng &amp; Model</span>
                <div className="btn-row">
                  <div className="segmented">
                    <button
                      type="button"
                      id="btn-turntable-anime"
                      className={`seg-btn ${animeShading ? 'active' : ''}`}
                      onClick={() => setAnimeShading(true)}
                    >
                      Anime Cel
                    </button>
                    <button
                      type="button"
                      id="btn-turntable-pbr"
                      className={`seg-btn ${!animeShading ? 'active' : ''}`}
                      onClick={() => setAnimeShading(false)}
                    >
                      3D PBR
                    </button>
                  </div>

                  <div className="segmented">
                    <button
                      type="button"
                      id="btn-style-realistic"
                      className={`seg-btn ${modelStyle === 'realistic' ? 'active' : ''}`}
                      onClick={() => {
                        setBuiltInModelStyle('realistic');
                        setModelStyle('realistic');
                      }}
                    >
                      Thực Tế
                    </button>
                    <button
                      type="button"
                      id="btn-style-stylized"
                      className={`seg-btn ${modelStyle === 'stylized' ? 'active' : ''}`}
                      onClick={() => {
                        setBuiltInModelStyle('stylized');
                        setModelStyle('stylized');
                      }}
                    >
                      Stylized
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <span className="spec-label" style={{ marginBottom: 0 }}>Phụ Kiện &amp; FK</span>
                <div className="btn-row">
                  <div className="segmented">
                    <button
                      type="button"
                      id="btn-accessories-on"
                      className={`seg-btn ${accessoriesOn ? 'active' : ''}`}
                      disabled={modelStyle !== 'realistic'}
                      onClick={() => {
                        setAccessoriesEnabled(true);
                        setAccessoriesOn(true);
                      }}
                    >
                      Phụ Kiện: Bật
                    </button>
                    <button
                      type="button"
                      id="btn-accessories-off"
                      className={`seg-btn ${!accessoriesOn ? 'active' : ''}`}
                      disabled={modelStyle !== 'realistic'}
                      onClick={() => {
                        setAccessoriesEnabled(false);
                        setAccessoriesOn(false);
                      }}
                    >
                      Tắt
                    </button>
                  </div>

                  <div className="segmented">
                    <button
                      type="button"
                      id="btn-motion-library"
                      className={`seg-btn ${motionStyle === 'library' ? 'active' : ''}`}
                      onClick={() => {
                        setMotionStyle('library');
                        setMotionStyleState('library');
                        void ensureMotionLibrary();
                      }}
                    >
                      47 Clip FK
                    </button>
                    <button
                      type="button"
                      id="btn-motion-classic"
                      className={`seg-btn ${motionStyle === 'classic' ? 'active' : ''}`}
                      onClick={() => {
                        setMotionStyle('classic');
                        setMotionStyleState('classic');
                      }}
                    >
                      Cổ Điển
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {uploadStatus && (
              <div className={`alert-banner ${uploadStatus.ok ? 'ok' : 'error'}`} style={{ marginBottom: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} />
                  {uploadStatus.msg}
                </span>
              </div>
            )}
          </div>

          {/* Right Column: 3 Focused Sub-tabs */}
          <div className="stack-sm">
            <div className="subtab-bar" style={{ marginBottom: 4 }}>
              <button
                type="button"
                id="vault-tab-import"
                className={`subtab-btn ${vaultTab === 'import' ? 'active' : ''}`}
                onClick={() => setVaultTab('import')}
              >
                Nạp Model
              </button>
              <button
                type="button"
                id="vault-tab-calibrate"
                className={`subtab-btn ${vaultTab === 'calibrate' ? 'active' : ''}`}
                onClick={() => setVaultTab('calibrate')}
              >
                Căn Chỉnh
              </button>
              <button
                type="button"
                id="vault-tab-dcc"
                className={`subtab-btn ${vaultTab === 'dcc' ? 'active' : ''}`}
                onClick={() => setVaultTab('dcc')}
              >
                Humanoit / DCC
              </button>
            </div>

            {vaultTab === 'import' && (
              <div className="stack-sm">
                <div className="spec-box stack-sm">
                  <div className="spec-label" style={{ marginBottom: 0 }}>
                    Nạp Gói Model (.ZIP / .GLB / .FBX / .DAE / .OBJ)
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      id="btn-upload-custom-model"
                      className="btn btn-primary"
                      disabled={busyImport}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={13} />
                      {busyImport ? 'Đang nạp...' : 'Chọn File Model Từ Máy'}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".zip,.glb,.gltf,.fbx,.dae,.obj"
                      style={{ display: 'none' }}
                      onChange={(e) => handleFileUpload(e.target.files)}
                    />
                    {customEntry && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          await removeCustomModel(cleanFighterId, selectedForm);
                          setUploadStatus({ ok: true, msg: 'Đã khôi phục model mặc định.' });
                        }}
                      >
                        <Trash2 size={12} />
                        Mặc Định
                      </button>
                    )}
                  </div>
                </div>

                <div className="spec-box stack-sm" id="panel-byod-import">
                  <div className="spec-label" style={{ marginBottom: 0 }}>
                    Nhập Thư Mục Model Gốc (BYOD) &amp; Kiểm Định Sculta
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <input
                      id="byod-folder-input"
                      type="text"
                      className="input mono"
                      style={{ flex: '1 1 200px' }}
                      placeholder="VD: D:\\BloodyRoar\\extracted"
                      value={byodFolder}
                      onChange={(e) => setByodFolder(e.target.value)}
                    />
                    <button
                      type="button"
                      id="btn-import-byod-folder"
                      className="btn btn-sm btn-amber"
                      disabled={busyImport}
                      onClick={() => void handleImportOriginalFolder()}
                    >
                      <FolderSearch size={12} /> Nhập Thư Mục
                    </button>
                    <button
                      type="button"
                      id="btn-refresh-byod-models"
                      className="btn btn-sm"
                      onClick={() => void refreshServerModelsList()}
                    >
                      <RefreshCw size={11} />
                    </button>
                  </div>

                  {inspectableServerFiles.length > 0 && (
                    <div className="btn-row">
                      {inspectableServerFiles.slice(0, 6).map((f) => (
                        <button
                          key={f.name}
                          type="button"
                          className="btn btn-sm"
                          disabled={scultaInspectBusy === f.name}
                          onClick={() => void handleScultaInspect(f.name)}
                        >
                          <Box size={11} />
                          {scultaInspectBusy === f.name ? 'Đang quét...' : f.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {scultaInspectError && (
                    <div style={{ fontSize: 11.5, color: '#f99b98' }}>{scultaInspectError}</div>
                  )}

                  {scultaInspectResult && (
                    <div id="sculta-inspect-card" className="code-block">
                      <div>
                        <strong>{scultaInspectResult.name}</strong> •{' '}
                        {scultaInspectResult.summary.tris} tris •{' '}
                        {scultaInspectResult.summary.heightMeters}m •{' '}
                        {scultaInspectResult.summary.watertight ? 'Watertight' : 'Open Mesh'}
                      </div>
                      {scultaInspectResult.hints.map((hint, idx) => (
                        <div key={idx} style={{ color: 'var(--text-secondary)' }}>
                          • {hint}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <details className="classic-details">
                  <summary>Đồng Bộ Downloads &amp; Tải Từ Sketchfab</summary>
                  <div className="classic-details-body stack-sm">
                    <div className="btn-row">
                      <button
                        type="button"
                        id="btn-sync-downloads-models"
                        className="btn btn-sm btn-primary"
                        disabled={busyImport}
                        onClick={() => void handleSyncDownloadsModels()}
                      >
                        <FolderSearch size={12} />
                        Quét Thư Mục Downloads
                      </button>
                      <a
                        href="https://models.spriters-resource.com/playstation/bloodyroar/"
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                      >
                        <ExternalLink size={11} /> PS1 BR1
                      </a>
                      <a
                        href="https://models.spriters-resource.com/gamecube/bloodyroarprimalfury/"
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                      >
                        <ExternalLink size={11} /> GC Primal Fury
                      </a>
                      <a
                        href="https://models.spriters-resource.com/playstation_2/bloodyroar4/"
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                      >
                        <ExternalLink size={11} /> PS2 BR4
                      </a>
                    </div>

                    <input
                      id="sketchfab-url-input"
                      type="text"
                      className="input mono"
                      placeholder="URL Sketchfab hoặc UID 32 ký tự"
                      value={sketchfabUrlInput}
                      onChange={(e) => setSketchfabUrlInput(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        id="sketchfab-token-input"
                        type="password"
                        className="input mono"
                        placeholder="Sketchfab API Token (tùy chọn)"
                        value={sketchfabTokenInput}
                        onChange={(e) => setSketchfabTokenInput(e.target.value)}
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        id="btn-sketchfab-auto-import"
                        className="btn btn-sm btn-amber"
                        disabled={busyImport}
                        onClick={() => handleSketchfabAutoImport()}
                      >
                        <Download size={12} />
                        Tải Sketchfab
                      </button>
                    </div>
                  </div>
                </details>

                {catalogEntries.length > 0 && (
                  <details className="classic-details">
                    <summary>Nguồn Model Tham Chiếu ({catalogEntries.length})</summary>
                    <div className="classic-details-body stack-sm">
                      {catalogEntries.map((item) => (
                        <div key={item.url + item.label} className="list-row">
                          <div style={{ fontSize: 12 }}>
                            <strong>{item.label}</strong>
                            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                              {item.source} • {item.format}
                            </div>
                          </div>
                          <div className="btn-row">
                            {item.downloadable && item.sketchfabUid && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busyImport}
                                onClick={() =>
                                  handleSketchfabAutoImport(
                                    item.sketchfabUid,
                                    item.forms[0] === 'beast' ? 'beast' : 'human'
                                  )
                                }
                              >
                                <Download size={11} /> Gắn
                              </button>
                            )}
                            {item.embedUrl && (
                              <button
                                type="button"
                                className="btn btn-sm btn-amber"
                                onClick={() => {
                                  setActiveEmbedUrl(item.embedUrl || '');
                                  setPreviewTab('sketchfab');
                                }}
                              >
                                <Eye size={11} /> Xem
                              </button>
                            )}
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm"
                            >
                              <ExternalLink size={11} />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                <div className="list-row">
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Hồ sơ chuẩn <strong>{WIKI_ROSTER_BREAKDOWN.mainlinePlayableCount}</strong> đấu sĩ dòng chính
                  </div>
                  <div className="btn-row">
                    <a href={wikiRef.wikiUrl} target="_blank" rel="noreferrer" className="btn btn-sm">
                      <ExternalLink size={11} /> Wiki
                    </a>
                    <a
                      href={WIKI_ROSTER_BREAKDOWN.tvTropesUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                    >
                      <ExternalLink size={11} /> TV Tropes
                    </a>
                  </div>
                </div>
              </div>
            )}

            {vaultTab === 'calibrate' && (
              <div className="spec-box stack-sm">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="spec-label" style={{ marginBottom: 0 }}>
                    Căn Chỉnh Tọa Độ &amp; Vật Liệu
                  </span>
                  {customEntry && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        updateCustomModelCalibration(cleanFighterId, selectedForm, DEFAULT_MODEL_CALIBRATION)
                      }
                    >
                      <RotateCcw size={11} /> Reset
                    </button>
                  )}
                </div>

                {!customEntry ? (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '8px 0' }}>
                    Đang sử dụng <strong>Model Tích Hợp</strong> đã căn chuẩn khung xương <code>BR_*</code>. Hãy nạp model tùy chỉnh ở ngăn <strong>Nạp &amp; Nguồn Model</strong> để mở khóa thanh trượt xoay trục, chiều cao và sửa alpha texture.
                  </div>
                ) : (
                  <div className="stack-sm">
                    <div>
                      <div className="spec-label">Hướng Mặt (Yaw): {activeCal.yawDeg}°</div>
                      <div className="btn-row" style={{ marginBottom: 4 }}>
                        {[-90, 0, 90, 180].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            className={`btn btn-sm ${activeCal.yawDeg === deg ? 'btn-primary' : ''}`}
                            onClick={() =>
                              updateCustomModelCalibration(cleanFighterId, selectedForm, { yawDeg: deg })
                            }
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={5}
                        value={activeCal.yawDeg}
                        onChange={(e) =>
                          updateCustomModelCalibration(cleanFighterId, selectedForm, {
                            yawDeg: Number(e.target.value),
                          })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>

                    <div>
                      <div className="spec-label">Trục Đứng (Z-Up → Y-Up): {activeCal.pitchDeg}°</div>
                      <div className="btn-row">
                        {[-90, 0, 90].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            className={`btn btn-sm ${activeCal.pitchDeg === deg ? 'btn-primary' : ''}`}
                            onClick={() =>
                              updateCustomModelCalibration(cleanFighterId, selectedForm, { pitchDeg: deg })
                            }
                          >
                            {deg === 0 ? '0° (Y-Up)' : `${deg}°`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="spec-label">Tỷ Lệ (Scale): {activeCal.scaleMult.toFixed(2)}x</div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        value={activeCal.scaleMult}
                        onChange={(e) =>
                          updateCustomModelCalibration(cleanFighterId, selectedForm, {
                            scaleMult: Number(e.target.value),
                          })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>

                    <div>
                      <div className="spec-label">Độ Cao Sàn (Y-Offset): {activeCal.yOffset.toFixed(2)}m</div>
                      <input
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.02}
                        value={activeCal.yOffset}
                        onChange={(e) =>
                          updateCustomModelCalibration(cleanFighterId, selectedForm, {
                            yOffset: Number(e.target.value),
                          })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>

                    <div>
                      <label className="mod-item">
                        <span className="mod-left">
                          <input
                            type="checkbox"
                            checked={activeCal.unlitMode}
                            onChange={(e) =>
                              updateCustomModelCalibration(cleanFighterId, selectedForm, {
                                unlitMode: e.target.checked,
                              })
                            }
                          />
                          <span>Màu Texture Gốc (Unlit PS1/GC)</span>
                        </span>
                      </label>
                      <label className="mod-item">
                        <span className="mod-left">
                          <input
                            type="checkbox"
                            checked={activeCal.alphaCutout}
                            onChange={(e) =>
                              updateCustomModelCalibration(cleanFighterId, selectedForm, {
                                alphaCutout: e.target.checked,
                              })
                            }
                          />
                          <span>Alpha Cutout (Tóc / Lông)</span>
                        </span>
                      </label>
                      <label className="mod-item">
                        <span className="mod-left">
                          <input
                            type="checkbox"
                            checked={activeCal.doubleSided}
                            onChange={(e) =>
                              updateCustomModelCalibration(cleanFighterId, selectedForm, {
                                doubleSided: e.target.checked,
                              })
                            }
                          />
                          <span>Hiển Thị 2 Mặt (Áo Choàng / Cánh)</span>
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {vaultTab === 'dcc' && (
              <div className="stack-sm">
                <div className="spec-box stack-sm" id="panel-humanoit-anime">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="spec-label" style={{ marginBottom: 0 }}>
                      Humanoit Anime Cel Shader (MIT)
                    </span>
                    <a
                      href="https://github.com/azakhary/humanoit"
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                    >
                      <ExternalLink size={11} /> azakhary/humanoit
                    </a>
                  </div>

                  <div className="segmented">
                    {(
                      [
                        ['classic90s', 'Anime 90s'],
                        ['humanoitCel', 'Humanoit Cel'],
                        ['seinenManga', 'Seinen Manga'],
                      ] as Array<[HumanoitAnimeLookSettings['preset'], string]>
                    ).map(([presetKey, label]) => (
                      <button
                        key={presetKey}
                        type="button"
                        id={`btn-anime-preset-${presetKey}`}
                        className={`seg-btn ${humanoitLook.preset === presetKey ? 'active' : ''}`}
                        onClick={() => {
                          setAnimeShading(true);
                          setHumanoitLookState(applyHumanoitAnimePreset(presetKey));
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="spec-grid">
                    <div>
                      <div className="spec-label">Nét Mực Ink: {Math.round(humanoitLook.ink)}%</div>
                      <input
                        id="slider-humanoit-ink"
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={humanoitLook.ink}
                        onChange={(e) =>
                          setHumanoitLookState(setHumanoitAnimeLook({ ink: Number(e.target.value) }))
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <div className="spec-label">Bậc Cel: {Math.round(humanoitLook.bands)}%</div>
                      <input
                        id="slider-humanoit-bands"
                        type="range"
                        min={10}
                        max={100}
                        step={2}
                        value={humanoitLook.bands}
                        onChange={(e) =>
                          setHumanoitLookState(setHumanoitAnimeLook({ bands: Number(e.target.value) }))
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <div className="spec-label">Độ Ấm Da: {Math.round(humanoitLook.warmth)}%</div>
                      <input
                        id="slider-humanoit-warmth"
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={humanoitLook.warmth}
                        onChange={(e) =>
                          setHumanoitLookState(
                            setHumanoitAnimeLook({ warmth: Number(e.target.value) })
                          )
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <div className="spec-label">Bóng Tóc/Mắt: {Math.round(humanoitLook.highlight)}%</div>
                      <input
                        id="slider-humanoit-highlight"
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={humanoitLook.highlight}
                        onChange={(e) =>
                          setHumanoitLookState(
                            setHumanoitAnimeLook({ highlight: Number(e.target.value) })
                          )
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="spec-label">
                      Tỷ Lệ Đầu Anime (Humanoit Head Ratio): {humanoitLook.headProportion.toFixed(2)}x
                    </div>
                    <input
                      id="slider-humanoit-head"
                      type="range"
                      min={1.0}
                      max={1.18}
                      step={0.01}
                      value={humanoitLook.headProportion}
                      onChange={(e) =>
                        setHumanoitLookState(
                          setHumanoitAnimeLook({ headProportion: Number(e.target.value) })
                        )
                      }
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Tự động nhận khớp <code>.GLB</code> xuất từ <strong>Humanoit</strong> (<code>pelvis</code>, <code>spine_02</code>, <code>upperarm_l</code>, <code>lowerarm_l</code>, <code>thigh_l</code>, <code>calf_l</code>) &amp; VRM sang 18 đòn FK <code>BR_*</code>. Based on Humanoit by Avetis Zakharyan (MIT).
                  </div>
                </div>

                <div className="spec-box stack-sm">
                  <div className="spec-label" style={{ marginBottom: 0 }}>
                    Xuất Khung Xương 15 Khớp BR_* &amp; Script DCC
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      id="btn-export-fighter-glb"
                      className="btn btn-sm btn-amber"
                      disabled={busyImport}
                      onClick={() => void handleExportGlbForDcc()}
                    >
                      <Download size={12} /> Xuất .GLB (Blender / Maya / 3ds Max)
                    </button>
                    <a
                      id="btn-dl-dcc-blender"
                      href="/api/dcc/script/blender_zoanthrope_rig.py"
                      download="blender_zoanthrope_rig.py"
                      className="btn btn-sm"
                    >
                      Blender (.py)
                    </a>
                    <a
                      id="btn-dl-dcc-maya"
                      href="/api/dcc/script/maya_zoanthrope_rig.py"
                      download="maya_zoanthrope_rig.py"
                      className="btn btn-sm"
                    >
                      Maya (.py)
                    </a>
                    <a
                      id="btn-dl-dcc-max"
                      href="/api/dcc/script/3dsmax_zoanthrope_rig.ms"
                      download="3dsmax_zoanthrope_rig.ms"
                      className="btn btn-sm"
                    >
                      3ds Max (.ms)
                    </a>
                    <a
                      id="btn-dl-dcc-byod"
                      href="/api/dcc/script/blender_byod_normalize.py"
                      download="blender_byod_normalize.py"
                      className="btn btn-sm"
                    >
                      BYOD (.py)
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
