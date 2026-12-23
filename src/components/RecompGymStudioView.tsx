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
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  BR2_EXPERIENCE_PRESETS,
  GYM_NAMED_ACTIONS,
  GYM_ROSTER_BR2,
  GYM_ZNT2P_KEYMAP,
  OFFICIAL_RUNTIME_RELEASES,
  getGameById,
} from '../../shared/bloodyRoarCatalog.js';
import { GameCatalogEntry, GymObservationState, LauncherStatusResponse } from '../types';
import {
  InstallableRuntimeTarget,
  OpenKumiteExtremePanel,
} from './OpenKumiteExtremePanel';
import { ScultaStudioPanel } from './ScultaStudioPanel';

interface RecompGymStudioViewProps {
  onStatusMessage?: (msg: string) => void;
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

export const RecompGymStudioView: React.FC<RecompGymStudioViewProps> = ({ onStatusMessage }) => {
  const br2Game = getGameById('br2') as GameCatalogEntry;

  const [status, setStatus] = useState<LauncherStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [installingTarget, setInstallingTarget] = useState<string | null>(null);
  const [scanningDiscs, setScanningDiscs] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  // BR2 Recomp v0.7.1 Studio state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('enhanced-hd');
  const [videoBackend, setVideoBackend] = useState<'opengl' | 'vulkan'>('opengl');
  const [selectedMods, setSelectedMods] = useState<string[]>(
    () => br2Game.mods.filter((m) => m.defaultOn).map((m) => m.id)
  );
  const [dryRunPlan, setDryRunPlan] = useState<PlayDryRunPlan | null>(null);
  const [resolvedDiscPreview, setResolvedDiscPreview] = useState<string>('');
  const [debugPort, setDebugPort] = useState<number>(4370);

  // BR2 Gym v0.1.3 RL & Telemetry state
  const [gymObs, setGymObs] = useState<GymObservationState>(DEFAULT_OBS);
  const [gymBusy, setGymBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [studioSubTab, setStudioSubTab] = useState<'recomp' | 'openkumite' | 'sculta'>('recomp');

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const resp = await fetch('/api/launcher/status');
      if (resp.ok) {
        const data = (await resp.json()) as LauncherStatusResponse;
        setStatus(data);
      }
    } catch {
      // keep existing status on transient error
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
      text: `Đã áp dụng preset "${preset.name}" (${preset.mods.length} mod, ${preset.videoBackend.toUpperCase()}).`,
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
      const data = await resp.json();
      await fetchStatus();
      setBanner({
        kind: data.discs?.length ? 'ok' : 'warn',
        text: `Đã quét thư mục games/: tìm thấy ${data.discs?.length || 0} đĩa / gói ROM hợp lệ.`,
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
      okBeastWeb: 'OpenKumiteBeast v0.2.0 (WebAssembly)',
      brExtremeRecomp: 'BloodyRoarExtremeRecomp v1.0.5',
    };
    setInstallingTarget(target);
    setBanner({
      kind: 'warn',
      text: `Đang tải & kiểm tra SHA-256 gói chính thức ${labelMap[target]} từ GitHub...`,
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
        ? `Đã tải & xác thực SHA-256 thành công ${data.fileName} vào ${data.installDir} (hãy giải nén file .rar bằng 7-Zip/WinRAR trên máy nếu chưa có trình giải nén RAR dòng lệnh).`
        : `Đã cài xong ${data.fileName} (SHA-256 khớp, giải nén ${data.extractedFiles} mục vào ${data.installDir}).`;
      setBanner({ kind: 'ok', text: msg });
      onStatusMessage?.(msg);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể kết nối tải runtime.',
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
      const data = await resp.json();
      if (data.plan) {
        setDryRunPlan(data.plan);
        setResolvedDiscPreview(data.resolvedDiscPath || '');
      }
      if (!resp.ok || !data.ok) {
        setBanner({
          kind: 'warn',
          text: data.error || 'Chưa cài runtime Recomp v0.7.1 trên máy. Dùng Preview CLI hoặc bấm Cài 1-Click.',
        });
        return;
      }
      if (dryRun) {
        setBanner({
          kind: 'ok',
          text: `Đã tạo cấu hình & lệnh chạy (${launcherMode}, ${videoBackend.toUpperCase()}) không cần spawn.`,
        });
      } else {
        setBanner({
          kind: 'ok',
          text: `Đã khởi chạy ${data.plan.gameTitle} (PID ${data.pid}) ở chế độ ${launcherMode}.`,
        });
      }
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
      const data = await resp.json();
      if (data?.state) setGymObs(data.state);
      await fetchStatus();
      setBanner({
        kind: 'ok',
        text: data?.state?.running
          ? `BloodyRoar2-gym đang hoạt động (chế độ ${data.state.mode}).`
          : 'Đã dừng phiên BloodyRoar2-gym.',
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
      const data = await resp.json();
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
    ? (status.portableZipBytes / (1024 * 1024)).toFixed(2)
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Hero Banner: Portable ZIP Download + 4-Card Classic Open-Source Runtime Shelf */}
      <div className="panel">
        <div className="panel-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 className="panel-title">
              <Zap size={18} style={{ color: 'var(--accent-amber)' }} />
              Xưởng Mã Nguồn Mở, Static Recomp, OpenKumiteBeast &amp; Sculta 3D Studio
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
              Cài đặt 1-Click xác thực SHA-256 cho toàn bộ các dự án mã nguồn mở hợp pháp (BYOD), trích xuất model <code>.glTF</code> từ đĩa gốc hoặc điều khiển AI/RL Gym.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void fetchStatus()}
              disabled={loadingStatus}
            >
              <RefreshCw size={13} />
              {loadingStatus ? 'Đang tải...' : 'Làm Mới'}
            </button>
            <a
              id="btn-download-portable-zip"
              className="btn btn-primary"
              href="/api/portable/download"
              download="BloodyRoar5in1-Portable-v1.0.0.zip"
              style={{ textDecoration: 'none' }}
            >
              <Download size={15} />
              Tải Bản Portable (.ZIP) {zipSizeMb ? `• ${zipSizeMb} MB` : '• Zero-Dep'}
            </a>
          </div>
        </div>

        {/* 4-Card Classic Open-Source Runtime Shelf */}
        <div className="runtime-shelf" style={{ marginBottom: 14 }}>
          <div className={`runtime-plate ${br2Status?.nativeExecutable ? 'installed' : ''}`}>
            <div>
              <div className="runtime-plate-title">I • BloodyRoar2Recomp v0.7.1</div>
              <div className="runtime-plate-sub">
                PS1 MIPS Static Recomp (MIT, C) • Widescreen 16:9, PGXP &amp; 7 Mod
              </div>
            </div>
            <div className="btn-row">
              <span className={`tag ${br2Status?.nativeExecutable ? 'ok' : ''}`}>
                {br2Status?.nativeExecutable ? 'Đã cài' : 'Chưa cài'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('br2Recomp')}
              >
                <ShieldCheck size={12} /> Cài 1-Click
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
              <div className="runtime-plate-title">II • OpenKumiteBeast v0.2.0</div>
              <div className="runtime-plate-sub">
                Rust + wgpu Engine cho BR2 &amp; BR3 PS2 • F1 3D Viewer &amp; Bản Web WASM
              </div>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('okBeast')}
              >
                <ShieldCheck size={12} /> Desktop
              </button>
              <button
                type="button"
                className="btn btn-sm btn-amber"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('okBeastWeb')}
              >
                WASM Web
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
              <div className="runtime-plate-title">III • ExtremeRecomp v1.0.5</div>
              <div className="runtime-plate-sub">
                Xbox XBE Static Recomp (MIT, C++) • USA/EUR/JPN Native PC (F1 Scale)
              </div>
            </div>
            <div className="btn-row">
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
                    ? 'Đã tải RAR'
                    : 'Chưa cài'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('brExtremeRecomp')}
              >
                <ShieldCheck size={12} /> Tải 1-Click
              </button>
            </div>
          </div>

          <div className={`runtime-plate ${gymStatus?.detected ? 'installed' : ''}`}>
            <div>
              <div className="runtime-plate-title">IV • BloodyRoar2-gym v0.1.3</div>
              <div className="runtime-plate-sub">
                Sony ZN-1 Arcade Rust Runtime • HTTP :8765 RL API &amp; MCP :4370
              </div>
            </div>
            <div className="btn-row">
              <span className={`tag ${gymStatus?.detected ? 'ok' : ''}`}>
                {gymStatus?.detected ? 'Đã cài' : 'Chưa cài'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={installingTarget !== null}
                onClick={() => void handleInstallRuntime('br2Gym')}
              >
                <ShieldCheck size={12} /> Cài Gym
              </button>
            </div>
          </div>
        </div>

        <div className="grid-2" style={{ gap: '12px', marginTop: '4px' }}>
          <div className="spec-box">
            <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '6px' }}>
              Bên trong gói Portable <code>.ZIP</code> (Không chứa ROM/ISO bản quyền):
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
              <span className="tag ok">launcher-core.cjs (Zero npm install)</span>
              <span className="tag ok">Play-BloodyRoar.bat</span>
              <span className="tag">Install-BR2-Recomp-v0.7.1.bat</span>
              <span className="tag">Install-OpenKumiteBeast-v0.2.0.bat</span>
              <span className="tag">games/ • runtimes/ • models/</span>
            </div>
            <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
              Thư mục hiện tại: <code>{status?.directories.games || './games'}</code> • Đã quét{' '}
              <strong>{status?.localDiscs?.length || 0}</strong> đĩa/ROM cục bộ.
            </div>
          </div>

          <div className="spec-box">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '6px',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                Cài đặt &amp; cập nhật tự động bằng Windows PowerShell:
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copyText('ps1', QUICK_INSTALL_CMD)}
              >
                {copiedKey === 'ps1' ? 'Đã copy!' : 'Copy lệnh'}
              </button>
            </div>
            <pre
              style={{
                margin: 0,
                padding: '8px',
                borderRadius: '3px',
                background: 'rgba(0,0,0,0.48)',
                fontSize: '0.74rem',
                overflowX: 'auto',
                color: 'hsl(41, 88%, 70%)',
              }}
            >
              {QUICK_INSTALL_CMD}
            </pre>
          </div>
        </div>

