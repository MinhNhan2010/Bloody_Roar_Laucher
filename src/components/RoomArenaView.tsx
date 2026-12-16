import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  LogOut,
  Monitor,
  Play,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  Upload,
  Wifi,
} from 'lucide-react';
import { BLOODY_ROAR_GAMES, ZOANTHROPE_FIGHTERS } from '../../shared/bloodyRoarCatalog.js';
import { DesktopHealth, GameCatalogEntry, RoomState } from '../types';
import { scanBrowserDiscFile, VerifiedDiscInfo } from '../lib/discScanner';
import { BrowserPs1Arena } from './BrowserPs1Arena';

interface RoomArenaViewProps {
  room: RoomState;
  sessionId: string;
  pingMs: number | null;
  verifiedDiscs: VerifiedDiscInfo[];
  localDiscFiles: Record<string, File>;
  desktopHealth: DesktopHealth | null;
  onDiscVerified: (info: VerifiedDiscInfo, file: File) => void;
  onSyncGuestDisc: (disc: VerifiedDiscInfo) => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onSendRelayInput: (buttons: string[]) => void;
  onSendRtcSignal: (signalType: string, data: unknown) => void;
  incomingRtcSignal: { fromId: string; signalType: string; data: unknown } | null;
  remoteRelayButtons: string[];
  onReportMatch: (hostScore: number, guestScore: number, transport: string) => void;
}

