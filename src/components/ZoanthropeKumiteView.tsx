import React, { useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  ARCADE_LADDER_STAGES,
  KUMITE_FIGHTERS,
  computeCpuInput,
  createKumiteAudio,
  createMatchState,
  getKumiteFighter,
  stepMatch,
} from '../../shared/kumiteEngine.js';
import {
  CONTROLLER_GLYPH_MAPS,
  formatChainForDevice,
  formatComboTokenForDevice,
  getFighterComboProfile,
} from '../../shared/fighterCombos.js';
import { OnlinePlayer, PlayerProfile, RoomState } from '../types';
import { getAnimePortraitDataUrl } from '../lib/animePortraits';
import {
  ConnectedPadSummary,
  ControllerGlyphDevice,
  ControllerGlyphPreference,
  getStoredGlyphPreference,
  getStoredRumbleEnabled,
  listConnectedGamepads,
  pollGamepadForSlot,
  resolveEffectiveGlyphDevice,
  setStoredGlyphPreference,
  setStoredRumbleEnabled,
  triggerGamepadRumble,
} from '../lib/gamepadManager';
import { Kumite3DArenaCanvas, Kumite3DArenaHandle } from './Kumite3DArenaCanvas';
import { Model3DManagerModal } from './Model3DManagerModal';

type KumiteMode = 'cpu' | 'arcade' | 'local2p' | 'online';
type Difficulty = 'easy' | 'normal' | 'hard';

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
  special?: boolean;
  throwMacro?: boolean;
}

interface ZoanthropeKumiteViewProps {
  profile: PlayerProfile;
  sessionId: string;
  pingMs: number | null;
  onlinePlayers: OnlinePlayer[];
  activeRoom: RoomState | null;
  challengerBanner: string | null;
  onDismissChallengerBanner: () => void;
  incomingKumiteSync: { roomId: string; fromId: string; kind: string; payload: unknown } | null;
  onSendKumiteSync: (roomId: string, kind: 'input' | 'state', payload: unknown) => void;
  onSetChallengerStatus: (accepting: boolean, activity: string) => void;
  onChallengePlayer: (targetSessionId: string, fighterId: string) => void;
  onReportMatch: (roomId: string, hostScore: number, guestScore: number, transport: string) => void;
  onLeaveOnlineMatch: () => void;
}

const P1_KEYMAP: Record<string, keyof ButtonMap> = {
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
  KeyE: 'special',
  KeyO: 'special',
  KeyR: 'throwMacro',
  KeyP: 'throwMacro',
};

const P2_KEYMAP: Record<string, keyof ButtonMap> = {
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
  Numpad5: 'special',
  Digit5: 'special',
};

function tokenToButtonMap(token: string, facing: number): ButtonMap {
  if (token.startsWith('QCF+')) {
    return { special: true };
  }
  const out: ButtonMap = {};
  if (token.startsWith('F+')) {
    if (facing >= 0) out.right = true;
    else out.left = true;
  } else if (token.startsWith('D+')) {
    out.down = true;
  } else if (token.startsWith('U+')) {
    out.up = true;
  }
  const btn = token.split('+').pop();
  if (btn === 'P') out.punch = true;
  else if (btn === 'K') out.kick = true;
  else if (btn === 'B') out.beast = true;
  else if (btn === 'G') out.guard = true;
  return out;
}

