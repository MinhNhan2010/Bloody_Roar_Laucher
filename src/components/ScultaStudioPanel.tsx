import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  ExternalLink,
  Play,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { KUMITE_FIGHTERS } from '../../shared/kumiteEngine.js';
import { ModelForm, importModelFromArrayBuffer } from '../lib/customModelStore';

interface ScultaStatus {
  ok: boolean;
  installed: boolean;
  version: string | null;
  binPath: string | null;
  mcpPath: string | null;
  pinnedVersion: string;
  platformKey: string;
  assetAvailable: boolean;
  asset: string | null;
  license: string;
  releaseUrl: string;
}

interface ScultaEvalResponse {
  ok: boolean;
  error?: string;
  text?: string;
  pngBase64?: string | null;
  glbBase64?: string | null;
  glbBytes?: number;
  report?: {
    ok?: boolean;
    elapsed_ms?: number;
    parts?: Record<
      string,
      {
        verts?: number;
        tris?: number;
        watertight?: boolean;
        non_manifold_edges?: number;
      }
    >;
  } | null;
}

const SCULTA_TEMPLATES: Array<{ id: string; label: string; desc: string; code: string }> = [
  {
    id: 'tylon-pod',
    label: 'Ống Tylon Lab',
    desc: 'Đạo cụ sàn đấu Lab Tylon (CSG + PBR)',
    code: `smooth(35)
_ped = cyl(0.55, 0.18, segs=32, z0=0) | bevel(top, 0.03)
_cap = cyl(0.52, 0.16, segs=32, z0=1.82) | bevel(bottom, 0.03)
frame = _ped | union(_cap) | mat("tylon_steel", color=(0.24, 0.28, 0.34), metallic=0.88, roughness=0.28)
glass = cyl(0.46, 1.64, segs=32, z0=0.18) | shell(0.025, open_top=true) | mat("tylon_glass", color=(0.16, 0.85, 0.72), metallic=0.1, roughness=0.15)
core = sphere(0.18, segs=24, at=(0, 0, 1.0)) | mat("zoanthrope_core", color=(0.95, 0.32, 0.18), metallic=0.3, roughness=0.25)
`,
  },
  {
    id: 'fighter-accessory',
    label: 'Phụ Kiện Xương BR_*',
    desc: 'Băng đô & thẻ bài gắn xương BR_Head / BR_Torso',
    code: `smooth(35)
band = cyl(0.105, 0.028, segs=32, z0=0.07) | shell(0.008, open_top=true) | mat("headband", color=(0.82, 0.14, 0.14), roughness=0.6) | group("BR_Head/headband")
crest = cone(0.018, 0.0, 0.048, segs=4, z0=0.095) | move(0, -0.106, 0) | mat("crest_gold", color=(0.92, 0.74, 0.22), metallic=0.88, roughness=0.28) | group("BR_Head/headband")
tag_a = box(0.024, 0.003, 0.038, at=(-0.01, -0.13, 0.18)) | bevel(vertical, 0.004) | mat("dogtag", color=(0.82, 0.85, 0.9), metallic=0.92, roughness=0.22) | group("BR_Torso/dogtags")
`,
  },
  {
    id: 'cage-pillar',
    label: 'Trụ Lồng Thép BR3',
    desc: 'Trụ bát giác khoét rãnh gắn đèn cảnh báo',
    code: `smooth(30)
_col = cyl(0.22, 2.4, segs=8, z0=0)
_slot = box(0.16, 0.5, 1.6, at=(0, 0, 1.2))
pillar = _col | cut(_slot) | mat("cage_iron", color=(0.18, 0.2, 0.23), metallic=0.85, roughness=0.38)
beacon = sphere(0.13, segs=20, at=(0, 0, 2.5)) | mat("strobe", color=(0.95, 0.18, 0.12), metallic=0.2, roughness=0.2)
`,
  },
];

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export const ScultaStudioPanel: React.FC<{ onStatusMessage?: (msg: string) => void }> = ({
  onStatusMessage,
}) => {
  const [scultaStatus, setScultaStatus] = useState<ScultaStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [running, setRunning] = useState(false);
  const [source, setSource] = useState<string>(SCULTA_TEMPLATES[0].code);
  const [view, setView] = useState<'iso' | 'front' | 'left' | 'top' | 'quad'>('iso');
  const [evalRes, setEvalRes] = useState<ScultaEvalResponse | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [targetFighter, setTargetFighter] = useState<string>('yugo');
  const [targetForm, setTargetForm] = useState<ModelForm>('human');
  const [copiedMcp, setCopiedMcp] = useState(false);

  const fetchScultaStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/sculta/status');
      if (resp.ok) {
        const data = (await resp.json()) as ScultaStatus;
        setScultaStatus(data);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void fetchScultaStatus();
  }, [fetchScultaStatus]);

  const handleInstallSculta = async () => {
    setInstalling(true);
    setBanner({
      kind: 'warn',
      text: 'Đang tải Sculta v0.4.7 từ GitHub chính thức và xác thực SHA-256...',
    });
    try {
      const resp = await fetch('/api/sculta/install', { method: 'POST' });
      const raw = await resp.text();
      let data: { ok?: boolean; error?: string; file?: string; status?: ScultaStatus } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      if (!resp.ok || !data?.ok) {
        setBanner({
          kind: 'error',
          text: data?.error || `Không kết nối được API cài Sculta cục bộ (HTTP ${resp.status}).`,
        });
        return;
      }
      if (data.status) setScultaStatus(data.status);
      else await fetchScultaStatus();
      const msg = `Đã cài Sculta v0.4.7 (${data.file}) vào runtimes/sculta/.`;
      setBanner({ kind: 'ok', text: msg });
      onStatusMessage?.(msg);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi kết nối tải Sculta.',
      });
    } finally {
      setInstalling(false);
    }
  };

  const handleRunEval = async () => {
    setRunning(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/sculta/eval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, view, size: 560 }),
      });
      const raw = await resp.text();
      let data: ScultaEvalResponse | null = null;
      try {
        data = JSON.parse(raw) as ScultaEvalResponse;
      } catch {
        data = null;
      }
      if (data) setEvalRes(data);
      if (!resp.ok || !data?.ok) {
        setBanner({
          kind: resp.status === 412 ? 'warn' : 'error',
          text:
            data?.error ||
            `Không gọi được API biên dịch Sculta cục bộ (HTTP ${resp.status}). Hãy chạy Launcher trên máy của bạn.`,
        });
        return;
      }
      setBanner({
        kind: 'ok',
        text: `Đã dựng GLB (${((data.glbBytes || 0) / 1024).toFixed(1)} KB) chuẩn manifold.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi gọi /api/sculta/eval.',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadGlb = () => {
    if (!evalRes?.glbBase64) return;
    const buf = base64ToArrayBuffer(evalRes.glbBase64);
    const blob = new Blob([buf], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sculta_${targetFighter}_${targetForm}.glb`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleImportIntoVault = async () => {
    if (!evalRes?.glbBase64) return;
    try {
      const buf = base64ToArrayBuffer(evalRes.glbBase64);
      const fileName = `sculta_${targetFighter}_${targetForm}.glb`;
      await importModelFromArrayBuffer(
        targetFighter,
        targetForm,
        buf,
        fileName,
        'user'
      );
      const msg = `Đã nạp ${fileName} vào Tủ Model 3D cho ${targetFighter.toUpperCase()}.`;
      setBanner({ kind: 'ok', text: msg });
      onStatusMessage?.(msg);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không nạp được GLB vào Tủ Model.',
      });
    }
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        sculta: scultaStatus?.mcpPath
          ? { command: scultaStatus.mcpPath, args: [] }
          : { command: 'npx', args: ['-y', '-p', 'sculta-3d@0.4.7', 'sculta-mcp'] },
      },
    },
    null,
    2
  );

  const partEntries = Object.entries(evalRes?.report?.parts || {});
  const totalTris = partEntries.reduce((acc, [, p]) => acc + (p.tris || 0), 0);

  return (
    <div id="sculta-studio-panel" className="stack-md">
      <div className="section-bar" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="panel-title">
            <Box size={15} style={{ color: 'var(--accent-amber)' }} />
            Sculta 3D CAD Studio v{scultaStatus?.pinnedVersion || '0.4.7'}
          </h2>
          <div className="panel-sub">Dựng đạo cụ sàn đấu &amp; phụ kiện gắn xương BR_* chuẩn manifold</div>
        </div>
        <div className="btn-row">
          <span className={`tag ${scultaStatus?.installed ? 'ok' : 'warn'}`}>
            {scultaStatus?.installed ? (
              <>
                <CheckCircle2 size={11} /> {scultaStatus.version}
              </>
            ) : (
              'Chưa cài Sculta'
            )}
          </span>
          <button
            type="button"
            id="btn-install-sculta"
            className="btn btn-primary btn-sm"
            disabled={installing}
            onClick={() => void handleInstallSculta()}
          >
            <ShieldCheck size={12} />
            {installing
              ? 'Đang cài...'
              : scultaStatus?.installed
              ? 'Xác Thực Lại'
              : 'Cài Sculta v0.4.7'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void fetchScultaStatus()}>
            <RefreshCw size={12} />
          </button>
          {scultaStatus?.releaseUrl && (
            <a
              href={scultaStatus.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              <ExternalLink size={11} /> GPL-3.0
            </a>
          )}
        </div>
      </div>

      {banner && (
        <div className={`alert-banner ${banner.kind}`} style={{ marginBottom: 0 }}>
          <span>{banner.text}</span>
        </div>
      )}

      <div className="grid-2">
        {/* Left: Sculta-Pipe Editor */}
        <div className="panel stack-sm">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span className="spec-label" style={{ marginBottom: 0 }}>Mã Sculta-Pipe</span>
            <div className="btn-row">
              {SCULTA_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  id={`btn-sculta-tpl-${tpl.id}`}
                  className="btn btn-sm"
                  onClick={() => setSource(tpl.code)}
                  title={tpl.desc}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="sculta-source-editor"
            className="input mono"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            rows={11}
            spellCheck={false}
            style={{ lineHeight: 1.45, resize: 'vertical' }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="segmented">
              {(['iso', 'front', 'left', 'top', 'quad'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`seg-btn ${view === v ? 'active' : ''}`}
                  onClick={() => setView(v)}
                >
                  {v.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              id="btn-sculta-eval"
              className="btn btn-primary"
              disabled={running}
              onClick={() => void handleRunEval()}
            >
              <Play size={13} />
              {running ? 'Đang dựng...' : 'Render GLB'}
            </button>
          </div>

          <details className="classic-details">
            <summary>Cấu Hình sculta-mcp Thủ Công</summary>
            <div className="classic-details-body stack-sm">
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(mcpSnippet);
                      setCopiedMcp(true);
                      window.setTimeout(() => setCopiedMcp(false), 1500);
                    } catch {
                      // ignore clipboard block
                    }
                  }}
                >
                  {copiedMcp ? 'Đã copy' : 'Copy JSON'}
                </button>
              </div>
              <pre className="code-block" style={{ margin: 0 }}>
                {mcpSnippet}
              </pre>
            </div>
          </details>
        </div>

        {/* Right: Render Preview & Export */}
        <div className="panel stack-sm">
          <div className="panel-header" style={{ marginBottom: 2 }}>
            <h3 className="panel-title">Xem Trước &amp; Kiểm Định Manifold</h3>
            {evalRes?.glbBytes ? (
              <span className="tag ok mono">{(evalRes.glbBytes / 1024).toFixed(1)} KB</span>
            ) : null}
          </div>

          <div id="sculta-preview-viewport" className="viewport-dark">
            {evalRes?.pngBase64 ? (
              <img
                src={`data:image/png;base64,${evalRes.pngBase64}`}
                alt="Sculta Preview"
                style={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 12.5 }}>
                Nhấn <strong>Render GLB</strong> để biên dịch khối 3D kín nước (watertight).
              </div>
            )}
          </div>

          {partEntries.length > 0 && (
            <div className="tag-list">
              <span className="tag ok">Chi tiết: {partEntries.length}</span>
              <span className="tag mono">{totalTris} tris</span>
              {partEntries.map(([name, info]) => (
                <span key={name} className={`tag ${info.watertight ? 'ok' : 'warn'}`}>
                  {name}: {info.tris || 0}t
                </span>
              ))}
            </div>
          )}

          {evalRes?.glbBase64 && (
            <div className="btn-row">
              <button
                type="button"
                id="btn-sculta-download-glb"
                className="btn btn-sm btn-amber"
                onClick={handleDownloadGlb}
              >
                <Download size={12} /> Tải .GLB
              </button>
              <select
                className="select-compact"
                value={targetFighter}
                onChange={(e) => setTargetFighter(e.target.value)}
                aria-label="Chọn đấu sĩ"
              >
                {(KUMITE_FIGHTERS as Array<{ id: string; name: string }>).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <select
                className="select-compact"
                value={targetForm}
                onChange={(e) => setTargetForm(e.target.value as ModelForm)}
                aria-label="Chọn dạng"
              >
                <option value="human">Dạng Người</option>
                <option value="beast">Dạng Thú</option>
              </select>
              <button
                type="button"
                id="btn-sculta-import-vault"
                className="btn btn-sm btn-primary"
                onClick={() => void handleImportIntoVault()}
              >
                <Upload size={12} /> Nạp Tủ Model
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
