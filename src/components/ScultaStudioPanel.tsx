import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  ExternalLink,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
    label: 'Ống Sinh Học Tylon (Arena Prop)',
    desc: 'CSG boolean + bevel + vật liệu kính/kim loại PBR cho sàn đấu Tylon Lab.',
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
    label: 'Phụ Kiện Đấu Sĩ Gắn Xương BR_*',
    desc: 'Nhóm cấp cao BR_Head & BR_Torso tự động bám cứng theo xương đấu sĩ.',
    code: `smooth(35)
band = cyl(0.105, 0.028, segs=32, z0=0.07) | shell(0.008, open_top=true) | mat("headband", color=(0.82, 0.14, 0.14), roughness=0.6) | group("BR_Head/headband")
crest = cone(0.018, 0.0, 0.048, segs=4, z0=0.095) | move(0, -0.106, 0) | mat("crest_gold", color=(0.92, 0.74, 0.22), metallic=0.88, roughness=0.28) | group("BR_Head/headband")
tag_a = box(0.024, 0.003, 0.038, at=(-0.01, -0.13, 0.18)) | bevel(vertical, 0.004) | mat("dogtag", color=(0.82, 0.85, 0.9), metallic=0.92, roughness=0.22) | group("BR_Torso/dogtags")
`,
  },
  {
    id: 'cage-pillar',
    label: 'Trụ Lồng Thép Bát Giác (CSG Cut)',
    desc: 'Trụ thép khoét rãnh gắn đèn cảnh báo cho sàn Lồng Ngầm.',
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
      text: 'Đang tải Sculta v0.4.7 từ GitHub chính thức và kiểm tra mã băm SHA-256...',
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
      const msg = `Đã cài Sculta v0.4.7 (${data.file}, SHA-256 khớp) vào runtimes/sculta/.`;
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
            `Không gọi được API biên dịch Sculta cục bộ (HTTP ${resp.status}). Hãy chạy Launcher trên máy cá nhân của bạn.`,
        });
        return;
      }
      setBanner({
        kind: 'ok',
        text: `Đã dựng thành công GLB (${((data.glbBytes || 0) / 1024).toFixed(1)} KB) với kiểm định manifold nghiêm ngặt.`,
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
      const msg = `Đã nạp ${fileName} vào Tủ Model 3D cho ${targetFighter.toUpperCase()} (${targetForm === 'beast' ? 'Dạng Thú' : 'Dạng Người'}).`;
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
          ? {
              command: scultaStatus.mcpPath,
              args: [],
            }
          : {
              command: 'npx',
              args: ['-y', '-p', 'sculta-3d@0.4.7', 'sculta-mcp'],
            },
      },
    },
    null,
    2
  );

  const partEntries = Object.entries(evalRes?.report?.parts || {});
  const totalTris = partEntries.reduce((acc, [, p]) => acc + (p.tris || 0), 0);

  return (
    <div id="sculta-studio-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="panel">
        <div className="panel-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="panel-title">
              <Box size={18} style={{ color: 'var(--accent-amber)' }} />
              Sculta 3D Studio v{scultaStatus?.pinnedVersion || '0.4.7'} — Procedural CAD, Đạo Cụ Sàn Đấu &amp; Phụ Kiện Đấu Sĩ
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Ngôn ngữ dựng hình chính xác <strong>Sculta-Pipe</strong> (GPL-3.0, tải theo yêu cầu từ GitHub chính thức với xác thực SHA-256, chạy an toàn với <code>--no-fs</code> và kiểm định manifold nghiêm ngặt).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`tag ${scultaStatus?.installed ? 'ok' : 'warn'}`}>
              {scultaStatus?.installed ? (
                <>
                  <CheckCircle2 size={12} /> {scultaStatus.version}
                </>
              ) : (
                'Chưa cài Sculta'
              )}
            </span>
            <button
              type="button"
              id="btn-install-sculta"
              className="btn btn-primary"
              disabled={installing}
              onClick={() => void handleInstallSculta()}
            >
              <ShieldCheck size={14} />
              {installing
                ? 'Đang tải & kiểm tra SHA-256...'
                : scultaStatus?.installed
                  ? 'Cài Lại / Xác Thực Sculta v0.4.7'
                  : 'Cài 1-Click Sculta v0.4.7'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void fetchScultaStatus()}
            >
              <RefreshCw size={13} />
            </button>
            {scultaStatus?.releaseUrl && (
              <a
                href={scultaStatus.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-sm"
              >
                <ExternalLink size={12} /> Release GPL-3.0
              </a>
            )}
          </div>
        </div>

        {banner && (
          <div className={`alert-banner ${banner.kind}`} style={{ marginTop: 10 }}>
            <span>{banner.text}</span>
          </div>
        )}
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Left: Sculta-Pipe Editor */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
            <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Mẫu Sculta-Pipe Có Sẵn (Bấm để nạp mã):
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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

          <textarea
            id="sculta-source-editor"
            className="input mono"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            rows={12}
            spellCheck={false}
            style={{
              width: '100%',
              fontFamily: 'monospace',
              fontSize: '0.8rem',
              lineHeight: 1.45,
              resize: 'vertical',
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Góc chụp:</span>
              {(['iso', 'front', 'left', 'top', 'quad'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`btn btn-sm ${view === v ? 'btn-primary' : ''}`}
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
              <Play size={14} />
              {running ? 'Đang biên dịch CAD...' : 'Chạy Sculta & Render GLB'}
            </button>
          </div>

          {/* Manual MCP Config Snippet */}
          <div
            style={{
              marginTop: 6,
              padding: 10,
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'rgba(2, 6, 23, 0.65)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                Đoạn cấu hình <code>sculta-mcp</code> (dán thủ công vào <code>mcp_config.json</code> nếu cần):
              </span>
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
                {copiedMcp ? 'Đã copy!' : 'Copy JSON'}
              </button>
            </div>
            <pre style={{ margin: 0, fontSize: '0.73rem', overflowX: 'auto', color: '#94a3b8' }}>
              {mcpSnippet}
            </pre>
          </div>
        </div>

        {/* Right: Render Preview + Invariants + Export / Vault Import */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="panel-header">
            <h3 className="panel-title" style={{ fontSize: '0.95rem' }}>
              Kết Quả Render &amp; Kiểm Định Hình Học (Manifold Invariants)
            </h3>
            {evalRes?.glbBytes ? (
              <span className="tag ok">{(evalRes.glbBytes / 1024).toFixed(1)} KB GLB</span>
            ) : null}
          </div>

          <div
            id="sculta-preview-viewport"
            style={{
              minHeight: 260,
              borderRadius: 10,
              border: '1px solid var(--border-subtle)',
              background: '#05070e',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {evalRes?.pngBase64 ? (
              <img
                src={`data:image/png;base64,${evalRes.pngBase64}`}
                alt="Sculta Preview"
                style={{ maxWidth: '100%', maxHeight: 340, objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                Nhấn <strong>"Chạy Sculta &amp; Render GLB"</strong> để biên dịch mã Sculta-Pipe, kiểm tra lưới kín nước (watertight) và xem trước ảnh render 3D.
              </div>
            )}
          </div>

          {partEntries.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <span className="tag ok">Chi tiết: <strong>{partEntries.length}</strong></span>
              <span className="tag">Tổng tam giác: <strong>{totalTris}</strong></span>
              {typeof evalRes?.report?.elapsed_ms === 'number' && (
                <span className="tag">Thời gian: <strong>{evalRes.report.elapsed_ms.toFixed(1)} ms</strong></span>
              )}
              {partEntries.map(([name, info]) => (
                <span key={name} className={`tag ${info.watertight ? 'ok' : 'warn'}`}>
                  {name}: {info.tris || 0} tris {info.watertight ? '• kín' : ''}
                </span>
              ))}
            </div>
          )}

          {evalRes?.glbBase64 && (
            <div
              style={{
                padding: 10,
                borderRadius: 8,
                border: '1px solid var(--border-subtle)',
                background: 'rgba(15, 23, 42, 0.5)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  id="btn-sculta-download-glb"
                  className="btn btn-amber"
                  onClick={handleDownloadGlb}
                >
                  <Download size={14} /> Tải File .GLB
                </button>
                <select
                  className="input"
                  value={targetFighter}
                  onChange={(e) => setTargetFighter(e.target.value)}
                  style={{ width: 'auto', minWidth: 130 }}
                  aria-label="Chọn đấu sĩ"
                >
                  {(KUMITE_FIGHTERS as Array<{ id: string; name: string }>).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <select
                  className="input"
                  value={targetForm}
                  onChange={(e) => setTargetForm(e.target.value as ModelForm)}
                  style={{ width: 'auto' }}
                  aria-label="Chọn dạng Người hoặc Thú"
                >
                  <option value="human">Dạng Người</option>
                  <option value="beast">Dạng Thú</option>
                </select>
                <button
                  type="button"
                  id="btn-sculta-import-vault"
                  className="btn btn-primary"
                  onClick={() => void handleImportIntoVault()}
                >
                  <Upload size={14} /> Nạp Vào Tủ Model
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