        {banner && (
          <div className={`alert-banner ${banner.kind}`} style={{ marginTop: '12px' }}>
            <span>{banner.text}</span>
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 14, gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            id="tab-recomp-gym"
            className={`btn ${studioSubTab === 'recomp' ? 'btn-primary' : ''}`}
            onClick={() => setStudioSubTab('recomp')}
          >
            <Cpu size={14} /> I • BR2 Recomp v0.7.1 &amp; ZN-1 RL Gym
          </button>
          <button
            type="button"
            id="tab-openkumite-extreme"
            className={`btn ${studioSubTab === 'openkumite' ? 'btn-primary' : ''}`}
            onClick={() => setStudioSubTab('openkumite')}
          >
            <Layers size={14} /> II • OpenKumiteBeast (BR2/BR3) &amp; Extreme Recomp + glTF
          </button>
          <button
            type="button"
            id="tab-sculta-studio"
            className={`btn ${studioSubTab === 'sculta' ? 'btn-primary' : ''}`}
            onClick={() => setStudioSubTab('sculta')}
          >
            <Box size={14} /> III • Sculta 3D CAD Studio &amp; Phụ Kiện
          </button>
        </div>
      </div>

      {studioSubTab === 'sculta' ? (
        <ScultaStudioPanel onStatusMessage={onStatusMessage} />
      ) : studioSubTab === 'openkumite' ? (
        <OpenKumiteExtremePanel
          status={status}
          installingTarget={installingTarget}
          onInstallRuntime={handleInstallRuntime}
          onStatusMessage={onStatusMessage}
        />
      ) : (
      /* Main 2-column Studio */
      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Left Column: BloodyRoar2Recomp v0.7.1 + mstan/recomp-ui */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Layers size={18} style={{ color: 'var(--accent-crimson)' }} />
                BloodyRoar2Recomp v0.7.1 Studio
              </h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Tham chiếu novapowers0/BloodyRoar2Recomp &amp; mstan/recomp-ui
              </div>
            </div>
            <span className={`tag ${br2Status?.nativeExecutable ? 'ok' : ''}`}>
              {br2Status?.nativeExecutable ? 'Đã cài Native' : 'Chưa cài Native'}
            </span>
          </div>

          {/* 1-Click Installer + Disc Scanner */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-install-br2-recomp"
              className="btn btn-primary"
              disabled={installingTarget !== null}
              onClick={() => void handleInstallRuntime('br2Recomp')}
            >
              <ShieldCheck size={14} />
              {installingTarget === 'br2Recomp'
                ? 'Đang tải & xác thực SHA-256...'
                : 'Cài 1-Click BR2 Recomp v0.7.1'}
            </button>
            <button
              type="button"
              id="btn-scan-local-games"
              className="btn"
              disabled={scanningDiscs}
              onClick={() => void handleScanLocalGames()}
            >
              <FolderSearch size={14} />
              {scanningDiscs ? 'Đang quét...' : 'Quét games/ Cục Bộ'}
            </button>
          </div>

          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Release v0.7.1 Windows ZIP:{' '}
            <code>{OFFICIAL_RUNTIME_RELEASES.br2Recomp.windows.sha256.slice(0, 16)}...</code> (20.65 MB) • Linux ZIP:{' '}
            <code>{OFFICIAL_RUNTIME_RELEASES.br2Recomp.linux.sha256.slice(0, 16)}...</code> (19.64 MB)
          </div>

          {/* 4 Experience Presets */}
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '8px' }}>
              <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              4 Preset Đồ Họa &amp; Hiệu Năng (recomp-ui Style)
            </div>
            <div className="grid-2" style={{ gap: '8px' }}>
              {BR2_EXPERIENCE_PRESETS.map((preset) => {
                const active = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    id={`preset-${preset.id}`}
                    className={`btn ${active ? 'btn-primary' : ''}`}
                    onClick={() => applyPreset(preset.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      textAlign: 'left',
                      padding: '10px',
                      height: 'auto',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '0.83rem' }}>
                      {preset.name} ({preset.badge})
                    </span>
                    <span style={{ fontSize: '0.74rem', opacity: 0.85, marginTop: '3px', whiteSpace: 'normal' }}>
                      {preset.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Video Backend Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>Backend Đồ Họa GPU:</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                id="btn-backend-opengl"
                className={`btn btn-sm ${videoBackend === 'opengl' ? 'btn-primary' : ''}`}
                onClick={() => setVideoBackend('opengl')}
              >
                OpenGL (Ổn định)
              </button>
              <button
                type="button"
                id="btn-backend-vulkan"
                className={`btn btn-sm ${videoBackend === 'vulkan' ? 'btn-primary' : ''}`}
                onClick={() => setVideoBackend('vulkan')}
              >
                Vulkan (Tốc độ cao)
              </button>
            </div>
          </div>

          {/* 7 Curated v0.7.1 Mods */}
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '6px' }}>
              7 Mod Chọn Lọc (v0.7.1 Curated Mods):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {br2Game.mods.map((mod) => {
                const checked = selectedMods.includes(mod.id);
                return (
                  <label
                    key={mod.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--border-subtle)',
                      background: checked ? 'rgba(56, 189, 248, 0.08)' : 'rgba(15, 23, 42, 0.4)',
                      cursor: 'pointer',
                      fontSize: '0.82rem',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMod(mod.id)}
                      />
                      <span>{mod.label}</span>
                    </span>
                    <span className={`tag ${mod.netplayRestricted ? 'warn' : 'ok'}`}>
                      {mod.netplayRestricted ? 'Offline Only' : 'Netplay Safe'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Launch Buttons + CLI Dry-Run */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-play-recomp-direct"
              className="btn btn-primary"
              onClick={() => void handleLaunchPlay('direct', false)}
            >
              <Play size={14} />
              Chơi Thẳng (--no-launcher)
            </button>
            <button
              type="button"
              id="btn-open-recomp-ui"
              className="btn"
              onClick={() => void handleLaunchPlay('recomp-ui', false)}
            >
              <Gamepad2 size={14} />
              Mở Recomp UI (--launcher)
            </button>
            <button
              type="button"
              id="btn-preview-recomp-cmd"
              className="btn"
              onClick={() => void handleLaunchPlay('direct', true)}
            >
              <Terminal size={14} />
              Xem trước CLI &amp; game_options.toml
            </button>
          </div>

          {dryRunPlan && (
            <div
              id="recomp-cli-preview"
              style={{
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(2, 6, 23, 0.7)',
                fontSize: '0.78rem',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: '4px', color: 'var(--accent-amber)' }}>
                Command Preview ({dryRunPlan.launcherMode} • {dryRunPlan.videoBackend.toUpperCase()}):
              </div>
              <code style={{ display: 'block', wordBreak: 'break-all', marginBottom: '8px' }}>
                {dryRunPlan.commandPreview}
              </code>
              {dryRunPlan.generatedConfigs?.[0] && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                    {dryRunPlan.generatedConfigs[0].file}:
                  </div>
                  <pre style={{ margin: 0, overflowX: 'auto', color: '#94a3b8' }}>
                    {dryRunPlan.generatedConfigs[0].content}
                  </pre>
                </>
              )}
            </div>
          )}

          {/* Verified Redump SHA-1 Table */}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Serial</th>
                  <th>Khu vực</th>
                  <th>SHA-1 Redump / ROM</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {br2Game.discs.map((d) => {
                  const found = status?.localDiscs?.some(
                    (ld) => ld.serial.toUpperCase() === d.serial.toUpperCase()
                  );
                  return (
                    <tr key={d.serial}>
                      <td><code>{d.serial}</code></td>
                      <td>{d.region}</td>
                      <td>
                        <code>{d.sha1 ? `${d.sha1.slice(0, 14)}...` : d.bootFile}</code>
                      </td>
                      <td>
                        <span className={`tag ${found ? 'ok' : ''}`}>
                          {found && <CheckCircle2 size={11} />}
                          {found
                            ? 'Đã có đĩa'
                            : d.status === 'experimental'
                              ? 'Thử nghiệm'
                              : d.status === 'gym-native'
                                ? 'Arcade ZN-1'
                                : 'Hỗ trợ chuẩn'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: BloodyRoar2-gym v0.1.3 RL & AI Telemetry Studio */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Cpu size={18} style={{ color: '#38bdf8' }} />
                BloodyRoar2-gym v0.1.3 (ZN-1 &amp; RL API)
              </h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Tham chiếu NomaDamas/BloodyRoar2-gym • HTTP :8765 &amp; MCP Debug :4370
              </div>
            </div>
            <span className={`tag ${gymObs.running ? 'ok' : ''}`}>
              {gymObs.running ? `LIVE (${gymObs.mode})` : 'Sẵn sàng (Idle)'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-install-br2-gym"
              className="btn"
              disabled={installingTarget !== null}
              onClick={() => void handleInstallRuntime('br2Gym')}
            >
              <ShieldCheck size={14} />
              {installingTarget === 'br2Gym' ? 'Đang tải...' : 'Cài BR2-gym v0.1.3'}
            </button>
            <button
              type="button"
              id="btn-toggle-gym-server"
              className={`btn ${gymObs.running ? '' : 'btn-primary'}`}
              disabled={gymBusy}
              onClick={() => void handleToggleGymServer()}
            >
              <Activity size={14} />
              {gymObs.running ? 'Dừng Gym Server' : 'Bật Gym Server (:8765)'}
            </button>
            <button
              type="button"
              id="btn-play-zn1-native"
              className="btn"
              onClick={() => void handleLaunchPlay('direct', true, 'ZN1-BLDYROR2')}
            >
              <Play size={14} />
              Preview ZN-1 Arcade (bldyror2.zip)
            </button>
          </div>

          {/* Live Screenshot Viewer + 14 Observation Fields */}
          <div
            style={{
              borderRadius: '10px',
              overflow: 'hidden',
              border: '1px solid var(--border-subtle)',
              background: '#05070e',
            }}
          >
            {screenshotSrc ? (
              <img
                src={screenshotSrc}
                alt="BloodyRoar2-gym Live Telemetry Frame"
                style={{ width: '100%', display: 'block', maxHeight: '220px', objectFit: 'contain' }}
              />
            ) : (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                Chưa có khung hình quan sát. Nhấn "Bật Gym Server" để khởi chạy telemetry.
              </div>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
              gap: '6px',
              fontSize: '0.76rem',
            }}
          >
            <div className="tag">frame: <strong>{gymObs.frame}</strong></div>
            <div className="tag ok">player_health: <strong>{gymObs.player_health}</strong></div>
            <div className="tag warn">opponent_health: <strong>{gymObs.opponent_health}</strong></div>
            <div className="tag">beast_meter: <strong>{gymObs.beast_meter}</strong></div>
            <div className="tag">opp_beast: <strong>{gymObs.opponent_beast_meter}</strong></div>
            <div className="tag">round_time: <strong>{gymObs.round_time}</strong></div>
            <div className="tag">terminal: <strong>{String(gymObs.terminal)}</strong></div>
            <div className="tag">native_playable: <strong>{String(gymObs.native_playable)}</strong></div>
            <div className="tag">crc: <code>{gymObs.rendered_frame_checksum}</code></div>
            <div className="tag">render_prog: <strong>{String(gymObs.render_progressing)}</strong></div>
            <div className="tag">effects_prog: <strong>{String(gymObs.effects_progressing)}</strong></div>
            <div className="tag">audio_prog: <strong>{String(gymObs.audio_progressing)}</strong></div>
            <div className="tag">emulated_fps: <strong>{gymObs.emulated_fps}</strong></div>
            <div className="tag">shot_b64: <strong>{gymObs.screenshot_b64 ? `${gymObs.screenshot_b64.length}c` : 'null'}</strong></div>
          </div>

          {/* 11-Fighter Roster Selector */}
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '6px' }}>
              Đội Hình 11 Võ Sĩ ZN-1 (BLOODY_ROAR_2_ROSTER):
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {GYM_ROSTER_BR2.map((fighter) => {
                const selected = gymObs.selectedRoster === fighter;
                return (
                  <button
                    key={fighter}
                    type="button"
                    id={`gym-roster-${fighter}`}
                    className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                    onClick={() => void handleGymControl('select_roster', { roster: fighter })}
                  >
                    {fighter.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 18 Named Actions */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '6px',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                18 Lệnh RL Macro (NAMED_ACTIONS):
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  id="btn-gym-combo"
                  className="btn btn-sm"
                  disabled={gymBusy}
                  onClick={() =>
                    void handleGymControl('step_sequence', {
                      sequence: ['dash_forward', 'punch_kick', 'transform', 'beast_kick'],
                    })
                  }
                >
                  Combo Beast 4-Hit
                </button>
                <button
                  type="button"
                  id="btn-gym-reset"
                  className="btn btn-sm"
                  disabled={gymBusy}
                  onClick={() => void handleGymControl('reset')}
                >
                  <RotateCcw size={12} />
                  Reset Trận
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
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

          {/* ZN-1 Keymap */}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Phím (native-play)</th>
                  <th>Kênh</th>
                  <th>Chức năng Arcade ZN-1</th>
                </tr>
              </thead>
              <tbody>
                {GYM_ZNT2P_KEYMAP.map((item) => (
                  <tr key={item.key}>
                    <td><code>{item.key}</code></td>
                    <td><span className="tag">{item.player}</span></td>
                    <td>{item.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* MCP JSON Config */}
          <div
            style={{
              padding: '10px',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              background: 'rgba(2, 6, 23, 0.7)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '6px',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.82rem' }}>
                Cấu Hình MCP Server (recomp-mcp Port {debugPort}):
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="number"
                  value={debugPort}
                  min={1024}
                  max={65535}
                  onChange={(e) => setDebugPort(Number(e.target.value) || 4370)}
                  style={{ width: '74px', padding: '3px 6px', fontSize: '0.76rem' }}
                  aria-label="MCP Debug Port"
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void copyText('mcp', mcpSnippet)}
                >
                  {copiedKey === 'mcp' ? 'Đã copy!' : 'Copy JSON'}
                </button>
              </div>
            </div>
            <pre style={{ margin: 0, fontSize: '0.74rem', overflowX: 'auto', color: '#94a3b8' }}>
              {mcpSnippet}
            </pre>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
