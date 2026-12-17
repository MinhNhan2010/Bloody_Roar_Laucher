import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Box,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { KUMITE_FIGHTERS } from '../../shared/kumiteEngine.js';
import { EXTERNAL_MODEL_CATALOG } from '../../shared/fighterVisualProfiles.js';
import {
  DEFAULT_MODEL_CALIBRATION,
  ModelForm,
  ensureCustomModelsInitialized,
  getCustomModelEntry,
  importModelFileForFighter,
  listCustomModelRecords,
  removeCustomModel,
  subscribeCustomModels,
  updateCustomModelCalibration,
} from '../lib/customModelStore';
import {
  Fighter3DSlot,
  createFighterSlot3D,
  disposeObject3D,
  poseFighterSlot3D,
} from '../lib/kumite3dBuilder';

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
}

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

  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dragStateRef = useRef<{ active: boolean; lastX: number; yaw: number; pitch: number }>({
    active: false,
    lastX: 0,
    yaw: 0.45,
    pitch: 0.25,
  });

  useEffect(() => {
    if (isOpen && initialFighterId) {
      setSelectedFighterId(initialFighterId === 'bakuryu2' ? 'bakuryu' : initialFighterId);
    }
  }, [isOpen, initialFighterId]);

  useEffect(() => {
    if (!isOpen) return;
    ensureCustomModelsInitialized().catch(() => {});
    const unsub = subscribeCustomModels(() => setRecordsTick((n) => n + 1));
    return unsub;
  }, [isOpen]);

  const cleanFighterId = selectedFighterId === 'bakuryu2' ? 'bakuryu' : selectedFighterId;
  const customEntry = getCustomModelEntry(cleanFighterId, selectedForm);
  const activeCal = customEntry?.record.calibration || DEFAULT_MODEL_CALIBRATION;

  // Interactive 360 Three.js Turntable Preview
  useEffect(() => {
    if (!isOpen) return;
    const canvas = previewCanvasRef.current;
    const box = previewBoxRef.current;
    if (!canvas || !box) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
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
    const camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 40);

    const hemi = new THREE.HemisphereLight('#ffffff', '#1e1617', 1.25);
    const key = new THREE.DirectionalLight('#fff7ed', 2.0);
    key.position.set(2.5, 5, 4);
    const rim = new THREE.DirectionalLight('#ef4444', 1.1);
    rim.position.set(-3, 3, -3);
    scene.add(hemi, key, rim);

    // Pedestal ring
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.3, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.45, metalness: 0.4 })
    );
    baseDisc.position.y = -0.06;
    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.16, 0.02, 8, 40),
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
      const radius = 3.25;
      camera.position.set(
        Math.sin(yaw) * radius,
        0.95 + pitch * 1.15,
        Math.cos(yaw) * radius
      );
      camera.lookAt(0, 0.92, 0);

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
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [isOpen, cleanFighterId, selectedForm, poseMode, autoRotate, recordsTick]);

  if (!isOpen) return null;

  const catalogEntries = (EXTERNAL_MODEL_CATALOG as ExternalCatalogItem[]).filter(
    (item) => item.fighterId === cleanFighterId
  );
  const customRecordsCount = listCustomModelRecords().length;

  const handleFileUpload = async (file?: File | null) => {
    if (!file) return;
    setBusyImport(true);
    setUploadStatus(null);
    try {
      const res = await importModelFileForFighter(cleanFighterId, selectedForm, file);
      const bothMsg =
        res.importedForms.length > 1
          ? `Tự động tách thành công CẢ Human + Beast Form từ ${file.name} (${res.detectedMeshName})!`
          : `Đã nạp model 3D gốc (${res.detectedMeshName}) vào ${selectedForm === 'beast' ? 'Dạng Thú' : 'Dạng Người'}!`;
      setUploadStatus({ ok: true, msg: bothMsg });
    } catch (err) {
      setUploadStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Không đọc được file model 3D.',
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

            <div
              ref={previewBoxRef}
              className="preview-3d-box"
              onPointerDown={(e) => {
                dragStateRef.current.active = true;
                dragStateRef.current.lastX = e.clientX;
              }}
              onPointerMove={(e) => {
                if (!dragStateRef.current.active) return;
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
                {busyImport ? 'Đang giải nén & gắn texture...' : 'Nạp Model Gốc (.ZIP / .GLB / .DAE / .OBJ)'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.glb,.gltf,.dae,.obj"
                style={{ display: 'none' }}
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
              {customEntry && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    await removeCustomModel(cleanFighterId, selectedForm);
                    setUploadStatus({ ok: true, msg: 'Đã khôi phục model 3D tích hợp mặc định.' });
                  }}
                >
                  <Trash2 size={13} />
                  Khôi Phục Mặc Định
                </button>
              )}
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

          {/* Right Column: Live Calibration Sliders + Verified Asset Sources */}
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                  {catalogEntries.map((item) => (
                    <a
                      key={item.url + item.label}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mod-item"
                      style={{ textDecoration: 'none', color: 'inherit', padding: '7px 9px' }}
                    >
                      <span className="mod-left" style={{ fontSize: 12 }}>
                        <ExternalLink size={13} style={{ color: 'var(--accent-amber)', flexShrink: 0 }} />
                        <span>
                          <strong>{item.label}</strong>
                          <br />
                          <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                            {item.source} &bull; {item.format} &bull; {item.license}
                          </span>
                        </span>
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Chưa có bản rip riêng trên trang công khai cho nhân vật này — bạn có thể xuất glTF trực tiếp từ đĩa game gốc bằng công cụ <strong>OpenKumite Converter</strong> bên dưới.
                </div>
              )}

              <div className="btn-row">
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
