import { shouldAcceptSyncSequence } from './playbackSyncHelpers.ts';

export type OnlineMovieMediaType = 'movie' | 'tv';
export type OnlineMoviesNavSection = 'home' | 'movies' | 'tv' | 'trending' | 'search';
export type MovieSourceKind =
  | 'full_licensed'
  | 'public_domain'
  | 'official_trailer'
  | 'external_watch_link'
  | 'unavailable';
export type MoviePlaybackTransport = 'html5_video' | 'youtube_iframe' | 'verified_iframe' | 'none';

export interface TmdbMediaCard {
  tmdbId: number;
  mediaType: OnlineMovieMediaType;
  title: string;
  originalTitle: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string | null;
  releaseYear: string | null;
  voteAverage: number | null;
  voteCount: number;
  genreIds: number[];
  popularity: number;
  adult: boolean;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character: string | null;
  profilePath: string | null;
}

export interface TmdbVideoItem {
  id: string;
  name: string;
  key: string;
  site: string;
  type: string;
  official: boolean;
  size: number;
}

export interface TmdbWatchProviderItem {
  providerId: number;
  providerName: string;
  logoPath: string | null;
  displayPriority: number;
}

export interface TmdbWatchProvidersSummary {
  region: string;
  link: string | null;
  attribution: string;
  flatrate: TmdbWatchProviderItem[];
  rent: TmdbWatchProviderItem[];
  buy: TmdbWatchProviderItem[];
  free: TmdbWatchProviderItem[];
}

export interface TmdbSeasonSummary {
  id: number;
  seasonNumber: number;
  name: string;
  overview: string;
  episodeCount: number;
  airDate: string | null;
  posterPath: string | null;
}

export interface TmdbEpisode {
  id: number;
  episodeNumber: number;
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  voteAverage: number | null;
}

export interface TmdbSeasonDetails {
  tmdbId: number;
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  posterPath: string | null;
  episodes: TmdbEpisode[];
  attribution: string;
}

export interface TmdbMovieDetails extends TmdbMediaCard {
  tagline: string | null;
  runtime: number | null;
  status: string | null;
  genres: TmdbGenre[];
  cast: TmdbCastMember[];
  videos: TmdbVideoItem[];
  similar: TmdbMediaCard[];
  watchProviders: TmdbWatchProvidersSummary;
  attribution: string;
}

export interface TmdbTvDetails extends TmdbMediaCard {
  tagline: string | null;
  runtime: number | null;
  numberOfSeasons: number;
  numberOfEpisodes: number;
  status: string | null;
  genres: TmdbGenre[];
  seasons: TmdbSeasonSummary[];
  cast: TmdbCastMember[];
  videos: TmdbVideoItem[];
  similar: TmdbMediaCard[];
  watchProviders: TmdbWatchProvidersSummary;
  attribution: string;
}

export interface TmdbHomeFeed {
  featured: TmdbMediaCard | null;
  sections: {
    trending: TmdbMediaCard[];
    popularMovies: TmdbMediaCard[];
    topRatedMovies: TmdbMediaCard[];
    upcomingMovies: TmdbMediaCard[];
    popularTv: TmdbMediaCard[];
  };
  attribution: string;
}

export interface TmdbPaginatedCards {
  page: number;
  totalPages: number;
  totalResults: number;
  hasMore: boolean;
  results: TmdbMediaCard[];
}

export interface ResolvedMovieSource {
  providerId: string;
  providerLabel: string;
  sourceKind: MovieSourceKind;
  playbackTransport: MoviePlaybackTransport;
  playable: boolean;
  fullTitlePlayback: boolean;
  syncSupported: boolean;
  supportsControlSdk: boolean;
  enabled: boolean;
  mediaUrl: string | null;
  fallbackUrls?: string[];
  availableLanguages?: string[];
  selectedLanguage?: string | null;
  dubs?: Array<Record<string, unknown>>;
  youtubeVideoId: string | null;
  embedOrigin: string | null;
  attribution: string | null;
  externalUrl: string | null;
  unavailableReason: string | null;
  documentedRoutePattern?: string | null;
  qualityLabel?: string | null;
}