export const RoomArenaView: React.FC<RoomArenaViewProps> = ({
  room,
  sessionId,
  pingMs,
  verifiedDiscs,
  localDiscFiles,
  desktopHealth,
  onDiscVerified,
  onSyncGuestDisc,
  onToggleReady,
  onStartMatch,
  onLeaveRoom,
  onSendChat,
  onSendRelayInput,
  onSendRtcSignal,
  incomingRtcSignal,
  remoteRelayButtons,
  onReportMatch,
}) => {
  const games = BLOODY_ROAR_GAMES as GameCatalogEntry[];
  const game = games.find((g) => g.id === room.gameId) || games[1];
  const isHost = room.hostId === sessionId;
  const isGuest = room.guestId === sessionId;

  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const [desktopLaunchMsg, setDesktopLaunchMsg] = useState<string | null>(null);
  const [rtcState, setRtcState] = useState<'idle' | 'connecting' | 'p2p-connected' | 'relay'>('relay');
  const [dcRemoteButtons, setDcRemoteButtons] = useState<string[]>([]);
  const [showReportModal, setShowReportModal] = useState(false);
  const [hostScore, setHostScore] = useState(3);
  const [guestScore, setGuestScore] = useState(1);

  const guestFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room.messages.length]);

  // WebRTC P2P DataChannel setup with automatic WebSocket Relay fallback
  useEffect(() => {
    if (room.status !== 'playing' || !room.guestId) {
      setRtcState('relay');
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
        dcRef.current = null;
      }
      return;
    }

    if (typeof RTCPeerConnection === 'undefined') {
      setRtcState('relay');
      return;
    }

    let cancelled = false;
    setRtcState('connecting');
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    const attachChannel = (channel: RTCDataChannel) => {
      dcRef.current = channel;
      channel.onopen = () => {
        if (!cancelled) setRtcState('p2p-connected');
      };
      channel.onclose = () => {
        if (!cancelled) setRtcState('relay');
      };
      channel.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data));
          if (Array.isArray(parsed.buttons)) setDcRemoteButtons(parsed.buttons);
        } catch {
          // ignore
        }
      };
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        onSendRtcSignal('ice', ev.candidate);
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') setRtcState('p2p-connected');
      else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setRtcState('relay');
      }
    };

    if (isHost) {
      const dc = pc.createDataChannel('br-netplay-inputs', { ordered: false, maxRetransmits: 0 });
      attachChannel(dc);
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer).then(() => offer))
        .then((offer) => onSendRtcSignal('offer', offer))
        .catch(() => setRtcState('relay'));
    } else {
      pc.ondatachannel = (ev) => attachChannel(ev.channel);
    }

    return () => {
      cancelled = true;
      pc.close();
      pcRef.current = null;
      dcRef.current = null;
    };
  }, [room.status, room.guestId, isHost]);

  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !incomingRtcSignal) return;
    if (incomingRtcSignal.signalType === 'offer' && !isHost) {
      pc.setRemoteDescription(incomingRtcSignal.data as RTCSessionDescriptionInit)
        .then(() => pc.createAnswer())
        .then((ans) => pc.setLocalDescription(ans).then(() => ans))
        .then((ans) => onSendRtcSignal('answer', ans))
        .catch(() => setRtcState('relay'));
    } else if (incomingRtcSignal.signalType === 'answer' && isHost) {
      pc.setRemoteDescription(incomingRtcSignal.data as RTCSessionDescriptionInit).catch(() =>
        setRtcState('relay')
      );
    } else if (incomingRtcSignal.signalType === 'ice') {
      pc.addIceCandidate(incomingRtcSignal.data as RTCIceCandidateInit).catch(() => {});
    }
  }, [incomingRtcSignal, isHost]);

  const sendInput = (buttons: string[]) => {
    if (dcRef.current && dcRef.current.readyState === 'open') {
      dcRef.current.send(JSON.stringify({ buttons, ts: performance.now() }));
    } else {
      onSendRelayInput(buttons);
    }
  };

  const myLocalDisc =
    verifiedDiscs.find(
      (d) => d.gameId === room.gameId && d.serial === room.discSerial
    ) ||
    verifiedDiscs.find((d) => d.gameId === room.gameId) ||
    null;

  const myLocalFile = myLocalDisc?.serial ? localDiscFiles[myLocalDisc.serial] || null : null;

  const handleGuestDiscUpload = async (file?: File | null) => {
    if (!file) return;
    const info = await scanBrowserDiscFile(file);
    if (info.verified) {
      onDiscVerified(info, file);
    }
    onSyncGuestDisc(info);
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(room.roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const cliCommand = `node desktop/launcher.mjs --games ./games --runtimes ./runtimes --server "${window.location.origin}" --room "${room.id}" --token "${room.matchToken || 'PENDING'}" --role ${isHost ? 'host' : 'guest'}`;

  const handleDesktopLaunch = async () => {
    setDesktopLaunchMsg('Đang gửi lệnh tới Desktop Companion (127.0.0.1:19970)...');
    try {
      const resp = await fetch('http://127.0.0.1:19970/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: room.gameId,
          discSerial: room.discSerial,
          discRegion: room.discRegion,
          mods: room.effectiveModPlan,
          roomId: room.id,
          matchToken: room.matchToken || 'PRACTICE-PREVIEW',
          serverUrl: window.location.origin,
          role: isHost ? 'host' : 'guest',
        }),
      });
      const data = await resp.json();
      setDesktopLaunchMsg(
        `${data.launchNote} (Engine: ${data.plan?.selectedEngine} -> ${data.plan?.executable})`
      );
    } catch {
      setDesktopLaunchMsg(
        'Không tìm thấy Desktop Companion đang chạy ở cổng 19970. Hãy tải và mở Desktop Launcher ở tab "Desktop Launcher (60 FPS)" hoặc dán lệnh CLI bên dưới.'
      );
    }
  };

  const hostFighterInfo = ZOANTHROPE_FIGHTERS.find((f) => f.id === room.hostFighter);
  const guestFighterInfo = ZOANTHROPE_FIGHTERS.find((f) => f.id === room.guestFighter);
  const transportLabel =
    rtcState === 'p2p-connected' ? 'WebRTC P2P Trực tiếp' : 'NAT Relay Server (/ws)';
  const combinedRemoteButtons =
    rtcState === 'p2p-connected' ? dcRemoteButtons : remoteRelayButtons;

  return (
    <div>
      {/* Room Header */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 className="panel-title">{room.title}</h2>
              <span className="tag mono">Mã phòng: {room.roomCode}</span>
              <button type="button" className="btn btn-sm" onClick={handleCopyCode}>
                <Copy size={12} />
                {copiedCode ? 'Đã chép' : 'Chép Mã'}
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              {game.title} • {room.discSerial} ({room.discRegion}) • Chế độ:{' '}
              {room.runtimeMode === 'browser' ? 'Trình duyệt PS1 Wasm' : 'Desktop 60 FPS'}
            </div>
          </div>

          <div className="btn-row">
            <span className="tag mono">
              <Wifi size={12} />
              Ping của bạn: {pingMs ?? '--'} ms
            </span>
            <button type="button" className="btn btn-sm" onClick={onLeaveRoom}>
              <LogOut size={13} />
              Rời Phòng
            </button>
          </div>
        </div>
      </div>

      {/* P1 vs P2 Seats */}
      <div className="room-vs-row">
        <div className={`fighter-slot ${room.hostReady ? 'ready' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="tag warn mono">P1 • HOST</span>
            <span className={`tag ${room.hostReady ? 'ok' : ''}`}>
              {room.hostReady ? 'Đã Sẵn Sàng' : 'Đang Chờ'}
            </span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 8 }}>{room.hostName}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Đấu sĩ: {hostFighterInfo ? `${hostFighterInfo.name} (${hostFighterInfo.beast})` : room.hostFighter}
            {' • '}Ping: <span className="mono">{room.hostPingMs ?? '--'} ms</span>
          </div>
          <div className="tag-list" style={{ marginTop: 10 }}>
            <span className="tag ok mono">
              {room.discSerial} • {room.discRegion}
            </span>
          </div>
        </div>

        <div className="vs-divider">VS</div>

        <div className={`fighter-slot ${room.guestReady ? 'ready' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="tag mono">P2 • GUEST</span>
            {room.guestId ? (
              <span className={`tag ${room.guestReady ? 'ok' : ''}`}>
                {room.guestReady ? 'Đã Sẵn Sàng' : 'Đang Chờ'}
              </span>
            ) : (
              <span className="tag">Trống</span>
            )}
          </div>
          {room.guestId ? (
            <>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 8 }}>{room.guestName}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Đấu sĩ:{' '}
                {guestFighterInfo ? `${guestFighterInfo.name} (${guestFighterInfo.beast})` : room.guestFighter}
                {' • '}Ping: <span className="mono">{room.guestPingMs ?? '--'} ms</span>
              </div>
              <div className="tag-list" style={{ marginTop: 10 }}>
                <span className={`tag mono ${room.guestDiscMatched ? 'ok' : 'danger'}`}>
                  {room.guestDiscSerial
                    ? `${room.guestDiscSerial} • ${room.guestDiscRegion}`
                    : 'Chưa nạp đĩa P2'}
                </span>
              </div>
            </>
          ) : (
            <div style={{ marginTop: 14, color: 'var(--text-muted)' }}>
              Đang chờ đấu sĩ thứ 2 vào phòng... Hãy gửi mã{' '}
              <strong className="mono" style={{ color: 'var(--accent-amber)' }}>
                {room.roomCode}
              </strong>{' '}
              cho bạn bè.
            </div>
          )}
        </div>
      </div>

      {/* Netplay Gate & Controls */}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <ShieldCheck size={17} style={{ color: 'var(--accent-amber)' }} />
              Netplay Gate &amp; Đồng Bộ Mod
            </h3>
            {room.guestId && (
              <span className={`tag ${room.guestDiscMatched ? 'ok' : 'danger'}`}>
                {room.guestDiscMatched ? 'Khớp Đĩa 100%' : 'Bị Chặn Đồng Bộ'}
              </span>
            )}
          </div>

          <div className={`alert-banner ${room.guestDiscMatched ? 'ok' : 'warn'}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {room.guestDiscMatched ? <CheckCircle2 size={16} /> : <ShieldAlert size={16} />}
              <span>{room.gateReason}</span>
            </div>
          </div>

          {isGuest && (
            <div style={{ marginBottom: 14 }}>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Đối chiếu đĩa P2 của bạn với Host ({room.discSerial} • {room.discRegion})
              </div>
              <div className="btn-row">
                {verifiedDiscs.map((vd) => (
                  <button
                    key={`${vd.serial}-${vd.fingerprint}`}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onSyncGuestDisc(vd)}
                  >
                    Dùng {vd.serial} ({vd.region})
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-amber"
                  onClick={() => guestFileInputRef.current?.click()}
                >
                  <Upload size={13} />
                  Chọn File Đĩa Từ Máy
                </button>
                <input
                  ref={guestFileInputRef}
                  type="file"
                  accept=".bin,.iso,.gcm,.xiso,.xbe"
                  style={{ display: 'none' }}
                  onChange={(e) => handleGuestDiscUpload(e.target.files?.[0])}
                />
              </div>
            </div>
          )}

          <div className="field">
            <label>Kế hoạch Mod Chủ Phòng (Áp dụng đồng nhất cho cả 2 máy)</label>
            <div className="tag-list">
              {room.effectiveModPlan.length > 0 ? (
                room.effectiveModPlan.map((m) => (
                  <span key={m} className="tag ok mono">
                    {m}
                  </span>
                ))
              ) : (
                <span className="tag">Chế độ Nguyên Bản (Vanilla)</span>
              )}
              {room.strippedMods.map((m) => (
                <span key={m} className="tag danger mono">
                  Đã chặn khi Netplay: {m}
                </span>
              ))}
            </div>
          </div>

          <div className="btn-row" style={{ marginTop: 16 }}>
            {(isHost || isGuest) && (
              <button
                type="button"
                id="btn-toggle-ready"
                className={`btn ${(isHost ? room.hostReady : room.guestReady) ? 'btn-emerald' : 'btn-amber'}`}
                disabled={isGuest && !room.guestDiscMatched}
                onClick={onToggleReady}
              >
                {(isHost ? room.hostReady : room.guestReady) ? 'Hủy Sẵn Sàng' : 'Sẵn Sàng Thi Đấu'}
              </button>
            )}

            {isHost && (
              <button
                type="button"
                id="btn-start-match"
                className="btn btn-primary"
                disabled={!(room.hostReady && room.guestReady && room.guestDiscMatched)}
                onClick={onStartMatch}
              >
                <Play size={15} />
                {room.status === 'playing' ? 'Trận Đấu Đang Diễn Ra' : 'Bắt Đầu Trận Đấu'}
              </button>
            )}

            {room.guestId && (
              <button
                type="button"
                id="btn-open-report-score"
                className="btn"
                onClick={() => setShowReportModal(true)}
              >
                <Trophy size={14} />
                Báo Tỷ Số &amp; Tính Elo
              </button>
            )}
          </div>
        </div>

        {/* Room Chat */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Kênh Chat Phòng Đấu</h3>
            <span className="tag">
              <Radio size={12} /> {transportLabel}
            </span>
          </div>

          <div className="chat-box">
            {room.messages.map((m) => (
              <div
                key={m.id}
                className={`chat-line ${m.senderId === 'system' ? 'system' : ''}`}
              >
                <strong>{m.senderName}:</strong> {m.text}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              onSendChat(chatInput);
              setChatInput('');
            }}
          >
            <input
              type="text"
              className="input"
              maxLength={400}
              placeholder="Nhắn tin với đối thủ (VD: Chọn sàn đấu, kiểm tra ping)..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Send size={14} />
            </button>
          </form>
        </div>
      </div>

      {/* Runtime Arena */}
      {game.browserPlayable && room.runtimeMode === 'browser' ? (
        <BrowserPs1Arena
          game={game}
          localFile={myLocalFile}
          verifiedDisc={myLocalDisc}
          onSelectLocalFile={(file, info) => {
            onDiscVerified(info, file);
            if (isGuest) onSyncGuestDisc(info);
          }}
          isOnlineMatch={room.status === 'playing'}
          isHost={isHost}
          matchToken={room.matchToken}
          pingMs={pingMs}
          transportLabel={transportLabel}
          remoteButtons={combinedRemoteButtons}
          onSendInput={sendInput}
          onOpenReportModal={() => setShowReportModal(true)}
        />
      ) : (
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <Monitor size={17} style={{ color: 'var(--accent-crimson)' }} />
              Khởi Chạy Desktop 60 FPS &amp; UDP NAT Relay Tunnel
            </h3>
            <span className={`tag ${desktopHealth?.ok ? 'ok' : 'warn'}`}>
              {desktopHealth?.ok
                ? `Desktop Bridge Sẵn Sàng (${desktopHealth.discsCount} đĩa)`
                : 'Desktop Bridge Chưa Kết Nối'}
            </span>
          </div>
          <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
            Đối với <strong>{game.title}</strong>, Desktop Companion tự động mở đường hầm UDP cục
            bộ <span className="mono">127.0.0.1:7777</span> nối qua WebSocket Relay của máy chủ để
            chạy bản Native Recomp hoặc Giả lập ở 60 FPS không cần mở port router.
          </p>
          <div className="btn-row" style={{ marginBottom: 12 }}>
            <button type="button" className="btn btn-primary" onClick={handleDesktopLaunch}>
              <Play size={15} />
              Kích Hoạt Desktop Launcher Ngay
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                navigator.clipboard?.writeText(cliCommand);
                setCopiedCli(true);
                setTimeout(() => setCopiedCli(false), 1800);
              }}
            >
              <Copy size={14} />
              {copiedCli ? 'Đã chép lệnh CLI' : 'Chép Lệnh Chạy Tay'}
            </button>
          </div>
          {desktopLaunchMsg && (
            <div className="alert-banner warn" style={{ marginBottom: 10 }}>
              <span>{desktopLaunchMsg}</span>
            </div>
          )}
          <div className="code-block">{cliCommand}</div>
        </div>
      )}

      {/* Report Score Modal */}
      {showReportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cập nhật kết quả trận đấu">
          <div className="modal-card">
            <div className="panel-header">
              <h3 className="panel-title">Ghi Nhận Tỷ Số &amp; Tính Điểm Elo</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowReportModal(false)}>
                Đóng
              </button>
            </div>
            <div className="grid-equal" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Điểm P1 ({room.hostName})</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  className="input mono"
                  value={hostScore}
                  onChange={(e) => setHostScore(Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Điểm P2 ({room.guestName})</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  className="input mono"
                  value={guestScore}
                  onChange={(e) => setGuestScore(Number(e.target.value))}
                />
              </div>
            </div>
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setShowReportModal(false)}>
                Hủy
              </button>
              <button
                type="button"
                id="btn-confirm-report-score"
                className="btn btn-primary"
                disabled={hostScore === guestScore}
                onClick={() => {
                  onReportMatch(hostScore, guestScore, transportLabel);
                  setShowReportModal(false);
                }}
              >
                Xác Nhận Cập Nhật Elo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
