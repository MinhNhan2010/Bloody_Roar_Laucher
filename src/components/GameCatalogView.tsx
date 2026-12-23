import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Disc,
  Play,
  ShieldAlert,
  Swords,
  Upload,
} from 'lucide-react';
import { BLOODY_ROAR_GAMES, ZOANTHROPE_FIGHTERS } from '../../shared/bloodyRoarCatalog.js';
import { GameCatalogEntry } from '../types';
import { getAnimePortraitDataUrl } from '../lib/animePortraits';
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
    <div className="stack-md">
      {/* 5 Classic Episode Cards */}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span className="game-order">
                  PHẦN {romans[g.order - 1] || g.order} • {g.year}
                </span>
                {hasDisc && <span className="tag ok">Có đĩa</span>}
              </div>
              <div className="game-card-name">{g.title}</div>
              <div className="game-card-meta">{g.platforms.join(' / ')}</div>
            </button>
          );
        })}
      </div>

      {/* Selected Episode Workspace + BYOD Disc Slot */}
      <div className="grid-2">
        <div className="panel stack-md">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h1 className="panel-title" style={{ fontSize: 18 }}>
                {activeGame.title}
              </h1>
              <div className="panel-sub">
                {activeGame.year} • {activeGame.platforms.join(' / ')} • Runtime:{' '}
                <strong>{activeGame.recompProject.name}</strong>
              </div>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onGoToLobbyWithGame(activeGame.id, matchedDiscForActive || undefined)}
              >
                <Swords size={14} />
                Đấu Online
              </button>
              {activeGame.browserPlayable ? (
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => setShowBrowserPractice((v) => !v)}
                >
                  <Play size={14} />
                  {showBrowserPractice ? 'Đóng PS1 Web' : 'Chơi PS1 Trên Web'}
                </button>
              ) : (
                <button type="button" className="btn" onClick={onOpenDesktopTab}>
                  Cấu Hình Desktop 60Hz
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="spec-label" style={{ marginBottom: 6 }}>
              Dàn Đấu Sĩ Zoanthrope ({roster.length})
            </div>
            <div className="tag-list">
              {roster.map((f) => (
                <span key={f!.id} className="tag" style={{ paddingLeft: 4 }}>
                  <img
                    src={getAnimePortraitDataUrl(f!.id, false)}
                    alt=""
                    className="anime-avatar-sm"
                  />
                  <strong>{f!.name}</strong>
                  <span style={{ color: 'var(--text-muted)' }}>· {f!.beast}</span>
                </span>
              ))}
            </div>
          </div>

          <div>
            <div className="spec-label" style={{ marginBottom: 6 }}>
              Tùy Chọn Mod ({activeGame.mods.length})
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
                      <span className="tag warn">Chỉ Offline</span>
                    ) : (
                      <span className="tag ok">Hợp chuẩn Online</span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          <details className="classic-details">
            <summary>Thông Số Phần Cứng &amp; Mã Đĩa Hợp Lệ ({activeGame.discs.length})</summary>
            <div className="classic-details-body stack-sm">
              <div className="spec-grid">
                <div className="spec-box">
                  <div className="spec-label">Kiến Trúc Gốc</div>
                  <div className="spec-value">{activeGame.cpuArchitecture}</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Định Dạng Tài Nguyên</div>
                  <div className="spec-value">{activeGame.archiveFormats}</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Native PC Engine</div>
                  <div className="spec-value">{activeGame.recompProject.name}</div>
                </div>
                <div className="spec-box">
                  <div className="spec-label">Fallback Giả Lập</div>
                  <div className="spec-value mono" style={{ textTransform: 'uppercase' }}>
                    {activeGame.recompProject.emulatorFallback.replace(/_/g, ' / ')}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {activeGame.engineNotes}
              </div>
              <div className="tag-list">
                {activeGame.discs.map((d) => (
                  <span key={d.serial} className="tag mono">
                    {d.platform} • {d.region} • {d.serial}
                  </span>
                ))}
              </div>
            </div>
          </details>
        </div>

        {/* Right: BYOD Disc Verification Slot */}
        <div className="panel stack-md">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="panel-title">
                <Disc size={16} style={{ color: 'var(--accent-amber)' }} />
                Khe Kiểm Tra Đĩa Gốc (BYOD)
              </h2>
              <div className="panel-sub">Quét mã Serial &amp; SHA-1 trực tiếp trên máy (Zero-Upload)</div>
            </div>
            <span className="tag mono">{verifiedDiscs.length} đĩa</span>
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
            <Upload size={22} style={{ color: 'var(--accent-amber)', marginBottom: 6 }} />
            <div style={{ fontWeight: 600, marginBottom: 3 }}>
              {scanning
                ? 'Đang đọc Header & kiểm tra mã đĩa...'
                : 'Chọn hoặc kéo thả file đĩa (.BIN / .ISO / .GCM / .XISO / .XBE)'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Tự động nhận diện phiên bản, phân vùng và ghép đúng phòng Netplay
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
              style={{ marginBottom: 0 }}
            >
              <div>
                {lastScanResult.verified ? (
                  <>
                    <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={14} />
                      {lastScanResult.gameTitle}
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, marginTop: 2 }}>
                      {lastScanResult.platform} • {lastScanResult.region} • {lastScanResult.serial} (
                      {formatBytes(lastScanResult.fileSize)})
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldAlert size={14} />
                      Không khớp mã đĩa Bloody Roar
                    </div>
                    <div style={{ fontSize: 11.5, marginTop: 2 }}>{lastScanResult.message}</div>
                  </>
                )}
              </div>
            </div>
          )}

          {verifiedDiscs.length > 0 && (
            <div>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Đĩa Đã Nạp Trong Phiên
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
      </div>

      {showBrowserPractice && activeGame.browserPlayable && (
        <BrowserPs1Arena
          game={activeGame}
          localFile={activeLocalFile}
          verifiedDisc={matchedDiscForActive}
          onSelectLocalFile={(file, info) => onDiscVerified(info, file)}
          isOnlineMatch={false}
          isHost={true}
          matchToken={null}
          pingMs={null}
          transportLabel="Offline PS1 Wasm"
          remoteButtons={[]}
          onSendInput={() => {}}
        />
      )}
    </div>
  );
};
