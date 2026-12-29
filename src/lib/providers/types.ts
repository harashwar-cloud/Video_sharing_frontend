import type { LocaleCode } from '../i18n/types.ts';

export type VidSrcIdListKind = 'movie_imdb' | 'movie_tmdb' | 'tv_imdb' | 'tv_tmdb';

export interface VidSrcMovieInfo {
  status_code: number;
  type: 'movie';
  imdb_id: string | null;
  tmdb_id: string | null;
  title: string;
  year: number | null;
  quality?: string | null;
  poster?: string | null;
  imdb_rating?: number | null;
  embed_url?: string | null;
  embed_url_tmdb?: string | null;
  time_added?: string | null;
}

export interface VidSrcSeasonSummary {
  season: number;
  episodes: number;
  first_episode: number;
  last_episode: number;
  quality?: string | null;
}

export interface VidSrcTvInfo {
  status_code: number;
  type: 'tv';
  imdb_id: string | null;
  tmdb_id: string | null;
  title: string;
  year: number | null;
  quality?: string | null;
  seasons: VidSrcSeasonSummary[];
  total_episodes: number;
  poster?: string | null;
  imdb_rating?: number | null;
  embed_url?: string | null;
  embed_url_tmdb?: string | null;
}

export interface VidSrcEpisodeInfo {
  status_code: number;
  type: 'episode';
  imdb_id: string | null;
  tmdb_id: string | null;
  show_title: string;
  year: number | null;
  season: number;
  episode: number;
  quality?: string | null;
  poster?: string | null;
  imdb_rating?: number | null;
  embed_url?: string | null;
  embed_url_tmdb?: string | null;
  time_added?: string | null;
}

export interface VidSrcLatestMovieItem {
  imdb_id: string | null;
  tmdb_id: string | null;
  title: string;
  embed_url: string;
  embed_url_tmdb?: string | null;
  quality?: string | null;
  time_added?: string | null;
  poster?: string | null;
}

export interface VidSrcLatestTvItem {
  imdb_id: string | null;
  tmdb_id: string | null;
  title: string;
  embed_url: string;
  embed_url_tmdb?: string | null;
  quality?: string | null;
  poster?: string | null;
}

export interface VidSrcLatestEpisodeItem {
  imdb_id: string | null;
  tmdb_id: string | null;
  show_title: string;
  season: string | number;
  episode: string | number;
  embed_url: string;
  embed_url_tmdb?: string | null;
  quality?: string | null;
  time_added?: string | null;
  poster?: string | null;
}

export interface VidSrcFeedResponse<TItem> {
  result: TItem[];
  pages: number;
}

export interface EmbedPlaybackOptions {
  autoplay?: boolean;
  autonext?: boolean;
  startAt?: number;
  subtitleLanguages?: readonly LocaleCode[];
  customSubtitleUrl?: string;
  customSubtitleLabel?: string;
}

export type PlayerControlAction =
  | 'play'
  | 'pause'
  | 'mute'
  | 'unmute'
  | 'seek+10'
  | 'seek-10'
  | `seek${number}`
  | 'rate'
  | `rate${number}`
  | 'rate+'
  | 'rate-';

export interface ParsedPlayerEvent {
  event: string;
  currentTime?: number;
  duration?: number;
}

export interface StreamEmbedProvider {
  readonly id: string;
  readonly label: string;
  getMovieInfo(id: string): Promise<VidSrcMovieInfo | null>;
  getTvInfo(id: string): Promise<VidSrcTvInfo | null>;
  getEpisodeInfo(
    id: string,
    season: number,
    episode: number
  ): Promise<VidSrcEpisodeInfo | null>;
  getLatestMovies(page?: number): Promise<VidSrcFeedResponse<VidSrcLatestMovieItem>>;
  getLatestTvShows(page?: number): Promise<VidSrcFeedResponse<VidSrcLatestTvItem>>;
  getLatestEpisodes(page?: number): Promise<VidSrcFeedResponse<VidSrcLatestEpisodeItem>>;
  getIds(kind: VidSrcIdListKind): Promise<string[]>;
  buildMovieEmbedUrl(id: string, options?: EmbedPlaybackOptions): string;
  buildTvEmbedUrl(
    id: string,
    season: number,
    episode: number,
    options?: EmbedPlaybackOptions
  ): string;
  clearCache(): void;
}
