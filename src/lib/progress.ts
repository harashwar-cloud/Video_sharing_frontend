export const PROGRESS_STORAGE_KEY = 'player_progress';
const PROGRESS_THROTTLE_MS = 5000;

export interface PlayerProgressEntry {
  currentTime: number;
  duration?: number;
  updatedAt: number;
}

export type PlayerProgressMap = Record<string, PlayerProgressEntry>;

export function buildMovieProgressKey(id: string | number): string {
  return `movie:${String(id).trim()}`;
}

export function buildTvProgressKey(
  id: string | number,
  season: number,
  episode: number
): string {
  return `tv:${String(id).trim()}:${Number(season)}:${Number(episode)}`;
}

export function readAllPlayerProgress(): PlayerProgressMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as PlayerProgressMap;
  } catch {
    return {};
  }
}

export function getSavedProgressSeconds(key: string): number {
  const all = readAllPlayerProgress();
  const entry = all[key];
  if (!entry || typeof entry.currentTime !== 'number' || !Number.isFinite(entry.currentTime)) {
    return 0;
  }
  const sec = Math.floor(entry.currentTime);
  if (sec <= 0) return 0;
  if (
    typeof entry.duration === 'number' &&
    Number.isFinite(entry.duration) &&
    entry.duration > 30 &&
    sec >= entry.duration - 15
  ) {
    return 0;
  }
  return sec;
}

export function writePlayerProgressNow(
  key: string,
  currentTime: number,
  duration?: number
): void {
  if (typeof window === 'undefined') return;
  if (!Number.isFinite(currentTime) || currentTime < 0) return;
  const all = readAllPlayerProgress();
  all[key] = {
    currentTime: Math.floor(currentTime),
    ...(typeof duration === 'number' && Number.isFinite(duration) && duration > 0
      ? { duration: Math.floor(duration) }
      : {}),
    updatedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota failures
  }
}

export function createThrottledProgressSaver(
  key: string,
  throttleMs: number = PROGRESS_THROTTLE_MS
): {
  save: (currentTime: number, duration?: number, force?: boolean) => void;
  clear: () => void;
} {
  let lastSavedAt = 0;

  return {
    save(currentTime: number, duration?: number, force: boolean = false) {
      const now = Date.now();
      if (!force && now - lastSavedAt < throttleMs) {
        return;
      }
      lastSavedAt = now;
      writePlayerProgressNow(key, currentTime, duration);
    },
    clear() {
      if (typeof window === 'undefined') return;
      const all = readAllPlayerProgress();
      delete all[key];
      try {
        window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(all));
      } catch {
        // Ignore storage failures
      }
    },
  };
}
