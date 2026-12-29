import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { RefreshCw, Search, Settings, Sparkles } from 'lucide-react';
import { isMovbeeDesktopApp, resolveInitialServerSelection } from '../../lib/desktopBridge';
import { useAppSettings } from '../../context/SettingsContext';
import { api, getToken } from '../../services/api';
import {
  buildTmdbImageUrl,
  formatRatingScore,
  type OnlineMoviesConfig,
  type TmdbHomeFeed,
  type TmdbMediaCard,
} from '../../utils/onlineMoviesHelpers';
import {
  vidsrcProvider,
  type VidSrcLatestEpisodeItem,
  type VidSrcLatestMovieItem,
  type VidSrcLatestTvItem,
} from '../../lib/providers/vidsrc';
import { VidSrcPosterCard } from '../../components/vidsrc/VidSrcPosterCard';
import { VidSrcShell } from '../../components/vidsrc/VidSrcShell';
import { NetMirrorEmbedView } from '../../components/vidsrc/NetMirrorEmbedView';

export const VidSrcHomePage: React.FC = () => {
  const { t } = useAppSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const [query, setQuery] = useState('');
  const [movies, setMovies] = useState<VidSrcLatestMovieItem[]>([]);
  const [tvShows, setTvShows] = useState<VidSrcLatestTvItem[]>([]);
  const [episodes, setEpisodes] = useState<VidSrcLatestEpisodeItem[]>([]);
  const [tmdbConfig, setTmdbConfig] = useState<OnlineMoviesConfig | null>(null);
  const [tmdbFeed, setTmdbFeed] = useState<TmdbHomeFeed | null>(null);
  const isDesktop = isMovbeeDesktopApp();
  const hasAuthToken = Boolean(getToken());
  const [activeServer, setActiveServer] = useState<'server1' | 'server2'>(() =>
    isDesktop ? 'server2' : resolveInitialServerSelection(location.search)
  );

  useEffect(() => {
    if (isDesktop || resolveInitialServerSelection(location.search) === 'server2') {
      setActiveServer('server2');
    }
  }, [isDesktop, location.search]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  useEffect(() => {
    if (isDesktop) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    const vidsrcTask = Promise.allSettled([
      vidsrcProvider.getLatestMovies(1),
      vidsrcProvider.getLatestTvShows(1),
      vidsrcProvider.getLatestEpisodes(1),
    ]);
    const tmdbTask = hasAuthToken
      ? Promise.allSettled([api.getOnlineMoviesConfig(), api.getOnlineMoviesHome()])
      : Promise.resolve(null);

    Promise.all([vidsrcTask, tmdbTask])
      .then(([vidsrcSettled, tmdbSettled]) => {
        if (cancelled) return;
        const [moviesRes, tvRes, episodesRes] = vidsrcSettled;
        const nextMovies =
          moviesRes.status === 'fulfilled' && Array.isArray(moviesRes.value?.result)
            ? moviesRes.value.result
            : [];
        const nextTv =
          tvRes.status === 'fulfilled' && Array.isArray(tvRes.value?.result)
            ? tvRes.value.result
            : [];
        const nextEpisodes =
          episodesRes.status === 'fulfilled' && Array.isArray(episodesRes.value?.result)
            ? episodesRes.value.result
            : [];
        setMovies(nextMovies);
        setTvShows(nextTv);
        setEpisodes(nextEpisodes);

        let tmdbLoaded = false;
        if (tmdbSettled) {
          const [cfgRes, feedRes] = tmdbSettled;
          if (cfgRes.status === 'fulfilled') {
            setTmdbConfig(cfgRes.value);
          }
          if (feedRes.status === 'fulfilled' && feedRes.value) {
            setTmdbFeed(feedRes.value);
            const secs = feedRes.value.sections;
            tmdbLoaded = Boolean(
              secs &&
                ((Array.isArray(secs.trending) && secs.trending.length > 0) ||
                  (Array.isArray(secs.popularMovies) && secs.popularMovies.length > 0) ||
                  (Array.isArray(secs.popularTv) && secs.popularTv.length > 0))
            );
          }
        }

        const vidsrcFailedAll =
          moviesRes.status === 'rejected' &&
          tvRes.status === 'rejected' &&
          episodesRes.status === 'rejected';
        if (vidsrcFailedAll && !tmdbLoaded) {
          setError(t.home.feedError);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isDesktop, hasAuthToken, refreshTick, t.home.feedError]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    navigate(clean ? `/search?q=${encodeURIComponent(clean)}` : '/search');
  };

  if (isDesktop) {
    return (
      <VidSrcShell>
        <NetMirrorEmbedView />
      </VidSrcShell>
    );
  }

  return (
    <VidSrcShell>
      <div className="space-y-8">
        {/* Server Switcher */}
        <div
          role="tablist"
          aria-label="Streaming server"
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeServer === 'server1'}
            data-testid="home-server-tab-vidsrc"
            onClick={() => setActiveServer('server1')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeServer === 'server1'
                ? 'bg-[var(--mb-accent-primary)] text-white'
                : 'text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
            }`}
          >
            {t.player.server1Label}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeServer === 'server2'}
            data-testid="home-server-tab-netmirror"
            onClick={() => setActiveServer('server2')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeServer === 'server2'
                ? 'bg-[var(--mb-accent-control)] text-white'
                : 'text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
            }`}
          >
            {t.player.server2Label}
          </button>
        </div>

        {activeServer === 'server2' ? (
          <NetMirrorEmbedView onSwitchToServer1={() => setActiveServer('server1')} />
        ) : (
        <>
        {/* Header & Search Banner */}
        <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--mb-brand-soft)] text-[var(--mb-accent-primary)] text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.home.badge}</span>
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
                {t.home.title}
              </h1>
              <p className="text-sm text-[var(--mb-text-secondary)]">
                {t.home.subtitle}
              </p>
            </div>

            <Link
              to="/settings"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-xs font-semibold text-[var(--mb-text-primary)] hover:border-[var(--mb-border-strong)]"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              <span>{t.common.openSettings}</span>
            </Link>
          </div>

          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5 max-w-2xl">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[var(--mb-text-placeholder)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.home.searchPlaceholder}
                aria-label={t.home.searchPlaceholder}
                className="w-full h-10 ps-10 pe-3 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:outline-none focus:border-[var(--mb-accent-control)]"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-sm font-semibold transition-colors"
            >
              {t.home.searchButton}
            </button>
          </form>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--mb-status-error-border)] bg-[var(--mb-status-error-bg)] px-4 py-3 flex items-center justify-between gap-3 text-sm text-[var(--mb-status-error)]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRefreshTick((v) => v + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.home.retry}</span>
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-6" aria-busy="true" aria-label={t.home.loadingFeed}>
            {[0, 1, 2].map((rail) => (
              <div key={rail} className="space-y-3">
                <div className="h-5 w-44 rounded bg-[var(--mb-bg-elevated)]" />
                <div className="flex gap-3 overflow-hidden">
                  {[0, 1, 2, 3, 4, 5].map((card) => (
                    <div
                      key={card}
                      className="w-40 sm:w-44 aspect-[2/3] shrink-0 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)]"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Environment-Configured TMDB Catalog Rails (served securely via backend proxy) */}
            {tmdbFeed &&
              (
                [
                  {
                    key: 'tmdb-trending',
                    title: 'Trending Now (TMDB)',
                    items: Array.isArray(tmdbFeed.sections?.trending) ? tmdbFeed.sections.trending : [],
                  },
                  {
                    key: 'tmdb-popular-movies',
                    title: 'Popular Movies (TMDB)',
                    items: Array.isArray(tmdbFeed.sections?.popularMovies)
                      ? tmdbFeed.sections.popularMovies
                      : [],
                  },
                  {
                    key: 'tmdb-top-rated',
                    title: 'Top Rated Movies (TMDB)',
                    items: Array.isArray(tmdbFeed.sections?.topRatedMovies)
                      ? tmdbFeed.sections.topRatedMovies
                      : [],
                  },
                  {
                    key: 'tmdb-popular-tv',
                    title: 'Popular TV Series (TMDB)',
                    items: Array.isArray(tmdbFeed.sections?.popularTv)
                      ? tmdbFeed.sections.popularTv
                      : [],
                  },
                ] as const
              ).map((rail) =>
                rail.items.length > 0 ? (
                  <section key={rail.key} className="space-y-3" aria-label={rail.title}>
                    <h2 className="text-base sm:text-lg font-bold text-[var(--mb-text-primary)]">
                      {rail.title}
                    </h2>
                    <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x">
                      {rail.items.slice(0, 16).map((item: TmdbMediaCard) => {
                        const tmdbImg = buildTmdbImageUrl(
                          item.posterPath,
                          'w342',
                          tmdbConfig?.imageBaseUrl
                        );
                        const ratingScore = formatRatingScore(item.voteAverage);
                        const numericRating = ratingScore ? Number(ratingScore) : null;
                        return (
                          <VidSrcPosterCard
                            key={`${rail.key}-${item.mediaType}-${item.tmdbId}`}
                            id={String(item.tmdbId)}
                            mediaType={item.mediaType}
                            title={item.title}
                            poster={tmdbImg}
                            rating={numericRating}
                            year={item.releaseYear ? Number(item.releaseYear) : null}
                            enrichOnVisible={false}
                            to={
                              item.mediaType === 'tv'
                                ? `/tv/${encodeURIComponent(String(item.tmdbId))}`
                                : `/movie/${encodeURIComponent(String(item.tmdbId))}`
                            }
                          />
                        );
                      })}
                    </div>
                  </section>
                ) : null
              )}

            {/* Rail 1: Latest Movies */}
            <section className="space-y-3" aria-label={t.home.latestMovies}>
              <h2 className="text-base sm:text-lg font-bold text-[var(--mb-text-primary)]">
                {t.home.latestMovies}
              </h2>
              {movies.length === 0 ? (
                <p className="text-sm text-[var(--mb-text-muted)]">{t.home.emptyFeed}</p>
              ) : (
                <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x">
                  {movies.map((item, idx) => {
                    const id = item.tmdb_id || item.imdb_id || '';
                    if (!id) return null;
                    return (
                      <VidSrcPosterCard
                        key={`mov-${id}-${idx}`}
                        id={id}
                        mediaType="movie"
                        title={item.title}
                        poster={item.poster}
                        quality={item.quality}
                        to={`/movie/${encodeURIComponent(id)}`}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* Rail 2: Latest TV Shows */}
            <section className="space-y-3" aria-label={t.home.latestTvShows}>
              <h2 className="text-base sm:text-lg font-bold text-[var(--mb-text-primary)]">
                {t.home.latestTvShows}
              </h2>
              {tvShows.length === 0 ? (
                <p className="text-sm text-[var(--mb-text-muted)]">{t.home.emptyFeed}</p>
              ) : (
                <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x">
                  {tvShows.map((item, idx) => {
                    const id = item.tmdb_id || item.imdb_id || '';
                    if (!id) return null;
                    return (
                      <VidSrcPosterCard
                        key={`tv-${id}-${idx}`}
                        id={id}
                        mediaType="tv"
                        title={item.title}
                        poster={item.poster}
                        quality={item.quality}
                        to={`/tv/${encodeURIComponent(id)}`}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* Rail 3: Latest Episodes */}
            <section className="space-y-3" aria-label={t.home.latestEpisodes}>
              <h2 className="text-base sm:text-lg font-bold text-[var(--mb-text-primary)]">
                {t.home.latestEpisodes}
              </h2>
              {episodes.length === 0 ? (
                <p className="text-sm text-[var(--mb-text-muted)]">{t.home.emptyFeed}</p>
              ) : (
                <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x">
                  {episodes.map((item, idx) => {
                    const id = item.tmdb_id || item.imdb_id || '';
                    if (!id) return null;
                    const seasonNum = Math.max(0, Number(item.season) || 1);
                    const episodeNum = Math.max(1, Number(item.episode) || 1);
                    return (
                      <VidSrcPosterCard
                        key={`ep-${id}-${seasonNum}-${episodeNum}-${idx}`}
                        id={id}
                        mediaType="tv"
                        title={item.show_title}
                        poster={item.poster}
                        quality={item.quality}
                        season={seasonNum}
                        episode={episodeNum}
                        to={`/watch/tv/${encodeURIComponent(id)}/${seasonNum}/${episodeNum}`}
                      />
                    );
                  })}
                </div>
              )}
            </section>
            {tmdbFeed && (
              <p className="text-[11px] text-[var(--mb-text-muted)] pt-2 border-t border-[var(--mb-border-subtle)]">
                {tmdbFeed.attribution || 'This product uses the TMDB API but is not endorsed or certified by TMDB.'}
              </p>
            )}
          </div>
        )}
        </>
        )}
      </div>
    </VidSrcShell>
  );
};