export interface ResolvedMovieSourcesBundle {
  tmdbId: number;
  mediaType: OnlineMovieMediaType;
  seasonNumber: number | null;
  episodeNumber: number | null;
  hasAuthorizedFullSource: boolean;
  hasOfficialTrailer: boolean;
  preferredSource: ResolvedMovieSource | null;
  sources: ResolvedMovieSource[];
  watchProviders: TmdbWatchProvidersSummary;
  hasExternalWatchProviders: boolean;
  unavailableMessage: string | null;
}

export interface OnlineMovieSyncState {
  tmdbId: number;
  mediaType: OnlineMovieMediaType;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeTitle: string | null;
  providerId: string;
  providerLabel: string;
  sourceKind: MovieSourceKind;
  playbackTransport: MoviePlaybackTransport;
  syncSupported: boolean;
  supportsControlSdk: boolean;
  fullTitlePlayback: boolean;
  mediaUrl: string | null;
  fallbackUrls?: string[];
  availableLanguages?: string[];
  selectedLanguage?: string | null;
  dubs?: Array<Record<string, unknown>>;
  youtubeVideoId: string | null;
  embedOrigin: string | null;
  attribution: string | null;
  playing: boolean;
  currentTime: number;
  playbackRate: number;
  duration: number;
  updatedBy?: string | null;
  updatedAt?: string | null;
  updatedAtMs: number;
  serverTimestamp?: number;
  scheduledStartAt?: number | null;
  revision: number;
  syncSeq: number;
  operationId?: string | null;
  lastAction?: string;
  pausedForLoading?: boolean;
  awaitingSeekReady?: boolean;
}

export interface OnlineMoviesConfig {
  tmdbConfigured: boolean;
  imageBaseUrl: string;
  posterSizes: string[];
  backdropSizes: string[];
  profileSizes: string[];
  defaultLanguage: string;
  defaultRegion: string;
  attributionText: string;
  justWatchAttributionText: string;
  metadataOnlyDisclaimer: string;
  nexstream?: {
    providerId: string;
    providerLabel: string;
    enabled: boolean;
    configured: boolean;
    authorizationVerified: boolean;
    supportsControlSdk: boolean;
    syncSupported?: boolean;
    authenticationMechanism?: string;
    requiresClientExposedApiKey?: boolean;
    documentedRoutes: {
      movie: string;
      tv: string;
      startPositionParam: string;
    };
    disabledReason: string | null;
  };
}

const SAFE_IMAGE_PATH_RE = /^\/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i;
const DEFAULT_TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/';

export function buildTmdbImageUrl(
  rawPath: string | null | undefined,
  size: 'w185' | 'w342' | 'w500' | 'w780' | 'w1280' | 'h632' | 'original' = 'w500',
  baseUrl: string = DEFAULT_TMDB_IMAGE_BASE
): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!SAFE_IMAGE_PATH_RE.test(trimmed)) return null;
  const cleanBase = (baseUrl || DEFAULT_TMDB_IMAGE_BASE).trim().replace(/\/+$/, '');
  if (!cleanBase.startsWith('https://image.tmdb.org/t/p')) {
    return `${DEFAULT_TMDB_IMAGE_BASE}${size}${trimmed}`;
  }
  return `${cleanBase}/${size}${trimmed}`;
}

export function formatMovieRuntime(minutes?: number | null): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  const total = Math.round(minutes);
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  return `${mins}m`;
}

export function formatRatingScore(voteAverage?: number | null): string | null {
  if (typeof voteAverage !== 'number' || !Number.isFinite(voteAverage) || voteAverage <= 0) {
    return null;
  }
  return voteAverage.toFixed(1);
}