export const ZoanthropeKumiteView: React.FC<ZoanthropeKumiteViewProps> = ({
  profile,
  sessionId,
  pingMs,
  onlinePlayers,
  activeRoom,
  challengerBanner,
  onDismissChallengerBanner,
  incomingKumiteSync,
  onSendKumiteSync,
  onSetChallengerStatus,
  onChallengePlayer,
  onReportMatch,
  onLeaveOnlineMatch,
}) => {
  const defaultP1 =
    KUMITE_FIGHTERS.find((f) => f.id === profile.favoriteFighter)?.id || 'yugo';

  const [mode, setMode] = useState<KumiteMode>('cpu');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [p1FighterId, setP1FighterId] = useState<string>(defaultP1);
  const [p2FighterId, setP2FighterId] = useState<string>('shenlong');
  const [arcadeStage, setArcadeStage] = useState<number>(1);
  const [acceptingChallenges, setAcceptingChallenges] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);
  const [fpsDisplay, setFpsDisplay] = useState<number>(60);
  const [showModelModal, setShowModelModal] = useState<boolean>(false);
  const [showFrameData, setShowFrameData] = useState<boolean>(false);
  const [inspectSlot, setInspectSlot] = useState<'p1' | 'p2'>('p1');
  const [glyphPref, setGlyphPref] = useState<ControllerGlyphPreference>(() =>
    getStoredGlyphPreference()
  );
  const [rumbleEnabled, setRumbleEnabled] = useState<boolean>(() => getStoredRumbleEnabled());
  const [connectedPads, setConnectedPads] = useState<ConnectedPadSummary[]>(() =>
    listConnectedGamepads()
  );
  const [matchResultBanner, setMatchResultBanner] = useState<{
    winnerSlot: number;
    p1Name: string;
    p2Name: string;
    p1Wins: number;
    p2Wins: number;
  } | null>(null);

  const arena3dRef = useRef<Kumite3DArenaHandle | null>(null);
  const audioRef = useRef<ReturnType<typeof createKumiteAudio> | null>(null);
  const p1InputRef = useRef<ButtonMap>({});
  const p2InputRef = useRef<ButtonMap>({});
  const touchInputRef = useRef<ButtonMap>({});
  const remoteP2InputRef = useRef<ButtonMap>({});
  const demoQueueRef = useRef<Array<{ frames: number; input: ButtonMap }>>([]);
  const rumbleRef = useRef<boolean>(rumbleEnabled);
  rumbleRef.current = rumbleEnabled;

  const matchRef = useRef<ReturnType<typeof createMatchState>>(
    createMatchState({
      mode: 'cpu',
      p1FighterId: defaultP1,
      p2FighterId: 'shenlong',
      p1Name: profile.callsign,
      p2Name: 'CPU Shenlong',
      difficulty: 'normal',
    })
  );
  const reportedOnlineRef = useRef<boolean>(false);

  const isOnlineKumite = Boolean(
    activeRoom && activeRoom.runtimeMode === 'kumite' && activeRoom.status === 'playing'
  );
  const isHostOnline = Boolean(activeRoom && activeRoom.hostId === sessionId);

  if (!audioRef.current) {
    audioRef.current = createKumiteAudio();
  }

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  // Live Gamepad Hot-Plug & Wake Detection (Xbox, PS5 DualSense, Switch Pro, Fightstick)
  useEffect(() => {
    const syncPads = () => setConnectedPads(listConnectedGamepads());
    syncPads();
    window.addEventListener('gamepadconnected', syncPads);
    window.addEventListener('gamepaddisconnected', syncPads);
    const pollId = window.setInterval(syncPads, 1500);
    return () => {
      window.removeEventListener('gamepadconnected', syncPads);
      window.removeEventListener('gamepaddisconnected', syncPads);
      window.clearInterval(pollId);
    };
  }, []);

  // Notify lobby presence while fighting CPU / Arcade so online challengers can interrupt!
  useEffect(() => {
    const activity = isOnlineKumite
      ? 'in-room'
      : mode === 'cpu' || mode === 'arcade'
      ? 'vs-cpu'
      : 'idle';
    onSetChallengerStatus(acceptingChallenges, activity);
  }, [mode, acceptingChallenges, isOnlineKumite, onSetChallengerStatus]);

  // Switch automatically into Online Challenger mode when a challenger room starts
  useEffect(() => {
    if (!activeRoom || activeRoom.runtimeMode !== 'kumite') return;
    setMode('online');
    reportedOnlineRef.current = false;
    setMatchResultBanner(null);

    const hostF = KUMITE_FIGHTERS.some((f) => f.id === activeRoom.hostFighter)
      ? activeRoom.hostFighter
      : 'yugo';
    const guestF = KUMITE_FIGHTERS.some((f) => f.id === activeRoom.guestFighter)
      ? activeRoom.guestFighter
      : 'shenlong';

    matchRef.current = createMatchState({
      mode: 'online',
      p1FighterId: hostF,
      p2FighterId: guestF,
      p1Name: activeRoom.hostName,
      p2Name: activeRoom.guestName || 'Challenger',
    });
  }, [activeRoom?.id, activeRoom?.runtimeMode, activeRoom?.hostId, activeRoom?.guestId]);

  const startFreshMatch = (
    targetMode: KumiteMode = mode,
    nextStage: number = arcadeStage,
    overrideP1?: string,
    overrideP2?: string
  ) => {
    demoQueueRef.current = [];
    setMatchResultBanner(null);
    const p1Id = overrideP1 || p1FighterId;
    if (targetMode === 'arcade') {
      const stageCfg = ARCADE_LADDER_STAGES[nextStage - 1] || ARCADE_LADDER_STAGES[0];
      setP2FighterId(stageCfg.fighterId);
      setDifficulty(stageCfg.difficulty as Difficulty);
      matchRef.current = createMatchState({
        mode: 'arcade',
        p1FighterId: p1Id,
        p2FighterId: stageCfg.fighterId,
        p1Name: profile.callsign,
        p2Name: stageCfg.cpuName,
        difficulty: stageCfg.difficulty as Difficulty,
        arcadeStage: nextStage,
      });
      return;
    }

    const p2Id = overrideP2 || p2FighterId;
    const p2Label =
      targetMode === 'local2p'
        ? 'Challenger P2'
        : `CPU ${getKumiteFighter(p2Id).name}`;

    matchRef.current = createMatchState({
      mode: targetMode,
      p1FighterId: p1Id,
      p2FighterId: p2Id,
      p1Name: profile.callsign,
      p2Name: p2Label,
      difficulty,
    });
  };

  // Queue a 1-click live execution of any fighter's unique combo chain or signature technique
  const triggerComboDemo = (steps: Array<{ input: string; startup: number }>) => {
    if (isOnlineKumite) return;
    const m = matchRef.current;
    if (m.phase === 'matchOver' || m.phase === 'roundEnd') {
      startFreshMatch(mode, arcadeStage);
    }
    const active = matchRef.current;
    if (active.phase === 'intro') {
      active.phase = 'fight';
      active.phaseFrames = 0;
    }
    // Bring P1 and P2 into clean combo strike range if separated
    if (Math.abs(active.p2.x - active.p1.x) > 74) {
      const mid = 430;
      active.p1.x = mid - 30;
      active.p2.x = mid + 30;
      active.p1.facing = 1;
      active.p2.facing = -1;
    }
    active.p1.state = 'idle';
    active.p1.stateFrame = 0;
    const facing = active.p1.facing;
    const queue: Array<{ frames: number; input: ButtonMap }> = [];
    steps.forEach((st, idx) => {
      const btnMap = tokenToButtonMap(st.input, facing);
      queue.push({ frames: 2, input: btnMap });
      const waitFrames = Math.max(3, (st.startup || 5) + (idx === steps.length - 1 ? 8 : 0));
      queue.push({ frames: waitFrames, input: {} });
    });
    demoQueueRef.current = queue;
  };

  // Apply incoming online sync frames
  useEffect(() => {
    if (!incomingKumiteSync || !activeRoom || incomingKumiteSync.roomId !== activeRoom.id) {
      return;
    }
    if (incomingKumiteSync.kind === 'input' && isHostOnline) {
      remoteP2InputRef.current = (incomingKumiteSync.payload as ButtonMap) || {};
    } else if (incomingKumiteSync.kind === 'state' && !isHostOnline) {
      const incomingState = incomingKumiteSync.payload as ReturnType<typeof createMatchState>;
      if (incomingState && incomingState.p1 && incomingState.p2) {
        matchRef.current = incomingState;
        if (incomingState.events?.length) {
          audioRef.current?.playEvents(incomingState.events);
          triggerGamepadRumble(incomingState.events, rumbleRef.current);
        }
        if (incomingState.phase === 'matchOver') {
          setMatchResultBanner({
            winnerSlot: incomingState.winnerSlot,
            p1Name: incomingState.p1.label,
            p2Name: incomingState.p2.label,
            p1Wins: incomingState.p1Wins,
            p2Wins: incomingState.p2Wins,
          });
        }
      }
    }
  }, [incomingKumiteSync, activeRoom, isHostOnline]);

  // Keyboard listener (both P1 & P2 + F3 Hitbox/Frame toggle)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'F3') {
        e.preventDefault();
        setShowFrameData((v) => !v);
        return;
      }

      const p1Act = P1_KEYMAP[e.code];
      const p2Act = P2_KEYMAP[e.code];
      if (!p1Act && !p2Act) return;
      if (e.code.startsWith('Arrow') || e.code === 'Space') {
        e.preventDefault();
      }

      if (isOnlineKumite && !isHostOnline) {
        const mapped = p1Act || p2Act;
        if (mapped) {
          p2InputRef.current[mapped] = true;
          if (activeRoom) onSendKumiteSync(activeRoom.id, 'input', { ...p2InputRef.current });
        }
        return;
      }

      if (p1Act) p1InputRef.current[p1Act] = true;
      if (p2Act) {
        if (mode === 'local2p') {
          p2InputRef.current[p2Act] = true;
        } else if (!isOnlineKumite) {
          if (p2Act === 'left' || p2Act === 'right' || p2Act === 'up' || p2Act === 'down') {
            p1InputRef.current[p2Act] = true;
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const p1Act = P1_KEYMAP[e.code];
      const p2Act = P2_KEYMAP[e.code];
      if (isOnlineKumite && !isHostOnline) {
        const mapped = p1Act || p2Act;
        if (mapped) {
          p2InputRef.current[mapped] = false;
          if (activeRoom) onSendKumiteSync(activeRoom.id, 'input', { ...p2InputRef.current });
        }
        return;
      }
      if (p1Act) p1InputRef.current[p1Act] = false;
      if (p2Act) {
        if (mode === 'local2p') {
          p2InputRef.current[p2Act] = false;
        } else if (!isOnlineKumite) {
          if (p2Act === 'left' || p2Act === 'right' || p2Act === 'up' || p2Act === 'down') {
            p1InputRef.current[p2Act] = false;
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [mode, isOnlineKumite, isHostOnline, activeRoom, onSendKumiteSync]);

  // Fixed 60 Hz Game Loop + Modern Gamepad Polling + Haptics + Canvas Render
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let fpsFrames = 0;
    let fpsTick = performance.now();
    const stepMs = 1000 / 60;

    const mergeInputs = (a: ButtonMap, b: ButtonMap, c: ButtonMap = {}, d: ButtonMap = {}): ButtonMap => ({
      left: Boolean(a.left || b.left || c.left || d.left),
      right: Boolean(a.right || b.right || c.right || d.right),
      up: Boolean(a.up || b.up || c.up || d.up),
      down: Boolean(a.down || b.down || c.down || d.down),
      punch: Boolean(a.punch || b.punch || c.punch || d.punch),
      kick: Boolean(a.kick || b.kick || c.kick || d.kick),
      beast: Boolean(a.beast || b.beast || c.beast || d.beast),
      guard: Boolean(a.guard || b.guard || c.guard || d.guard),
      drive: Boolean(a.drive || b.drive || c.drive || d.drive),
      special: Boolean(a.special || b.special || c.special || d.special),
      throwMacro: Boolean(a.throwMacro || b.throwMacro || c.throwMacro || d.throwMacro),
    });

    const loop = (now: number) => {
      const dt = Math.min(80, now - lastTime);
      lastTime = now;
      accumulator += dt;

      const gp1 = pollGamepadForSlot(0);
      const gp2 = pollGamepadForSlot(1);

      if (gp1.toggleHitboxJustPressed || gp2.toggleHitboxJustPressed) {
        setShowFrameData((v) => !v);
      }

      if (isOnlineKumite && !isHostOnline && gp1.active && activeRoom) {
        onSendKumiteSync(activeRoom.id, 'input', mergeInputs(p2InputRef.current, gp1));
      }

      while (accumulator >= stepMs) {
        accumulator -= stepMs;
        const m = matchRef.current;

        if (isOnlineKumite && !isHostOnline) {
          continue;
        }

        // Advance queued 1-click Combo Demo inputs if active
        let demoIn: ButtonMap = {};
        if (demoQueueRef.current.length > 0) {
          const head = demoQueueRef.current[0];
          demoIn = head.input;
          head.frames -= 1;
          if (head.frames <= 0) demoQueueRef.current.shift();
        }

        const p1In = mergeInputs(p1InputRef.current, touchInputRef.current, gp1, demoIn);
        let p2In: ButtonMap;
        if (isOnlineKumite) {
          p2In = remoteP2InputRef.current;
        } else if (mode === 'local2p') {
          p2In = mergeInputs(p2InputRef.current, gp2);
        } else {
          p2In = demoQueueRef.current.length > 0 ? {} : computeCpuInput(m, difficulty);
        }

        const prevPhase = m.phase;
        stepMatch(m, p1In, p2In);

        if (m.events.length > 0) {
          audioRef.current?.playEvents(m.events);
          triggerGamepadRumble(m.events, rumbleRef.current);
        }

        if (isOnlineKumite && isHostOnline && activeRoom) {
          if (m.frameCount % 2 === 0 || m.events.length > 0 || m.phase !== prevPhase) {
            onSendKumiteSync(activeRoom.id, 'state', m);
          }
          if (m.phase === 'matchOver' && !reportedOnlineRef.current) {
            reportedOnlineRef.current = true;
            onReportMatch(activeRoom.id, m.p1Wins, m.p2Wins, 'Kumite Online 60 FPS');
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
        }
      }

      arena3dRef.current?.render(matchRef.current);

      fpsFrames += 1;
      if (now - fpsTick >= 1000) {
        setFpsDisplay(Math.min(60, fpsFrames));
        fpsFrames = 0;
        fpsTick = now;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [mode, difficulty, isOnlineKumite, isHostOnline, activeRoom, onSendKumiteSync, onReportMatch]);

  const setTouchBtn = (key: keyof ButtonMap, down: boolean) => {
    if (isOnlineKumite && !isHostOnline) {
      p2InputRef.current[key] = down;
      if (activeRoom) onSendKumiteSync(activeRoom.id, 'input', { ...p2InputRef.current });
    } else {
      touchInputRef.current[key] = down;
    }
  };

  const challengablePlayers = onlinePlayers.filter(
    (p) => p.sessionId !== sessionId && p.acceptingChallenges !== false
  );

  const stageInfo = ARCADE_LADDER_STAGES[arcadeStage - 1] || ARCADE_LADDER_STAGES[0];
  const effectiveDevice: ControllerGlyphDevice = resolveEffectiveGlyphDevice(
    glyphPref,
    connectedPads
  );
  const activeGlyphs = CONTROLLER_GLYPH_MAPS[effectiveDevice] || CONTROLLER_GLYPH_MAPS.xbox;
  const glyphClass =
    effectiveDevice === 'playstation'
      ? 'ps'
      : effectiveDevice === 'xbox'
      ? 'xbox'
      : effectiveDevice === 'switch'
      ? 'switch'
      : '';

  const inspectedFighterId = inspectSlot === 'p1' ? p1FighterId : p2FighterId;
  const inspectedDef = getKumiteFighter(inspectedFighterId);
  const inspectedCombo = getFighterComboProfile(inspectedFighterId);

  // Deduplicated Frame Data table rows for the inspected fighter
  const frameRows = [
    { category: 'Cơ bản', ...inspectedCombo.openers.P },
    { category: 'Cơ bản', ...inspectedCombo.openers.K },
    { category: 'Quét thấp', ...inspectedCombo.openers.lowK },
    { category: 'Thú kích', ...inspectedCombo.openers.beast },
    ...inspectedCombo.primaryChain.map((s: any, i: number) => ({
      category: `Combo #${i + 1}`,
      ...s,
    })),
    ...inspectedCombo.altChain.slice(1).map((s: any, i: number) => ({
      category: `Nhánh B #${i + 2}`,
      ...s,
    })),
    { category: 'Tuyệt kỹ ↓↘→', ...inspectedCombo.qcfSpecial },
    { category: 'Đòn lệnh', ...inspectedCombo.cmdSpecial },
  ];

  const formatAdvClass = (adv: number) =>
    adv > 0 ? 'adv-plus' : adv >= -5 ? 'adv-safe' : 'adv-punish';
  const formatAdvText = (adv: number) => `${adv > 0 ? '+' : ''}${adv}f`;

  return (
    <div className="stack-md">
      {challengerBanner && (
        <div className="alert-banner error" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Zap size={18} style={{ color: 'var(--accent-amber)' }} />
            <div>
              <strong style={{ fontFamily: 'var(--font-display)', letterSpacing: '0.06em' }}>
                HERE COMES A NEW CHALLENGER!
              </strong>
              <div style={{ fontSize: 12 }}>{challengerBanner}</div>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onDismissChallengerBanner}>
            Vào Trận
          </button>
        </div>
      )}

      {/* Full-Width Classic Arcade Stage */}
      <section className="kumite-stage" aria-label="Sàn đấu 3D Zoanthrope">
        <div className="matchup-bar">
          <div className="btn-row">
            <div className="segmented" role="group" aria-label="Chế độ đấu">
              <button
                type="button"
                id="mode-cpu"
                className={`seg-btn ${mode === 'cpu' ? 'active' : ''}`}
                disabled={isOnlineKumite}
                onClick={() => {
                  setMode('cpu');
                  startFreshMatch('cpu');
                }}
              >
                VS CPU
              </button>
              <button
                type="button"
                id="mode-arcade"
                className={`seg-btn ${mode === 'arcade' ? 'active' : ''}`}
                disabled={isOnlineKumite}
                onClick={() => {
                  setMode('arcade');
                  setArcadeStage(1);
                  startFreshMatch('arcade', 1);
                }}
              >
                Arcade
              </button>
              <button
                type="button"
                id="mode-local2p"
                className={`seg-btn ${mode === 'local2p' ? 'active' : ''}`}
                disabled={isOnlineKumite}
                onClick={() => {
                  setMode('local2p');
                  startFreshMatch('local2p');
                }}
              >
                2P Versus
              </button>
            </div>

            {!isOnlineKumite && (mode === 'cpu' || mode === 'arcade') && (
              <select
                id="kumite-diff-select"
                className="select-compact"
                aria-label="Độ khó máy"
                value={difficulty}
                onChange={(e) => {
                  const nextDiff = e.target.value as Difficulty;
                  setDifficulty(nextDiff);
                  matchRef.current.difficulty = nextDiff;
                }}
              >
                <option value="easy">AI: Dễ</option>
                <option value="normal">AI: Chuẩn</option>
                <option value="hard">AI: Siêu Thú</option>
              </select>
            )}
          </div>

          <div className="matchup-versus">
            {!isOnlineKumite ? (
              <>
                <img
                  src={getAnimePortraitDataUrl(p1FighterId, false)}
                  alt=""
                  className="anime-avatar"
                />
                <select
                  id="kumite-p1-select"
                  className="select-compact"
                  aria-label="Đấu sĩ P1"
                  value={p1FighterId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setP1FighterId(next);
                    startFreshMatch(mode, arcadeStage, next, p2FighterId);
                  }}
                >
                  {KUMITE_FIGHTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      P1: {f.name} ({f.beast})
                    </option>
                  ))}
                </select>

                <span className="vs-emblem">VS</span>

                {mode !== 'arcade' ? (
                  <>
                    <select
                      id="kumite-p2-select"
                      className="select-compact"
                      aria-label="Đấu sĩ P2"
                      value={p2FighterId}
                      onChange={(e) => {
                        const next = e.target.value;
                        setP2FighterId(next);
                        startFreshMatch(mode, arcadeStage, p1FighterId, next);
                      }}
                    >
                      {KUMITE_FIGHTERS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {mode === 'local2p' ? 'P2' : 'CPU'}: {f.name} ({f.beast})
                        </option>
                      ))}
                    </select>
                    <img
                      src={getAnimePortraitDataUrl(p2FighterId, false)}
                      alt=""
                      className="anime-avatar mirrored"
                    />
                  </>
                ) : (
                  <span className="tag warn mono">
                    Ải {arcadeStage}/5 • {stageInfo.gameLabel}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="tag warn mono">
                  {activeRoom?.hostName} VS {activeRoom?.guestName} • {pingMs ?? '--'}ms
                </span>
                <button type="button" className="btn btn-sm" onClick={onLeaveOnlineMatch}>
                  Thoát Trận
                </button>
              </>
            )}
          </div>

          <div className="btn-row">
            <span className="tag ok mono">{fpsDisplay} FPS</span>
            {!isOnlineKumite && (
              <button
                type="button"
                id="btn-kumite-restart"
                className="btn btn-sm"
                onClick={() => startFreshMatch(mode, arcadeStage)}
              >
                <RotateCcw size={12} />
                Đấu Lại
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setMuted((m) => !m)}
              title="Bật/Tắt âm thanh"
            >
              {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          </div>
        </div>

        <div style={{ position: 'relative' }}>
          <Kumite3DArenaCanvas
            ref={arena3dRef}
            canvasId="kumite-arena-canvas"
            showFrameData={showFrameData}
            onToggleFrameData={() => setShowFrameData((v) => !v)}
            onOpenModelManager={() => setShowModelModal(true)}
          />

          {matchResultBanner && (
            <div className="victory-overlay">
              <Trophy size={30} style={{ color: 'var(--accent-amber)' }} />
              <div className="victory-title">
                {matchResultBanner.winnerSlot === 1
                  ? `${matchResultBanner.p1Name} WINS`
                  : `${matchResultBanner.p2Name} WINS`}
              </div>
              <div className="mono" style={{ color: 'var(--text-secondary)', fontSize: 12.5 }}>
                Tỷ số: {matchResultBanner.p1Wins} – {matchResultBanner.p2Wins}
                {mode === 'online' ? ' • Đã cập nhật Elo' : ''}
              </div>
              <div className="btn-row">
                {mode === 'arcade' && matchResultBanner.winnerSlot === 1 && arcadeStage < 5 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const next = arcadeStage + 1;
                      setArcadeStage(next);
                      startFreshMatch('arcade', next);
                    }}
                  >
                    Ải Tiếp Theo ({arcadeStage + 1}/5)
                  </button>
                ) : (
                  !isOnlineKumite && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => startFreshMatch(mode, arcadeStage)}
                    >
                      Tái Đấu
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modern Controller & Keybind Strip */}
        <div className="stage-command-strip">
          <div className="keybind-list">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Gamepad2 size={13} style={{ color: connectedPads.length > 0 ? '#4ade80' : 'var(--accent-amber)' }} />
              <select
                id="controller-glyph-select"
                className="select-compact"
                aria-label="Ký hiệu tay cầm"
                style={{ height: 23, fontSize: 11, padding: '0 6px' }}
                value={glyphPref}
                onChange={(e) => {
                  const next = e.target.value as ControllerGlyphPreference;
                  setGlyphPref(next);
                  setStoredGlyphPreference(next);
                }}
              >
                <option value="auto">
                  {connectedPads.length > 0
                    ? `Tự động (${connectedPads[0].shortName})`
                    : 'Tay cầm: Xbox / XInput'}
                </option>
                <option value="playstation">PS5 DualSense / PS4</option>
                <option value="xbox">Xbox Series / One</option>
                <option value="switch">Nintendo Switch Pro</option>
                <option value="keyboard">Bàn Phím PC (WASD)</option>
              </select>
            </span>

            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.P}</span> Đấm
            </span>
            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.K}</span> Đá
            </span>
            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.B}</span> Hóa Thú
            </span>
            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.G}</span> Thủ
            </span>
            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.THROW}</span> Vật
            </span>
            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.SPECIAL}</span> Tuyệt Kỹ
            </span>
            <span>
              <span className={`pad-glyph ${glyphClass}`}>{activeGlyphs.DRIVE}</span> Beast Drive
            </span>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={acceptingChallenges}
              onChange={(e) => setAcceptingChallenges(e.target.checked)}
            />
            <span>Nhận thách đấu Online ({challengablePlayers.length})</span>
          </label>
        </div>
      </section>

      {/* Online Challengers Strip */}
      {challengablePlayers.length > 0 && (
        <div className="section-bar" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Zap size={15} style={{ color: 'var(--accent-amber)' }} />
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 12,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
              }}
            >
              Đấu sĩ sẵn sàng thách đấu ({challengablePlayers.length})
            </span>
          </div>
          <div className="btn-row">
            {challengablePlayers.map((p) => {
              const fighter = getKumiteFighter(p.favoriteFighter);
              return (
                <button
                  key={p.sessionId}
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onChallengePlayer(p.sessionId, p1FighterId)}
                >
                  <span className="dot online" />
                  {p.callsign} ({fighter.beast} • {p.elo}) — Thách Đấu
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Unique Fighter Combos, Controller Config & Competitive 60fps Frame Data */}
      <details className="classic-details" id="combo-framedata-drawer">
        <summary>
          Bảng Combo Độc Bản ({inspectedDef.name} — {inspectedCombo.styleName}), Tay Cầm &amp; Frame Data 60fps
        </summary>
        <div className="classic-details-body stack-sm">
          {/* Fighter Switcher + Controller Status & Haptics */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div className="btn-row">
              <div className="segmented" role="group" aria-label="Chọn đấu sĩ xem combo">
                <button
                  type="button"
                  id="btn-inspect-p1"
                  className={`seg-btn ${inspectSlot === 'p1' ? 'active' : ''}`}
                  onClick={() => setInspectSlot('p1')}
                >
                  P1: {getKumiteFighter(p1FighterId).name}
                </button>
                <button
                  type="button"
                  id="btn-inspect-p2"
                  className={`seg-btn ${inspectSlot === 'p2' ? 'active' : ''}`}
                  onClick={() => setInspectSlot('p2')}
                >
                  P2: {getKumiteFighter(p2FighterId).name}
                </button>
              </div>
              <span className="tag warn mono">{inspectedCombo.idleClip}</span>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Phái võ: <strong style={{ color: 'var(--text-primary)' }}>{inspectedCombo.styleName}</strong>
              </span>
            </div>

            <div className="btn-row">
              <span className={`tag mono ${connectedPads.length > 0 ? 'ok' : ''}`}>
                {connectedPads.length > 0
                  ? `${connectedPads.length} Tay cầm: ${connectedPads.map((p) => p.shortName).join(', ')}`
                  : 'Cắm Xbox / PS5 / Switch để tự nhận diện'}
              </span>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={rumbleEnabled}
                  onChange={(e) => {
                    setRumbleEnabled(e.target.checked);
                    setStoredRumbleEnabled(e.target.checked);
                  }}
                />
                <span>Rung Dual-Rumble</span>
              </label>
            </div>
          </div>

          {/* 4 Unique Character Combo & Special Cards */}
          <div className="combo-route-grid">
            <div className="combo-route-card">
              <div className="combo-route-header">
                <span className="combo-route-title">
                  1. Liên Hoàn Chính — {inspectedCombo.primaryChainName}
                </span>
                {inspectSlot === 'p1' && !isOnlineKumite && (
                  <button
                    type="button"
                    id="btn-demo-primary-combo"
                    className="btn btn-sm btn-primary"
                    onClick={() => triggerComboDemo(inspectedCombo.primaryChain)}
                  >
                    <Play size={11} />
                    Thử Combo
                  </button>
                )}
              </div>
              <div className="combo-chain-tokens">
                {formatChainForDevice(inspectedCombo.primaryChain, effectiveDevice)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {inspectedCombo.primaryChain.map((s: any) => s.label).join(' → ')}
              </div>
            </div>

            <div className="combo-route-card">
              <div className="combo-route-header">
                <span className="combo-route-title">
                  2. Nhánh Phá Thủ / Hất Tung — {inspectedCombo.altChainName}
                </span>
                {inspectSlot === 'p1' && !isOnlineKumite && (
                  <button
                    type="button"
                    id="btn-demo-alt-combo"
                    className="btn btn-sm"
                    onClick={() => triggerComboDemo(inspectedCombo.altChain)}
                  >
                    <Play size={11} />
                    Thử Nhánh B
                  </button>
                )}
              </div>
              <div className="combo-chain-tokens">
                {formatChainForDevice(inspectedCombo.altChain, effectiveDevice)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {inspectedCombo.altChain.map((s: any) => s.label).join(' → ')}
              </div>
            </div>

            <div className="combo-route-card">
              <div className="combo-route-header">
                <span className="combo-route-title">
                  3. Tuyệt Kỹ Vuốt Tay Cầm — {inspectedCombo.qcfSpecial.label}
                </span>
                {inspectSlot === 'p1' && !isOnlineKumite && (
                  <button
                    type="button"
                    id="btn-demo-qcf-special"
                    className="btn btn-sm btn-amber"
                    onClick={() => triggerComboDemo([inspectedCombo.qcfSpecial])}
                  >
                    <Play size={11} />
                    Thử Tuyệt Kỹ
                  </button>
                )}
              </div>
              <div className="combo-chain-tokens">
                {formatComboTokenForDevice(inspectedCombo.qcfSpecial.input, effectiveDevice)}{' '}
                <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>
                  (hoặc 1 chạm {activeGlyphs.SPECIAL})
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Clip 3D: <code>{inspectedCombo.qcfSpecial.clip}</code> • Sát thương gốc:{' '}
                <strong>{inspectedCombo.qcfSpecial.damage}</strong> • Cancel được từ chuỗi đòn thường
              </div>
            </div>

            <div className="combo-route-card">
              <div className="combo-route-header">
                <span className="combo-route-title">
                  4. Đòn Lệnh Đặc Trưng — {inspectedCombo.cmdSpecial.label}
                </span>
                {inspectSlot === 'p1' && !isOnlineKumite && (
                  <button
                    type="button"
                    id="btn-demo-cmd-special"
                    className="btn btn-sm"
                    onClick={() => triggerComboDemo([inspectedCombo.cmdSpecial])}
                  >
                    <Play size={11} />
                    Thử Đòn Lệnh
                  </button>
                )}
              </div>
              <div className="combo-chain-tokens">
                {formatComboTokenForDevice(inspectedCombo.cmdSpecial.input, effectiveDevice)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Clip 3D: <code>{inspectedCombo.cmdSpecial.clip}</code> • Tầng đòn:{' '}
                <strong>{inspectedCombo.cmdSpecial.hitLevel}</strong> • Beast Drive:{' '}
                <strong>{inspectedDef.driveName}</strong> ({activeGlyphs.DRIVE})
              </div>
            </div>
          </div>

          {/* Full 60fps Competitive Frame Data & Hitbox Dimensions Table */}
          <div className="frame-table-wrap">
            <table className="frame-table" aria-label="Bảng Frame Data 60fps và Hitbox">
              <thead>
                <tr>
                  <th>Nhóm</th>
                  <th>Chiêu Thức</th>
                  <th>Lệnh ({activeGlyphs.label})</th>
                  <th>Tầng</th>
                  <th>Khởi (Startup)</th>
                  <th>Đòn (Active)</th>
                  <th>Hồi (Recovery)</th>
                  <th>Đỡ (On Block)</th>
                  <th>Trúng (On Hit)</th>
                  <th>Dmg</th>
                  <th>Hitbox (W×H)</th>
                  <th>Clip FK</th>
                </tr>
              </thead>
              <tbody>
                {frameRows.map((row: any) => (
                  <tr key={`${row.category}-${row.id}`}>
                    <td style={{ color: 'var(--text-secondary)' }}>{row.category}</td>
                    <td style={{ fontWeight: 600, color: '#fff6e8' }}>{row.label}</td>
                    <td className="mono" style={{ color: '#fde68a', fontWeight: 700 }}>
                      {formatComboTokenForDevice(row.input, effectiveDevice)}
                    </td>
                    <td>
                      <span className={`level-pill ${row.hitLevel}`}>{row.hitLevel}</span>
                    </td>
                    <td className="mono">{row.startup}f</td>
                    <td className="mono" style={{ color: '#fca5a5' }}>
                      {row.active}f
                    </td>
                    <td className="mono">{row.recovery}f</td>
                    <td className={`mono ${formatAdvClass(row.onBlockAdv)}`}>
                      {formatAdvText(row.onBlockAdv)}
                    </td>
                    <td className="mono adv-plus">
                      {row.launch ? `LAUNCH (+${row.onHitAdv}f)` : row.knockdown ? `KD (+${row.onHitAdv}f)` : formatAdvText(row.onHitAdv)}
                    </td>
                    <td className="mono">{row.damage}</td>
                    <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                      {row.hitbox?.w}×{row.hitbox?.h}
                    </td>
                    <td className="mono" style={{ color: 'var(--text-secondary)', fontSize: 10.5 }}>
                      {row.clip}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Touch / Quick Test Buttons */}
          <div className="btn-row">
            {(
              [
                ['left', '← Lùi'],
                ['right', '→ Tiến'],
                ['up', '↑ Nhảy'],
                ['down', '↓ Ngồi (Né HIGH)'],
                ['punch', `Đấm (${activeGlyphs.P})`],
                ['kick', `Đá (${activeGlyphs.K})`],
                ['beast', `Thú (${activeGlyphs.B})`],
                ['guard', `Thủ (${activeGlyphs.G})`],
                ['special', `Tuyệt Kỹ (${activeGlyphs.SPECIAL})`],
                ['drive', `Beast Drive (${activeGlyphs.DRIVE})`],
              ] as Array<[keyof ButtonMap, string]>
            ).map(([btnKey, label]) => (
              <button
                key={btnKey}
                type="button"
                className="btn btn-sm"
                onMouseDown={() => setTouchBtn(btnKey, true)}
                onMouseUp={() => setTouchBtn(btnKey, false)}
                onMouseLeave={() => setTouchBtn(btnKey, false)}
                onTouchStart={(e) => {
                  e.preventDefault();
                  setTouchBtn(btnKey, true);
                }}
                onTouchEnd={() => setTouchBtn(btnKey, false)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </details>

      <Model3DManagerModal
        isOpen={showModelModal}
        initialFighterId={p1FighterId}
        onClose={() => setShowModelModal(false)}
      />
    </div>
  );
};
