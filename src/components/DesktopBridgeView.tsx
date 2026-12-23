import React from 'react';
import { CheckCircle2, Download, HardDrive, Monitor, RefreshCw } from 'lucide-react';
import { DesktopHealth } from '../types';

interface DesktopBridgeViewProps {
  desktopHealth: DesktopHealth | null;
  probing: boolean;
  onRefreshBridge: () => void;
}

const DOWNLOADABLE_FILES = [
  { name: 'launcher.mjs', desc: 'Cầu nối HTTP :19970 + UDP NAT Relay :7777' },
  { name: 'discScanner.mjs', desc: 'Quét thư mục đĩa 5 phần BYOD' },
  { name: 'runtimes.mjs', desc: 'Bộ điều phối Native Recomp & Fallback Giả lập' },
  { name: 'bloodyRoarCatalog.js', desc: 'Danh mục Serial & Mod 5 phần' },
  { name: 'discParserCore.js', desc: 'Giải mã ISO9660, GameCube & Xbox XBE' },
  { name: 'Start-Windows.bat', desc: 'Khởi chạy nhanh trên Windows 10/11' },
  { name: 'start-linux.sh', desc: 'Khởi chạy nhanh trên Linux / macOS' },
];

export const DesktopBridgeView: React.FC<DesktopBridgeViewProps> = ({
  desktopHealth,
  probing,
  onRefreshBridge,
}) => {
  return (
    <div className="grid-2">
      <div className="panel stack-sm">
        <div className="panel-header" style={{ marginBottom: 4 }}>
          <h2 className="panel-title">
            <Monitor size={15} style={{ color: 'var(--accent-crimson)' }} />
            Cầu Nối Desktop Companion (:19970)
          </h2>
          <button type="button" className="btn btn-sm" onClick={onRefreshBridge} disabled={probing}>
            <RefreshCw size={12} />
            {probing ? 'Đang quét...' : 'Kiểm Tra'}
          </button>
        </div>

        <div className={`alert-banner ${desktopHealth?.ok ? 'ok' : 'warn'}`} style={{ marginBottom: 4 }}>
          <span>
            {desktopHealth?.ok
              ? `Đã kết nối (${desktopHealth.platform}/${desktopHealth.arch}) • ${desktopHealth.gamesDir} (${desktopHealth.discsCount} đĩa)`
              : 'Chưa phát hiện tiến trình Desktop tại 127.0.0.1:19970. Tải gói Portable (.ZIP) bên phải để chạy cả 5 phần ở 60Hz.'}
          </span>
        </div>

        {desktopHealth?.ok ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Phần Game</th>
                  <th>Native Recomp</th>
                  <th>Fallback Giả Lập</th>
                </tr>
              </thead>
              <tbody>
                {desktopHealth.runtimes.map((rt) => (
                  <tr key={rt.gameId}>
                    <td style={{ fontWeight: 600 }}>{rt.gameTitle}</td>
                    <td>
                      <span className={`tag ${rt.nativeRecomp.installed ? 'ok' : ''}`}>
                        {rt.nativeRecomp.installed && <CheckCircle2 size={11} />}
                        {rt.nativeRecomp.name}
                      </span>
                    </td>
                    <td>
                      <span className={`tag ${rt.emulatorFallback.installed ? 'ok' : ''}`}>
                        {rt.emulatorFallback.installed && <CheckCircle2 size={11} />}
                        {rt.emulatorFallback.name.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="spec-grid">
            <div className="spec-box">
              <div className="spec-label">HTTP Bridge</div>
              <div className="spec-value mono">127.0.0.1:19970</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Đường Hầm Netplay</div>
              <div className="spec-value mono">UDP :7777 ↔ WSS /ws</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Native Engines</div>
              <div className="spec-value">BR2Recomp, OpenKumiteBeast, ExtremeRecomp</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Giả Lập Tương Thích</div>
              <div className="spec-value">DuckStation, PCSX2, Dolphin, Xemu</div>
            </div>
          </div>
        )}
      </div>

      <div className="panel stack-sm">
        <div className="panel-header" style={{ marginBottom: 4 }}>
          <h2 className="panel-title">
            <HardDrive size={15} style={{ color: 'var(--accent-amber)' }} />
            Gói Cài Đặt Portable Đa Nền Tảng
          </h2>
          <span className="tag mono">Zero-Dep</span>
        </div>

        <div className="list-row" style={{ borderLeft: '2px solid var(--accent-crimson)' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              BloodyRoar5in1-Portable-v1.0.0.zip
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Đầy đủ giao diện cổ điển, 50 model 3D, Play-BloodyRoar.bat &amp; bộ cài Runtime 1-Click.
            </div>
          </div>
          <a
            href="/api/portable/download"
            download="BloodyRoar5in1-Portable-v1.0.0.zip"
            className="btn btn-primary btn-sm"
          >
            <Download size={12} />
            Tải .ZIP
          </a>
        </div>

        <details className="classic-details">
          <summary>Tải Lẻ Script Cầu Nối Desktop ({DOWNLOADABLE_FILES.length} tệp)</summary>
          <div className="classic-details-body stack-sm">
            {DOWNLOADABLE_FILES.map((f) => (
              <div key={f.name} className="list-row">
                <div>
                  <div className="mono" style={{ fontWeight: 600, fontSize: 11.5 }}>
                    {f.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.desc}</div>
                </div>
                <a
                  href={`/api/desktop/file/${encodeURIComponent(f.name)}`}
                  download={f.name}
                  className="btn btn-sm"
                >
                  <Download size={11} />
                  Tải
                </a>
              </div>
            ))}
            <div className="code-block">node desktop/launcher.mjs --games ./games --runtimes ./runtimes</div>
          </div>
        </details>
      </div>
    </div>
  );
};
