import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, Radio, ShieldCheck, Upload, Wifi } from 'lucide-react';
import { GameCatalogEntry } from '../types';
import { formatBytes, scanBrowserDiscFile, VerifiedDiscInfo } from '../lib/discScanner';

interface BrowserPs1ArenaProps {
  game: GameCatalogEntry;
  localFile: File | null;
  verifiedDisc: VerifiedDiscInfo | null;
  onSelectLocalFile: (file: File, info: VerifiedDiscInfo) => void;
  isOnlineMatch: boolean;
  isHost: boolean;
  matchToken: string | null;
  pingMs: number | null;
  transportLabel: string;
  remoteButtons: string[];
  onSendInput: (buttons: string[]) => void;
  onOpenReportModal?: () => void;
}

const KEY_TO_PAD: Record<string, string> = {
  ArrowUp: 'UP',
  KeyW: 'UP',
  ArrowDown: 'DOWN',
  KeyS: 'DOWN',
  ArrowLeft: 'LEFT',
  KeyA: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyD: 'RIGHT',
  KeyZ: 'PUNCH (□)',
  KeyX: 'KICK (×)',
  KeyC: 'BEAST (○)',
  KeyV: 'THROW (△)',
  KeyQ: 'GUARD (L1)',
  KeyE: 'R1',
  Enter: 'START',
};

export const BrowserPs1Arena: React.FC<BrowserPs1ArenaProps> = ({
  game,
  localFile,
  verifiedDisc,
  onSelectLocalFile,
  isOnlineMatch,
  isHost,
  matchToken,
  pingMs,
  transportLabel,
  remoteButtons,
  onSendInput,
  onOpenReportModal,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!localFile) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(localFile);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [localFile]);

  // Real FPS monitor using requestAnimationFrame
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frames += 1;
      if (now - last >= 1000) {
        setFps(Math.min(60, Math.round((frames * 1000) / (now - last))));
        frames = 0;
        last = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Capture local inputs and relay to peer during active match
  useEffect(() => {
    const pressed = new Set<string>();
    const sync = () => {
      const list = Array.from(pressed);
      setActiveKeys(list);
      if (isOnlineMatch && matchToken) {
        onSendInput(list);
      }
    };
    const onDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mapped = KEY_TO_PAD[e.code];
      if (!mapped) return;
      if (!pressed.has(mapped)) {
        pressed.add(mapped);
        sync();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const mapped = KEY_TO_PAD[e.code];
      if (!mapped) return;
      if (pressed.has(mapped)) {
        pressed.delete(mapped);
        sync();
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [isOnlineMatch, matchToken, onSendInput]);

  const emulatorSrcDoc = useMemo(() => {
    if (!blobUrl) return '';
    const safeName = (localFile?.name || `${game.id}.bin`).replace(/["'<>]/g, '');
    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    html, body, #game { margin: 0; padding: 0; width: 100%; height: 100%; background: #050505; overflow: hidden; }
  </style>
</head>
<body>
  <div id="game"></div>
  <script>
    window.EJS_player = '#game';
    window.EJS_core = 'psx';
    window.EJS_gameName = ${JSON.stringify(safeName)};
    window.EJS_gameUrl = ${JSON.stringify(blobUrl)};
    window.EJS_pathtodata = 'https://cdn.emulatorjs.org/stable/data/';
    window.EJS_startOnLoaded = true;
    window.EJS_color = '#da221b';
  </script>
  <script src="https://cdn.emulatorjs.org/stable/data/loader.js"></script>
</body>
</html>`;
  }, [blobUrl, game.id, localFile?.name]);

  const handlePickFile = async (file?: File | null) => {
    if (!file) return;
    setScanError(null);
    const info = await scanBrowserDiscFile(file);
    if (!info.verified) {
      setScanError(info.message || 'Không thể xác nhận đĩa PS1 hợp lệ.');
      return;
    }
    onSelectLocalFile(file, info);
  };

  return (
    <div className="arena-frame-box">
      <div className="arena-hud">
        <div className="btn-row">
          <span className="tag ok">
            <Gamepad2 size={13} />
            {game.title} • PS1 WebAssembly
          </span>
          <span className="tag mono">FPS: {fps}</span>
          {isOnlineMatch && (
            <>
              <span className="tag warn">
                <Wifi size={13} />
                Ping: {pingMs ?? '--'} ms
              </span>
              <span className="tag">
                <Radio size={13} />
                {transportLabel} • {isHost ? 'P1 (Host)' : 'P2 (Guest)'}
              </span>
            </>
          )}
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} />
            {localFile ? 'Đổi file đĩa PS1' : 'Nạp file .bin / .iso'}
          </button>
          {isOnlineMatch && onOpenReportModal && (
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenReportModal}>
              Kết Thúc &amp; Cập Nhật Elo
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".bin,.iso,.img"
            style={{ display: 'none' }}
            onChange={(e) => handlePickFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {scanError && (
        <div className="alert-banner error" style={{ margin: '10px 14px 0' }}>
          <span>{scanError}</span>
        </div>
      )}

      {blobUrl ? (
        <iframe
          title={`${game.title} PS1 WebAssembly`}
          className="arena-iframe"
          srcDoc={emulatorSrcDoc}
          allow="gamepad; autoplay; fullscreen"
        />
      ) : (
        <div style={{ padding: '44px 20px', textAlign: 'center' }}>
          <ShieldCheck size={34} style={{ color: 'var(--accent-amber)', marginBottom: 10 }} />
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
            Nạp Đĩa {game.title} (.BIN / .ISO) Để Khởi Chạy Trên Trình Duyệt
          </div>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 520, margin: '0 auto 16px' }}>
            Tệp đĩa của bạn được đọc trực tiếp từ RAM trình duyệt bằng WebAssembly (không tải lên máy chủ).
            {verifiedDisc?.verified && (
              <>
                {' '}
                Đĩa đã xác thực: <span className="mono">{verifiedDisc.serial}</span> (
                {formatBytes(verifiedDisc.fileSize)}).
              </>
            )}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            Chọn File Đĩa Từ Máy Tính
          </button>
        </div>
      )}

      <div className="pad-grid">
        <span className="tag">
          P1 Phím: {activeKeys.length > 0 ? activeKeys.join(' + ') : 'WASD/Mũi tên • Z/X/C/V • Q/E'}
        </span>
        {isOnlineMatch && (
          <span className="tag warn">
            P2 Tín hiệu mạng: {remoteButtons.length > 0 ? remoteButtons.join(' + ') : 'Đang chờ nhập phím'}
          </span>
        )}
      </div>
    </div>
  );
};
