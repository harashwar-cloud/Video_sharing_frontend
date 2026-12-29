import { VIDSRC_BASE } from '../../config/vidsrc.ts';
import { formatDsLangParam, sanitizeCustomSubtitleUrl } from '../settings.ts';
import type {
  EmbedPlaybackOptions,
  ParsedPlayerEvent,
  PlayerControlAction,
  StreamEmbedProvider,
  VidSrcEpisodeInfo,
  VidSrcFeedResponse,
  VidSrcIdListKind,
  VidSrcLatestEpisodeItem,
  VidSrcLatestMovieItem,
  VidSrcLatestTvItem,
  VidSrcMovieInfo,
  VidSrcSeasonSummary,
  VidSrcTvInfo,
} from './types.ts';

export type {
  EmbedPlaybackOptions,
  ParsedPlayerEvent,
  PlayerControlAction,
  StreamEmbedProvider,
  VidSrcEpisodeInfo,
  VidSrcFeedResponse,
  VidSrcIdListKind,
  VidSrcLatestEpisodeItem,
  VidSrcLatestMovieItem,
  VidSrcLatestTvItem,
  VidSrcMovieInfo,
  VidSrcSeasonSummary,
  VidSrcTvInfo,
} from './types.ts';

const CACHE_TTL_MS = 5 * 60 * 1000;
const VALID_TMDB_POSTER_ORIGIN = 'https://image.tmdb.org/';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

function readCache<T>(key: string): { hit: true; value: T } | { hit: false } {
  const entry = responseCache.get(key);
  if (!entry) return { hit: false };
  if (Date.now() >= entry.expiresAt) {
    responseCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value as T };
}

function writeCache<T>(key: string, value: T, ttlMs: number = CACHE_TTL_MS): void {
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function cleanMediaId(rawId: string | number): string {
  const clean = String(rawId || '').trim();
  if (!/^(?:tt\d+|\d+)$/i.test(clean)) {
    throw new Error('Media ID must be a numeric TMDB ID or IMDb ID (tt...).');
  }
  return clean;
}

export function sanitizeTmdbPosterUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith(VALID_TMDB_POSTER_ORIGIN)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'image.tmdb.org') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function isProviderUrlForBase(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const target = new URL(rawUrl.trim());
    const base = new URL(VIDSRC_BASE);
    return target.origin === base.origin;
  } catch {
    return false;
  }
}

export function getTrustedEmbedOrigin(): string {
  try {
    return new URL(VIDSRC_BASE).origin;
  } catch {
    return VIDSRC_BASE;
  }
}

function appendEmbedQueryParams(url: URL, options?: EmbedPlaybackOptions, isTv: boolean = false): void {
  if (options?.autoplay) {
    url.searchParams.set('autoplay', '1');
  }
  if (isTv && options?.autonext) {
    url.searchParams.set('autonext', '1');
  }
  if (typeof options?.startAt === 'number' && Number.isFinite(options.startAt) && options.startAt > 0) {
    url.searchParams.set('startAt', String(Math.floor(options.startAt)));
  }
  if (options?.subtitleLanguages) {
    const dsLang = formatDsLangParam(options.subtitleLanguages);
    if (dsLang) {
      url.searchParams.set('ds_lang', dsLang);
    }
  }
  if (options?.customSubtitleUrl) {
    const safeSub = sanitizeCustomSubtitleUrl(options.customSubtitleUrl);
    if (safeSub) {
      url.searchParams.set('sub_url', safeSub);
      const cleanLabel = (options.customSubtitleLabel || '').trim();
      if (cleanLabel) {
        url.searchParams.set('sub_label', cleanLabel.slice(0, 60));
      }
    }
  }
}

