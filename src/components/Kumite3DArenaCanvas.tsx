import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Box, Camera, Layers, Sparkles } from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  renderMatchCanvas,
  renderMatchHud,
} from '../../shared/kumiteEngine.js';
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
  onOpenModelManager: () => void;
}

const HUD_PALETTE = {
  bg: '#110e0d',
  fg: '#f3efe9',
  muted: '#8d8278',
  primary: '#da221b',
  warn: '#f4a520',
  ok: '#2bb673',
};

export const Kumite3DArenaCanvas = React.forwardRef<Kumite3DArenaHandle, Kumite3DArenaCanvasProps>(
  ({ canvasId, onOpenModelManager }, ref) => {
    const stackRef = useRef<HTMLDivElement | null>(null);
    const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const controllerRef = useRef<Kumite3DController | null>(null);

    const [renderMode, setRenderMode] = useState<ArenaRenderMode>('3d-hd');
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
            renderMatchCanvas(hudCtx, match, HUD_PALETTE);
          } else {
            controllerRef.current.renderFrame(match);
            hudCtx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
            renderMatchHud(hudCtx, match, HUD_PALETTE);
          }
        },
      }),
      [renderMode, webglFailed]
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
        : 'Arcade 2.5D';

    const stageLabel =
      stageId === 'shrine'
        ? 'Võ Đường BR2'
        : stageId === 'tylon'
        ? 'Phòng Lab Tylon'
        : 'Lồng Thép BR3';

    return (
      <div>
        <div className="arena-3d-toolbar">
          <div className="btn-row">
            <button
              type="button"
              id={`${canvasId}-mode-3d-hd`}
              className={`btn btn-sm ${renderMode === '3d-hd' && !webglFailed ? 'btn-primary' : ''}`}
              disabled={webglFailed}
              onClick={() => setRenderMode('3d-hd')}
            >
              <Box size={13} />
              3D HD (GC/PS2)
            </button>
            <button
              type="button"
              id={`${canvasId}-mode-3d-ps1`}
              className={`btn btn-sm ${renderMode === '3d-ps1' && !webglFailed ? 'btn-amber' : ''}`}
              disabled={webglFailed}
              onClick={() => setRenderMode('3d-ps1')}
            >
              3D PS1 GTE
            </button>
            <button
              type="button"
              id={`${canvasId}-mode-2d`}
              className={`btn btn-sm ${renderMode === '2d' || webglFailed ? 'btn-emerald' : ''}`}
              onClick={() => setRenderMode('2d')}
            >
              2D Cổ Điển
            </button>
            {renderMode !== '2d' && !webglFailed && (
              <>
                <button type="button" className="btn btn-sm" onClick={cycleCamera}>
                  <Camera size={13} />
                  Góc Máy: {cameraLabel}
                </button>
                <button
                  type="button"
                  id={`${canvasId}-btn-stage`}
                  className="btn btn-sm"
                  onClick={cycleStage}
                >
                  <Layers size={13} />
                  Sân: {stageLabel}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            id="btn-open-3d-models"
            className="btn btn-sm btn-amber"
            onClick={onOpenModelManager}
          >
            <Sparkles size={13} />
            Model 3D Gốc &amp; Tinh Chỉnh (25 Đấu Sĩ)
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
