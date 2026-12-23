import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cpu, Disc, Download, Flame, Monitor, Swords, Trophy, Wifi } from 'lucide-react';
import { BLOODY_ROAR_GAMES, ZOANTHROPE_FIGHTERS } from '../shared/bloodyRoarCatalog.js';
import {
  DesktopHealth,
  GameCatalogEntry,
  MatchRecord,
  OnlinePlayer,
  PlayerProfile,
  RoomState,
} from './types';
import {
  getOrCreateSessionId,
  getWebSocketUrl,
  loadLocalPrefs,
  saveLocalPrefs,
} from './lib/wsClient';
import { VerifiedDiscInfo } from './lib/discScanner';
import { ZoanthropeKumiteView } from './components/ZoanthropeKumiteView';
import { GameCatalogView } from './components/GameCatalogView';
import { OnlineLobbyView } from './components/OnlineLobbyView';
import { RoomArenaView } from './components/RoomArenaView';
import { LeaderboardView } from './components/LeaderboardView';
import { DesktopBridgeView } from './components/DesktopBridgeView';
import { RecompGymStudioView } from './components/RecompGymStudioView';

type AppTab = 'kumite' | 'catalog' | 'lobby' | 'leaderboard' | 'desktop' | 'recomp';

export const App: React.FC = () => {
  const games = BLOODY_ROAR_GAMES as GameCatalogEntry[];
  const initialPrefs = loadLocalPrefs();
  const [sessionId] = useState<string>(() => getOrCreateSessionId());

  const [activeTab, setActiveTab] = useState<AppTab>('kumite');
  const [selectedGameId, setSelectedGameId] = useState<string>(initialPrefs.favoriteGame || 'br2');
  const [selectedMods, setSelectedMods] = useState<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const g of games) {
      map[g.id] = g.mods.filter((m) => m.defaultOn).map((m) => m.id);
    }
    return map;
  });

  const [wsConnected, setWsConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [challengerBanner, setChallengerBanner] = useState<string | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>({
    sessionId,
    callsign: initialPrefs.callsign,
    favoriteFighter: initialPrefs.favoriteFighter,
    favoriteGame: initialPrefs.favoriteGame,
    region: initialPrefs.region,
    elo: 1200,
    wins: 0,
    losses: 0,
  });

  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayer[]>([]);
  const [rooms, setRooms] = useState<RoomState[]>([]);
  const [leaderboard, setLeaderboard] = useState<PlayerProfile[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchRecord[]>([]);
  const [activeRoom, setActiveRoom] = useState<RoomState | null>(null);

  const [verifiedDiscs, setVerifiedDiscs] = useState<VerifiedDiscInfo[]>([]);
  const [localDiscFiles, setLocalDiscFiles] = useState<Record<string, File>>({});

  const [desktopHealth, setDesktopHealth] = useState<DesktopHealth | null>(null);
  const [probingDesktop, setProbingDesktop] = useState(false);

  const [incomingRtcSignal, setIncomingRtcSignal] = useState<{
    fromId: string;
    signalType: string;
    data: unknown;
  } | null>(null);
  const [remoteRelayButtons, setRemoteRelayButtons] = useState<string[]>([]);
  const [incomingKumiteSync, setIncomingKumiteSync] = useState<{
    roomId: string;
    fromId: string;
    kind: string;
    payload: unknown;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pingMsRef = useRef<number | null>(null);
  const verifiedDiscsRef = useRef<VerifiedDiscInfo[]>([]);
  const desktopConnectedRef = useRef<boolean>(false);

  useEffect(() => {
    verifiedDiscsRef.current = verifiedDiscs;
  }, [verifiedDiscs]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const probeDesktopBridge = useCallback(async () => {
    setProbingDesktop(true);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const resp = await fetch('http://127.0.0.1:19970/health', { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = (await resp.json()) as DesktopHealth;
        setDesktopHealth(data);
        desktopConnectedRef.current = true;
        sendWs({ type: 'update-profile', desktopConnected: true });
      } else {
        setDesktopHealth(null);
        desktopConnectedRef.current = false;
      }
    } catch {
      setDesktopHealth(null);
      desktopConnectedRef.current = false;
    } finally {
      setProbingDesktop(false);
    }
  }, [sendWs]);

  useEffect(() => {
    fetch('/api/state')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.rooms)) setRooms(data.rooms);
        if (Array.isArray(data.leaderboard)) setLeaderboard(data.leaderboard);
        if (Array.isArray(data.recentMatches)) setRecentMatches(data.recentMatches);
      })
      .catch(() => {});

    probeDesktopBridge();
  }, [probeDesktopBridge]);

  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingInterval: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setServerError(null);
        const prefs = loadLocalPrefs();
        ws.send(
          JSON.stringify({
            type: 'hello',
            sessionId,
            callsign: prefs.callsign,
            favoriteFighter: prefs.favoriteFighter,
            favoriteGame: prefs.favoriteGame,
            region: prefs.region,
            verifiedDiscs: verifiedDiscsRef.current,
            desktopConnected: desktopConnectedRef.current,
            acceptingChallenges: true,
            activity: 'vs-cpu',
          })
        );
        ws.send(JSON.stringify({ type: 'ping-check', clientTs: Date.now() }));
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }

        switch (msg.type) {
          case 'welcome':
          case 'profile-updated':
            if (msg.profile) setProfile(msg.profile as PlayerProfile);
            break;
          case 'pong-check': {
            const clientTs = Number(msg.clientTs || 0);
            if (clientTs > 0) {
              const rtt = Math.max(1, Date.now() - clientTs);
              pingMsRef.current = rtt;
              setPingMs(rtt);
            }
            break;
          }
          case 'lobby-state':
            setOnlinePlayers((msg.onlinePlayers as OnlinePlayer[]) || []);
            setRooms((msg.rooms as RoomState[]) || []);
            setLeaderboard((msg.leaderboard as PlayerProfile[]) || []);
            setRecentMatches((msg.recentMatches as MatchRecord[]) || []);
            break;
          case 'challenger-alert': {
            const cRoom = msg.room as RoomState | undefined;
            if (cRoom) {
              setActiveRoom(cRoom);
              setActiveTab('kumite');
              setChallengerBanner(
                `${String(msg.challengerName || 'Đối thủ')} thách đấu bạn trong trận Kumite 60 FPS trực tuyến!`
              );
            }
            break;
          }
          case 'kumite-sync':
            setIncomingKumiteSync({
              roomId: String(msg.roomId || ''),
              fromId: String(msg.fromId || ''),
              kind: String(msg.kind || ''),
              payload: msg.payload,
            });
            break;
          case 'room-joined':
          case 'room-update':
            if (msg.room) {
              const r = msg.room as RoomState;
              setActiveRoom(r);
              if (r.runtimeMode === 'kumite') {
                setActiveTab('kumite');
              } else {
                setActiveTab('lobby');
              }
            }
            break;
          case 'room-left':
            setActiveRoom(null);
            break;
          case 'room-closed':
            setActiveRoom(null);
            setServerError(String(msg.reason || 'Phòng đấu đã đóng.'));
            break;
          case 'match-started':
            setRemoteRelayButtons([]);
            break;
          case 'match-completed': {
            const hp = msg.hostProfile as PlayerProfile | undefined;
            const gp = msg.guestProfile as PlayerProfile | undefined;
            if (hp?.sessionId === sessionId) setProfile(hp);
            else if (gp?.sessionId === sessionId) setProfile(gp);
            break;
          }
          case 'rtc-signal':
            setIncomingRtcSignal({
              fromId: String(msg.fromId || ''),
              signalType: String(msg.signalType || ''),
              data: msg.data,
            });
            break;
          case 'relay-input':
            if (Array.isArray(msg.buttons)) {
              setRemoteRelayButtons(msg.buttons as string[]);
            }
            break;
          case 'error':
            setServerError(String(msg.message || 'Lỗi máy chủ'));
            break;
          default:
            break;
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };

      pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'ping-check',
              clientTs: Date.now(),
              lastRttMs: pingMsRef.current,
            })
          );
        }
      }, 3500);
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingInterval) clearInterval(pingInterval);
      wsRef.current?.close();
    };
  }, [sessionId]);

  const handleDiscVerified = (info: VerifiedDiscInfo, file: File) => {
    if (!info.verified || !info.serial) return;
    setLocalDiscFiles((prev) => ({ ...prev, [info.serial!]: file }));
    setVerifiedDiscs((prev) => {
      const filtered = prev.filter(
        (d) => !(d.serial === info.serial && d.fingerprint === info.fingerprint)
      );
      const next = [info, ...filtered];
      sendWs({ type: 'update-profile', verifiedDiscs: next });
      return next;
    });
  };

  const handleToggleMod = (gameId: string, modId: string) => {
    setSelectedMods((prev) => {
      const current = prev[gameId] || [];
      const exists = current.includes(modId);
      const updated = exists ? current.filter((x) => x !== modId) : [...current, modId];
      return { ...prev, [gameId]: updated };
    });
  };

  const handleSaveProfile = (update: {
    callsign: string;
    favoriteFighter: string;
    favoriteGame: string;
    region: string;
  }) => {
    saveLocalPrefs(update);
    setProfile((prev) => ({ ...prev, ...update }));
    sendWs({ type: 'update-profile', ...update });
  };

  const handleSetChallengerStatus = useCallback(
    (accepting: boolean, activity: string) => {
      sendWs({ type: 'set-challenger-status', acceptingChallenges: accepting, activity });
    },
    [sendWs]
  );

  const handleSendKumiteSync = useCallback(
    (roomId: string, kind: 'input' | 'state', payload: unknown) => {
      sendWs({ type: 'kumite-sync', roomId, kind, payload });
    },
    [sendWs]
  );

  const handleReportMatch = useCallback(
    (roomId: string, hostScore: number, guestScore: number, transport: string) => {
      sendWs({ type: 'report-match', roomId, hostScore, guestScore, transport });
    },
    [sendWs]
  );

  const fighterObj = ZOANTHROPE_FIGHTERS.find((f) => f.id === profile.favoriteFighter);

  return (
    <div className="app-shell">
      <div className="arcade-substrip">
        <div className="arcade-substrip-inner">
          <span>HUDSON SOFT / EIGHTING HERITAGE (1997–2003) • ZN-1 / PSX / PS2 / NGC / XBOX</span>
          <span className="arcade-coin-tag">
            BYOD VERIFIED • FREE PLAY 60HZ • {verifiedDiscs.length > 0 ? `ĐÃ NẠP ${verifiedDiscs.length} ĐĨA` : 'CHẾ ĐỘ KUMITE & MÃ NGUỒN MỞ'}
          </span>
        </div>
      </div>

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <div className="brand-mark">BR</div>
            <div>
              <div className="brand-title">Bloody Roar</div>
              <div className="brand-sub">5-in-1 Classic Arcade &amp; Recomp Launcher</div>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Điều hướng chính">
            <button
              type="button"
              id="tab-kumite"
              className={`nav-tab ${activeTab === 'kumite' ? 'active' : ''}`}
              onClick={() => setActiveTab('kumite')}
            >
              <span className="nav-tab-roman">I</span>
              <Flame size={14} />
              Đấu Trường 3D
            </button>
            <button
              type="button"
              id="tab-catalog"
              className={`nav-tab ${activeTab === 'catalog' ? 'active' : ''}`}
              onClick={() => setActiveTab('catalog')}
            >
              <span className="nav-tab-roman">II</span>
              <Disc size={14} />
              Kho 5 Phần
            </button>
            <button
              type="button"
              id="tab-lobby"
              className={`nav-tab ${activeTab === 'lobby' ? 'active' : ''}`}
              onClick={() => setActiveTab('lobby')}
            >
              <span className="nav-tab-roman">III</span>
              <Swords size={14} />
              {activeRoom && activeRoom.runtimeMode !== 'kumite'
                ? `Phòng (${activeRoom.roomCode})`
                : `Sảnh Đấu (${rooms.length})`}
            </button>
            <button
              type="button"
              id="tab-leaderboard"
              className={`nav-tab ${activeTab === 'leaderboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('leaderboard')}
            >
              <span className="nav-tab-roman">IV</span>
              <Trophy size={14} />
              Xếp Hạng
            </button>
            <button
              type="button"
              id="tab-desktop"
              className={`nav-tab ${activeTab === 'desktop' ? 'active' : ''}`}
              onClick={() => setActiveTab('desktop')}
            >
              <span className="nav-tab-roman">V</span>
              <Monitor size={14} />
              Desktop 60Hz
            </button>
            <button
              type="button"
              id="tab-recomp"
              className={`nav-tab ${activeTab === 'recomp' ? 'active' : ''}`}
              onClick={() => setActiveTab('recomp')}
            >
              <span className="nav-tab-roman">VI</span>
              <Cpu size={14} />
              Recomp • OpenKumite • Studio
            </button>
          </nav>

          <div className="status-cluster">
            <a
              id="btn-header-download-zip"
              className="btn btn-sm btn-primary"
              href="/api/portable/download"
              download="BloodyRoar5in1-Portable-v1.0.0.zip"
              title="Tải bản đóng gói Portable (.ZIP) về máy"
              style={{ textDecoration: 'none' }}
            >
              <Download size={13} />
              Portable (.ZIP)
            </a>
            <span className="status-chip">
              <span className={`dot ${wsConnected ? 'online' : 'offline'}`} />
              {wsConnected ? `ONLINE (${onlinePlayers.length})` : 'KẾT NỐI LẠI...'}
              <Wifi size={12} style={{ marginLeft: 4 }} />
              {pingMs ?? '--'}ms
            </span>
            <button
              type="button"
              className="profile-pill"
              onClick={() => setActiveTab('leaderboard')}
              title="Chỉnh sửa hồ sơ đấu sĩ"
            >
              <span>{profile.callsign}</span>
              <span style={{ color: 'var(--accent-amber)' }}>
                {fighterObj ? fighterObj.beast.toUpperCase() : ''} • {profile.elo}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {serverError && (
          <div className="alert-banner error" role="alert">
            <span>{serverError}</span>
            <button type="button" className="btn btn-sm" onClick={() => setServerError(null)}>
              Đóng
            </button>
          </div>
        )}

        {activeTab === 'kumite' && (
          <ZoanthropeKumiteView
            profile={profile}
            sessionId={sessionId}
            pingMs={pingMs}
            onlinePlayers={onlinePlayers}
            activeRoom={activeRoom}
            challengerBanner={challengerBanner}
            onDismissChallengerBanner={() => setChallengerBanner(null)}
            incomingKumiteSync={incomingKumiteSync}
            onSendKumiteSync={handleSendKumiteSync}
            onSetChallengerStatus={handleSetChallengerStatus}
            onChallengePlayer={(targetSessionId, fighterId) =>
              sendWs({ type: 'challenge-player', targetSessionId, fighterId, gameId: selectedGameId })
            }
            onReportMatch={handleReportMatch}
            onLeaveOnlineMatch={() => {
              if (activeRoom) {
                sendWs({ type: 'leave-room', roomId: activeRoom.id });
                setActiveRoom(null);
              }
            }}
          />
        )}

        {activeTab === 'catalog' && (
          <GameCatalogView
            selectedGameId={selectedGameId}
            onSelectGame={setSelectedGameId}
            verifiedDiscs={verifiedDiscs}
            localDiscFiles={localDiscFiles}
            onDiscVerified={handleDiscVerified}
            selectedMods={selectedMods}
            onToggleMod={handleToggleMod}
            onGoToLobbyWithGame={(gameId) => {
              setSelectedGameId(gameId);
              setActiveTab('lobby');
            }}
            onOpenDesktopTab={() => setActiveTab('desktop')}
          />
        )}

        {activeTab === 'lobby' &&
          (activeRoom && activeRoom.runtimeMode !== 'kumite' ? (
            <RoomArenaView
              room={activeRoom}
              sessionId={sessionId}
              pingMs={pingMs}
              verifiedDiscs={verifiedDiscs}
              localDiscFiles={localDiscFiles}
              desktopHealth={desktopHealth}
              onDiscVerified={handleDiscVerified}
              onSyncGuestDisc={(disc) =>
                sendWs({ type: 'sync-guest-disc', roomId: activeRoom.id, guestDisc: disc })
              }
              onToggleReady={() => sendWs({ type: 'toggle-ready', roomId: activeRoom.id })}
              onStartMatch={() => sendWs({ type: 'start-match', roomId: activeRoom.id })}
              onLeaveRoom={() => {
                sendWs({ type: 'leave-room', roomId: activeRoom.id });
                setActiveRoom(null);
              }}
              onSendChat={(text) =>
                sendWs({ type: 'chat-message', roomId: activeRoom.id, text })
              }
              onSendRelayInput={(buttons) =>
                sendWs({
                  type: 'relay-input',
                  roomId: activeRoom.id,
                  matchToken: activeRoom.matchToken,
                  buttons,
                })
              }
              onSendRtcSignal={(signalType, data) =>
                sendWs({
                  type: 'rtc-signal',
                  roomId: activeRoom.id,
                  signalType,
                  data,
                })
              }
              incomingRtcSignal={incomingRtcSignal}
              remoteRelayButtons={remoteRelayButtons}
              incomingKumiteSync={incomingKumiteSync}
              onSendKumiteSync={(kind, payload) =>
                handleSendKumiteSync(activeRoom.id, kind, payload)
              }
              onAddRoomBot={(botType, fighterId, difficulty) =>
                sendWs({
                  type: 'add-room-bot',
                  roomId: activeRoom.id,
                  botType,
                  fighterId,
                  difficulty,
                  autoStart: true,
                })
              }
              onRemoveRoomBot={() =>
                sendWs({ type: 'remove-room-bot', roomId: activeRoom.id })
              }
              onReportMatch={(hostScore, guestScore, transport) =>
                handleReportMatch(activeRoom.id, hostScore, guestScore, transport)
              }
            />
          ) : (
            <OnlineLobbyView
              sessionId={sessionId}
              rooms={rooms}
              onlinePlayers={onlinePlayers}
              verifiedDiscs={verifiedDiscs}
              selectedGameId={selectedGameId}
              selectedMods={selectedMods}
              onCreateRoom={(payload) => sendWs({ type: 'create-room', ...payload })}
              onJoinRoom={(roomId, roomCode) =>
                sendWs({ type: 'join-room', roomId, roomCode })
              }
              onChallengePlayer={(targetSessionId) =>
                sendWs({
                  type: 'challenge-player',
                  targetSessionId,
                  fighterId: profile.favoriteFighter,
                  gameId: selectedGameId,
                })
              }
            />
          ))}

        {activeTab === 'leaderboard' && (
          <LeaderboardView
            profile={profile}
            leaderboard={leaderboard}
            recentMatches={recentMatches}
            onSaveProfile={handleSaveProfile}
          />
        )}

        {activeTab === 'desktop' && (
          <DesktopBridgeView
            desktopHealth={desktopHealth}
            probing={probingDesktop}
            onRefreshBridge={probeDesktopBridge}
          />
        )}

        {activeTab === 'recomp' && <RecompGymStudioView />}
      </main>

      <footer className="arcade-footer">
        <div className="arcade-footer-inner">
          <span className="mono">
            BLOODY ROAR 5-IN-1 HYBRID LAUNCHER • BYOD ANTI-COPYRIGHT (KHÔNG ĐÓNG GÓI KÈM ROM/ISO BẢN QUYỀN)
          </span>
          <span className="mono" style={{ color: 'var(--accent-amber)' }}>
            RUNTIMES: BR2RECOMP v0.7.1 • OPENKUMITEBEAST v0.2.0 • EXTREMERECOMP v1.0.5 • BR2-GYM v0.1.3 • SCULTA v0.4.7
          </span>
        </div>
      </footer>
    </div>
  );
};
