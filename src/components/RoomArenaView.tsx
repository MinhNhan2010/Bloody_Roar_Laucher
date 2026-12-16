import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Copy,
  LogOut,
  Monitor,
  Play,
  Radio,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from 'lucide-react';
import { BLOODY_ROAR_GAMES, ZOANTHROPE_FIGHTERS } from '../../shared/bloodyRoarCatalog.js';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  computeCpuInput,
  createKumiteAudio,
  createMatchState,
  getFightersForGame,
  getKumiteFighter,
  renderMatchCanvas,
  stepMatch,
} from '../../shared/kumiteEngine.js';
import { DesktopHealth, GameCatalogEntry, RoomState } from '../types';
import { scanBrowserDiscFile, VerifiedDiscInfo } from '../lib/discScanner';
import { BrowserPs1Arena } from './BrowserPs1Arena';

type BotDifficulty = 'easy' | 'normal' | 'hard';

interface ButtonMap {
  left?: boolean;
  right?: boolean;
  up?: boolean;
  down?: boolean;
  punch?: boolean;
  kick?: boolean;
  beast?: boolean;
  guard?: boolean;
  drive?: boolean;
}

interface KumiteFighterMeta {
  id: string;
  name: string;
  beast: string;
  color: string;
  beastColor: string;
  era: string;
}

const ROOM_P1_KEYMAP: Record<string, keyof ButtonMap> = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyZ: 'punch',
  KeyJ: 'punch',
  KeyX: 'kick',
  KeyK: 'kick',
  KeyC: 'beast',
  KeyL: 'beast',
  KeyQ: 'guard',
  KeyU: 'guard',
  KeyV: 'drive',
  KeyI: 'drive',
};

