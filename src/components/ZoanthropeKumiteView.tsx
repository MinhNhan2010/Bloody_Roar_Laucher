import React, { useEffect, useRef, useState } from 'react';
import {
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
import { OnlinePlayer, PlayerProfile, RoomState } from '../types';
import { getAnimePortraitDataUrl } from '../lib/animePortraits';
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
  const [showModelModal, setShowModelModal] = useState<boolean>(false);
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

        <div className="stage-command-strip">
          <div className="keybind-list">
            <span>
              <kbd className="kbd">WASD</kbd>Di chuyển
            </span>
            <span>
              <kbd className="kbd">Z</kbd>Đấm
            </span>
            <span>
              <kbd className="kbd">X</kbd>Đá
            </span>
            <span>
              <kbd className="kbd">C</kbd>Hóa Thú
            </span>
            <span>
              <kbd className="kbd">Q</kbd>Thủ / Vật
            </span>
            <span>
              <kbd className="kbd">V</kbd>Beast Drive
            </span>
            {mode === 'local2p' && (
              <span>
                <kbd className="kbd">P2</kbd>Mũi tên + 1/2/3/0/4
              </span>
            )}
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

      {/* Online Challengers Strip (shown cleanly when opponents are active) */}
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

      {/* Collapsible Touch Controls & Move Command List */}
      <details className="classic-details">
        <summary>Phím Cảm Ứng &amp; Bảng Chiêu Thức Zoanthrope</summary>
        <div className="classic-details-body stack-sm">
          <div className="btn-row">
            {(
              [
                ['left', '← Lùi'],
                ['right', '→ Tiến'],
                ['up', '↑ Nhảy'],
                ['down', '↓ Ngồi'],
                ['punch', 'Đấm (Z)'],
                ['kick', 'Đá (X)'],
                ['beast', 'Hóa Thú (C)'],
                ['guard', 'Thủ / Vật (Q)'],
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

          <div className="spec-grid" style={{ marginTop: 4 }}>
            <div className="spec-box">
              <div className="spec-label">Đòn Cơ Bản &amp; Phá Thủ</div>
              <div className="spec-value" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                <code>Z → Z → Z</code> Combo 3 Đấm • <code>S + X</code> Quét chân thấp •{' '}
                <code>Tiến + Q</code> Vật phá thủ
              </div>
            </div>
            <div className="spec-box">
              <div className="spec-label">Hóa Thú, Tuyệt Chiêu &amp; Sàn Đấu</div>
              <div className="spec-value" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                <code>C</code> Hóa Thú (hồi máu xanh) • <code>V</code> Beast Drive • Đánh văng phá tường{' '}
                <em>Ring Out</em>
              </div>
            </div>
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
