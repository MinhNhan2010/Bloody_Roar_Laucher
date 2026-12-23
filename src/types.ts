export interface FighterInfo {
  id: string;
  name: string;
  beast: string;
  debut: string;
  style: string;
}

export interface DiscVariant {
  serial: string;
  bootFile: string;
  region: string;
  platform: string;
  label: string;
  sha1?: string;
  status?: string;
}

export interface LauncherStatusResponse {
  ok: boolean;
  version: string;
  platform: string;
  arch: string;
  isPortable: boolean;
  portableZipReady: boolean;
  portableZipName: string;
  portableZipBytes: number;
  directories: {
    games: string;
    runtimes: string;
    models: string;
    data: string;
    release: string;
  };
  runtimes: {
    games: Record<string, {
      detected: boolean;
      preferredEngine: string;
      nativeExecutable: string | null;
      fallbackExecutable: string | null;
    }>;
    gym: {
      detected: boolean;
      executable: string | null;
      serverRunning: boolean;
      serverUrl: string | null;
      pid: number | null;
    };
    okBeast?: {
      installed: boolean;
      executable: string | null;
      webInstalled: boolean;
      webUrl: string | null;
    };
    brExtreme?: {
      installed: boolean;
      executable: string | null;
      archiveSaved: boolean;
      archivePath: string | null;
    };
  };
  localDiscs: Array<{
    fileName: string;
    fullPath: string;
    fileSize: number;
    gameId: string;
    serial: string;
    region: string;
    platform: string;
    label: string;
    sha1?: string | null;
  }>;
  scanErrors?: string[];
  officialReleases: Record<string, unknown>;
}

export interface GymObservationState {
  running: boolean;
  mode: 'mock' | 'native-gym' | 'recomp-mcp';
  serverUrl: string | null;
  frame: number;
  player_health: number;
  opponent_health: number;
  beast_meter: number;
  opponent_beast_meter: number;
  round_time: number;
  terminal: boolean;
  native_playable: boolean;
  rendered_frame_checksum: string;
  render_progressing: boolean;
  effects_progressing: boolean;
  audio_progressing: boolean;
  emulated_fps: number;
  screenshot_b64: string | null;
  lastAction: string;
  selectedRoster: string;
}

export interface ModOption {
  id: string;
  label: string;
  defaultOn: boolean;
  netplayRestricted: boolean;
}

export interface GameCatalogEntry {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  year: number;
  platforms: string[];
  cpuArchitecture: string;
  archiveFormats: string;
  browserPlayable: boolean;
  browserCore: string | null;
  defaultSerial: string;
  defaultRegion: string;
  recompProject: {
    name: string;
    repo: string;
    binaryNames: string[];
    emulatorFallback: string;
  };
  discs: DiscVariant[];
  mods: ModOption[];
  fighters: string[];
  engineNotes: string;
}

export interface PlayerProfile {
  sessionId: string;
  callsign: string;
  favoriteFighter: string;
  favoriteGame: string;
  region: string;
  elo: number;
  wins: number;
  losses: number;
  isBenchmark?: boolean;
  online?: boolean;
  pingMs?: number | null;
  updatedAt?: number;
}

export interface OnlinePlayer {
  sessionId: string;
  callsign: string;
  favoriteFighter: string;
  region: string;
  elo: number;
  pingMs: number | null;
  desktopConnected: boolean;
  verifiedDiscCount: number;
  acceptingChallenges?: boolean;
  activity?: string;
}

export interface RoomMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface RoomState {
  id: string;
  roomCode: string;
  title: string;
  isPublic: boolean;
  gameId: string;
  discRegion: string;
  discSerial: string;
  discFingerprint: string;
  runtimeMode: 'browser' | 'desktop' | 'kumite';
  modPlan: string[];
  effectiveModPlan: string[];
  strippedMods: string[];
  status: 'waiting' | 'playing';
  hostId: string;
  hostName: string;
  hostFighter: string;
  hostPingMs: number | null;
  hostReady: boolean;
  guestId: string;
  guestName: string;
  guestFighter: string;
  guestPingMs: number | null;
  guestDiscSerial: string;
  guestDiscRegion: string;
  guestDiscFingerprint: string;
  guestDiscMatched: boolean;
  gateReason: string;
  guestReady: boolean;
  botType?: 'cpu' | 'challenger' | null;
  botDifficulty?: 'easy' | 'normal' | 'hard';
  matchToken: string | null;
  messages: RoomMessage[];
  createdAt: number;
}

export interface MatchRecord {
  id: string;
  gameId: string;
  gameTitle: string;
  discRegion: string;
  discSerial: string;
  hostId: string;
  hostName: string;
  hostFighter: string;
  guestId: string;
  guestName: string;
  guestFighter: string;
  winnerId: string;
  hostScore: number;
  guestScore: number;
  hostEloDelta: number;
  guestEloDelta: number;
  avgPingMs: number;
  transport: string;
  completedAt: number;
}

export interface DesktopHealth {
  ok: boolean;
  platform: string;
  arch: string;
  bridgePort: number;
  udpRelayPort: number;
  tunnelActive: boolean;
  discsCount: number;
  gamesDir: string;
  runtimes: Array<{
    gameId: string;
    gameTitle: string;
    nativeRecomp: { name: string; installed: boolean; executable: string };
    emulatorFallback: { name: string; installed: boolean; executable: string };
  }>;
}
