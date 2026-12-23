import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Box,
  CheckCircle2,
  Cpu,
  Download,
  FolderSearch,
  Gamepad2,
  Layers,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  BR2_EXPERIENCE_PRESETS,
  GYM_NAMED_ACTIONS,
  GYM_ROSTER_BR2,
  GYM_ZNT2P_KEYMAP,
  getGameById,
} from '../../shared/bloodyRoarCatalog.js';
import {
  DesktopHealth,
  GameCatalogEntry,
  GymObservationState,
  LauncherStatusResponse,
} from '../types';
import { DesktopBridgeView } from './DesktopBridgeView';
import {
  InstallableRuntimeTarget,
  OpenKumiteExtremePanel,
} from './OpenKumiteExtremePanel';
import { ScultaStudioPanel } from './ScultaStudioPanel';

export type SystemStudioSubTab = 'recomp' | 'openkumite' | 'sculta' | 'gym' | 'desktop';

interface RecompGymStudioViewProps {
  onStatusMessage?: (msg: string) => void;
  activeSubTab?: SystemStudioSubTab;
  onChangeSubTab?: (tab: SystemStudioSubTab) => void;
  desktopHealth?: DesktopHealth | null;
  probingDesktop?: boolean;
  onRefreshBridge?: () => void;
}

interface PlayDryRunPlan {
  commandPreview: string;
  executable: string;
  args: string[];
  launcherMode: string;
  videoBackend: string;
  installed: boolean;
  generatedConfigs: Array<{ file: string; content: string }>;
  env: Record<string, string>;
}

const DEFAULT_OBS: GymObservationState = {
  running: false,
  mode: 'mock',
  serverUrl: null,
  frame: 0,
  player_health: 100,
  opponent_health: 100,
  beast_meter: 20,
  opponent_beast_meter: 15,
  round_time: 99,
  terminal: false,
  native_playable: false,
  rendered_frame_checksum: '0x00000000',
  render_progressing: false,
  effects_progressing: false,
  audio_progressing: false,
  emulated_fps: 60,
  screenshot_b64: null,
  lastAction: 'idle',
  selectedRoster: 'yugo',
};

const QUICK_INSTALL_CMD =
  'irm "https://raw.githubusercontent.com/MinhNhan2010/Bloody_Roar_Laucher/feat/hybrid-online-launcher/Quick-Install-Windows.ps1?v=6" | iex';

