import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Flame,
  RotateCcw,
  ShieldAlert,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  ARCADE_LADDER_STAGES,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  KUMITE_FIGHTERS,
  computeCpuInput,
  createKumiteAudio,
  createMatchState,
  getKumiteFighter,
  renderMatchCanvas,
  stepMatch,
} from '../../shared/kumiteEngine.js';
import { OnlinePlayer, PlayerProfile, RoomState } from '../types';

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
};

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
  const [matchResultBanner, setMatchResultBanner] = useState<{
    winnerSlot: number;
    p1Name: string;
    p2Name: string;
    p1Wins: number;
    p2Wins: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<ReturnType<typeof createKumiteAudio> | null>(null);
  const p1InputRef = useRef<ButtonMap>({});
  const p2InputRef = useRef<ButtonMap>({});
  const touchInputRef = useRef<ButtonMap>({});
  const remoteP2InputRef = useRef<ButtonMap>({});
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

  // Keyboard listener (both P1 & P2 + Gamepad support)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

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
          // Allow single-player CPU mode users to also move P1 with Arrow keys if desired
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

  // Fixed 60 Hz Game Loop + Canvas Render
  useEffect(() => {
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

      while (accumulator >= stepMs) {
        accumulator -= stepMs;
        const m = matchRef.current;

        // Guest only renders snapshots sent by Host
        if (isOnlineKumite && !isHostOnline) {
          continue;
        }

        const p1In = mergeInputs(p1InputRef.current, touchInputRef.current, gp1);
        let p2In: ButtonMap;
        if (isOnlineKumite) {
          p2In = remoteP2InputRef.current;
        } else if (mode === 'local2p') {
          p2In = mergeInputs(p2InputRef.current, gp2);
        } else {
          p2In = computeCpuInput(m, difficulty);
        }

        const prevPhase = m.phase;
        stepMatch(m, p1In, p2In);

        if (m.events.length > 0) {
          audioRef.current?.playEvents(m.events);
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

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderMatchCanvas(ctx, matchRef.current, {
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {challengerBanner && (
        <div className="alert-banner error" role="alert" style={{ borderWidth: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Zap size={20} style={{ color: 'var(--accent-amber)' }} />
            <div>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 15, letterSpacing: '0.04em' }}>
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

      {/* Mode & Fighter Controls */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Swords size={18} style={{ color: 'var(--accent-crimson)' }} />
              Đấu Trường Zoanthrope — VS Máy &amp; Challenger
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
              {mode === 'arcade'
                ? `Tháp Arcade 5 Phần • Ải ${arcadeStage}/5: ${stageInfo.gameLabel}`
                : mode === 'local2p'
                ? 'Chế độ 2 Người Cùng Máy (P1: WASD+Z/X/C/Q/V • P2: Phím mũi tên+1/2/3/0/4 hoặc Tay cầm)'
                : mode === 'online'
                ? `Đấu Challenger Online: ${activeRoom?.hostName} vs ${activeRoom?.guestName} • Ping ${pingMs ?? '--'} ms`
                : 'Đánh trực tiếp với CPU AI hoặc bật chế độ chờ người chơi khác đột nhập thách đấu'}
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              id="mode-cpu"
              className={`btn btn-sm ${mode === 'cpu' ? 'btn-primary' : ''}`}
              disabled={isOnlineKumite}
              onClick={() => {
                setMode('cpu');
                startFreshMatch('cpu');
              }}
            >
              <Bot size={14} />
              VS Máy (CPU)
            </button>
            <button
              type="button"
              id="mode-arcade"
              className={`btn btn-sm ${mode === 'arcade' ? 'btn-primary' : ''}`}
              disabled={isOnlineKumite}
              onClick={() => {
                setMode('arcade');
                setArcadeStage(1);
                startFreshMatch('arcade', 1);
              }}
            >
              <Flame size={14} />
              Arcade 5 Phần
            </button>
            <button
              type="button"
              id="mode-local2p"
              className={`btn btn-sm ${mode === 'local2p' ? 'btn-primary' : ''}`}
              disabled={isOnlineKumite}
              onClick={() => {
                setMode('local2p');
                startFreshMatch('local2p');
              }}
            >
              <Users size={14} />
              2P Challenger
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setMuted((m) => !m)}
              title="Bật/Tắt âm thanh"
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
          </div>
        </div>

        {/* Fighter & AI Bar */}
        {!isOnlineKumite && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
              alignItems: 'end',
            }}
          >
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="kumite-p1-select">Đấu sĩ P1 ({profile.callsign})</label>
              <select
                id="kumite-p1-select"
                className="select"
                value={p1FighterId}
                onChange={(e) => {
                  const next = e.target.value;
                  setP1FighterId(next);
                  startFreshMatch(mode, arcadeStage, next, p2FighterId);
                }}
              >
                {KUMITE_FIGHTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.beast} • {f.era})
                  </option>
                ))}
              </select>
            </div>

            {mode !== 'arcade' && (
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="kumite-p2-select">
                  {mode === 'local2p' ? 'Đấu sĩ Challenger P2' : 'Đấu sĩ Máy (CPU)'}
                </label>
                <select
                  id="kumite-p2-select"
                  className="select"
                  value={p2FighterId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setP2FighterId(next);
                    startFreshMatch(mode, arcadeStage, p1FighterId, next);
                  }}
                >
                  {KUMITE_FIGHTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.beast} • {f.era})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(mode === 'cpu' || mode === 'arcade') && (
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="kumite-diff-select">Độ khó máy (AI)</label>
                <select
                  id="kumite-diff-select"
                  className="select"
                  value={difficulty}
                  onChange={(e) => {
                    const nextDiff = e.target.value as Difficulty;
                    setDifficulty(nextDiff);
                    matchRef.current.difficulty = nextDiff;
                  }}
                >
                  <option value="easy">Dễ (Làm quen chiêu)</option>
                  <option value="normal">Chuẩn Arcade</option>
                  <option value="hard">Siêu Thú (Phản đòn &amp; Beast Drive)</option>
                </select>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                id="btn-kumite-restart"
                className="btn btn-amber"
                onClick={() => startFreshMatch(mode, arcadeStage)}
              >
                <RotateCcw size={14} />
                Đấu Lại Trận
              </button>
              <label className="mod-item" style={{ padding: '7px 10px' }}>
                <span className="mod-left" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={acceptingChallenges}
                    onChange={(e) => setAcceptingChallenges(e.target.checked)}
                  />
                  <span>Nhận Thách Đấu Online</span>
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Main Arena Canvas + Online Challengers Side Panel */}
      <div className="grid-2">
        <div className="arena-frame-box">
          <div className="arena-hud">
            <div className="btn-row">
              <span className="tag ok mono">{fpsDisplay} FPS</span>
              <span className="tag mono">Tường Phá Hủy • Ring Out • Beast Drive</span>
              {isOnlineKumite && (
                <span className="tag warn mono">
                  {isHostOnline ? 'P1 Host' : 'P2 Challenger'} • {pingMs ?? '--'} ms
                </span>
              )}
            </div>
            {isOnlineKumite && (
              <button type="button" className="btn btn-sm" onClick={onLeaveOnlineMatch}>
                Thoát Trận Online
              </button>
            )}
          </div>

          <div style={{ position: 'relative' }}>
            <canvas
              ref={canvasRef}
              id="kumite-arena-canvas"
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
                  {mode === 'online' ? ' (Đã tự động cập nhật điểm Elo)' : ''}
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
                      Lên Ải Tiếp Theo ({arcadeStage + 1}/5)
                    </button>
                  ) : (
                    !isOnlineKumite && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => startFreshMatch(mode, arcadeStage)}
                      >
                        Tái Đấu Ngay
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Click / Touch Combat Controls */}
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
        </div>

        {/* Live Challengers & Controls Guide */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                <Zap size={17} style={{ color: 'var(--accent-amber)' }} />
                Thách Đấu Người Chơi Online ({challengablePlayers.length})
              </h3>
            </div>

            {challengablePlayers.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Hiện chưa có đấu sĩ online khác trong sảnh. Bạn có thể:
                <ul style={{ margin: '8px 0 0 18px', padding: 0 }}>
                  <li>Đấu ngay với <strong>Máy (CPU)</strong> hoặc vượt <strong>Tháp Arcade 5 Phần</strong> bên trái.</li>
                  <li>Chuyển sang <strong>2P Challenger</strong> để 2 người đánh trên cùng bàn phím / 2 tay cầm.</li>
                  <li>Mở thêm 1 tab trình duyệt nữa hoặc gửi link máy chủ cho bạn bè để thấy nút <strong>Thách Đấu!</strong> hiện tại đây.</li>
                </ul>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {challengablePlayers.map((p) => {
                  const fighter = getKumiteFighter(p.favoriteFighter);
                  return (
                    <div
                      key={p.sessionId}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '9px 11px',
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="dot online" />
                          {p.callsign}
                          <span className="tag mono" style={{ padding: '1px 6px', fontSize: 10 }}>
                            {p.elo} Elo
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {fighter.name} ({fighter.beast}) •{' '}
                          {p.activity === 'vs-cpu' ? 'Đang đánh với Máy' : 'Đang chờ'} •{' '}
                          {p.pingMs ?? '--'} ms
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => onChallengePlayer(p.sessionId, p1FighterId)}
                      >
                        Thách Đấu!
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3 className="panel-title">
                <ShieldAlert size={16} style={{ color: 'var(--accent-crimson)' }} />
                Bảng Chiêu Thức Zoanthrope
              </h3>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div><strong>Combo 3 Đấm:</strong> Nhấn <span className="mono">Z → Z → Z</span> (Đòn cuối đánh ngã)</div>
              <div><strong>Quét Chân Phá Thủ Đứng:</strong> <span className="mono">S + X</span></div>
              <div><strong>Vật / Phá Thủ (Throw):</strong> Tiến sát đối thủ đang thủ + <span className="mono">Tiến + Q</span></div>
              <div><strong>Biến Hình Hóa Thú (Beastorize):</strong> Khi thanh vàng ≥ 50% bấm <span className="mono">C</span> (Sóng xung kích + hồi thanh máu xanh!)</div>
              <div><strong>Tuyệt Chiêu Beast Drive:</strong> Khi đang Hóa Thú bấm <span className="mono">V</span></div>
              <div><strong>Phá Tường &amp; Ring Out:</strong> Đánh văng đối thủ vào 2 cột tường để kích hoạt <em>WALL BREAK</em> rồi hất ra khỏi sàn!</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