async function fetchJsonWithCache<T>(
  path: string,
  options: { allow404AsNull: true }
): Promise<T | null>;
async function fetchJsonWithCache<T>(
  path: string,
  options?: { allow404AsNull?: false }
): Promise<T>;
async function fetchJsonWithCache<T>(
  path: string,
  options?: { allow404AsNull?: boolean }
): Promise<T | null> {
  const cacheKey = `json:${path}`;
  const cached = readCache<T | null>(cacheKey);
  if (cached.hit) return cached.value;

  const existing = inflightRequests.get(cacheKey);
  if (existing) return existing as Promise<T | null>;

  const task = (async () => {
    const response = await fetch(`${VIDSRC_BASE}${path}`, {
      method: 'GET',
      mode: 'cors',
    });

    if (response.status === 404 && options?.allow404AsNull) {
      writeCache<null>(cacheKey, null);
      return null;
    }

    if (!response.ok) {
      throw new Error(`Provider request failed (${response.status})`);
    }

    const payload = (await response.json()) as Record<string, unknown>;
    if (
      options?.allow404AsNull &&
      payload &&
      Number(payload.status_code) === 404
    ) {
      writeCache<null>(cacheKey, null);
      return null;
    }

    const typed = payload as unknown as T;
    writeCache(cacheKey, typed);
    return typed;
  })();

  inflightRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

async function fetchIdListWithCache(kind: VidSrcIdListKind): Promise<string[]> {
  const cacheKey = `ids:${kind}`;
  const cached = readCache<string[]>(cacheKey);
  if (cached.hit) return cached.value;

  const existing = inflightRequests.get(cacheKey);
  if (existing) return existing as Promise<string[]>;

  const task = (async () => {
    const response = await fetch(`${VIDSRC_BASE}/ids/${kind}.txt`, {
      method: 'GET',
      mode: 'cors',
    });
    if (!response.ok) {
      throw new Error(`Failed to import ${kind} list (${response.status})`);
    }
    const text = await response.text();
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    writeCache(cacheKey, lines);
    return lines;
  })();

  inflightRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

export function resolveNextEpisodeTarget(
  seasons: readonly VidSrcSeasonSummary[] | undefined,
  currentSeason: number,
  currentEpisode: number
): { season: number; episode: number } | null {
  if (!seasons || seasons.length === 0) return null;
  const sorted = [...seasons].sort((a, b) => a.season - b.season);
  const currentIdx = sorted.findIndex((s) => s.season === currentSeason);
  if (currentIdx >= 0) {
    const cur = sorted[currentIdx];
    const maxEp = Math.max(cur.last_episode || 0, cur.episodes || 0);
    if (currentEpisode < maxEp) {
      return { season: currentSeason, episode: currentEpisode + 1 };
    }
    if (currentIdx + 1 < sorted.length) {
      const next = sorted[currentIdx + 1];
      return { season: next.season, episode: Math.max(1, next.first_episode || 1) };
    }
    return null;
  }
  return null;
}

export function resolvePreviousEpisodeTarget(
  seasons: readonly VidSrcSeasonSummary[] | undefined,
  currentSeason: number,
  currentEpisode: number
): { season: number; episode: number } | null {
  if (!seasons || seasons.length === 0) {
    return currentEpisode > 1 ? { season: currentSeason, episode: currentEpisode - 1 } : null;
  }
  const sorted = [...seasons].sort((a, b) => a.season - b.season);
  const currentIdx = sorted.findIndex((s) => s.season === currentSeason);
  if (currentIdx >= 0) {
    const cur = sorted[currentIdx];
    const minEp = Math.max(1, cur.first_episode || 1);
    if (currentEpisode > minEp) {
      return { season: currentSeason, episode: currentEpisode - 1 };
    }
    if (currentIdx > 0) {
      const prev = sorted[currentIdx - 1];
      const lastEp = Math.max(1, prev.last_episode || prev.episodes || 1);
      return { season: prev.season, episode: lastEp };
    }
  }
  return null;
}

export function parsePlayerEventMessage(rawData: unknown): ParsedPlayerEvent | null {
  let candidate: unknown = rawData;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      candidate = JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  const top = candidate as Record<string, unknown>;
  if (top.type !== 'PLAYER_EVENT') return null;

  const nested =
    top.data && typeof top.data === 'object' && !Array.isArray(top.data)
      ? (top.data as Record<string, unknown>)
      : top;

  const rawEvent =
    typeof nested.player_status === 'string'
      ? nested.player_status
      : typeof nested.event === 'string'
        ? nested.event
        : typeof top.player_status === 'string'
          ? top.player_status
          : typeof top.event === 'string'
            ? top.event
            : '';
  const event = rawEvent.trim().toLowerCase();
  if (!event) return null;

  const rawTime =
    nested.player_progress ??
    nested.currentTime ??
    nested.time ??
    top.player_progress ??
    top.currentTime ??
    top.time;
  const rawDuration =
    nested.player_duration ?? nested.duration ?? top.player_duration ?? top.duration;

  const currentTime =
    typeof rawTime === 'number' && Number.isFinite(rawTime) && rawTime >= 0
      ? rawTime
      : undefined;
  const duration =
    typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration > 0
      ? rawDuration
      : undefined;

  return { event, currentTime, duration };
}

export function formatVidSrcSeekAction(seconds: number): PlayerControlAction {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  return `seek${safeSeconds}`;
}

export function postPlayerControlCommand(
  iframeWindow: Window | null | undefined,
  action: PlayerControlAction,
  value?: number
): boolean {
  if (!iframeWindow || typeof iframeWindow.postMessage !== 'function') return false;
  const payload: Record<string, unknown> = { player: true, action };
  if (typeof value === 'number' && Number.isFinite(value)) {
    payload.value = value;
  }
  iframeWindow.postMessage(payload, '*');
  return true;
}

export const vidsrcProvider: StreamEmbedProvider = {
  id: 'vidsrc',
  label: 'VidSrc',

  getMovieInfo: (id: string) =>
    fetchJsonWithCache<VidSrcMovieInfo>(`/info/movie/${encodeURIComponent(cleanMediaId(id))}.json`, {
      allow404AsNull: true,
    }),

  getTvInfo: (id: string) =>
    fetchJsonWithCache<VidSrcTvInfo>(`/info/tv/${encodeURIComponent(cleanMediaId(id))}.json`, {
      allow404AsNull: true,
    }),

  getEpisodeInfo: (id: string, season: number, episode: number) =>
    fetchJsonWithCache<VidSrcEpisodeInfo>(
      `/info/tv/${encodeURIComponent(cleanMediaId(id))}/${Number(season)}/${Number(episode)}.json`,
      { allow404AsNull: true }
    ),

  getLatestMovies: (page: number = 1) =>
    fetchJsonWithCache<VidSrcFeedResponse<VidSrcLatestMovieItem>>(
      `/movies/latest/page-${Math.max(1, Math.floor(page))}.json`
    ),

  getLatestTvShows: (page: number = 1) =>
    fetchJsonWithCache<VidSrcFeedResponse<VidSrcLatestTvItem>>(
      `/tvshows/latest/page-${Math.max(1, Math.floor(page))}.json`
    ),

  getLatestEpisodes: (page: number = 1) =>
    fetchJsonWithCache<VidSrcFeedResponse<VidSrcLatestEpisodeItem>>(
      `/episodes/latest/page-${Math.max(1, Math.floor(page))}.json`
    ),

  getIds: (kind: VidSrcIdListKind) => fetchIdListWithCache(kind),

  buildMovieEmbedUrl: (id: string, options?: EmbedPlaybackOptions) => {
    const cleanId = cleanMediaId(id);
    const url = new URL(`${VIDSRC_BASE}/embed/movie/${encodeURIComponent(cleanId)}`);
    appendEmbedQueryParams(url, options, false);
    return url.href;
  },

  buildTvEmbedUrl: (id: string, season: number, episode: number, options?: EmbedPlaybackOptions) => {
    const cleanId = cleanMediaId(id);
    const s = Math.max(0, Math.floor(Number(season)));
    const e = Math.max(1, Math.floor(Number(episode)));
    const url = new URL(`${VIDSRC_BASE}/embed/tv/${encodeURIComponent(cleanId)}/${s}/${e}`);
    appendEmbedQueryParams(url, options, true);
    return url.href;
  },

  clearCache: () => {
    responseCache.clear();
    inflightRequests.clear();
  },
};
