import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Disc,
  Play,
  ShieldAlert,
  Sliders,
  Swords,
  Upload,
} from 'lucide-react';
import { BLOODY_ROAR_GAMES, ZOANTHROPE_FIGHTERS } from '../../shared/bloodyRoarCatalog.js';
import { GameCatalogEntry } from '../types';
import { formatBytes, scanBrowserDiscFile, VerifiedDiscInfo } from '../lib/discScanner';
import { BrowserPs1Arena } from './BrowserPs1Arena';

interface GameCatalogViewProps {
  selectedGameId: string;
  onSelectGame: (gameId: string) => void;
  verifiedDiscs: VerifiedDiscInfo[];
  localDiscFiles: Record<string, File>;
  onDiscVerified: (info: VerifiedDiscInfo, file: File) => void;
  selectedMods: Record<string, string[]>;
  onToggleMod: (gameId: string, modId: string) => void;
  onGoToLobbyWithGame: (gameId: string, disc?: VerifiedDiscInfo) => void;
  onOpenDesktopTab: () => void;
}

export const GameCatalogView: React.FC<GameCatalogViewProps> = ({
  selectedGameId,
  onSelectGame,
  verifiedDiscs,
  localDiscFiles,
  onDiscVerified,
  selectedMods,
  onToggleMod,
  onGoToLobbyWithGame,
  onOpenDesktopTab,
}) => {
  const games = BLOODY_ROAR_GAMES as GameCatalogEntry[];
  const activeGame = games.find((g) => g.id === selectedGameId) || games[1];
  const activeMods =
    selectedMods[activeGame.id] ||
    activeGame.mods.filter((m) => m.defaultOn).map((m) => m.id);

  const [dragging, setDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lastScanResult, setLastScanResult] = useState<VerifiedDiscInfo | null>(null);
  const [showBrowserPractice, setShowBrowserPractice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const matchedDiscForActive = verifiedDiscs.find((d) => d.gameId === activeGame.id) || null;
  const activeLocalFile = matchedDiscForActive
    ? localDiscFiles[matchedDiscForActive.serial || activeGame.defaultSerial] || null
    : null;

  const roster = activeGame.fighters
    .map((fid) => ZOANTHROPE_FIGHTERS.find((f) => f.id === fid))
    .filter(Boolean);

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setScanning(true);
    try {
      const info = await scanBrowserDiscFile(file);
      setLastScanResult(info);
      if (info.verified && info.gameId) {
        onDiscVerified(info, file);
        onSelectGame(info.gameId);
      }
    } finally {
      setScanning(false);
    }
  };

  return (
    <div>
      {/* Hero Banner */}
      <section className="hero-banner">
        <img
          src="/assets/arena-banner.jpg"
          alt="Đấu trường Zoanthrope Bloody Roar"
          className="hero-bg-img"
        />
        <div className="hero-scrim" />
        <div className="hero-content">
          <div className="hero-kicker">HUDSON SOFT / EIGHTING ARCHIVE • 1997–2003 • BYOD EDITION</div>
          <h1>Bloody Roar — Tuyển Tập 5 Phần Đối Kháng Cổ Điển</h1>
          <p>
            Hệ thống sảnh đấu trực tuyến kiểu Fightcade và trình khởi chạy đa runtime cho trọn bộ 5 phần{' '}
            <strong>Bloody Roar</strong>: tích hợp <strong>BloodyRoar2Recomp</strong>,{' '}
            <strong>OpenKumiteBeast (BR2 &amp; BR3)</strong>, <strong>ExtremeRecomp</strong> và bộ trích xuất model{' '}
            <code>.glTF</code> trực tiếp từ đĩa hợp pháp của bạn.
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onGoToLobbyWithGame(activeGame.id, matchedDiscForActive || undefined)}
            >
              <Swords size={16} />
              Vào Sảnh Đấu Online ({activeGame.title})
            </button>
            <button
              type="button"
              className="btn btn-amber"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} />
              Quét Đĩa BYOD Từ Máy
            </button>
          </div>
        </div>
      </section>

      {/* 5-Game Selector Strip */}
      <div className="game-strip" role="tablist" aria-label="Chọn phần game Bloody Roar">
        {games.map((g) => {
          const hasDisc = verifiedDiscs.some((d) => d.gameId === g.id);
          const romans = ['I', 'II', 'III', 'IV', 'V'];
          return (
            <button
              key={g.id}
              type="button"
              id={`select-game-${g.id}`}
              className={`game-card-tab ${g.id === activeGame.id ? 'selected' : ''}`}
              onClick={() => {
                onSelectGame(g.id);
                setShowBrowserPractice(false);
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="game-order">EPISODE {romans[g.order - 1] || g.order} • {g.year}</span>
                {hasDisc && <span className="tag ok">Đã có đĩa</span>}
              </div>
              <div className="game-card-name">{g.title}</div>
              <div className="game-card-meta">{g.platforms.join(' / ')}</div>
            </button>
          );
        })}
      </div>

      {/* Main Detail & BYOD Scanner */}
      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Cpu size={18} style={{ color: 'var(--accent-crimson)' }} />
              Phân Tích Engine: {activeGame.title}
            </h2>
            <div className="tag-list">
              {activeGame.browserPlayable ? (
                <span className="tag ok">Chơi ngay trên Web + Desktop 60 FPS</span>
              ) : (
                <span className="tag warn">Yêu cầu Desktop Launcher (60 FPS)</span>
              )}
            </div>
          </div>

          <div className="spec-grid">
            <div className="spec-box">
              <div className="spec-label">Kiến trúc CPU / GPU gốc</div>
              <div className="spec-value">{activeGame.cpuArchitecture}</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Định dạng Archive &amp; Tài nguyên</div>
              <div className="spec-value">{activeGame.archiveFormats}</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Ưu tiên 1: Native PC Recomp</div>
              <div className="spec-value">{activeGame.recompProject.name}</div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Ưu tiên 2: Giả lập Fallback</div>
              <div className="spec-value mono" style={{ textTransform: 'uppercase' }}>
                {activeGame.recompProject.emulatorFallback.replace(/_/g, ' / ')}
              </div>
            </div>
          </div>

          <p style={{ color: 'var(--text-secondary)', marginTop: 0, marginBottom: 14 }}>
            {activeGame.engineNotes}
          </p>

          <div className="field">
            <label>Mã Serial Đĩa Hợp Lệ ({activeGame.discs.length} phiên bản)</label>
            <div className="tag-list">
              {activeGame.discs.map((d) => (
                <span key={d.serial} className="tag mono">
                  {d.platform} • {d.region} • {d.serial}
                </span>
              ))}
            </div>
          </div>

          <div className="field" style={{ marginTop: 14 }}>
            <label>Dàn Đấu Sĩ Zoanthrope ({roster.length} nhân vật)</label>
            <div className="tag-list">
              {roster.map((f) => (
                <span key={f!.id} className="tag">
                  <strong>{f!.name}</strong>
                  <span style={{ color: 'var(--text-muted)' }}>({f!.beast})</span>
                </span>
              ))}
            </div>
          </div>

          <div className="btn-row" style={{ marginTop: 18 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onGoToLobbyWithGame(activeGame.id, matchedDiscForActive || undefined)}
            >
              <Swords size={15} />
              Tạo / Tìm Phòng Đấu Online
            </button>
            {activeGame.browserPlayable ? (
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => setShowBrowserPractice((v) => !v)}
              >
                <Play size={15} />
                {showBrowserPractice ? 'Ẩn Trình Chơi PS1 Trên Web' : 'Chơi Offline Ngay Trên Web (PS1)'}
              </button>
            ) : (
              <button type="button" className="btn" onClick={onOpenDesktopTab}>
                Cài Desktop Companion (60 FPS)
              </button>
            )}
          </div>
        </div>

        {/* Right Column: BYOD Dropzone + Mods */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <Disc size={18} style={{ color: 'var(--accent-amber)' }} />
                Kiểm Tra Đĩa BYOD
              </h2>
              <span className="tag mono">Zero-Upload</span>
            </div>

            <div
              className={`dropzone ${dragging ? 'dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <Upload size={26} style={{ color: 'var(--accent-amber)', marginBottom: 8 }} />
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                {scanning
                  ? 'Đang đọc Header nhị phân & tính SHA-1...'
                  : 'Kéo thả hoặc chọn file .BIN / .ISO / .GCM / .XISO / default.xbe'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Chỉ đọc phần Header (&lt; 1 MB) trực tiếp trên trình duyệt để trích xuất Serial &amp; Phân vùng
              </div>
              <input
                ref={fileInputRef}
                id="byod-disc-input"
                type="file"
                accept=".bin,.cue,.iso,.gcm,.xiso,.xbe"
                style={{ display: 'none' }}
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>

            {lastScanResult && (
              <div
                className={`alert-banner ${lastScanResult.verified ? 'ok' : 'warn'}`}
                style={{ marginTop: 12, marginBottom: 0 }}
              >
                <div>
                  {lastScanResult.verified ? (
                    <>
                      <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <CheckCircle2 size={15} />
                        Xác thực thành công: {lastScanResult.gameTitle}
                      </div>
                      <div className="mono" style={{ fontSize: 12, marginTop: 3 }}>
                        {lastScanResult.platform} • {lastScanResult.region} • {lastScanResult.serial} • FP:{' '}
                        {lastScanResult.fingerprint} ({formatBytes(lastScanResult.fileSize)})
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <ShieldAlert size={15} />
                        Chưa xác nhận được mã Bloody Roar
                      </div>
                      <div style={{ fontSize: 12, marginTop: 3 }}>{lastScanResult.message}</div>
                    </>
                  )}
                </div>
              </div>
            )}

            {verifiedDiscs.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="spec-label" style={{ marginBottom: 6 }}>
                  Đĩa đã xác thực trong phiên ({verifiedDiscs.length})
                </div>
                <div className="tag-list">
                  {verifiedDiscs.map((d) => (
                    <span key={`${d.serial}-${d.fingerprint}`} className="tag ok mono">
                      {d.gameId?.toUpperCase()} • {d.serial} ({d.region})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <Sliders size={18} style={{ color: 'var(--accent-crimson)' }} />
                Cấu Hình Mod ({activeGame.title})
              </h2>
            </div>
            <div>
              {activeGame.mods.map((mod) => {
                const checked = activeMods.includes(mod.id);
                return (
                  <label key={mod.id} className="mod-item">
                    <span className="mod-left">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleMod(activeGame.id, mod.id)}
                      />
                      <span>{mod.label}</span>
                    </span>
                    {mod.netplayRestricted ? (
                      <span className="tag warn">Tự tắt khi Netplay</span>
                    ) : (
                      <span className="tag ok">Đồng bộ Netplay</span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {showBrowserPractice && activeGame.browserPlayable && (
        <div style={{ marginTop: 20 }}>
          <BrowserPs1Arena
            game={activeGame}
            localFile={activeLocalFile}
            verifiedDisc={matchedDiscForActive}
            onSelectLocalFile={(file, info) => onDiscVerified(info, file)}
            isOnlineMatch={false}
            isHost={true}
            matchToken={null}
            pingMs={null}
            transportLabel="Chơi Offline (Local Wasm)"
            remoteButtons={[]}
            onSendInput={() => {}}
          />
        </div>
      )}
    </div>
  );
};
