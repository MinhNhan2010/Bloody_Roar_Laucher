import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Camera, Crosshair, Layers, Sparkles } from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  renderMatchCanvas,
  renderMatchHud,
} from '../../shared/kumiteEngine.js';
import { getAnimePortraitCanvas } from '../lib/animePortraits';
import { ensureCustomModelsInitialized } from '../lib/customModelStore';
import {
  ArenaCameraPreset,
  ArenaRenderMode,
  ArenaStageId,
  Kumite3DController,
  createKumite3DArena,
} from '../lib/kumite3dArena';

export interface Kumite3DArenaHandle {
  render: (match: any) => void;
}

interface Kumite3DArenaCanvasProps {
  canvasId: string;
  showFrameData?: boolean;
  onToggleFrameData?: () => void;
  onOpenModelManager: () => void;
}

const HUD_PALETTE = {
  bg: '#0e0b0b',
  fg: '#efeae2',
  muted: '#8d8278',
  primary: '#c41e1a',
  warn: '#d4a13a',
  ok: '#2f9e66',
};

export const Kumite3DArenaCanvas = React.forwardRef<Kumite3DArenaHandle, Kumite3DArenaCanvasProps>(
  ({ canvasId, showFrameData = false, onToggleFrameData, onOpenModelManager }, ref) => {
    const stackRef = useRef<HTMLDivElement | null>(null);
    const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const controllerRef = useRef<Kumite3DController | null>(null);

    const [renderMode, setRenderMode] = useState<ArenaRenderMode>('anime');
    const [cameraPreset, setCameraPreset] = useState<ArenaCameraPreset>('arcade');
    const [stageId, setStageId] = useState<ArenaStageId>('cage');
    const [webglFailed, setWebglFailed] = useState(false);

    useEffect(() => {
      ensureCustomModelsInitialized().catch(() => {});
    }, []);

    useEffect(() => {
      const glCanvas = webglCanvasRef.current;
      const container = stackRef.current;
      if (!glCanvas || !container) return;

      let ctrl: Kumite3DController | null = null;
      try {
        ctrl = createKumite3DArena(glCanvas);
        ctrl.setMode(renderMode);
        ctrl.setCameraPreset(cameraPreset);
        ctrl.setStage(stageId);
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          ctrl.resize(rect.width, rect.height);
        }
        controllerRef.current = ctrl;
        setWebglFailed(false);
      } catch {
        setWebglFailed(true);
      }

      const observer =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver((entries) => {
              const entry = entries[0];
              if (entry && controllerRef.current) {
                controllerRef.current.resize(entry.contentRect.width, entry.contentRect.height);
              }
            })
          : null;
      if (observer) observer.observe(container);

      return () => {
        observer?.disconnect();
        ctrl?.dispose();
        controllerRef.current = null;
      };
    }, []);

    useEffect(() => {
      controllerRef.current?.setMode(renderMode);
    }, [renderMode]);

    useEffect(() => {
      controllerRef.current?.setCameraPreset(cameraPreset);
    }, [cameraPreset]);

    useEffect(() => {
      controllerRef.current?.setStage(stageId);
    }, [stageId]);

    useImperativeHandle(
      ref,
      () => ({
        render: (match: any) => {
          if (!match) return;
          const hudCanvas = hudCanvasRef.current;
          const hudCtx = hudCanvas?.getContext('2d');
          if (!hudCtx) return;

          if (renderMode === '2d' || webglFailed || !controllerRef.current) {
            renderMatchCanvas(hudCtx, match, HUD_PALETTE, {
              getPortraitCanvas: getAnimePortraitCanvas,
              showFrameData,
            });
          } else {
            const ctrl = controllerRef.current;
            ctrl.renderFrame(match);
            hudCtx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
            renderMatchHud(hudCtx, match, HUD_PALETTE, {
              getPortraitCanvas: getAnimePortraitCanvas,
              showFrameData,
              projectBox: ctrl.projectBox,
            });
          }
        },
      }),
      [renderMode, webglFailed, showFrameData]
    );

    const cycleCamera = () => {
      setCameraPreset((prev) =>
        prev === 'arcade' ? 'close' : prev === 'close' ? 'wide' : 'arcade'
      );
    };

    const cycleStage = () => {
      setStageId((prev) =>
        prev === 'cage' ? 'shrine' : prev === 'shrine' ? 'tylon' : 'cage'
      );
    };

    const cameraLabel =
      cameraPreset === 'close'
        ? 'Cận Cảnh'
        : cameraPreset === 'wide'
        ? 'Toàn Sân'
        : '2.5D Chuẩn';

    const stageLabel =
      stageId === 'shrine'
        ? 'Võ Đường BR2'
        : stageId === 'tylon'
        ? 'Lab Tylon'
        : 'Lồng Thép BR3';

    return (
      <div>
        <div className="arena-3d-toolbar">
          <div className="btn-row">
            <div className="segmented" role="group" aria-label="Chế độ hiển thị sàn đấu">
              <button
                type="button"
                id={`${canvasId}-mode-anime`}
                className={`seg-btn ${renderMode === 'anime' && !webglFailed ? 'active' : ''}`}
                disabled={webglFailed}
                onClick={() => setRenderMode('anime')}
              >
                Anime Cel
              </button>
              <button
                type="button"
                id={`${canvasId}-mode-3d-hd`}
                className={`seg-btn ${renderMode === '3d-hd' && !webglFailed ? 'active' : ''}`}
                disabled={webglFailed}
                onClick={() => setRenderMode('3d-hd')}
              >
                3D PBR
              </button>
              <button
                type="button"
                id={`${canvasId}-mode-3d-ps1`}
                className={`seg-btn ${renderMode === '3d-ps1' && !webglFailed ? 'active-amber' : ''}`}
                disabled={webglFailed}
                onClick={() => setRenderMode('3d-ps1')}
              >
                PS1 GTE
              </button>
              <button
                type="button"
                id={`${canvasId}-mode-2d`}
                className={`seg-btn ${renderMode === '2d' || webglFailed ? 'active' : ''}`}
                onClick={() => setRenderMode('2d')}
              >
                2D
              </button>
            </div>

            {renderMode !== '2d' && !webglFailed && (
              <>
                <button type="button" className="btn btn-sm" onClick={cycleCamera}>
                  <Camera size={12} />
                  {cameraLabel}
                </button>
                <button
                  type="button"
                  id={`${canvasId}-btn-stage`}
                  className="btn btn-sm"
                  onClick={cycleStage}
                >
                  <Layers size={12} />
                  {stageLabel}
                </button>
              </>
            )}

            {onToggleFrameData && (
              <button
                type="button"
                id={`${canvasId}-btn-hitbox`}
                className={`btn btn-sm ${showFrameData ? 'btn-emerald' : ''}`}
                onClick={onToggleFrameData}
                title="Bật/Tắt Hitbox, Hurtbox & 60fps Frame Data (F3 / Nút Select tay cầm)"
              >
                <Crosshair size={12} />
                Hitbox &amp; Frame
              </button>
            )}
          </div>

          <button
            type="button"
            id="btn-open-3d-models"
            className="btn btn-sm btn-amber"
            onClick={onOpenModelManager}
          >
            <Sparkles size={12} />
            Tủ Model 3D
          </button>
        </div>

        <div ref={stackRef} className="arena-3d-stack">
          <canvas
            ref={webglCanvasRef}
            className="arena-webgl-canvas"
            style={{ display: renderMode === '2d' || webglFailed ? 'none' : 'block' }}
          />
          <canvas
            ref={hudCanvasRef}
            id={canvasId}
            width={ARENA_WIDTH}
            height={ARENA_HEIGHT}
            className={
              renderMode === '2d' || webglFailed
                ? 'arena-hud-canvas solid'
                : 'arena-hud-canvas overlay'
            }
          />
        </div>
      </div>
    );
  }
);

