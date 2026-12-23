import React from 'react';
import { CheckCircle2, Download, HardDrive, Monitor, RefreshCw, Terminal } from 'lucide-react';
import { DesktopHealth } from '../types';

interface DesktopBridgeViewProps {
  desktopHealth: DesktopHealth | null;
  probing: boolean;
  onRefreshBridge: () => void;
}

const DOWNLOADABLE_FILES = [
  { name: 'launcher.mjs', desc: 'Cầu nối HTTP :19970 + UDP NAT Relay Tunnel :7777' },
  { name: 'discScanner.mjs', desc: 'Quét thư mục đĩa 5 phần BYOD trên máy tính' },
  { name: 'runtimes.mjs', desc: 'Bộ chọn kép Native Recomp / Fallback Giả lập' },
  { name: 'bloodyRoarCatalog.js', desc: 'Dữ liệu chuẩn Serial & Mod của 5 phần' },
  { name: 'discParserCore.js', desc: 'Bộ giải mã ISO9660, GameCube & Xbox XBE/XISO' },
  { name: 'Start-Windows.bat', desc: 'Script khởi động nhanh trên Windows 10/11' },
  { name: 'start-linux.sh', desc: 'Script khởi động nhanh trên Linux / Steam Deck / macOS' },
];

export const DesktopBridgeView: React.FC<DesktopBridgeViewProps> = ({
  desktopHealth,
  probing,
  onRefreshBridge,
}) => {
  return (
    <div className="grid-2">
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Monitor size={18} style={{ color: 'var(--accent-crimson)' }} />
            Trạng Thái Desktop Companion (60 FPS)
          </h2>
          <button type="button" className="btn btn-sm" onClick={onRefreshBridge} disabled={probing}>
            <RefreshCw size={13} />
            {probing ? 'Đang kiểm tra...' : 'Quét Lại :19970'}
          </button>
        </div>

        <div className={`alert-banner ${desktopHealth?.ok ? 'ok' : 'warn'}`}>
          <span>
            {desktopHealth?.ok
              ? `Đã kết nối Desktop Companion (${desktopHealth.platform}/${desktopHealth.arch}) • Thư mục: ${desktopHealth.gamesDir} (${desktopHealth.discsCount} đĩa hợp lệ)`
              : 'Chưa phát hiện Desktop Companion đang chạy tại http://127.0.0.1:19970. Bạn vẫn có thể chơi BR1/BR2 trực tiếp trên trình duyệt hoặc tải bộ Desktop bên phải để chiến cả 5 phần 60 FPS.'}
          </span>
        </div>

        {desktopHealth?.ok ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Phần Game</th>
                  <th>Ưu Tiên 1: Native Recomp</th>
                  <th>Ưu Tiên 2: Giả Lập Fallback</th>
                </tr>
              </thead>
              <tbody>
                {desktopHealth.runtimes.map((rt) => (
                  <tr key={rt.gameId}>
                    <td style={{ fontWeight: 600 }}>{rt.gameTitle}</td>
                    <td>
                      <span className={`tag ${rt.nativeRecomp.installed ? 'ok' : ''}`}>
                        {rt.nativeRecomp.installed && <CheckCircle2 size={12} />}
                        {rt.nativeRecomp.name}
                      </span>
                    </td>
                    <td>
                      <span className={`tag ${rt.emulatorFallback.installed ? 'ok' : ''}`}>
                        {rt.emulatorFallback.installed && <CheckCircle2 size={12} />}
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
              <div className="spec-label">Cổng cầu nối cục bộ</div>
              <div className="spec-value mono">http://127.0.0.1:19970</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Đường hầm NAT Netplay</div>
              <div className="spec-value mono">UDP 127.0.0.1:7777 ↔ WSS /ws</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Native Recomp &amp; Open Engine</div>
              <div className="spec-value">
                OpenKumiteBeast v0.2.0, BR2Recomp v0.7.1, ExtremeRecomp v1.0.5, DolRecomp (GC), BR4Recomp
              </div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Fallback Giả lập tự động</div>
              <div className="spec-value">DuckStation, PCSX2, Dolphin, Xemu</div>
            </div>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <HardDrive size={18} style={{ color: 'var(--accent-amber)' }} />
            Tải Bộ Khởi Chạy Desktop Đa Nền Tảng
          </h2>
          <span className="tag mono">Node.js 22+ • Zero Deps</span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '11px 13px',
            marginBottom: 14,
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--brass-trim)',
            borderLeft: '3px solid var(--accent-crimson-hover)',
            background: 'var(--accent-crimson-soft)',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              Gói Portable All-in-One (.ZIP) — Khuyên Dùng
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Gồm sẵn giao diện cổ điển, server zero-npm-install, Play-BloodyRoar.bat, Installer BR2Recomp v0.7.1 &amp; OpenKumiteBeast v0.2.0.
            </div>
          </div>
          <a
            href="/api/portable/download"
            download="BloodyRoar5in1-Portable-v1.0.0.zip"
            className="btn btn-primary btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <Download size={13} />
            Tải Portable (.ZIP)
          </a>
        </div>

        <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
          Hoặc tải từng tệp lẻ bên dưới vào cùng một thư mục trên Windows/Linux/macOS, chép đĩa game của bạn
          vào thư mục con <span className="mono">games/</span> và chạy <span className="mono">Start-Windows.bat</span> hoặc{' '}
          <span className="mono">start-linux.sh</span>.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {DOWNLOADABLE_FILES.map((f) => (
            <div
              key={f.name}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 10px',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <div>
                <div className="mono" style={{ fontWeight: 600, fontSize: 12 }}>
                  {f.name}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.desc}</div>
              </div>
              <a
                href={`/api/desktop/file/${encodeURIComponent(f.name)}`}
                download={f.name}
                className="btn btn-sm"
              >
                <Download size={13} />
                Tải
              </a>
            </div>
          ))}
        </div>

        <div className="field">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Terminal size={13} /> Hoặc chạy trực tiếp từ mã nguồn dự án:
          </label>
          <div className="code-block">node desktop/launcher.mjs --games ./games --runtimes ./runtimes</div>
        </div>
      </div>
    </div>
  );
};
