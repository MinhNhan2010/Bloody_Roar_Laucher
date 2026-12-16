export function getWebSocketUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function getOrCreateSessionId(): string {
  const key = 'br_arena_session_id';
  try {
    const existing = window.sessionStorage.getItem(key) || window.localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `br-${Math.random().toString(36).slice(2, 12)}-${Date.now().toString(36)}`;
    window.sessionStorage.setItem(key, generated);
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `br-${Math.random().toString(36).slice(2, 12)}-${Date.now().toString(36)}`;
  }
}

export interface SavedLocalPrefs {
  callsign: string;
  favoriteFighter: string;
  favoriteGame: string;
  region: string;
}

export function loadLocalPrefs(): SavedLocalPrefs {
  const defaults: SavedLocalPrefs = {
    callsign: 'Yugo_Challenger',
    favoriteFighter: 'yugo',
    favoriteGame: 'br2',
    region: 'VN / SEA',
  };
  try {
    const raw = window.localStorage.getItem('br_arena_prefs');
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveLocalPrefs(prefs: SavedLocalPrefs): void {
  try {
    window.localStorage.setItem('br_arena_prefs', JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
