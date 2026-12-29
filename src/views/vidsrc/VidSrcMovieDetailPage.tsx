import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Film, Play, Settings, Star } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { api, getToken } from '../../services/api';
import { buildTmdbImageUrl } from '../../utils/onlineMoviesHelpers';
import { buildMovieProgressKey, getSavedProgressSeconds } from '../../lib/progress';
import {
  sanitizeTmdbPosterUrl,
  vidsrcProvider,
  type VidSrcMovieInfo,
} from '../../lib/providers/vidsrc';
import { VidSrcShell } from '../../components/vidsrc/VidSrcShell';

export const VidSrcMovieDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const { t } = useAppSettings();

  const [info, setInfo] = useState<VidSrcMovieInfo | null>(null);
  const [tmdbOverview, setTmdbOverview] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cleanId = id.trim();
    if (!cleanId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError(null);
    setTmdbOverview(null);

    const isNumericTmdb = /^\d+$/.test(cleanId);
    const tmdbPromise =
      getToken() && isNumericTmdb
        ? api.getOnlineMovieDetails(Number(cleanId)).catch(() => null)
        : Promise.resolve(null);

    Promise.all([vidsrcProvider.getMovieInfo(cleanId).catch(() => null), tmdbPromise])
      .then(([res, tmdbRes]) => {
        if (cancelled) return;
        if (tmdbRes?.overview) {
          setTmdbOverview(tmdbRes.overview);
        }
        if (res) {
          const fallbackPoster = buildTmdbImageUrl(tmdbRes?.posterPath, 'w500');
          setInfo({
            ...res,
            poster: res.poster || fallbackPoster,
            year: res.year ?? (tmdbRes?.releaseYear ? Number(tmdbRes.releaseYear) : null),
            imdb_rating: res.imdb_rating ?? tmdbRes?.voteAverage ?? null,
          });
          setNotFound(false);
        } else if (tmdbRes) {
          setInfo({
            status_code: 200,
            type: 'movie',
            imdb_id: null,
            tmdb_id: String(tmdbRes.tmdbId),
            title: tmdbRes.title,
            year: tmdbRes.releaseYear ? Number(tmdbRes.releaseYear) : null,
            imdb_rating: tmdbRes.voteAverage ?? null,
            poster: buildTmdbImageUrl(tmdbRes.posterPath, 'w500'),
          });
          setNotFound(false);
        } else {
          setInfo(null);
          setNotFound(true);
          setError(t.common.notAvailableDescription);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, t.common.notAvailableDescription]);

  const savedSeconds = getSavedProgressSeconds(buildMovieProgressKey(id));
  const posterUrl = sanitizeTmdbPosterUrl(info?.poster);

  return (
    <VidSrcShell>
      <div className="space-y-6">
        <Link
          to="/movies"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-accent-primary)]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t.nav.backToMovies}</span>
        </Link>

        {loading && (
          <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 flex flex-col sm:flex-row gap-6 animate-pulse">
            <div className="w-44 aspect-[2/3] rounded-xl bg-[var(--mb-bg-elevated)] shrink-0" />
            <div className="flex-1 space-y-3 py-2">
              <div className="h-7 w-2/3 rounded bg-[var(--mb-bg-elevated)]" />
              <div className="h-4 w-1/3 rounded bg-[var(--mb-bg-elevated)]" />
              <div className="h-10 w-36 rounded-xl bg-[var(--mb-bg-elevated)]" />
            </div>
          </div>
        )}

        {!loading && notFound && (
          <section
            data-testid="vidsrc-not-available"
            className="rounded-2xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-8 text-center max-w-lg mx-auto space-y-3"
          >
            <AlertCircle className="w-10 h-10 text-[var(--mb-status-warning)] mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--mb-text-primary)]">{t.common.notAvailable}</h1>
            <p className="text-sm text-[var(--mb-text-secondary)]">
              {error || t.common.notAvailableDescription}
            </p>
            <Link
              to="/movies"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--mb-accent-control)] text-white text-sm font-semibold"
            >
              {t.nav.backToMovies}
            </Link>
          </section>
        )}

        {!loading && !notFound && info && (
          <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 sm:p-8 flex flex-col sm:flex-row gap-6 sm:gap-8 items-start">
            <div className="w-44 sm:w-52 aspect-[2/3] shrink-0 rounded-xl overflow-hidden bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)]">
              {posterUrl ? (
                <img src={posterUrl} alt={info.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-[var(--mb-text-muted)] p-4 text-center">
                  <Film className="w-8 h-8 mb-2 opacity-60" aria-hidden="true" />
                  <span className="text-xs font-medium">{info.title}</span>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-[var(--mb-brand-soft)] text-[var(--mb-accent-primary)] text-xs font-semibold">
                  {t.common.movie}
                </span>
                {info.year && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--mb-bg-elevated)] text-[var(--mb-text-secondary)] text-xs font-medium">
                    {t.common.year}: {info.year}
                  </span>
                )}
                {info.quality && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--mb-accent-soft)] text-[var(--mb-accent-control)] text-xs font-bold">
                    {t.common.quality}: {info.quality}
                  </span>
                )}
                {typeof info.imdb_rating === 'number' && info.imdb_rating > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 text-xs font-semibold">
                    <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>{t.common.rating} {info.imdb_rating.toFixed(1)}</span>
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[var(--mb-text-primary)]">
                {info.title}
              </h1>

              {tmdbOverview && (
                <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed max-w-2xl">
                  {tmdbOverview}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to={`/watch/movie/${encodeURIComponent(id)}`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-sm font-semibold transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>{savedSeconds > 0 ? t.common.resume : t.common.play}</span>
                </Link>

                <Link
                  to="/settings"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-sm font-semibold text-[var(--mb-text-primary)]"
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                  <span>{t.common.openSettings}</span>
                </Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </VidSrcShell>
  );
};
