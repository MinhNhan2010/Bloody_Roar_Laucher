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

type PreviewPose = 'idle' | 'punch' | 'kick' | 'beastorize' | 'drive';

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

  const dragStateRef = useRef<{ active: boolean; lastX: number; yaw: number; pitch: number }>({
    active: false,
    lastX: 0,
    yaw: 0.45,
    pitch: 0.25,
  });

  const refreshServerModelsList = async () => {
    try {
      const resp = await fetch('/api/models');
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
    const camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.1, 40);

    let pmremGen: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      pmremGen = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envTarget = pmremGen.fromScene(envScene, 0.04);
      envScene.dispose();
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.65;
    } catch {
      // Optional PMREM
    }

    const hemi = new THREE.HemisphereLight('#ffffff', '#1e1617', 1.3);
    const key = new THREE.DirectionalLight('#fff7ed', 2.15);
    key.position.set(2.5, 5, 4);
    const rim = new THREE.DirectionalLight('#ef4444', 1.2);
    rim.position.set(-3, 3, -3);
    scene.add(hemi, key, rim);

    // Pedestal ring
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.25, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.35, metalness: 0.5 })
    );
    baseDisc.position.y = -0.06;
    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.11, 0.02, 8, 40),
      new THREE.MeshBasicMaterial({ color: selectedForm === 'beast' ? '#f59e0b' : '#da221b' })
    );
    neonRing.rotation.x = Math.PI / 2;
    scene.add(baseDisc, neonRing);

    const slot: Fighter3DSlot = createFighterSlot3D(
      cleanFighterId,
      selectedForm === 'beast',
      false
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
        dragStateRef.current.yaw += dt * 0.75;
      }

      const yaw = dragStateRef.current.yaw;
      const pitch = dragStateRef.current.pitch;
      const radius = 2.55;
      camera.position.set(
        Math.sin(yaw) * radius,
        0.98 + pitch * 0.95,
        Math.cos(yaw) * radius
      );
      camera.lookAt(0, 0.96, 0);

      const poseState =
        poseMode === 'punch'
          ? { facing: 1, state: 'attack', stateFrame: (frame % 20) + 4, moveName: 'PUNCH_2', moveStartup: 4, moveActive: 8, isBeast: selectedForm === 'beast' }
          : poseMode === 'kick'
          ? { facing: 1, state: 'attack', stateFrame: (frame % 22) + 5, moveName: 'HEAVY_KICK', moveStartup: 4, moveActive: 9, isBeast: selectedForm === 'beast' }
          : poseMode === 'beastorize'
          ? { facing: 1, state: 'transform', stateFrame: (frame % 24) + 3, moveName: 'BEAST_SHOCKWAVE', moveStartup: 2, moveActive: 10, isBeast: true }
          : poseMode === 'drive'
          ? { facing: 1, state: 'drive', stateFrame: (frame % 28) + 4, moveName: 'BEAST_DRIVE', moveStartup: 4, moveActive: 14, isBeast: true }
          : { facing: 1, state: 'idle', stateFrame: frame, moveName: '', moveStartup: 0, moveActive: 0, isBeast: selectedForm === 'beast' };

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
  }, [isOpen, previewTab, cleanFighterId, selectedForm, poseMode, autoRotate, recordsTick, motionStyle, accessoriesOn]);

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
      slotToDispose = createFighterSlot3D(cleanFighterId, selectedForm === 'beast', false);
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
      aria-label="Kho Model 3D Gốc & Tinh Chỉnh Đấu Sĩ"
    >
      <div className="modal-card model-modal-card">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <Sparkles size={17} style={{ color: 'var(--accent-amber)' }} />
              Tủ Model 3D Gốc &amp; Tinh Chỉnh Nhân Vật (25 Đấu Sĩ)
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              Hỗ trợ <strong>.ZIP</strong> (Models Resource PS1/GameCube/PS2, Sketchfab) &bull; <strong>.GLB / .GLTF</strong> &bull; <strong>.DAE</strong> &bull; <strong>.OBJ + .MTL</strong> &bull; Đang gắn {customRecordsCount} slot model gốc
            </div>
          </div>
          <button type="button" id="btn-close-3d-models" className="btn btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="grid-2" style={{ alignItems: 'start', gap: 18 }}>
          {/* Left Column: 360 Preview + Pose Tester + Upload */}
          <div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <select
                id="model-manager-fighter-select"
                className="select"
                aria-label="Chọn đấu sĩ 3D"
                value={cleanFighterId}
                onChange={(e) => {
                  setSelectedFighterId(e.target.value);
                  setUploadStatus(null);
                }}
              >
                {KUMITE_FIGHTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.beast} &bull; {f.era})
                  </option>
                ))}
              </select>

              <div className="btn-row">
                <button
                  type="button"
                  id="btn-model-form-human"
                  className={`btn btn-sm ${selectedForm === 'human' ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedForm('human')}
                >
                  Dạng Người
                </button>
                <button
                  type="button"
                  id="btn-model-form-beast"
                  className={`btn btn-sm ${selectedForm === 'beast' ? 'btn-amber' : ''}`}
                  onClick={() => setSelectedForm('beast')}
                >
                  Dạng Thú
                </button>
              </div>
            </div>

            {resolvedEmbedUrl && (
              <div className="btn-row" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  id="btn-preview-tab-local"
                  className={`btn btn-sm ${previewTab === 'local' ? 'btn-primary' : ''}`}
                  onClick={() => setPreviewTab('local')}
                >
                  <Box size={13} />
                  Xem Trong Engine Sàn Đấu
                </button>
                <button
                  type="button"
                  id="btn-preview-tab-sketchfab"
                  className={`btn btn-sm ${previewTab === 'sketchfab' ? 'btn-amber' : ''}`}
                  onClick={() => setPreviewTab('sketchfab')}
                >
                  <Eye size={13} />
                  Xem 3D Gốc Sketchfab (Embed)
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
              }}
              onPointerMove={(e) => {
                if (previewTab !== 'local' || !dragStateRef.current.active) return;
                const dx = e.clientX - dragStateRef.current.lastX;
                dragStateRef.current.lastX = e.clientX;
                dragStateRef.current.yaw += dx * 0.014;
              }}
              onPointerUp={() => {
                dragStateRef.current.active = false;
              }}
              onPointerLeave={() => {
                dragStateRef.current.active = false;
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
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      pointerEvents: 'none',
                    }}
                  >
                    <span className={`tag mono ${customEntry ? 'ok' : ''}`}>
                      <Box size={11} />
                      {customEntry
                        ? `Model Gốc: ${customEntry.record.fileName}`
                        : 'Model 3D Tích Hợp Chuẩn Wiki'}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="btn-row" style={{ marginTop: 10 }}>
              {(
                [
                  ['idle', 'Thế Thủ'],
                  ['punch', 'Combo Đấm'],
                  ['kick', 'Đá Vòng Cầu'],
                  ['beastorize', 'Hóa Thú!'],
                  ['drive', 'Beast Drive!'],
                ] as Array<[PreviewPose, string]>
              ).map(([pKey, label]) => (
                <button
                  key={pKey}
                  type="button"
                  className={`btn btn-sm ${poseMode === pKey ? 'btn-primary' : ''}`}
                  onClick={() => setPoseMode(pKey)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`btn btn-sm ${autoRotate ? 'btn-emerald' : ''}`}
                onClick={() => setAutoRotate((r) => !r)}
              >
                <RefreshCw size={12} />
                {autoRotate ? 'Đang Xoay 360°' : 'Dừng Xoay'}
              </button>
            </div>

            <div className="btn-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                id="btn-upload-custom-model"
                className="btn btn-amber"
                disabled={busyImport}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                {busyImport ? 'Đang giải nén & gắn texture...' : 'Nạp 1 Hoặc Nhiều Gói (.ZIP / .GLB / .FBX / .DAE / .OBJ)'}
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
                    setUploadStatus({ ok: true, msg: 'Đã khôi phục model 3D Blender/tích hợp mặc định.' });
                  }}
                >
                  <Trash2 size={13} />
                  Khôi Phục Mặc Định
                </button>
              )}
            </div>

            <div className="panel" style={{ padding: 12, marginTop: 10 }} id="panel-model-style">
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Kiểu Model Tích Hợp &amp; Phụ Kiện Cá Nhân
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                <b>Thực tế</b>: 50 model người/thú dựng bằng Blender + MakeHuman kèm 50 bộ phụ kiện cá nhân Sculta gắn xương <code>BR_*</code>. <b>Stylized</b>: bản khối cũ nhẹ hơn. Model gốc bạn tự nhập luôn được ưu tiên.
              </div>
              <div className="btn-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  id="btn-style-realistic"
                  className={`btn btn-sm ${modelStyle === 'realistic' ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setBuiltInModelStyle('realistic');
                    setModelStyle('realistic');
                  }}
                >
                  Model Thực Tế
                </button>
                <button
                  type="button"
                  id="btn-style-stylized"
                  className={`btn btn-sm ${modelStyle === 'stylized' ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setBuiltInModelStyle('stylized');
                    setModelStyle('stylized');
                  }}
                >
                  Stylized
                </button>
                <button
                  type="button"
                  id="btn-accessories-on"
                  className={`btn btn-sm ${accessoriesOn ? 'btn-emerald' : ''}`}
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
                  className={`btn btn-sm ${!accessoriesOn ? 'btn-primary' : ''}`}
                  disabled={modelStyle !== 'realistic'}
                  onClick={() => {
                    setAccessoriesEnabled(false);
                    setAccessoriesOn(false);
                  }}
                >
                  Phụ Kiện: Tắt
                </button>
              </div>

              <div className="spec-label" style={{ marginTop: 10, marginBottom: 4 }}>
                Bộ Chuyển Động Đấu Sĩ (FK Motion Library)
              </div>
              <div className="btn-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  id="btn-motion-library"
                  className={`btn btn-sm ${motionStyle === 'library' ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setMotionStyle('library');
                    setMotionStyleState('library');
                    void ensureMotionLibrary();
                  }}
                >
                  Thư Viện Chuyển Động (18 Clip FK)
                </button>
                <button
                  type="button"
                  id="btn-motion-classic"
                  className={`btn btn-sm ${motionStyle === 'classic' ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setMotionStyle('classic');
                    setMotionStyleState('classic');
                  }}
                >
                  Cổ Điển
                </button>
              </div>
            </div>

            <div className="panel" style={{ padding: 12, marginTop: 10 }} id="panel-byod-import">
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Nhập Model Gốc Từ Đĩa Game Của Bạn (BYOD) &amp; Kiểm Tra Bằng Sculta
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Trích xuất model từ đĩa/ISO bạn sở hữu (VD: Noesis → .dae/.fbx/.obj), chạy script chuẩn hoá Blender, rồi dán đường dẫn thư mục bên dưới. Launcher tự quét thư mục con, nhận tên đấu sĩ theo tên file/thư mục và đóng gói kèm texture.
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input
                  id="byod-folder-input"
                  type="text"
                  className="input mono"
                  style={{ flex: '1 1 260px' }}
                  placeholder="VD: D:\\BloodyRoar\\extracted"
                  value={byodFolder}
                  onChange={(e) => setByodFolder(e.target.value)}
                />
                <button
                  type="button"
                  id="btn-import-byod-folder"
                  className="btn btn-sm btn-primary"
                  disabled={busyImport}
                  onClick={() => void handleImportOriginalFolder()}
                >
                  <FolderSearch size={13} /> Nhập Thư Mục Model Gốc
                </button>
                <a
                  id="btn-dl-dcc-byod"
                  href="/api/dcc/script/blender_byod_normalize.py"
                  download="blender_byod_normalize.py"
                  className="btn btn-sm"
                >
                  Script Chuẩn Hoá (.py)
                </a>
                <button
                  type="button"
                  id="btn-refresh-byod-models"
                  className="btn btn-sm"
                  onClick={() => void refreshServerModelsList()}
                >
                  <RefreshCw size={12} /> Quét models/
                </button>
              </div>

              {inspectableServerFiles.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 5 }}>
                    Kiểm tra hình học bằng Sculta (<code>.glb / .obj / .stl</code> trong <code>models/</code>):
                  </div>
                  <div className="btn-row" style={{ gap: 5, flexWrap: 'wrap' }}>
                    {inspectableServerFiles.slice(0, 10).map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        className="btn btn-sm"
                        disabled={scultaInspectBusy === f.name}
                        onClick={() => void handleScultaInspect(f.name)}
                      >
                        <Box size={11} />
                        {scultaInspectBusy === f.name ? `Đang kiểm tra ${f.name}...` : `Kiểm tra ${f.name}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {scultaInspectError && (
                <div style={{ marginTop: 8, fontSize: 11, color: '#f87171' }}>
                  {scultaInspectError}
                </div>
              )}

              {scultaInspectResult && (
                <div
                  id="sculta-inspect-card"
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: 'rgba(2, 6, 23, 0.55)',
                    fontSize: 11,
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    Sculta Inspect: <code>{scultaInspectResult.name}</code>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                    <span className="tag">Tam giác: <strong>{scultaInspectResult.summary.tris}</strong></span>
                    <span className="tag">Đỉnh: <strong>{scultaInspectResult.summary.verts}</strong></span>
                    <span className="tag">Cao: <strong>{scultaInspectResult.summary.heightMeters} m</strong></span>
                    <span className={`tag ${scultaInspectResult.summary.watertight ? 'ok' : ''}`}>
                      Watertight: <strong>{scultaInspectResult.summary.watertight ? 'Có' : 'Không'}</strong>
                    </span>
                    <span className="tag">
                      Non-manifold: <strong>{scultaInspectResult.summary.nonManifoldEdges}</strong>
                    </span>
                  </div>
                  {scultaInspectResult.hints.map((hint, idx) => (
                    <div key={idx} style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                      • {hint}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="panel" style={{ padding: 12, marginTop: 10 }}>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Vẽ &amp; Chỉnh Sửa Trong Blender / Autodesk Maya / 3ds Max (.GLB &amp; .FBX)
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Cả 25 nhân vật (50 mẫu Human/Beast) đều dựng sẵn bằng Blender 4.2 + MPFB theo khung xương chuẩn 15 khớp <code>BR_*</code>. Xuất <code>.GLB</code> để điêu khắc lại hoặc tải script rig cho phần mềm 3D của bạn:
              </div>
              <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  id="btn-export-fighter-glb"
                  className="btn btn-sm btn-amber"
                  disabled={busyImport}
                  onClick={() => void handleExportGlbForDcc()}
                >
                  <Download size={12} /> Xuất .GLB Sang Blender / Maya / 3ds Max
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
                  id="btn-dl-dcc-readme"
                  href="/api/dcc/script/README-DCC-VI.md"
                  download="README-DCC-VI.md"
                  className="btn btn-sm"
                >
                  Hướng Dẫn Rig
                </a>
              </div>
            </div>

            <div className="panel" style={{ padding: 12, marginTop: 10 }}>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Đồng Bộ Nhanh The Models Resource (PS1 / Primal Fury / BR4)
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Tải gói <code>.zip</code> bằng trình duyệt đã đăng nhập tài khoản của bạn, rồi bấm quét thư mục <code>Downloads</code> để tự động phân loại &amp; gắn vào game:
              </div>
              <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                <a
                  href="https://models.spriters-resource.com/playstation/bloodyroar/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> PS1 BR1
                </a>
                <a
                  href="https://models.spriters-resource.com/gamecube/bloodyroarprimalfury/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> GC Primal Fury (21 Packs)
                </a>
                <a
                  href="https://models.spriters-resource.com/playstation_2/bloodyroar4/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> PS2 BR4
                </a>
              </div>
              <button
                type="button"
                id="btn-sync-downloads-models"
                className="btn btn-sm btn-primary"
                disabled={busyImport}
                onClick={() => void handleSyncDownloadsModels()}
              >
                <FolderSearch size={13} />
                Quét Thư Mục Downloads → Nạp Tự Động Vào Game
              </button>
            </div>

            <div className="panel" style={{ padding: 12, marginTop: 10 }}>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Tải &amp; Nạp Trực Tiếp Từ Sketchfab / Link URL
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  id="sketchfab-url-input"
                  type="text"
                  className="input mono"
                  placeholder="Dán URL Sketchfab hoặc UID 32 ký tự (VD: fe8bbb1b32b748e7a532914c2978ef8d)"
                  value={sketchfabUrlInput}
                  onChange={(e) => setSketchfabUrlInput(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="sketchfab-token-input"
                    type="password"
                    className="input mono"
                    placeholder="Sketchfab API Token cá nhân (tùy chọn cho tải tự động)"
                    value={sketchfabTokenInput}
                    onChange={(e) => setSketchfabTokenInput(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    id="btn-sketchfab-auto-import"
                    className="btn btn-sm btn-primary"
                    disabled={busyImport}
                    onClick={() => handleSketchfabAutoImport()}
                  >
                    <Download size={13} />
                    Tải &amp; Gắn Vào Game
                  </button>
                </div>
              </div>
            </div>

            {uploadStatus && (
              <div className={`alert-banner ${uploadStatus.ok ? 'ok' : 'error'}`} style={{ marginTop: 10 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={15} />
                  {uploadStatus.msg}
                </span>
              </div>
            )}
          </div>

          {/* Right Column: Live Calibration Sliders + Verified Asset Sources + Wiki */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="panel" style={{ padding: 14 }}>
              <div className="panel-header" style={{ marginBottom: 8 }}>
                <h4 className="panel-title" style={{ fontSize: 14 }}>
                  Chỉnh Sửa Model Cho Phù Hợp Sàn Đấu
                </h4>
                {customEntry && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      updateCustomModelCalibration(cleanFighterId, selectedForm, DEFAULT_MODEL_CALIBRATION)
                    }
                  >
                    <RotateCcw size={12} /> Reset
                  </button>
                )}
              </div>

              {!customEntry ? (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Đấu sĩ này đang dùng <strong>Model 3D Tích Hợp Chuẩn Wiki</strong> đã căn chuẩn
                  tỷ lệ &amp; xương khớp sẵn. Khi bạn tải file <span className="mono">.zip / .dae / .glb / .obj</span> từ
                  The Models Resource hoặc Sketchfab vào nút bên trái (hoặc chép vào thư mục{' '}
                  <span className="mono">models\</span> trên máy), bộ thanh trượt chỉnh hướng, lật
                  trục Z-Up, chiều cao và sửa lỗi texture/alpha sẽ mở khóa ngay tại đây.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <div className="spec-label" style={{ marginBottom: 4 }}>
                      Hướng Mặt (Yaw): {activeCal.yawDeg}°
                    </div>
                    <div className="btn-row" style={{ marginBottom: 6 }}>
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
                    <div className="spec-label" style={{ marginBottom: 4 }}>
                      Dựng Thẳng Đứng (Trục Z-Up → Y-Up): {activeCal.pitchDeg}°
                    </div>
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
                    <div className="spec-label">Tỷ Lệ Chiều Cao (Scale): {activeCal.scaleMult.toFixed(2)}x</div>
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
                    <div className="spec-label">Chỉnh Độ Cao Chân Sàn (Y-Offset): {activeCal.yOffset.toFixed(2)}m</div>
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

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label className="mod-item" style={{ padding: '6px 8px' }}>
                      <span className="mod-left" style={{ fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={activeCal.unlitMode}
                          onChange={(e) =>
                            updateCustomModelCalibration(cleanFighterId, selectedForm, {
                              unlitMode: e.target.checked,
                            })
                          }
                        />
                        <span>Giữ Màu Texture Gốc PS1/GameCube (Unlit)</span>
                      </span>
                    </label>
                    <label className="mod-item" style={{ padding: '6px 8px' }}>
                      <span className="mod-left" style={{ fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={activeCal.alphaCutout}
                          onChange={(e) =>
                            updateCustomModelCalibration(cleanFighterId, selectedForm, {
                              alphaCutout: e.target.checked,
                            })
                          }
                        />
                        <span>Alpha Cutout (Sửa tóc/lông GC bị mờ xuyên)</span>
                      </span>
                    </label>
                    <label className="mod-item" style={{ padding: '6px 8px' }}>
                      <span className="mod-left" style={{ fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={activeCal.doubleSided}
                          onChange={(e) =>
                            updateCustomModelCalibration(cleanFighterId, selectedForm, {
                              doubleSided: e.target.checked,
                            })
                          }
                        />
                        <span>Hiển Thị 2 Mặt (Double-Sided Áo Choàng / Cánh)</span>
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="panel" style={{ padding: 14 }}>
              <h4 className="panel-title" style={{ fontSize: 14, marginBottom: 8 }}>
                Nguồn Tải Model 3D Gốc Cho Đấu Sĩ Này
              </h4>
              {catalogEntries.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                  {catalogEntries.map((item) => (
                    <div
                      key={item.url + item.label}
                      className="mod-item"
                      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6, padding: '8px 10px' }}
                    >
                      <div style={{ fontSize: 12 }}>
                        <strong>{item.label}</strong>
                        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                          {item.source} &bull; {item.format} &bull; {item.license}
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
                            <Download size={12} /> Tải &amp; Gắn Vào Game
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
                            <Eye size={12} /> Xem 3D Sketchfab Ngay
                          </button>
                        )}
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm"
                        >
                          <ExternalLink size={12} /> Mở Trang Gốc
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Chưa có bản rip riêng trên trang công khai cho nhân vật này — bạn có thể xuất glTF trực tiếp từ đĩa game gốc bằng công cụ <strong>OpenKumite Converter</strong> bên dưới.
                </div>
              )}

              <div className="btn-row" style={{ marginBottom: 10 }}>
                <a
                  href="https://models.spriters-resource.com/playstation/bloodyroar/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> MR PS1 (19 pack)
                </a>
                <a
                  href="https://models.spriters-resource.com/gamecube/bloodyroarprimalfury/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> MR GC Primal Fury (21 pack)
                </a>
                <a
                  href="https://models.spriters-resource.com/playstation_2/bloodyroar4/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> MR PS2 BR4
                </a>
                <a
                  href="https://github.com/openkumite"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> OpenKumite glTF
                </a>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <img
                  src={wikiRef.wikiImage}
                  alt={cleanFighterId}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  style={{
                    width: 44,
                    height: 44,
                    objectFit: 'cover',
                    borderRadius: 6,
                    border: '1px solid var(--border-strong)',
                    flexShrink: 0,
                  }}
                />
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', flex: 1 }}>
                  <div>
                    <strong>Bloody Roar Wiki</strong>: {WIKI_ROSTER_BREAKDOWN.totalCategoryEntries} mục ={' '}
                    <strong>{WIKI_ROSTER_BREAKDOWN.mainlinePlayableCount}</strong> đấu sĩ chính thức +{' '}
                    {WIKI_ROSTER_BREAKDOWN.storyAndMangaNpcs.length} nhân vật phụ/manga +{' '}
                    {WIKI_ROSTER_BREAKDOWN.subcategoriesCount} danh mục con.
                  </div>
                  <div className="btn-row" style={{ marginTop: 4 }}>
                    <a href={wikiRef.wikiUrl} target="_blank" rel="noreferrer" className="btn btn-sm">
                      <ExternalLink size={11} /> Hồ Sơ Wiki Nhân Vật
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