export const RecompGymStudioView: React.FC<RecompGymStudioViewProps> = ({
  onStatusMessage,
  activeSubTab,
  onChangeSubTab,
  desktopHealth = null,
  probingDesktop = false,
  onRefreshBridge = () => {},
}) => {
  const br2Game = getGameById('br2') as GameCatalogEntry;

  const [status, setStatus] = useState<LauncherStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [installingTarget, setInstallingTarget] = useState<string | null>(null);
  const [scanningDiscs, setScanningDiscs] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  // BR2 Recomp v0.7.1 state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('enhanced-hd');
  const [videoBackend, setVideoBackend] = useState<'opengl' | 'vulkan'>('opengl');
  const [selectedMods, setSelectedMods] = useState<string[]>(
    () => br2Game.mods.filter((m) => m.defaultOn).map((m) => m.id)
  );
  const [dryRunPlan, setDryRunPlan] = useState<PlayDryRunPlan | null>(null);
  const [resolvedDiscPreview, setResolvedDiscPreview] = useState<string>('');
  const [debugPort, setDebugPort] = useState<number>(4370);

  // BR2 Gym v0.1.3 state
  const [gymObs, setGymObs] = useState<GymObservationState>(DEFAULT_OBS);
  const [gymBusy, setGymBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [localSubTab, setLocalSubTab] = useState<SystemStudioSubTab>('recomp');

  const studioSubTab = activeSubTab || localSubTab;
  const setStudioSubTab = (next: SystemStudioSubTab) => {
    setLocalSubTab(next);
    onChangeSubTab?.(next);
  };

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const resp = await fetch('/api/launcher/status');
      if (resp.ok) {
        const data = (await resp.json()) as LauncherStatusResponse;
        setStatus(data);
      }
    } catch {
      // keep existing status
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const fetchGymObservation = useCallback(async () => {
    try {
      const resp = await fetch('/api/gym/observe');
      if (resp.ok) {
        const data = await resp.json();
        if (data?.state) setGymObs(data.state);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    void fetchGymObservation();
  }, [fetchStatus, fetchGymObservation]);

  useEffect(() => {
    if (!gymObs.running) return;
    const timer = window.setInterval(() => {
      void fetchGymObservation();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gymObs.running, fetchGymObservation]);

  const applyPreset = (presetId: string) => {
    const preset = BR2_EXPERIENCE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setVideoBackend(preset.videoBackend);
    setSelectedMods([...preset.mods]);
    setBanner({
      kind: 'ok',
      text: `Đã chọn cấu hình "${preset.name}" (${preset.videoBackend.toUpperCase()}).`,
    });
  };

  const toggleMod = (modId: string) => {
    setSelectedPresetId('custom');
    setSelectedMods((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const handleScanLocalGames = async () => {
    setScanningDiscs(true);
    try {
      const resp = await fetch('/api/launcher/scan-discs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const raw = await resp.text();
      let data: { discs?: unknown[] } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      await fetchStatus();
      setBanner({
        kind: data?.discs?.length ? 'ok' : 'warn',
        text: `Đã quét thư mục games/: tìm thấy ${data?.discs?.length || 0} đĩa hợp lệ.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi quét thư mục games/.',
      });
    } finally {
      setScanningDiscs(false);
    }
  };

  const handleInstallRuntime = async (target: InstallableRuntimeTarget) => {
    const labelMap: Record<InstallableRuntimeTarget, string> = {
      br2Recomp: 'BloodyRoar2Recomp v0.7.1',
      br2Gym: 'BloodyRoar2-gym v0.1.3',
      okBeast: 'OpenKumiteBeast v0.2.0 (Desktop)',
      okBeastWeb: 'OpenKumiteBeast v0.2.0 (Web WASM)',
      brExtremeRecomp: 'BloodyRoarExtremeRecomp v1.0.5',
    };
    setInstallingTarget(target);
    setBanner({
      kind: 'warn',
      text: `Đang tải & xác thực SHA-256 ${labelMap[target]} từ GitHub...`,
    });
    try {
      const resp = await fetch('/api/launcher/install-runtime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      });
      const raw = await resp.text();
      let data: {
        ok?: boolean;
        error?: string;
        fileName?: string;
        extractedFiles?: number;
        installDir?: string;
        archiveSavedOnly?: boolean;
        status?: LauncherStatusResponse;
      } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      if (!resp.ok || !data?.ok) {
        setBanner({
          kind: 'error',
          text:
            data?.error ||
            `Không gọi được API cài runtime cục bộ (HTTP ${resp.status}). Hãy chạy Launcher trên máy của bạn.`,
        });
        return;
      }
      if (data.status) setStatus(data.status);
      else await fetchStatus();
      const msg = data.archiveSavedOnly
        ? `Đã tải & xác thực SHA-256 ${data.fileName} vào ${data.installDir}.`
        : `Đã cài ${data.fileName} (${data.extractedFiles} tệp vào ${data.installDir}).`;
      setBanner({ kind: 'ok', text: msg });
      onStatusMessage?.(msg);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể tải runtime.',
      });
    } finally {
      setInstallingTarget(null);
    }
  };

  const handleLaunchPlay = async (
    launcherMode: 'direct' | 'recomp-ui' | 'verify-disc' | 'recomp-debug',
    dryRun: boolean,
    discSerialOverride?: string
  ) => {
    try {
      const resp = await fetch('/api/launcher/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: 'br2',
          launcherMode,
          videoBackend,
          debugPort,
          mods: selectedMods,
          discSerial: discSerialOverride || '',
          dryRun,
        }),
      });
      const raw = await resp.text();
      let data: {
        ok?: boolean;
        pid?: number;
        error?: string;
        resolvedDiscPath?: string;
        plan?: PlayDryRunPlan & { gameTitle?: string };
      } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      if (data?.plan) {
        setDryRunPlan(data.plan);
        setResolvedDiscPreview(data.resolvedDiscPath || '');
      }
      if (!resp.ok || !data?.ok) {
        setBanner({
          kind: 'warn',
          text: data?.error || `Chưa gọi được runtime cục bộ (HTTP ${resp.status}).`,
        });
        return;
      }
      setBanner({
        kind: 'ok',
        text: dryRun
          ? `Đã tạo lệnh khởi chạy (${launcherMode}, ${videoBackend.toUpperCase()}).`
          : `Đã khởi chạy ${data.plan?.gameTitle || 'Bloody Roar II'} (PID ${data.pid}).`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi gọi API khởi chạy.',
      });
    }
  };

  const handleToggleGymServer = async () => {
    setGymBusy(true);
    try {
      const url = gymObs.running ? '/api/gym/stop' : '/api/gym/start';
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'auto', roster: gymObs.selectedRoster, debugPort }),
      });
      const raw = await resp.text();
      let data: { state?: GymObservationState } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      if (data?.state) setGymObs(data.state);
      await fetchStatus();
      setBanner({
        kind: 'ok',
        text: data?.state?.running
          ? `BloodyRoar2-gym đang chạy (${data.state.mode}).`
          : 'Đã dừng BloodyRoar2-gym.',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi bật/tắt BloodyRoar2-gym.',
      });
    } finally {
      setGymBusy(false);
    }
  };

  const handleGymControl = async (
    command: 'reset' | 'step' | 'action' | 'step_sequence' | 'select_roster',
    payload: Record<string, unknown> = {}
  ) => {
    setGymBusy(true);
    try {
      const resp = await fetch('/api/gym/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, ...payload }),
      });
      const raw = await resp.text();
      let data: { state?: GymObservationState } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      if (data?.state) setGymObs(data.state);
    } catch {
      // ignore transient error
    } finally {
      setGymBusy(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setBanner({ kind: 'warn', text: 'Trình duyệt chặn clipboard tự động, hãy bôi đen để copy.' });
    }
  };

  const screenshotSrc = gymObs.screenshot_b64
    ? gymObs.screenshot_b64.startsWith('data:')
      ? gymObs.screenshot_b64
      : gymObs.screenshot_b64.startsWith('iVBOR')
      ? `data:image/png;base64,${gymObs.screenshot_b64}`
      : `data:image/svg+xml;base64,${gymObs.screenshot_b64}`
    : null;

  const br2Status = status?.runtimes?.games?.br2;
  const gymStatus = status?.runtimes?.gym;
  const zipSizeMb = status?.portableZipBytes
    ? (status.portableZipBytes / (1024 * 1024)).toFixed(1)
    : null;

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'bloodyroar2-gym': {
          command: gymStatus?.executable || 'bloodyroar2-gym',
          args: [
            'recomp-mcp',
            br2Status?.nativeExecutable || 'BloodyRoar2.exe',
            resolvedDiscPreview || 'games/Bloody Roar II (Europe).bin',
            String(debugPort),
          ],
        },
      },
    },
    null,
    2
  );

  return (
    <div className="stack-md">
      {/* Top System Shelf + Sub-tabs */}
      <div className="panel stack-md" style={{ paddingBottom: 12 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="panel-title">Hệ Thống Runtime &amp; Công Cụ</h1>
            <div className="panel-sub">
              Cài đặt 1-Click xác thực SHA-256 cho bộ engine mã nguồn mở hợp pháp (BYOD) • Đã quét{' '}
              <strong>{status?.localDiscs?.length || 0}</strong> đĩa trong{' '}
              <code>{status?.directories.games || './games'}</code>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              id="btn-scan-local-games"
              className="btn btn-sm"
              disabled={scanningDiscs}
              onClick={() => void handleScanLocalGames()}
            >
              <FolderSearch size={12} />
              {scanningDiscs ? 'Đang quét...' : 'Quét games/'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void fetchStatus()}
              disabled={loadingStatus}
            >
              <RefreshCw size={12} />
            </button>
            <a
              id="btn-download-portable-zip"
              className="btn btn-sm btn-primary"
              href="/api/portable/download"
              download="BloodyRoar5in1-Portable-v1.0.0.zip"
            >
              <Download size={12} />
              Portable (.ZIP){zipSizeMb ? ` • ${zipSizeMb}MB` : ''}
            </a>
          </div>
        </div>

        {/* 4 Compact Runtime Plates */}
        <div className="runtime-shelf">
          <div className={`runtime-plate ${br2Status?.nativeExecutable ? 'installed' : ''}`}>
            <div>
              <div className="runtime-plate-title">BR2Recomp v0.7.1</div>
              <div className="runtime-plate-sub">PS1 Native PC • 16:9 &amp; PGXP</div>
            </div>
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <span className={`tag ${br2Status?.nativeExecutable ? 'ok' : ''}`}>
                {br2Status?.nativeExecutable ? 'Đã cài' : 'Chưa cài'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('br2Recomp')}
              >
                <ShieldCheck size={11} /> Cài 1-Click
              </button>
            </div>
          </div>

          <div
            className={`runtime-plate ${
              status?.runtimes?.okBeast?.installed || status?.runtimes?.okBeast?.webInstalled
                ? 'installed'
                : ''
            }`}
          >
            <div>
              <div className="runtime-plate-title">OpenKumiteBeast v0.2.0</div>
              <div className="runtime-plate-sub">BR2 &amp; BR3 PS2 • F1 3D Viewer</div>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('okBeast')}
              >
                Desktop
              </button>
              <button
                type="button"
                className="btn btn-sm btn-amber"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('okBeastWeb')}
              >
                WASM
              </button>
            </div>
          </div>

          <div
            className={`runtime-plate ${
              status?.runtimes?.brExtreme?.installed || status?.runtimes?.brExtreme?.archiveSaved
                ? 'installed'
                : ''
            }`}
          >
            <div>
              <div className="runtime-plate-title">ExtremeRecomp v1.0.5</div>
              <div className="runtime-plate-sub">Xbox Native PC • USA/EUR/JPN</div>
            </div>
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <span
                className={`tag ${
                  status?.runtimes?.brExtreme?.installed
                    ? 'ok'
                    : status?.runtimes?.brExtreme?.archiveSaved
                    ? 'warn'
                    : ''
                }`}
              >
                {status?.runtimes?.brExtreme?.installed
                  ? 'Đã cài'
                  : status?.runtimes?.brExtreme?.archiveSaved
                  ? 'Có RAR'
                  : 'Chưa cài'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('brExtremeRecomp')}
              >
                <ShieldCheck size={11} /> Tải
              </button>
            </div>
          </div>

          <div className={`runtime-plate ${gymStatus?.detected ? 'installed' : ''}`}>
            <div>
              <div className="runtime-plate-title">BloodyRoar2-gym v0.1.3</div>
              <div className="runtime-plate-sub">ZN-1 Arcade &amp; RL API :8765</div>
            </div>
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <span className={`tag ${gymStatus?.detected ? 'ok' : ''}`}>
                {gymStatus?.detected ? 'Đã cài' : 'Chưa cài'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('br2Gym')}
              >
                Cài Gym
              </button>
            </div>
          </div>
        </div>

        {banner && (
          <div className={`alert-banner ${banner.kind}`} style={{ marginBottom: 0 }}>
            <span>{banner.text}</span>
          </div>
        )}

        {/* Clean 5-Section Sub-tabs */}
        <div className="subtab-bar" style={{ marginBottom: -12 }}>
          <button
            type="button"
            id="tab-recomp-gym"
            className={`subtab-btn ${studioSubTab === 'recomp' ? 'active' : ''}`}
            onClick={() => setStudioSubTab('recomp')}
          >
            <Layers size={13} /> BR2 Recomp
          </button>
          <button
            type="button"
            id="tab-openkumite-extreme"
            className={`subtab-btn ${studioSubTab === 'openkumite' ? 'active' : ''}`}
            onClick={() => setStudioSubTab('openkumite')}
          >
            <Cpu size={13} /> OpenKumite &amp; Extreme
          </button>
          <button
            type="button"
            id="tab-sculta-studio"
            className={`subtab-btn ${studioSubTab === 'sculta' ? 'active' : ''}`}
            onClick={() => setStudioSubTab('sculta')}
          >
            <Box size={13} /> Sculta 3D CAD
          </button>
          <button
            type="button"
            id="tab-rl-gym"
            className={`subtab-btn ${studioSubTab === 'gym' ? 'active' : ''}`}
            onClick={() => setStudioSubTab('gym')}
          >
            <Activity size={13} /> ZN-1 RL Gym
          </button>
          <button
            type="button"
            id="tab-desktop-bridge"
            className={`subtab-btn ${studioSubTab === 'desktop' ? 'active' : ''}`}
            onClick={() => setStudioSubTab('desktop')}
          >
            <Monitor size={13} /> Desktop 60Hz
          </button>
        </div>
      </div>

      {/* Sub-tab Content */}
      {studioSubTab === 'sculta' ? (
        <ScultaStudioPanel onStatusMessage={onStatusMessage} />
      ) : studioSubTab === 'openkumite' ? (
        <OpenKumiteExtremePanel
          status={status}
          installingTarget={installingTarget}
          onInstallRuntime={handleInstallRuntime}
          onStatusMessage={onStatusMessage}
        />
      ) : studioSubTab === 'desktop' ? (
        <DesktopBridgeView
          desktopHealth={desktopHealth}
          probing={probingDesktop}
          onRefreshBridge={onRefreshBridge}
        />
      ) : studioSubTab === 'gym' ? (
        /* Focused ZN-1 RL Gym Sub-tab */
        <div className="grid-2">
          <div className="panel stack-sm">
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <div>
                <h2 className="panel-title">
                  <Activity size={15} style={{ color: 'var(--accent-amber)' }} />
                  BloodyRoar2-gym v0.1.3 (Sony ZN-1)
                </h2>
                <div className="panel-sub">HTTP RL API :8765 &amp; MCP Debug :4370</div>
              </div>
              <span className={`tag ${gymObs.running ? 'ok' : ''}`}>
                {gymObs.running ? `LIVE (${gymObs.mode})` : 'Idle'}
              </span>
            </div>

            <div className="btn-row">
              <button
                type="button"
                id="btn-toggle-gym-server"
                className={`btn ${gymObs.running ? '' : 'btn-primary'}`}
                disabled={gymBusy}
                onClick={() => void handleToggleGymServer()}
              >
                <Activity size={13} />
                {gymObs.running ? 'Dừng Gym Server' : 'Bật Gym Server (:8765)'}
              </button>
              <button
                type="button"
                id="btn-install-br2-gym"
                className="btn"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('br2Gym')}
              >
                <ShieldCheck size={13} />
                Cài BR2-gym
              </button>
              <button
                type="button"
                id="btn-play-zn1-native"
                className="btn btn-sm"
                onClick={() => void handleLaunchPlay('direct', true, 'ZN1-BLDYROR2')}
              >
                <Play size={12} />
                Lệnh ZN-1
              </button>
            </div>

            <div className="viewport-dark">
              {screenshotSrc ? (
                <img
                  src={screenshotSrc}
                  alt="BloodyRoar2-gym Frame"
                  style={{ width: '100%', maxHeight: 230, objectFit: 'contain', display: 'block' }}
                />
              ) : (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 12.5 }}>
                  Nhấn <strong>Bật Gym Server</strong> để quan sát khung hình trực tiếp.
                </div>
              )}
            </div>

            <div className="spec-grid">
              <div className="spec-box">
                <div className="spec-label">Máu P1 / P2</div>
                <div className="spec-value mono">
                  {gymObs.player_health} HP / {gymObs.opponent_health} HP
                </div>
              </div>
              <div className="spec-box">
                <div className="spec-label">Thanh Hóa Thú</div>
                <div className="spec-value mono">
                  {gymObs.beast_meter}% / {gymObs.opponent_beast_meter}%
                </div>
              </div>
              <div className="spec-box">
                <div className="spec-label">Khung Hình &amp; Giây</div>
                <div className="spec-value mono">
                  #{gymObs.frame} • {gymObs.round_time}s
                </div>
              </div>
              <div className="spec-box">
                <div className="spec-label">Tốc Độ Mô Phỏng</div>
                <div className="spec-value mono">{gymObs.emulated_fps} FPS</div>
              </div>
            </div>
          </div>

          <div className="panel stack-sm">
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <h3 className="panel-title">Điều Khiển Đấu Sĩ &amp; Lệnh RL Macro</h3>
              <div className="btn-row">
                <button
                  type="button"
                  id="btn-gym-combo"
                  className="btn btn-sm btn-amber"
                  disabled={gymBusy}
                  onClick={() =>
                    void handleGymControl('step_sequence', {
                      sequence: ['dash_forward', 'punch_kick', 'transform', 'beast_kick'],
                    })
                  }
                >
                  Combo 4-Hit
                </button>
                <button
                  type="button"
                  id="btn-gym-reset"
                  className="btn btn-sm"
                  disabled={gymBusy}
                  onClick={() => void handleGymControl('reset')}
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>
            </div>

            <div>
              <div className="spec-label">11 Võ Sĩ ZN-1</div>
              <div className="btn-row">
                {GYM_ROSTER_BR2.map((fighter) => (
                  <button
                    key={fighter}
                    type="button"
                    id={`gym-roster-${fighter}`}
                    className={`btn btn-sm ${gymObs.selectedRoster === fighter ? 'btn-primary' : ''}`}
                    onClick={() => void handleGymControl('select_roster', { roster: fighter })}
                  >
                    {fighter.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="spec-label">18 Lệnh Hành Động</div>
              <div className="btn-row">
                {GYM_NAMED_ACTIONS.map((action) => (
                  <button
                    key={action}
                    type="button"
                    id={`gym-action-${action}`}
                    className={`btn btn-sm ${gymObs.lastAction === action ? 'btn-primary' : ''}`}
                    disabled={gymBusy}
                    onClick={() => void handleGymControl('step', { action })}
                  >
                    {action}
                  </button>
                ))}
              </div>
            </div>

            <details className="classic-details">
              <summary>Bảng Phím ZN-1 &amp; Cấu Hình recomp-mcp</summary>
              <div className="classic-details-body stack-sm">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Phím</th>
                        <th>Kênh</th>
                        <th>Chức Năng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {GYM_ZNT2P_KEYMAP.map((item) => (
                        <tr key={item.key}>
                          <td><code>{item.key}</code></td>
                          <td>{item.player}</td>
                          <td>{item.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="spec-label" style={{ marginBottom: 0 }}>
                    recomp-mcp (Port {debugPort})
                  </span>
                  <div className="btn-row">
                    <input
                      type="number"
                      className="select-compact mono"
                      style={{ width: 72 }}
                      value={debugPort}
                      min={1024}
                      max={65535}
                      onChange={(e) => setDebugPort(Number(e.target.value) || 4370)}
                      aria-label="MCP Debug Port"
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void copyText('mcp', mcpSnippet)}
                    >
                      {copiedKey === 'mcp' ? 'Đã copy' : 'Copy JSON'}
                    </button>
                  </div>
                </div>
                <pre className="code-block" style={{ margin: 0 }}>
                  {mcpSnippet}
                </pre>
              </div>
            </details>
          </div>
        </div>
      ) : (
        /* Focused BR2 Recomp v0.7.1 Sub-tab */
        <div className="grid-2">
          <div className="panel stack-md">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="panel-title">
                  <Layers size={15} style={{ color: 'var(--accent-crimson)' }} />
                  BloodyRoar2Recomp v0.7.1
                </h2>
                <div className="panel-sub">Biên dịch tĩnh PS1 chạy Native PC • Cấu hình đồ họa &amp; Mod</div>
              </div>
              <div className="segmented">
                <button
                  type="button"
                  id="btn-backend-opengl"
                  className={`seg-btn ${videoBackend === 'opengl' ? 'active' : ''}`}
                  onClick={() => setVideoBackend('opengl')}
                >
                  OpenGL
                </button>
                <button
                  type="button"
                  id="btn-backend-vulkan"
                  className={`seg-btn ${videoBackend === 'vulkan' ? 'active' : ''}`}
                  onClick={() => setVideoBackend('vulkan')}
                >
                  Vulkan
                </button>
              </div>
            </div>

            <div>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                Cấu Hình Nhanh (4 Preset)
              </div>
              <div className="grid-equal" style={{ gap: 8 }}>
                {BR2_EXPERIENCE_PRESETS.map((preset) => {
                  const active = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      id={`preset-${preset.id}`}
                      className={`game-card-tab ${active ? 'selected' : ''}`}
                      onClick={() => applyPreset(preset.id)}
                    >
                      <div className="game-order">{preset.badge}</div>
                      <div className="game-card-name" style={{ fontSize: 13 }}>
                        {preset.name}
                      </div>
                      <div className="game-card-meta">{preset.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="btn-row">
              <button
                type="button"
                id="btn-play-recomp-direct"
                className="btn btn-primary"
                onClick={() => void handleLaunchPlay('direct', false)}
              >
                <Play size={13} />
                Chơi Ngay (--no-launcher)
              </button>
              <button
                type="button"
                id="btn-open-recomp-ui"
                className="btn"
                onClick={() => void handleLaunchPlay('recomp-ui', false)}
              >
                <Gamepad2 size={13} />
                Mở Recomp UI
              </button>
              <button
                type="button"
                id="btn-install-br2-recomp"
                className="btn btn-amber"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('br2Recomp')}
              >
                <ShieldCheck size={13} />
                {installingTarget === 'br2Recomp' ? 'Đang cài...' : 'Cài BR2Recomp'}
              </button>
              <button
                type="button"
                id="btn-preview-recomp-cmd"
                className="btn btn-sm"
                onClick={() => void handleLaunchPlay('direct', true)}
              >
                <Terminal size={12} />
                Xem Lệnh CLI
              </button>
            </div>

            {dryRunPlan && (
              <div id="recomp-cli-preview" className="code-block">
                <div style={{ color: 'var(--accent-amber)', fontWeight: 700, marginBottom: 4 }}>
                  {dryRunPlan.launcherMode} • {dryRunPlan.videoBackend.toUpperCase()}
                </div>
                <div>{dryRunPlan.commandPreview}</div>
              </div>
            )}
          </div>

          <div className="panel stack-md">
            <div>
              <div className="spec-label" style={{ marginBottom: 6 }}>
                7 Bản Mod Chọn Lọc (v0.7.1)
              </div>
              <div>
                {br2Game.mods.map((mod) => {
                  const checked = selectedMods.includes(mod.id);
                  return (
                    <label key={mod.id} className="mod-item">
                      <span className="mod-left">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMod(mod.id)}
                        />
                        <span>{mod.label}</span>
                      </span>
                      <span className={`tag ${mod.netplayRestricted ? 'warn' : 'ok'}`}>
                        {mod.netplayRestricted ? 'Offline' : 'Netplay'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <details className="classic-details">
              <summary>Mã Đĩa Redump Hợp Lệ &amp; Lệnh Cài Windows PowerShell</summary>
              <div className="classic-details-body stack-sm">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Serial</th>
                        <th>Vùng</th>
                        <th>Trạng Thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {br2Game.discs.map((d) => {
                        const found = status?.localDiscs?.some(
                          (ld) => ld.serial.toUpperCase() === d.serial.toUpperCase()
                        );
                        return (
                          <tr key={d.serial}>
                            <td className="mono">{d.serial}</td>
                            <td>{d.region}</td>
                            <td>
                              <span className={`tag ${found ? 'ok' : ''}`}>
                                {found && <CheckCircle2 size={10} />}
                                {found ? 'Đã có đĩa' : 'Hỗ trợ'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="spec-label" style={{ marginBottom: 0 }}>
                    Cài Nhanh Windows PowerShell
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText('ps1', QUICK_INSTALL_CMD)}
                  >
                    {copiedKey === 'ps1' ? 'Đã copy' : 'Copy'}
                  </button>
                </div>
                <div className="code-block">{QUICK_INSTALL_CMD}</div>
              </div>
            </details>
          </div>
        </div>
      )}
    </div>
  );
};
