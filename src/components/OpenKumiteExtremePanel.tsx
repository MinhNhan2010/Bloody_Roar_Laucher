import React, { useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderSearch,
  Globe,
  Layers,
  Play,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  OFFICIAL_RUNTIME_RELEASES,
  OPEN_SOURCE_MODEL_CONVERTERS,
  getGameById,
} from '../../shared/bloodyRoarCatalog.js';
import { importOriginalModelFolder } from '../lib/customModelStore';
import { GameCatalogEntry, LauncherStatusResponse } from '../types';

export type InstallableRuntimeTarget =
  | 'br2Recomp'
  | 'br2Gym'
  | 'okBeast'
  | 'okBeastWeb'
  | 'brExtremeRecomp';

interface OpenKumiteExtremePanelProps {
  status: LauncherStatusResponse | null;
  installingTarget: string | null;
  onInstallRuntime: (target: InstallableRuntimeTarget) => Promise<void>;
  onStatusMessage?: (msg: string) => void;
}

interface LaunchPreviewPlan {
  commandPreview: string;
  executable: string;
  launcherMode: string;
  installed: boolean;
  recompName?: string;
  generatedConfigs?: Array<{ file: string; content: string }>;
}

export const OpenKumiteExtremePanel: React.FC<OpenKumiteExtremePanelProps> = ({
  status,
  installingTarget,
  onInstallRuntime,
  onStatusMessage,
}) => {
  const extremeGame = getGameById('brextreme') as GameCatalogEntry;
  const okStatus = status?.runtimes?.okBeast;
  const exStatus = status?.runtimes?.brExtreme;

  const [previewPlan, setPreviewPlan] = useState<LaunchPreviewPlan | null>(null);
  const [panelMsg, setPanelMsg] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(
    null
  );
  const [showWebEmbed, setShowWebEmbed] = useState(false);
  const [exportDir, setExportDir] = useState('');
  const [importingModels, setImportingModels] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runPlayOrPreview = async (
    gameId: 'br2' | 'br3' | 'brextreme',
    launcherMode: string,
    dryRun: boolean,
    discRegion = 'USA'
  ) => {
    try {
      const resp = await fetch('/api/launcher/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId,
          launcherMode,
          discRegion,
          dryRun,
        }),
      });
      const rawText = await resp.text();
      let data: {
        ok?: boolean;
        pid?: number;
        error?: string;
        plan?: LaunchPreviewPlan;
      } | null = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
      if (data?.plan) {
        setPreviewPlan(data.plan);
      } else if (dryRun && !data) {
        const fallbackCmd =
          gameId === 'brextreme'
            ? `BloodyRoarExtreme${discRegion === 'EUR' ? '_EUR' : discRegion === 'JPN' ? '_JPN' : ''}.exe --iso "games/Bloody Roar Extreme (${discRegion}).iso"`
            : `okbeast --game ${gameId === 'br3' ? 'br3' : 'br2'}`;
        setPreviewPlan({
          commandPreview: fallbackCmd,
          executable: gameId === 'brextreme' ? 'BloodyRoarExtreme.exe' : 'okbeast',
          launcherMode,
          installed: false,
          recompName:
            gameId === 'brextreme'
              ? 'BloodyRoarExtremeRecomp v1.0.5'
              : 'OpenKumiteBeast v0.2.0 (Rust + wgpu)',
        });
      }
      if (!resp.ok || !data?.ok) {
        setPanelMsg({
          kind: 'warn',
          text:
            data?.error ||
            (dryRun
              ? `Đã hiển thị mẫu lệnh CLI chuẩn (HTTP ${resp.status}).`
              : `Chưa gọi được API khởi chạy cục bộ (HTTP ${resp.status}). Hãy chạy bản Desktop/Portable trên máy của bạn.`),
        });
        return;
      }
      const msg = dryRun
        ? `Đã tạo lệnh khởi chạy chuẩn: ${data.plan?.commandPreview || ''}`
        : `Đã khởi chạy ${data.plan?.recompName || gameId} (PID ${data.pid}). Nhấn F1 trong game để mở 3D Model Viewer / Cấu hình.`;
      setPanelMsg({ kind: 'ok', text: msg });
      onStatusMessage?.(msg);
    } catch (err) {
      setPanelMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi gọi /api/launcher/play.',
      });
    }
  };

  const handleImportConvertedGltfFolder = async () => {
    if (!exportDir.trim()) {
      setPanelMsg({
        kind: 'warn',
        text: 'Hãy dán đường dẫn thư mục chứa file .glTF / .glb bạn đã trích xuất từ đĩa gốc bằng okconv-br1/br2/br3 hoặc OpenKumiteBeast.',
      });
      return;
    }
    setImportingModels(true);
    try {
      const res = await importOriginalModelFolder(exportDir.trim());
      setPanelMsg({
        kind: res.importedCount > 0 ? 'ok' : 'warn',
        text:
          res.importedCount > 0
            ? `Đã nạp ${res.importedCount}/${res.scanned} model nhân vật gốc từ ${res.directory} vào Tủ Model 3D & Sàn Đấu!`
            : `Đã quét ${res.scanned} file trong ${res.directory} nhưng chưa khớp tên đấu sĩ (yugo, alice, long, shenlong...).`,
      });
    } catch (err) {
      setPanelMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không đọc được thư mục xuất glTF.',
      });
    } finally {
      setImportingModels(false);
    }
  };

  const copyCmd = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard block
    }
  };

  return (
    <div id="openkumite-extreme-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {panelMsg && (
        <div className={`alert-banner ${panelMsg.kind}`} style={{ marginBottom: 0 }}>
          <span>{panelMsg.text}</span>
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Left: OpenKumiteBeast v0.2.0 (Rust + wgpu Desktop & WebAssembly) */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Globe size={17} style={{ color: 'var(--accent-amber)' }} />
                OpenKumiteBeast v0.2.0 (BR2 PS1 &amp; BR3 PS2 • Rust + wgpu)
              </h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Engine mô phỏng số nguyên chuẩn từng khung hình • Phím <code>F1</code> mở 3D Fighter/Beast/Animation Viewer
              </div>
            </div>
            <div className="tag-list">
              <span className={`tag ${okStatus?.installed ? 'ok' : ''}`}>
                {okStatus?.installed ? 'Native: Đã cài' : 'Native: Chưa cài'}
              </span>
              <span className={`tag ${okStatus?.webInstalled ? 'ok' : ''}`}>
                {okStatus?.webInstalled ? 'Web WASM: Sẵn sàng' : 'Web WASM: Chưa cài'}
              </span>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              id="btn-install-okbeast-native"
              className="btn btn-primary"
              disabled={installingTarget !== null}
              onClick={() => void onInstallRuntime('okBeast')}
            >
              <ShieldCheck size={14} />
              {installingTarget === 'okBeast'
                ? 'Đang tải & kiểm tra SHA-256...'
                : 'Cài 1-Click OpenKumiteBeast Desktop'}
            </button>
            <button
              type="button"
              id="btn-install-okbeast-web"
              className="btn btn-amber"
              disabled={installingTarget !== null}
              onClick={() => void onInstallRuntime('okBeastWeb')}
            >
              <Download size={14} />
              {installingTarget === 'okBeastWeb'
                ? 'Đang tải gói WASM...'
                : 'Cài Bản Web WASM (3.01 MB)'}
            </button>
            <a
              href={OFFICIAL_RUNTIME_RELEASES.okBeast.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              <ExternalLink size={12} /> GitHub v0.2.0
            </a>
          </div>

          <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
            SHA-256 Windows ZIP: <code>{OFFICIAL_RUNTIME_RELEASES.okBeast.windows.sha256.slice(0, 14)}...</code> •
            Linux TAR.GZ: <code>{OFFICIAL_RUNTIME_RELEASES.okBeast.linux.sha256.slice(0, 14)}...</code> •
            Web WASM: <code>{OFFICIAL_RUNTIME_RELEASES.okBeastWeb.windows.sha256.slice(0, 14)}...</code>
          </div>

          <div className="btn-row">
            <button
              type="button"
              id="btn-launch-okbeast-br2"
              className="btn btn-sm btn-primary"
              onClick={() => void runPlayOrPreview('br2', 'okbeast', false)}
            >
              <Play size={13} /> Chạy BR2 (--game br2)
            </button>
            <button
              type="button"
              id="btn-launch-okbeast-br3"
              className="btn btn-sm btn-primary"
              onClick={() => void runPlayOrPreview('br3', 'okbeast-br3', false)}
            >
              <Play size={13} /> Chạy BR3 PS2 (--game br3)
            </button>
            <button
              type="button"
              id="btn-preview-okbeast-cli"
              className="btn btn-sm"
              onClick={() => void runPlayOrPreview('br3', 'okbeast-br3', true)}
            >
              <Terminal size={13} /> Xem Trước Lệnh CLI
            </button>
            {okStatus?.webInstalled && okStatus.webUrl && (
              <>
                <button
                  type="button"
                  id="btn-toggle-okbeast-web-embed"
                  className="btn btn-sm btn-amber"
                  onClick={() => setShowWebEmbed((v) => !v)}
                >
                  <Globe size={13} /> {showWebEmbed ? 'Ẩn Khung Web WASM' : 'Mở Khung Web WASM Tại Đây'}
                </button>
                <a
                  href={okStatus.webUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={12} /> Tab Mới
                </a>
              </>
            )}
          </div>

          {showWebEmbed && okStatus?.webUrl && (
            <div className="arena-frame-box">
              <div className="arena-hud">
                <span className="mono" style={{ fontSize: 12, color: 'var(--accent-amber)' }}>
                  OPENKUMITEBEAST v0.2.0 WEBASSEMBLY • CHỌN ĐĨA BIN/CUE CỦA BẠN ĐỂ CONVERT TRÊN TRÌNH DUYỆT
                </span>
              </div>
              <iframe
                src={okStatus.webUrl}
                title="OpenKumiteBeast WebAssembly"
                className="arena-iframe"
              />
            </div>
          )}

          <div className="spec-box">
            <div className="spec-label">Phím Tắt OpenKumiteBeast &amp; Trình Xem Model 3D Gốc (F1)</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              • Trong game: <code>WASD</code> di chuyển, <code>J</code> Đấm, <code>K</code> Đá, <code>L</code> Hóa Thú, <code>Enter</code> Start, <code>Backspace</code> chế độ 2v2 / 4 người (BR3).<br />
              • Nhấn <strong><code>F1</code></strong> bất kỳ lúc nào để mở <strong>3D Model Viewer</strong>: <code>←/→</code> đổi đấu sĩ, <code>↑/↓</code> đổi đòn đánh, <code>B</code> chuyển Người/Thú, <code>C</code> đổi trang phục 1P–4P, <code>Q/E</code> đổi sàn đấu!
            </div>
          </div>
        </div>

        {/* Right: BloodyRoarExtremeRecomp v1.0.5 (Xbox XBE -> Native C++) */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Layers size={17} style={{ color: 'var(--accent-crimson-hover)' }} />
                BloodyRoarExtremeRecomp v1.0.5 (Xbox XBE → Native C++)
              </h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Biên dịch tĩnh <code>default.xbe</code> (USA / EUR / JPN) chạy Native PC • Phím <code>F1</code> mở Menu Render Scale
              </div>
            </div>
            <span className={`tag ${exStatus?.installed ? 'ok' : exStatus?.archiveSaved ? 'warn' : ''}`}>
              {exStatus?.installed
                ? 'Đã cài Native .EXE'
                : exStatus?.archiveSaved
                  ? 'Đã tải gói RAR (SHA-256 OK)'
                  : 'Chưa cài'}
            </span>
          </div>

          <div className="btn-row">
            <button
              type="button"
              id="btn-install-extreme-recomp"
              className="btn btn-primary"
              disabled={installingTarget !== null}
              onClick={() => void onInstallRuntime('brExtremeRecomp')}
            >
              <ShieldCheck size={14} />
              {installingTarget === 'brExtremeRecomp'
                ? 'Đang tải & xác thực SHA-256...'
                : 'Tải & Xác Thực ExtremeRecomp v1.0.5 (17.4 MB)'}
            </button>
            <button
              type="button"
              id="btn-preview-extreme-cli"
              className="btn btn-sm"
              onClick={() => void runPlayOrPreview('brextreme', 'direct', true, 'USA')}
            >
              <Terminal size={13} /> Xem Trước CLI &amp; settings.toml
            </button>
            <a
              href={OFFICIAL_RUNTIME_RELEASES.brExtremeRecomp.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              <ExternalLink size={12} /> GitHub MIT
            </a>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Phân vùng</th>
                  <th>Thực thi Native</th>
                  <th>SHA-1 <code>default.xbe</code> chuẩn</th>
                </tr>
              </thead>
              <tbody>
                {extremeGame.discs
                  .filter((d) => d.platform === 'Xbox')
                  .map((d) => (
                    <tr key={d.serial}>
                      <td><strong>{d.region}</strong></td>
                      <td>
                        <code>
                          {d.region === 'EUR'
                            ? 'BloodyRoarExtreme_EUR.exe'
                            : d.region === 'JPN'
                              ? 'BloodyRoarExtreme_JPN.exe'
                              : 'BloodyRoarExtreme.exe'}
                        </code>
                      </td>
                      <td><code>{d.sha1?.slice(0, 16)}...</code></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {previewPlan && (
            <div className="code-block">
              <div style={{ color: 'var(--accent-amber)', fontWeight: 700, marginBottom: 4 }}>
                CLI Preview ({previewPlan.recompName || previewPlan.launcherMode}):
              </div>
              <div>{previewPlan.commandPreview}</div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Full-Width Bridge: "Do those open-source repos contain character models?" -> Disc-to-glTF Model Extractor */}
      <div className="panel" id="panel-opensource-gltf-bridge">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">
              <Box size={17} style={{ color: 'var(--accent-amber)' }} />
              Giải Đáp &amp; Cầu Nối Model Nhân Vật Gốc: Từ Đĩa Hợp Pháp (BYOD) → Skinned glTF → Tủ Model 3D
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 3 }}>
              Các kho GitHub mã nguồn mở <strong>không đính kèm sẵn file 3D có bản quyền</strong> để tránh vi phạm DMCA — thay vào đó, bộ <code>ok_br1/br2/br3_converter</code> giải mã <strong>100% model nhân vật gốc (kèm xương skinning, đủ trang phục &amp; animation)</strong> trực tiếp từ đĩa <code>.bin/.cue/.iso</code> của bạn ra chuẩn <code>.glTF</code> chỉ trong 5–25 giây! (Khi chưa có đĩa, Launcher vẫn trang bị sẵn 50 model Thực Tế + 50 bộ phụ kiện Sculta nguyên bản để chơi ngay.)
            </div>
          </div>
          <span className="tag ok">
            <CheckCircle2 size={12} /> Tương thích Tủ Model 3D
          </span>
        </div>

        <div className="grid-equal" style={{ gap: 10, marginBottom: 14 }}>
          {(OPEN_SOURCE_MODEL_CONVERTERS as Array<{
            id: string;
            title: string;
            repo: string;
            discs: string[];
            outputs: string;
            cliExample: string;
          }>).map((conv) => (
            <div key={conv.id} className="spec-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: '0.83rem', color: 'var(--text-primary)' }}>{conv.title}</strong>
                <a href={conv.repo} target="_blank" rel="noreferrer" className="tag warn">
                  GitHub ↗
                </a>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{conv.outputs}</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <code style={{ fontSize: '0.73rem', color: 'hsl(41, 80%, 74%)', wordBreak: 'break-all' }}>
                  {conv.cliExample}
                </code>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void copyCmd(conv.id, conv.cliExample)}
                >
                  {copiedId === conv.id ? 'Đã copy' : 'Copy'}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            id="okconv-gltf-folder-input"
            type="text"
            className="input mono"
            style={{ flex: '1 1 320px' }}
            placeholder="Dán thư mục xuất glTF từ okconv-br1/br2/br3 hoặc OpenKumite (VD: D:\\BloodyRoar\\okb2_export)"
            value={exportDir}
            onChange={(e) => setExportDir(e.target.value)}
          />
          <button
            type="button"
            id="btn-import-okconv-gltf"
            className="btn btn-primary"
            disabled={importingModels}
            onClick={() => void handleImportConvertedGltfFolder()}
          >
            <FolderSearch size={14} />
            {importingModels ? 'Đang quét & nạp glTF...' : 'Nạp Thư Mục glTF Gốc Vào Tủ Model 3D'}
          </button>
        </div>
      </div>
    </div>
  );
};
