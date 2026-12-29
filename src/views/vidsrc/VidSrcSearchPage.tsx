import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { api, getToken } from '../../services/api';
import {
  buildTmdbImageUrl,
  formatRatingScore,
  type TmdbMediaCard,
} from '../../utils/onlineMoviesHelpers';
import {
  deduplicateMetadataItems,
  netmirrorMetadataProvider,
  type MetadataSearchItem,
} from '../../lib/providers/metadata';
import { vidsrcProvider, type VidSrcIdListKind } from '../../lib/providers/vidsrc';
import { VidSrcPosterCard } from '../../components/vidsrc/VidSrcPosterCard';
import { VidSrcShell } from '../../components/vidsrc/VidSrcShell';

type SearchMode = 'ids' | 'netmirror' | 'tmdb';
type TypeFilter = 'all' | 'movie' | 'tv';

interface IdMatchItem {
  id: string;
  mediaType: 'movie' | 'tv';
  sourceKind: VidSrcIdListKind;
}

export const VidSrcSearchPage: React.FC = () => {
  const { t } = useAppSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const hasAuthToken = Boolean(getToken());

  const initialQuery = searchParams.get('q') || '';
  const initialProvider = searchParams.get('provider');
  const [queryInput, setQueryInput] = useState<string>(initialQuery);
  const [debouncedInput, setDebouncedInput] = useState<string>(initialQuery.trim());
  const [mode, setMode] = useState<SearchMode>(() => {
    if (initialProvider === 'netmirror') return 'netmirror';
    if (hasAuthToken && (!initialQuery || !/^(?:tt)?\d+$/i.test(initialQuery.trim()))) return 'tmdb';
    return 'ids';
  });
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  // Imported ID index state
  const [idCatalog, setIdCatalog] = useState<IdMatchItem[]>([]);
  const [loadingIds, setLoadingIds] = useState<boolean>(false);
  const [idError, setIdError] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(24);

  // Server 2 NetMirror metadata search state
  const [netmirrorResults, setNetmirrorResults] = useState<MetadataSearchItem[]>([]);
  const [loadingNetmirror, setLoadingNetmirror] = useState<boolean>(false);
  const [netmirrorError, setNetmirrorError] = useState<string | null>(null);
  const [netmirrorRetryTick, setNetmirrorRetryTick] = useState<number>(0);

  // Authenticated TMDB title search state
  const [tmdbResults, setTmdbResults] = useState<TmdbMediaCard[]>([]);
  const [loadingTmdb, setLoadingTmdb] = useState<boolean>(false);
  const [tmdbError, setTmdbError] = useState<string | null>(null);

  const activeUrlQuery = (searchParams.get('q') || '').trim();

  // Debounce live typing cleanly for Server 2 NetMirror / TMDB
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedInput(queryInput.replace(/\s+/g, ' ').trim());
    }, 340);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    if (activeUrlQuery) {
      setQueryInput(activeUrlQuery);
      setDebouncedInput(activeUrlQuery);
    }
    setVisibleLimit(24);
  }, [activeUrlQuery]);

  const activeQuery =
    mode === 'ids' ? activeUrlQuery : debouncedInput || activeUrlQuery;

  // Load ID lists only when ID mode is active (do not strand loadingIds when switching tabs)
  useEffect(() => {
    if (mode !== 'ids' || idCatalog.length > 0) return;
    let active = true;
    setLoadingIds(true);
    setIdError(null);

    Promise.all([
      vidsrcProvider.getIds('movie_tmdb'),
      vidsrcProvider.getIds('tv_tmdb'),
      vidsrcProvider.getIds('movie_imdb'),
      vidsrcProvider.getIds('tv_imdb'),
    ])
      .then(([movTmdb, tvTmdb, movImdb, tvImdb]) => {
        if (!active) return;
        const combined: IdMatchItem[] = [
          ...movTmdb.map((id) => ({ id, mediaType: 'movie' as const, sourceKind: 'movie_tmdb' as const })),
          ...tvTmdb.map((id) => ({ id, mediaType: 'tv' as const, sourceKind: 'tv_tmdb' as const })),
          ...movImdb.map((id) => ({ id, mediaType: 'movie' as const, sourceKind: 'movie_imdb' as const })),
          ...tvImdb.map((id) => ({ id, mediaType: 'tv' as const, sourceKind: 'tv_imdb' as const })),
        ];
        setIdCatalog(combined);
      })
      .catch(() => {
        if (active) setIdError(t.home.feedError);
      })
      .finally(() => {
        setLoadingIds(false);
      });

    return () => {
      active = false;
    };
  }, [mode, idCatalog.length, t.home.feedError]);

  // Query Server 2 NetMirror metadata API with debouncing + AbortController cancellation
  useEffect(() => {
    if (mode !== 'netmirror' || !activeQuery) {
      setNetmirrorResults([]);
      setNetmirrorError(null);
      setLoadingNetmirror(false);
      return;
    }
    const controller = new AbortController();
    setLoadingNetmirror(true);
    setNetmirrorError(null);

    netmirrorMetadataProvider
      .search({
        query: activeQuery,
        mediaType: typeFilter,
        limit: 12,
        signal: controller.signal,
      })
      .then((bundle) => {
        if (controller.signal.aborted) return;
        setNetmirrorResults(deduplicateMetadataItems(bundle.results));
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setNetmirrorResults([]);
        setNetmirrorError(err instanceof Error ? err.message : t.home.feedError);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingNetmirror(false);
      });

    return () => {
      controller.abort();
    };
  }, [mode, activeQuery, typeFilter, netmirrorRetryTick, t.home.feedError]);

  // Query TMDB via Movbee backend if selected and user is authenticated
  useEffect(() => {
    if (mode !== 'tmdb' || !hasAuthToken || !activeQuery) {
      setTmdbResults([]);
      return;
    }
    let cancelled = false;
    setLoadingTmdb(true);
    setTmdbError(null);

    api
      .searchOnlineMovies({ q: activeQuery, mediaType: typeFilter, page: 1 })
      .then((res) => {
        if (!cancelled) {
          setTmdbResults(Array.isArray(res?.results) ? res.results : []);
        }
      })
      .catch(() => {
        if (!cancelled) setTmdbError(t.home.feedError);
      })
      .finally(() => {
        if (!cancelled) setLoadingTmdb(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, hasAuthToken, activeQuery, typeFilter, t.home.feedError]);

  const filteredIds = useMemo(() => {
    if (!activeQuery) return [];
    const needle = activeQuery.toLowerCase();
    const matches = idCatalog.filter((entry) => {
      if (typeFilter !== 'all' && entry.mediaType !== typeFilter) return false;
      return entry.id.toLowerCase().includes(needle);
    });
    const score = (id: string): number => {
      const lower = id.toLowerCase();
      if (lower === needle) return 0;
      if (lower.startsWith(needle)) return 1;
      return 2;
    };
    matches.sort((a, b) => score(a.id) - score(b.id));
    return matches;
  }, [idCatalog, activeQuery, typeFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = queryInput.replace(/\s+/g, ' ').trim();
    setDebouncedInput(clean);
    if (clean) {
      const nextParams: Record<string, string> = { q: clean };
      if (mode === 'netmirror') nextParams.provider = 'netmirror';
      setSearchParams(nextParams);
    } else {
      setSearchParams({});
    }
  };

  return (
    <VidSrcShell>
      <div className="space-y-6">
        <header className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
            {t.search.title}
          </h1>
          <p className="text-sm text-[var(--mb-text-secondary)]">{t.search.subtitle}</p>
        </header>

        <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 sm:p-5 space-y-4">
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[var(--mb-text-placeholder)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={t.search.inputPlaceholder}
                aria-label={t.search.inputPlaceholder}
                className="w-full h-10 ps-10 pe-3 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:outline-none focus:border-[var(--mb-accent-control)]"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-sm font-semibold"
            >
              {t.search.buttonLabel}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Search Source Tabs */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="search-tab-ids"
                onClick={() => setMode('ids')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  mode === 'ids'
                    ? 'bg-[var(--mb-accent-soft)] border-[var(--mb-accent-control)] text-[var(--mb-accent-control)]'
                    : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]'
                }`}
              >
                {t.search.tabCatalogIds}
              </button>
              <button
                type="button"
                data-testid="search-tab-netmirror"
                onClick={() => setMode('netmirror')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  mode === 'netmirror'
                    ? 'bg-[var(--mb-brand-soft)] border-[var(--mb-accent-primary)]/40 text-[var(--mb-accent-primary)]'
                    : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]'
                }`}
              >
                {t.search.tabNetMirror}
              </button>
              <button
                type="button"
                data-testid="search-tab-tmdb"
                onClick={() => setMode('tmdb')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  mode === 'tmdb'
                    ? 'bg-[var(--mb-accent-soft)] border-[var(--mb-accent-control)] text-[var(--mb-accent-control)]'
                    : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]'
                }`}
              >
                {t.search.tabTmdb}
              </button>
            </div>

            {/* Type Filter */}
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['all', t.search.mediaTypeAll],
                  ['movie', t.search.mediaTypeMovies],
                  ['tv', t.search.mediaTypeTv],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTypeFilter(val)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                    typeFilter === val
                      ? 'bg-[var(--mb-brand-soft)] border-[var(--mb-accent-primary)]/40 text-[var(--mb-accent-primary)]'
                      : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Results */}
        {mode === 'tmdb' && !hasAuthToken ? (
          <div className="rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-6 text-center space-y-3">
            <p className="text-sm text-[var(--mb-text-secondary)]">{t.search.tmdbRequiresAuth}</p>
            <Link
              to="/login?redirect=%2Fsearch"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-[var(--mb-accent-control)] text-white text-xs font-semibold"
            >
              {t.nav.signIn}
            </Link>
          </div>
        ) : !activeQuery ? (
          <p className="text-sm text-[var(--mb-text-muted)] text-center py-8">
            {t.search.enterQueryPrompt}
          </p>
        ) : mode === 'ids' ? (
          loadingIds ? (
            <p className="text-sm text-[var(--mb-text-muted)] py-6">{t.search.loadingIds}</p>
          ) : idError ? (
            <p className="text-sm text-[var(--mb-status-error)] py-6">{idError}</p>
          ) : filteredIds.length === 0 ? (
            <p className="text-sm text-[var(--mb-text-muted)] text-center py-8">
              {t.search.noMatches}
            </p>
          ) : (
            <div className="space-y-4">
              <p className="text-xs font-medium text-[var(--mb-text-muted)]">
                {filteredIds.length.toLocaleString()} {t.search.resultsCount}
              </p>
              <div className="flex flex-wrap gap-3.5">
                {filteredIds.slice(0, visibleLimit).map((item) => (
                  <VidSrcPosterCard
                    key={`${item.sourceKind}-${item.id}`}
                    id={item.id}
                    mediaType={item.mediaType}
                    title={item.id}
                    to={
                      item.mediaType === 'tv'
                        ? `/tv/${encodeURIComponent(item.id)}`
                        : `/movie/${encodeURIComponent(item.id)}`
                    }
                  />
                ))}
              </div>
              {visibleLimit < filteredIds.length && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + 24)}
                  className="px-4 py-2 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] text-xs font-semibold text-[var(--mb-text-primary)]"
                >
                  {t.search.loadMore}
                </button>
              )}
            </div>
          )
        ) : mode === 'netmirror' ? (
          loadingNetmirror ? (
            <div className="flex flex-wrap gap-3.5 py-2" data-testid="netmirror-search-loading">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="w-40 sm:w-44 aspect-[2/3] rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] animate-pulse"
                />
              ))}
            </div>
          ) : netmirrorError ? (
            <div
              data-testid="netmirror-search-error"
              className="rounded-xl border border-[var(--mb-status-error-border)] bg-[var(--mb-status-error-bg)] p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--mb-status-error)]"
            >
              <span>{netmirrorError}</span>
              <button
                type="button"
                onClick={() => setNetmirrorRetryTick((n) => n + 1)}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--mb-accent-primary)] text-white text-xs font-semibold"
              >
                {t.search.retrySearch}
              </button>
            </div>
          ) : netmirrorResults.length === 0 ? (
            <p
              data-testid="netmirror-search-empty"
              className="text-sm text-[var(--mb-text-muted)] text-center py-8"
            >
              {t.search.noMatches}
            </p>
          ) : (
            <div className="space-y-4" data-testid="netmirror-search-results">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--mb-text-muted)]">
                  {netmirrorResults.length} {t.search.resultsCount} · {t.search.tabNetMirror}
                </p>
                <p className="text-[11px] text-[var(--mb-text-muted)]">
                  {t.search.netmirrorSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap gap-3.5">
                {netmirrorResults.map((item) => {
                  const navId =
                    item.id !== null ? String(item.id) : item.imdbId || item.title;
                  return (
                    <VidSrcPosterCard
                      key={`nm-${item.mediaType}-${navId}-${item.year ?? ''}`}
                      id={navId}
                      mediaType={item.mediaType}
                      title={item.title}
                      poster={item.imageUrl}
                      quality={item.imdbId || item.rawType}
                      rating={item.rating}
                      year={item.year}
                      enrichOnVisible={!item.imageUrl}
                      to={
                        item.mediaType === 'tv'
                          ? `/tv/${encodeURIComponent(navId)}`
                          : `/movie/${encodeURIComponent(navId)}`
                      }
                    />
                  );
                })}
              </div>
            </div>
          )
        ) : loadingTmdb ? (
          <p className="text-sm text-[var(--mb-text-muted)] py-6">{t.common.loading}</p>
        ) : tmdbError ? (
          <p className="text-sm text-[var(--mb-status-error)] py-6">{tmdbError}</p>
        ) : tmdbResults.length === 0 ? (
          <p className="text-sm text-[var(--mb-text-muted)] text-center py-8">{t.search.noMatches}</p>
        ) : (
          <div className="space-y-4">
            <p className="text-xs font-medium text-[var(--mb-text-muted)]">
              {tmdbResults.length} {t.search.resultsCount}
            </p>
            <div className="flex flex-wrap gap-3.5">
              {tmdbResults.map((item) => {
                const tmdbPoster = buildTmdbImageUrl(item.posterPath, 'w342');
                const ratingStr = formatRatingScore(item.voteAverage);
                return (
                  <VidSrcPosterCard
                    key={`tmdb-${item.mediaType}-${item.tmdbId}`}
                    id={String(item.tmdbId)}
                    mediaType={item.mediaType}
                    title={item.title}
                    poster={tmdbPoster}
                    year={item.releaseYear ? Number(item.releaseYear) : null}
                    rating={ratingStr ? Number(ratingStr) : item.voteAverage}
                    enrichOnVisible={!tmdbPoster}
                    to={
                      item.mediaType === 'tv'
                        ? `/tv/${encodeURIComponent(String(item.tmdbId))}`
                        : `/movie/${encodeURIComponent(String(item.tmdbId))}`
                    }
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </VidSrcShell>
  );
};