export function getPlaybackBadgeInfo(
  sourceOrSync: Pick<
    ResolvedMovieSource | OnlineMovieSyncState,
    'sourceKind' | 'fullTitlePlayback' | 'syncSupported' | 'playbackTransport'
  > & { playable?: boolean }
): {
  label: string;
  tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
} {
  if (sourceOrSync.playable === false || sourceOrSync.playbackTransport === 'none') {
    return { label: 'Unavailable · Metadata Only', tone: 'warning' };
  }
  if (sourceOrSync.fullTitlePlayback && sourceOrSync.syncSupported) {
    return { label: 'Authorized Stream · Synced', tone: 'success' };
  }
  if (sourceOrSync.sourceKind === 'official_trailer') {
    return { label: 'Official Trailer Only (Not Full Film)', tone: 'info' };
  }
  if (!sourceOrSync.syncSupported) {
    return { label: 'Embed Only (No Play/Pause SDK)', tone: 'warning' };
  }
  return { label: 'Authorized Playback', tone: 'success' };
}

export function mergeOnlineMovieSyncSignal(
  prev: OnlineMovieSyncState | null,
  signal: Record<string, any> | null | undefined
): OnlineMovieSyncState | null {
  if (!signal || typeof signal !== 'object') return prev;
  const action = String(signal.action || '');
  if (action === 'MOVIE_CLEAR') {
    return null;
  }

  const incomingTmdbId = signal.tmdbId !== undefined ? Number(signal.tmdbId) : prev?.tmdbId ?? 0;
  if (!Number.isFinite(incomingTmdbId) || incomingTmdbId < 1) {
    return null;
  }

  const nextRevision = Number(signal.revision || prev?.revision || 1);
  const nextSeason =
    signal.seasonNumber !== undefined ? (signal.seasonNumber != null ? Number(signal.seasonNumber) : null) : prev?.seasonNumber ?? null;
  const nextEpisode =
    signal.episodeNumber !== undefined ? (signal.episodeNumber != null ? Number(signal.episodeNumber) : null) : prev?.episodeNumber ?? null;

  const sameSelection =
    Boolean(prev) &&
    prev!.revision === nextRevision &&
    prev!.tmdbId === incomingTmdbId &&
    prev!.seasonNumber === nextSeason &&
    prev!.episodeNumber === nextEpisode;

  const nextSeq = typeof signal.syncSeq === 'number' ? signal.syncSeq : prev?.syncSeq;
  const nextOpId = typeof signal.operationId === 'string' ? signal.operationId : null;

  if (
    action !== 'MOVIE_LOAD' &&
    action !== 'SYNC_STATE' &&
    sameSelection &&
    (!shouldAcceptSyncSequence(
      prev?.syncSeq,
      nextSeq,
      action,
      prev?.operationId,
      nextOpId,
      prev?.lastAction
    ) ||
      (prev?.syncSeq !== undefined &&
        nextSeq === prev.syncSeq &&
        Boolean(prev?.operationId) &&
        Boolean(nextOpId) &&
        prev?.operationId === nextOpId))
  ) {
    return prev;
  }

  return {
    tmdbId: incomingTmdbId,
    mediaType: (signal.mediaType || prev?.mediaType || 'movie') === 'tv' ? 'tv' : 'movie',
    title: String(signal.title || prev?.title || 'Selected Title'),
    posterPath: signal.posterPath !== undefined ? signal.posterPath : prev?.posterPath ?? null,
    backdropPath: signal.backdropPath !== undefined ? signal.backdropPath : prev?.backdropPath ?? null,
    seasonNumber: nextSeason,
    episodeNumber: nextEpisode,
    episodeTitle: signal.episodeTitle !== undefined ? signal.episodeTitle : prev?.episodeTitle ?? null,
    providerId: String(signal.providerId || prev?.providerId || ''),
    providerLabel: String(signal.providerLabel || prev?.providerLabel || ''),
    sourceKind: (signal.sourceKind || prev?.sourceKind || 'unavailable') as MovieSourceKind,
    playbackTransport: (signal.playbackTransport || prev?.playbackTransport || 'none') as MoviePlaybackTransport,
    syncSupported: signal.syncSupported !== undefined ? Boolean(signal.syncSupported) : Boolean(prev?.syncSupported),
    supportsControlSdk:
      signal.supportsControlSdk !== undefined ? Boolean(signal.supportsControlSdk) : Boolean(prev?.supportsControlSdk),
    fullTitlePlayback:
      signal.fullTitlePlayback !== undefined ? Boolean(signal.fullTitlePlayback) : Boolean(prev?.fullTitlePlayback),
    mediaUrl: signal.mediaUrl !== undefined ? signal.mediaUrl : prev?.mediaUrl ?? null,
    fallbackUrls: Array.isArray(signal.fallbackUrls)
      ? (signal.fallbackUrls as string[])
      : prev?.fallbackUrls,
    availableLanguages: Array.isArray(signal.availableLanguages)
      ? (signal.availableLanguages as string[])
      : prev?.availableLanguages,
    selectedLanguage:
      signal.selectedLanguage !== undefined
        ? (signal.selectedLanguage as string | null)
        : prev?.selectedLanguage ?? null,
    dubs: Array.isArray(signal.dubs)
      ? (signal.dubs as Array<Record<string, unknown>>)
      : prev?.dubs,
    youtubeVideoId: signal.youtubeVideoId !== undefined ? signal.youtubeVideoId : prev?.youtubeVideoId ?? null,
    embedOrigin: signal.embedOrigin !== undefined ? signal.embedOrigin : prev?.embedOrigin ?? null,
    attribution: signal.attribution !== undefined ? signal.attribution : prev?.attribution ?? null,
    playing: signal.playing !== undefined ? Boolean(signal.playing) : Boolean(prev?.playing),
    currentTime:
      typeof signal.currentTime === 'number' && Number.isFinite(signal.currentTime)
        ? Math.max(0, signal.currentTime)
        : Number(prev?.currentTime || 0),
    playbackRate:
      typeof signal.playbackRate === 'number' && Number.isFinite(signal.playbackRate)
        ? Math.max(0.25, Math.min(2.0, signal.playbackRate))
        : Number(prev?.playbackRate || 1),
    duration:
      typeof signal.duration === 'number' && Number.isFinite(signal.duration) && signal.duration > 0
        ? signal.duration
        : Number(prev?.duration || 0),
    updatedBy:
      typeof signal.updatedBy === 'string'
        ? signal.updatedBy
        : typeof signal.controllerUsername === 'string'
          ? signal.controllerUsername
          : typeof signal.sender === 'string'
            ? signal.sender
            : prev?.updatedBy ?? null,
    updatedAt: typeof signal.updatedAt === 'string' ? signal.updatedAt : prev?.updatedAt ?? null,
    updatedAtMs: Number(signal.updatedAtMs || signal.serverTimestamp || Date.now()),
    serverTimestamp:
      typeof signal.serverTimestamp === 'number' ? signal.serverTimestamp : prev?.serverTimestamp,
    scheduledStartAt:
      typeof signal.scheduledStartAt === 'number' && Number.isFinite(signal.scheduledStartAt)
        ? signal.scheduledStartAt
        : signal.scheduledStartAt === null
          ? null
          : prev?.scheduledStartAt ?? null,
    revision: nextRevision,
    syncSeq: typeof nextSeq === 'number' ? nextSeq : 1,
    operationId: nextOpId ?? prev?.operationId ?? null,
    lastAction: action || prev?.lastAction,
    pausedForLoading: Boolean(signal.pausedForLoading),
    awaitingSeekReady: Boolean(signal.awaitingSeekReady),
  };
}
