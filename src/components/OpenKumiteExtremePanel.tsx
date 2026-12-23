import React, { useState } from 'react';
import {
  Box,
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
              : 'OpenKumiteBeast v0.2.0',
        });
      }
      if (!resp.ok || !data?.ok) {
        setPanelMsg({
          kind: 'warn',
          text:
            data?.error ||
            (dryRun
              ? `Đã hiển thị mẫu lệnh CLI chuẩn (HTTP ${resp.status}).`
              : `Chưa gọi được API khởi chạy cục bộ (HTTP ${resp.status}). Hãy chạy bản Portable trên máy của bạn.`),
        });
        return;
      }
      const msg = dryRun
        ? `Lệnh khởi chạy: ${data.plan?.commandPreview || ''}`
        : `Đã khởi chạy ${data.plan?.recompName || gameId} (PID ${data.pid}). Nhấn F1 trong game để mở 3D Viewer / Cấu hình.`;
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
        text: 'Hãy dán đường dẫn thư mục chứa file .glTF / .glb đã trích xuất từ đĩa gốc.',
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
            ? `Đã nạp ${res.importedCount}/${res.scanned} model nhân vật gốc từ ${res.directory} vào Tủ Model 3D!`
            : `Đã quét ${res.scanned} file trong ${res.directory} nhưng chưa khớp tên đấu sĩ.`,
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
    <div id="openkumite-extreme-panel" className="stack-md">
      {panelMsg && (
        <div className={`alert-banner ${panelMsg.kind}`} style={{ marginBottom: 0 }}>
          <span>{panelMsg.text}</span>
        </div>
      )}

      <div className="grid-equal">
        {/* Left: OpenKumiteBeast v0.2.0 */}
        <div className="panel stack-sm">
          <div className="panel-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="panel-title">
                <Globe size={15} style={{ color: 'var(--accent-amber)' }} />
                OpenKumiteBeast v0.2.0
              </h2>
              <div className="panel-sub">BR2 PS1 &amp; BR3 PS2 • Rust + wgpu • Phím F1 mở 3D Viewer</div>
            </div>
            <div className="tag-list">
              <span className={`tag ${okStatus?.installed ? 'ok' : ''}`}>
                {okStatus?.installed ? 'Desktop: Đã cài' : 'Desktop: Chưa cài'}
              </span>
              <span className={`tag ${okStatus?.webInstalled ? 'ok' : ''}`}>
                {okStatus?.webInstalled ? 'WASM: Sẵn sàng' : 'WASM: Chưa cài'}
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
              <ShieldCheck size={13} />
              {installingTarget === 'okBeast' ? 'Đang cài...' : 'Cài Desktop'}
            </button>
            <button
              type="button"
              id="btn-install-okbeast-web"
              className="btn btn-amber"
              disabled={installingTarget !== null}
              onClick={() => void onInstallRuntime('okBeastWeb')}
            >
              <Download size={13} />
              {installingTarget === 'okBeastWeb' ? 'Đang tải...' : 'Cài Web WASM'}
            </button>
            <a
              href={OFFICIAL_RUNTIME_RELEASES.okBeast.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              <ExternalLink size={11} /> GitHub
            </a>
          </div>

          <div className="btn-row">
            <button
              type="button"
              id="btn-launch-okbeast-br2"
              className="btn btn-sm btn-primary"
              onClick={() => void runPlayOrPreview('br2', 'okbeast', false)}
            >
              <Play size={12} /> Chạy BR2
            </button>
            <button
              type="button"
              id="btn-launch-okbeast-br3"
              className="btn btn-sm btn-primary"
              onClick={() => void runPlayOrPreview('br3', 'okbeast-br3', false)}
            >
              <Play size={12} /> Chạy BR3 PS2
            </button>
            <button
              type="button"
              id="btn-preview-okbeast-cli"
              className="btn btn-sm"
              onClick={() => void runPlayOrPreview('br3', 'okbeast-br3', true)}
            >
              <Terminal size={12} /> Lệnh CLI
            </button>
            {okStatus?.webInstalled && okStatus.webUrl && (
              <button
                type="button"
                id="btn-toggle-okbeast-web-embed"
                className="btn btn-sm btn-amber"
                onClick={() => setShowWebEmbed((v) => !v)}
              >
                <Globe size={12} /> {showWebEmbed ? 'Đóng WASM' : 'Mở WASM'}
              </button>
            )}
          </div>

          {showWebEmbed && okStatus?.webUrl && (
            <div className="arena-frame-box">
              <iframe
                src={okStatus.webUrl}
                title="OpenKumiteBeast WebAssembly"
                className="arena-iframe"
              />
            </div>
          )}

          <div className="spec-box" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            Phím tắt: <code>WASD</code> Di chuyển • <code>J/K/L</code> Đấm/Đá/Hóa Thú • <code>F1</code>{' '}
            mở <strong>3D Fighter &amp; Animation Viewer</strong> (<code>B</code> đổi Người/Thú,{' '}
            <code>C</code> đổi trang phục 1P–4P).
          </div>
        </div>

        {/* Right: BloodyRoarExtremeRecomp v1.0.5 */}
        <div className="panel stack-sm">
          <div className="panel-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="panel-title">
                <Layers size={15} style={{ color: 'var(--accent-crimson-hover)' }} />
                ExtremeRecomp v1.0.5
              </h2>
              <div className="panel-sub">Xbox default.xbe → Native PC (USA / EUR / JPN)</div>
            </div>
            <span className={`tag ${exStatus?.installed ? 'ok' : exStatus?.archiveSaved ? 'warn' : ''}`}>
              {exStatus?.installed
                ? 'Đã cài .EXE'
                : exStatus?.archiveSaved
                ? 'Đã tải RAR'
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
              <ShieldCheck size={13} />
              {installingTarget === 'brExtremeRecomp' ? 'Đang tải...' : 'Tải ExtremeRecomp v1.0.5'}
            </button>
            <button
              type="button"
              id="btn-preview-extreme-cli"
              className="btn btn-sm"
              onClick={() => void runPlayOrPreview('brextreme', 'direct', true, 'USA')}
            >
              <Terminal size={12} /> Lệnh CLI
            </button>
            <a
              href={OFFICIAL_RUNTIME_RELEASES.brExtremeRecomp.releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              <ExternalLink size={11} /> GitHub
            </a>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Bản</th>
                  <th>Tệp Thực Thi</th>
                  <th>Mã Đĩa</th>
                </tr>
              </thead>
              <tbody>
                {extremeGame.discs
                  .filter((d) => d.platform === 'Xbox')
                  .map((d) => (
                    <tr key={d.serial}>
                      <td>
                        <strong>{d.region}</strong>
                      </td>
                      <td>
                        <code>
                          {d.region === 'EUR'
                            ? 'BloodyRoarExtreme_EUR.exe'
                            : d.region === 'JPN'
                            ? 'BloodyRoarExtreme_JPN.exe'
                            : 'BloodyRoarExtreme.exe'}
                        </code>
                      </td>
                      <td className="mono">{d.serial}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {previewPlan && (
        <div className="code-block">
          <span style={{ color: 'var(--accent-amber)', fontWeight: 700 }}>
            {previewPlan.recompName || previewPlan.launcherMode}:{' '}
          </span>
          {previewPlan.commandPreview}
        </div>
      )}

      {/* Disc-to-glTF Model Extractor Bridge */}
      <div className="panel stack-sm" id="panel-opensource-gltf-bridge">
        <div className="panel-header" style={{ marginBottom: 2 }}>
          <div>
            <h3 className="panel-title">
              <Box size={15} style={{ color: 'var(--accent-amber)' }} />
              Trích Xuất Model Nhân Vật Gốc (.glTF) Từ Đĩa BYOD
            </h3>
            <div className="panel-sub">
              Giải mã model 3D, trang phục &amp; animation gốc từ đĩa .bin/.iso hợp pháp bằng bộ công cụ OpenKumite rồi nạp thẳng vào Tủ Model 3D.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            id="okconv-gltf-folder-input"
            type="text"
            className="input mono"
            style={{ flex: '1 1 300px' }}
            placeholder="Đường dẫn thư mục xuất glTF (VD: D:\\BloodyRoar\\okb2_export)"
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
            <FolderSearch size={13} />
            {importingModels ? 'Đang nạp...' : 'Nạp Thư Mục glTF Vào Tủ Model'}
          </button>
        </div>

        <details className="classic-details">
          <summary>Xem Lệnh Trích Xuất okconv-br1 / br2 / br3</summary>
          <div className="classic-details-body">
            <div className="grid-equal" style={{ gap: 8 }}>
              {(
                OPEN_SOURCE_MODEL_CONVERTERS as Array<{
                  id: string;
                  title: string;
                  repo: string;
                  outputs: string;
                  cliExample: string;
                }>
              ).map((conv) => (
                <div key={conv.id} className="spec-box stack-sm" style={{ gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12 }}>{conv.title}</strong>
                    <a href={conv.repo} target="_blank" rel="noreferrer" className="tag warn">
                      GitHub ↗
                    </a>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <code style={{ fontSize: 11, wordBreak: 'break-all' }}>{conv.cliExample}</code>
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
          </div>
        </details>
      </div>
    </div>
  );
};