const ROOM_P2_KEYMAP: Record<string, keyof ButtonMap> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Numpad1: 'punch',
  Digit1: 'punch',
  KeyB: 'punch',
  Numpad2: 'kick',
  Digit2: 'kick',
  KeyN: 'kick',
  Numpad3: 'beast',
  Digit3: 'beast',
  KeyM: 'beast',
  Numpad0: 'guard',
  Digit0: 'guard',
  Comma: 'guard',
  Numpad4: 'drive',
  Digit4: 'drive',
  Period: 'drive',
};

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
  incomingKumiteSync?: { roomId: string; fromId: string; kind: string; payload: unknown } | null;
  onSendKumiteSync?: (kind: 'input' | 'state', payload: unknown) => void;
  onAddRoomBot?: (
    botType: 'cpu' | 'challenger',
    fighterId: string,
    difficulty: BotDifficulty
  ) => void;
  onRemoveRoomBot?: () => void;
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
  incomingKumiteSync,
  onSendKumiteSync,
  onAddRoomBot,
  onRemoveRoomBot,
  onReportMatch,
}) => {
  const games = BLOODY_ROAR_GAMES as GameCatalogEntry[];
  const game = games.find((g) => g.id === room.gameId) || games[1];
  const isHost = room.hostId === sessionId;
  const isGuest = room.guestId === sessionId;
  const isBotGuest = Boolean(room.guestId && room.guestId.startsWith('bot-'));
  const isChallengerBot = room.guestId === 'bot-challenger' || room.botType === 'challenger';
  const gameFighters = getFightersForGame(room.gameId) as KumiteFighterMeta[];

  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const [desktopLaunchMsg, setDesktopLaunchMsg] = useState<string | null>(null);
  const [rtcState, setRtcState] = useState<'idle' | 'connecting' | 'p2p-connected' | 'relay'>('relay');
  const [dcRemoteButtons, setDcRemoteButtons] = useState<string[]>([]);
  const [showReportModal, setShowReportModal] = useState(false);
  const [hostScore, setHostScore] = useState(3);
  const [guestScore, setGuestScore] = useState(1);

  // Embedded Room Kumite Arena state (VS CPU / Challenger / Quick Online Match)
  const [p1FighterId, setP1FighterId] = useState<string>(() =>
    gameFighters.some((f) => f.id === room.hostFighter)
      ? room.hostFighter
      : gameFighters[0]?.id || 'yugo'
  );
  const [botFighterId, setBotFighterId] = useState<string>(() =>
    room.guestFighter && gameFighters.some((f) => f.id === room.guestFighter)
      ? room.guestFighter
      : gameFighters[1]?.id || 'shenlong'
  );
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>(room.botDifficulty || 'normal');
  const [local2pMode, setLocal2pMode] = useState(false);
  const [kumiteMuted, setKumiteMuted] = useState(false);
  const [kumiteFps, setKumiteFps] = useState(60);
  const [matchEpoch, setMatchEpoch] = useState(0);
  const [matchResultBanner, setMatchResultBanner] = useState<{
    winnerSlot: number;
    p1Name: string;
    p2Name: string;
    p1Wins: number;
    p2Wins: number;
  } | null>(null);

  const guestFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);

  const kumiteCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<ReturnType<typeof createKumiteAudio> | null>(null);
  const kumiteMatchRef = useRef<any>(null);
  const p1InputRef = useRef<ButtonMap>({});
  const p2InputRef = useRef<ButtonMap>({});
  const touchInputRef = useRef<ButtonMap>({});
  const remoteP2InputRef = useRef<ButtonMap>({});
  const reportedKeyRef = useRef<string | null>(null);
  const lastSeenTokenRef = useRef<string | null>(null);

  const roomKumiteActive =
    isBotGuest || (room.status === 'playing' && Boolean(room.guestId)) || matchResultBanner !== null;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room.messages.length]);

  useEffect(() => {
    audioRef.current = createKumiteAudio();
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(kumiteMuted);
  }, [kumiteMuted]);

  // Keep bot selectors synchronized with room state
  useEffect(() => {
    if (isBotGuest && room.guestFighter) {
      setBotFighterId(room.guestFighter);
    }
    if (isBotGuest && room.botDifficulty) {
      setBotDifficulty(room.botDifficulty);
    }
  }, [isBotGuest, room.guestFighter, room.botDifficulty]);

  const buildRoomMatchState = (overrideEpoch = matchEpoch) => {
    const modeLabel = isBotGuest
      ? isChallengerBot && local2pMode
        ? 'local2p'
        : 'cpu'
      : 'online';
    const p2Id = isBotGuest
      ? botFighterId
      : room.guestFighter || gameFighters[1]?.id || 'shenlong';
    const p2Label = isBotGuest
      ? isChallengerBot && local2pMode
        ? 'CHALLENGER P2'
        : room.guestName || 'CPU AI'
      : room.guestName || 'GUEST';

    setMatchResultBanner(null);
    reportedKeyRef.current = null;
    lastSeenTokenRef.current = room.matchToken || `epoch-${overrideEpoch}`;
    kumiteMatchRef.current = createMatchState({
      mode: modeLabel,
      p1FighterId,
      p2FighterId: p2Id,
      p1Name: room.hostName || 'P1 HOST',
      p2Name: p2Label,
      difficulty: botDifficulty,
      arcadeStage: 1,
    });
    if (isChallengerBot) {
      kumiteMatchRef.current.callout = 'HERE COMES A NEW CHALLENGER!';
      kumiteMatchRef.current.calloutTimer = 95;
    }
  };

  // Re-initialize match when opponent enters or fighter/difficulty changes
  useEffect(() => {
    if (!room.guestId) {
      kumiteMatchRef.current = null;
      setMatchResultBanner(null);
      reportedKeyRef.current = null;
      lastSeenTokenRef.current = null;
      return;
    }
    if (isBotGuest || room.status === 'playing') {
      const tokenChangedToNew =
        Boolean(room.matchToken) && room.matchToken !== lastSeenTokenRef.current;
      if (!kumiteMatchRef.current || tokenChangedToNew || isBotGuest) {
        buildRoomMatchState(matchEpoch);
      }
    }
  }, [
    room.id,
    room.guestId,
    room.botType,
    room.botDifficulty,
    room.guestFighter,
    room.status,
    room.matchToken,
    p1FighterId,
    botFighterId,
    botDifficulty,
    local2pMode,
    matchEpoch,
  ]);

  // Receive online human sync if playing against real P2 inside RoomArenaView
  useEffect(() => {
    if (!incomingKumiteSync || incomingKumiteSync.roomId !== room.id || isBotGuest) return;
    if (isHost && incomingKumiteSync.kind === 'input') {
      remoteP2InputRef.current = (incomingKumiteSync.payload || {}) as ButtonMap;
    } else if (!isHost && incomingKumiteSync.kind === 'state' && incomingKumiteSync.payload) {
      kumiteMatchRef.current = incomingKumiteSync.payload;
    }
  }, [incomingKumiteSync, room.id, isBotGuest, isHost]);

  // Keyboard listener for embedded Room Kumite Canvas
  useEffect(() => {
    if (!roomKumiteActive) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const p1Act = ROOM_P1_KEYMAP[e.code];
      const p2Act = ROOM_P2_KEYMAP[e.code];
      if (!p1Act && !p2Act) return;
      if (e.code.startsWith('Arrow') || e.code === 'Space') {
        e.preventDefault();
      }

      if (!isBotGuest && !isHost) {
        const mapped = p1Act || p2Act;
        if (mapped) {
          p2InputRef.current[mapped] = true;
          onSendKumiteSync?.('input', { ...p2InputRef.current });
        }
        return;
      }

      if (p1Act) p1InputRef.current[p1Act] = true;
      if (p2Act) {
        if (local2pMode && isChallengerBot) {
          p2InputRef.current[p2Act] = true;
        } else if (
          p2Act === 'left' ||
          p2Act === 'right' ||
          p2Act === 'up' ||
          p2Act === 'down'
        ) {
          p1InputRef.current[p2Act] = true;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const p1Act = ROOM_P1_KEYMAP[e.code];
      const p2Act = ROOM_P2_KEYMAP[e.code];
      if (!isBotGuest && !isHost) {
        const mapped = p1Act || p2Act;
        if (mapped) {
          p2InputRef.current[mapped] = false;
          onSendKumiteSync?.('input', { ...p2InputRef.current });
        }
        return;
      }

      if (p1Act) p1InputRef.current[p1Act] = false;
      if (p2Act) {
        if (local2pMode && isChallengerBot) {
          p2InputRef.current[p2Act] = false;
        } else if (
          p2Act === 'left' ||
          p2Act === 'right' ||
          p2Act === 'up' ||
          p2Act === 'down'
        ) {
          p1InputRef.current[p2Act] = false;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [roomKumiteActive, isBotGuest, isHost, local2pMode, isChallengerBot, onSendKumiteSync]);

  // Fixed 60 FPS Kumite Game Loop inside room
  useEffect(() => {
    if (!roomKumiteActive) return;
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let fpsFrames = 0;
    let fpsTick = performance.now();
    const stepMs = 1000 / 60;

    const readGamepad = (index: number): ButtonMap => {
      if (typeof navigator === 'undefined' || !navigator.getGamepads) return {};
      const gp = navigator.getGamepads()[index];
      if (!gp) return {};
      const axX = gp.axes[0] || 0;
      const axY = gp.axes[1] || 0;
      return {
        left: axX < -0.35 || Boolean(gp.buttons[14]?.pressed),
        right: axX > 0.35 || Boolean(gp.buttons[15]?.pressed),
        up: axY < -0.45 || Boolean(gp.buttons[12]?.pressed),
        down: axY > 0.45 || Boolean(gp.buttons[13]?.pressed),
        punch: Boolean(gp.buttons[2]?.pressed),
        kick: Boolean(gp.buttons[0]?.pressed),
        beast: Boolean(gp.buttons[1]?.pressed),
        guard: Boolean(gp.buttons[4]?.pressed),
        drive: Boolean(gp.buttons[3]?.pressed || gp.buttons[5]?.pressed),
      };
    };

    const mergeInputs = (a: ButtonMap, b: ButtonMap, c: ButtonMap = {}): ButtonMap => ({
      left: Boolean(a.left || b.left || c.left),
      right: Boolean(a.right || b.right || c.right),
      up: Boolean(a.up || b.up || c.up),
      down: Boolean(a.down || b.down || c.down),
      punch: Boolean(a.punch || b.punch || c.punch),
      kick: Boolean(a.kick || b.kick || c.kick),
      beast: Boolean(a.beast || b.beast || c.beast),
      guard: Boolean(a.guard || b.guard || c.guard),
      drive: Boolean(a.drive || b.drive || c.drive),
    });

    const loop = (now: number) => {
      const dt = Math.min(80, now - lastTime);
      lastTime = now;
      accumulator += dt;

      const gp1 = readGamepad(0);
      const gp2 = readGamepad(1);
      const m = kumiteMatchRef.current;

      while (accumulator >= stepMs) {
        accumulator -= stepMs;
        if (!m) continue;

        if (!isBotGuest && !isHost) {
          continue;
        }

        const p1In = mergeInputs(p1InputRef.current, touchInputRef.current, gp1);
        let p2In: ButtonMap;
        if (!isBotGuest) {
          p2In = remoteP2InputRef.current;
        } else if (isChallengerBot && local2pMode) {
          p2In = mergeInputs(p2InputRef.current, gp2);
        } else {
          p2In = computeCpuInput(m, botDifficulty);
        }

        const prevPhase = m.phase;
        stepMatch(m, p1In, p2In);

        if (m.events.length > 0) {
          audioRef.current?.playEvents(m.events);
        }

        if (!isBotGuest && isHost) {
          if (m.frameCount % 2 === 0 || m.events.length > 0 || m.phase !== prevPhase) {
            onSendKumiteSync?.('state', m);
          }
        }

        if (m.phase === 'matchOver' && prevPhase !== 'matchOver') {
          setMatchResultBanner({
            winnerSlot: m.winnerSlot,
            p1Name: m.p1.label,
            p2Name: m.p2.label,
            p1Wins: m.p1Wins,
            p2Wins: m.p2Wins,
          });
          const key = `${room.id}:${matchEpoch}:${lastSeenTokenRef.current || 'bot'}`;
          if (isHost && reportedKeyRef.current !== key) {
            reportedKeyRef.current = key;
            const transportUsed =
              room.guestId === 'bot-challenger'
                ? 'Challenger AI Ranked (1250)'
                : room.guestId === 'bot-cpu'
                ? 'CPU Training Arena'
                : 'Kumite Online 60 FPS';
            onReportMatch(m.p1Wins, m.p2Wins, transportUsed);
          }
        }
      }

      const canvas = kumiteCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && m) {
        renderMatchCanvas(ctx, m, {
          bg: '#110e0d',
          fg: '#f3efe9',
          muted: '#8d8278',
          primary: '#da221b',
          warn: '#f4a520',
          ok: '#2bb673',
        });
      }

      fpsFrames += 1;
      if (now - fpsTick >= 1000) {
        setKumiteFps(Math.min(60, fpsFrames));
        fpsFrames = 0;
        fpsTick = now;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    roomKumiteActive,
    isBotGuest,
    isHost,
    isChallengerBot,
    local2pMode,
    botDifficulty,
    room.id,
    room.guestId,
    matchEpoch,
    onSendKumiteSync,
    onReportMatch,
  ]);

  const setKumiteTouchBtn = (key: keyof ButtonMap, down: boolean) => {
    if (!isBotGuest && !isHost) {
      p2InputRef.current[key] = down;
      onSendKumiteSync?.('input', { ...p2InputRef.current });
    } else {
      touchInputRef.current[key] = down;
    }
  };

  // WebRTC P2P DataChannel setup with automatic WebSocket Relay fallback (human peers only)
  useEffect(() => {
    if (room.status !== 'playing' || !room.guestId || room.guestId.startsWith('bot-')) {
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
  const transportLabel = isBotGuest
    ? isChallengerBot
      ? 'Challenger AI Ranked (1250)'
      : 'CPU Training Arena (60 FPS)'
    : rtcState === 'p2p-connected'
    ? 'WebRTC P2P Trực tiếp'
    : 'NAT Relay Server (/ws)';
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
            <span className="tag mono">
              {isBotGuest ? (isChallengerBot ? 'P2 • CHALLENGER' : 'P2 • CPU AI') : 'P2 • GUEST'}
            </span>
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
                {guestFighterInfo
                  ? `${guestFighterInfo.name} (${guestFighterInfo.beast})`
                  : getKumiteFighter(room.guestFighter)?.name || room.guestFighter}
                {' • '}Ping:{' '}
                <span className="mono">
                  {isBotGuest ? '0 ms (AI 60 FPS)' : `${room.guestPingMs ?? '--'} ms`}
                </span>
              </div>
              <div className="tag-list" style={{ marginTop: 10 }}>
                <span className={`tag mono ${room.guestDiscMatched ? 'ok' : 'danger'}`}>
                  {room.guestDiscSerial
                    ? `${room.guestDiscSerial} • ${room.guestDiscRegion}`
                    : 'Chưa nạp đĩa P2'}
                </span>
                {isBotGuest && (
                  <span className="tag warn">
                    Bạn bè dùng mã {room.roomCode} sẽ tự động thế chỗ P2
                  </span>
                )}
              </div>

              {isHost && isBotGuest && onAddRoomBot && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 8,
                    }}
                  >
                    <select
                      id="room-bot-fighter-select"
                      className="select"
                      aria-label="Chọn đấu sĩ AI"
                      value={botFighterId}
                      onChange={(e) => {
                        const nextF = e.target.value;
                        setBotFighterId(nextF);
                        onAddRoomBot(isChallengerBot ? 'challenger' : 'cpu', nextF, botDifficulty);
                      }}
                    >
                      {gameFighters.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({f.beast})
                        </option>
                      ))}
                    </select>
                    <select
                      id="room-bot-difficulty-select"
                      className="select"
                      aria-label="Chọn độ khó AI"
                      value={botDifficulty}
                      onChange={(e) => {
                        const nextD = e.target.value as BotDifficulty;
                        setBotDifficulty(nextD);
                        onAddRoomBot(isChallengerBot ? 'challenger' : 'cpu', botFighterId, nextD);
                      }}
                    >
                      <option value="easy">Dễ (Easy)</option>
                      <option value="normal">Thường (Normal)</option>
                      <option value="hard">Khó (Hard AI)</option>
                    </select>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      id="btn-room-add-cpu"
                      className={`btn btn-sm ${!isChallengerBot ? 'btn-primary' : ''}`}
                      onClick={() => onAddRoomBot('cpu', botFighterId, botDifficulty)}
                    >
                      <Bot size={14} />
                      Đấu Với Máy (CPU)
                    </button>
                    <button
                      type="button"
                      id="btn-room-add-challenger"
                      className={`btn btn-sm ${isChallengerBot ? 'btn-amber' : ''}`}
                      onClick={() => onAddRoomBot('challenger', botFighterId, 'hard')}
                    >
                      <Zap size={14} />
                      Gọi Challenger (Elo)
                    </button>
                    {onRemoveRoomBot && (
                      <button
                        type="button"
                        id="btn-room-remove-bot"
                        className="btn btn-sm"
                        onClick={onRemoveRoomBot}
                      >
                        Gỡ Máy / Chờ Bạn
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ marginTop: 14 }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: 12 }}>
                Đang chờ đấu sĩ thứ 2 vào phòng... Gửi mã{' '}
                <strong className="mono" style={{ color: 'var(--accent-amber)' }}>
                  {room.roomCode}
                </strong>{' '}
                cho bạn bè, hoặc giao đấu ngay với Máy / Challenger:
              </div>
              {isHost && onAddRoomBot && (
                <div className="btn-row">
                  <button
                    type="button"
                    id="btn-room-add-cpu"
                    className="btn btn-primary btn-sm"
                    onClick={() => onAddRoomBot('cpu', botFighterId, botDifficulty)}
                  >
                    <Bot size={15} />
                    Đấu Với Máy (CPU)
                  </button>
                  <button
                    type="button"
                    id="btn-room-add-challenger"
                    className="btn btn-amber btn-sm"
                    onClick={() => onAddRoomBot('challenger', botFighterId, 'hard')}
                  >
                    <Zap size={15} />
                    Gọi Challenger (Ranked)
                  </button>
                </div>
              )}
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

            {isHost && !room.guestId && onAddRoomBot && (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onAddRoomBot('cpu', botFighterId, botDifficulty)}
                >
                  <Bot size={15} />
                  Đấu Với Máy Ngay
                </button>
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => onAddRoomBot('challenger', botFighterId, 'hard')}
                >
                  <Zap size={15} />
                  Gọi Challenger Ngay
                </button>
              </>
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

      {/* Embedded 60 FPS Room Kumite Arena (VS CPU / Challenger / Quick Play) */}
      {roomKumiteActive && (
        <div className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Swords size={17} style={{ color: 'var(--accent-crimson)' }} />
                {isChallengerBot
                  ? 'Đấu Trường Challenger Trong Phòng (60 FPS • Ranked Elo)'
                  : isBotGuest
                  ? 'Đấu Trường VS Máy Trong Phòng (CPU AI 60 FPS • Trong Lúc Chờ Bạn)'
                  : 'Đấu Trường Trực Tuyến 60 FPS'}
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {game.title} • {gameFighters.length} đấu sĩ hợp chuẩn phần này • WASD + Z/X/C/Q/V (hoặc Tay cầm / Nút cảm ứng)
              </div>
            </div>
            <div className="btn-row">
              <span className="tag ok mono">{kumiteFps} FPS</span>
              <span className="tag mono">Tường Phá Hủy • Ring Out • Beast Drive</span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
              gap: 10,
              alignItems: 'end',
              marginBottom: 12,
            }}
          >
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="room-kumite-p1-select">Đấu sĩ của bạn (P1)</label>
              <select
                id="room-kumite-p1-select"
                className="select"
                value={p1FighterId}
                onChange={(e) => setP1FighterId(e.target.value)}
              >
                {gameFighters.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.beast} • {f.era})
                  </option>
                ))}
              </select>
            </div>

            {isChallengerBot && (
              <label className="mod-item" style={{ padding: '7px 10px' }}>
                <span className="mod-left" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={local2pMode}
                    onChange={(e) => setLocal2pMode(e.target.checked)}
                  />
                  <span>Chế độ 2P Chung Bàn Phím (Mũi tên + 1/2/3/0/4)</span>
                </span>
              </label>
            )}

            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                id="btn-room-rematch"
                className="btn btn-sm"
                onClick={() => {
                  setMatchEpoch((n) => n + 1);
                  if (isHost && isBotGuest && onAddRoomBot) {
                    onAddRoomBot(isChallengerBot ? 'challenger' : 'cpu', botFighterId, botDifficulty);
                  }
                }}
              >
                <RotateCcw size={14} />
                Đấu Lại (BO3)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setKumiteMuted((m) => !m)}
                title="Bật/Tắt âm thanh"
              >
                {kumiteMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
            </div>
          </div>

          <div className="arena-frame-box">
            <div className="arena-hud">
              <div className="btn-row">
                <span className="tag ok mono">{kumiteFps} FPS</span>
                <span className="tag warn mono">{transportLabel}</span>
              </div>
              <span className="tag mono">
                {getKumiteFighter(p1FighterId)?.name} vs {getKumiteFighter(botFighterId)?.name}
              </span>
            </div>

            <div style={{ position: 'relative' }}>
              <canvas
                ref={kumiteCanvasRef}
                id="room-kumite-canvas"
                width={ARENA_WIDTH}
                height={ARENA_HEIGHT}
                style={{ width: '100%', height: 'auto', display: 'block', background: '#110e0d' }}
              />

              {matchResultBanner && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(10, 8, 8, 0.78)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 12,
                    padding: 16,
                    textAlign: 'center',
                  }}
                >
                  <Trophy size={34} style={{ color: 'var(--accent-amber)' }} />
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700 }}>
                    {matchResultBanner.winnerSlot === 1
                      ? `${matchResultBanner.p1Name} CHIẾN THẮNG!`
                      : `${matchResultBanner.p2Name} CHIẾN THẮNG!`}
                  </div>
                  <div className="mono" style={{ color: 'var(--text-secondary)' }}>
                    Tỷ số: {matchResultBanner.p1Wins} – {matchResultBanner.p2Wins}
                    {isChallengerBot
                      ? ' (Đã cập nhật điểm Elo Challenger)'
                      : isBotGuest
                      ? ' (Đấu tập CPU - Không trừ Elo)'
                      : ' (Đã cập nhật điểm Elo)'}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setMatchEpoch((n) => n + 1);
                      if (isHost && isBotGuest && onAddRoomBot) {
                        onAddRoomBot(
                          isChallengerBot ? 'challenger' : 'cpu',
                          botFighterId,
                          botDifficulty
                        );
                      }
                    }}
                  >
                    Tái Đấu Ngay
                  </button>
                </div>
              )}
            </div>

            <div className="pad-grid" style={{ justifyContent: 'space-between' }}>
              <div className="btn-row">
                {(
                  [
                    ['left', '← Lùi (A)'],
                    ['right', '→ Tiến (D)'],
                    ['up', '↑ Nhảy (W)'],
                    ['down', '↓ Ngồi (S)'],
                    ['punch', 'Đấm (Z)'],
                    ['kick', 'Đá (X)'],
                    ['beast', 'Hóa Thú (C)'],
                    ['guard', 'Thủ / Ném (Q)'],
                    ['drive', 'Beast Drive (V)'],
                  ] as Array<[keyof ButtonMap, string]>
                ).map(([btnKey, label]) => (
                  <button
                    key={btnKey}
                    type="button"
                    className="btn btn-sm"
                    onMouseDown={() => setKumiteTouchBtn(btnKey, true)}
                    onMouseUp={() => setKumiteTouchBtn(btnKey, false)}
                    onMouseLeave={() => setKumiteTouchBtn(btnKey, false)}
                    onTouchStart={(e) => {
                      e.preventDefault();
                      setKumiteTouchBtn(btnKey, true);
                    }}
                    onTouchEnd={() => setKumiteTouchBtn(btnKey, false)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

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
