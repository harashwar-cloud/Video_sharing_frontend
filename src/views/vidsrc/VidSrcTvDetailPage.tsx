import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Play, Settings, Star, Tv } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { api, getToken } from '../../services/api';
import { buildTmdbImageUrl } from '../../utils/onlineMoviesHelpers';
import { buildTvProgressKey, getSavedProgressSeconds } from '../../lib/progress';
import {
  sanitizeTmdbPosterUrl,
  vidsrcProvider,
  type VidSrcTvInfo,
} from '../../lib/providers/vidsrc';
import { VidSrcShell } from '../../components/vidsrc/VidSrcShell';

export const VidSrcTvDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const { t } = useAppSettings();

  const [info, setInfo] = useState<VidSrcTvInfo | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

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

    const isNumericTmdb = /^\d+$/.test(cleanId);
    const tmdbPromise =
      getToken() && isNumericTmdb
        ? api.getOnlineTvDetails(Number(cleanId)).catch(() => null)
        : Promise.resolve(null);

    Promise.all([vidsrcProvider.getTvInfo(cleanId).catch(() => null), tmdbPromise])
      .then(([res, tmdbRes]) => {
        if (cancelled) return;
        if (res) {
          const fallbackPoster = buildTmdbImageUrl(tmdbRes?.posterPath, 'w500');
          setInfo({
            ...res,
            poster: res.poster || fallbackPoster,
            year: res.year ?? (tmdbRes?.releaseYear ? Number(tmdbRes.releaseYear) : null),
            imdb_rating: res.imdb_rating ?? tmdbRes?.voteAverage ?? null,
          });
          setNotFound(false);
          const firstSeason = res.seasons?.[0]?.season ?? 1;
          setSelectedSeason(firstSeason);
        } else if (tmdbRes && Array.isArray(tmdbRes.seasons) && tmdbRes.seasons.length > 0) {
          const mappedSeasons = tmdbRes.seasons
            .filter((s) => s.episodeCount > 0)
            .map((s) => ({
              season: s.seasonNumber,
              episodes: s.episodeCount,
              first_episode: 1,
              last_episode: s.episodeCount,
              quality: 'HD',
            }));
          const fallbackSeasons = mappedSeasons.length > 0
            ? mappedSeasons
            : [{ season: 1, episodes: 1, first_episode: 1, last_episode: 1, quality: 'HD' }];
          setInfo({
            status_code: 200,
            type: 'tv',
            imdb_id: null,
            tmdb_id: String(tmdbRes.tmdbId),
            title: tmdbRes.title,
            year: tmdbRes.releaseYear ? Number(tmdbRes.releaseYear) : null,
            imdb_rating: tmdbRes.voteAverage ?? null,
            poster: buildTmdbImageUrl(tmdbRes.posterPath, 'w500'),
            seasons: fallbackSeasons,
            total_episodes: fallbackSeasons.reduce((acc, s) => acc + s.episodes, 0),
          });
          setNotFound(false);
          setSelectedSeason(fallbackSeasons[0].season);
        } else {
          setInfo(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const activeSeasonObj = useMemo(() => {
    if (!info?.seasons?.length) return null;
    return info.seasons.find((s) => s.season === selectedSeason) ?? info.seasons[0];
  }, [info, selectedSeason]);

  const episodeNumbers = useMemo(() => {
    if (!activeSeasonObj) return [];
    const start = Math.max(1, activeSeasonObj.first_episode || 1);
    const count = Math.max(0, activeSeasonObj.episodes || 0);
    const end = Math.max(activeSeasonObj.last_episode || 0, start + count - 1);
    const list: number[] = [];
    for (let ep = start; ep <= end; ep += 1) {
      list.push(ep);
    }
    return list;
  }, [activeSeasonObj]);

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
          <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4 animate-pulse">
            <div className="h-44 rounded-xl bg-[var(--mb-bg-elevated)]" />
            <div className="h-10 w-48 rounded-xl bg-[var(--mb-bg-elevated)]" />
          </div>
        )}

        {!loading && notFound && (
          <section
            data-testid="vidsrc-not-available"
            className="rounded-2xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-8 text-center max-w-lg mx-auto space-y-3"
          >
            <AlertCircle className="w-10 h-10 text-[var(--mb-status-warning)] mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--mb-text-primary)]">{t.common.notAvailable}</h1>
            <p className="text-sm text-[var(--mb-text-secondary)]">{t.common.notAvailableDescription}</p>
            <Link
              to="/movies"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--mb-accent-control)] text-white text-sm font-semibold"
            >
              {t.nav.backToMovies}
            </Link>
          </section>
        )}

        {!loading && !notFound && info && (
          <>
            {/* Show Header */}
            <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 sm:p-8 flex flex-col sm:flex-row gap-6 items-start">
              <div className="w-40 sm:w-48 aspect-[2/3] shrink-0 rounded-xl overflow-hidden bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)]">
                {posterUrl ? (
                  <img src={posterUrl} alt={info.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[var(--mb-text-muted)] p-4 text-center">
                    <Tv className="w-8 h-8 mb-2 opacity-60" aria-hidden="true" />
                    <span className="text-xs font-medium">{info.title}</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--mb-accent-soft)] text-[var(--mb-accent-control)] text-xs font-semibold">
                    {t.common.tvSeries}
                  </span>
                  {info.year && (
                    <span className="px-2.5 py-1 rounded-full bg-[var(--mb-bg-elevated)] text-[var(--mb-text-secondary)] text-xs font-medium">
                      {info.year}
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

                <p className="text-sm text-[var(--mb-text-secondary)]">
                  {info.seasons.length} {t.common.seasons} · {info.total_episodes} {t.tv.totalEpisodes}
                </p>

                <div className="pt-2">
                  <Link
                    to="/settings"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-xs font-semibold text-[var(--mb-text-primary)]"
                  >
                    <Settings className="w-4 h-4" aria-hidden="true" />
                    <span>{t.common.openSettings}</span>
                  </Link>
                </div>
              </div>
            </section>

            {/* Season Dropdown + Episode Grid */}
            <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-[var(--mb-text-primary)]">
                  {t.tv.episodeGridHeading}
                </h2>

                <div className="flex flex-wrap items-center gap-3">
                  {activeSeasonObj?.quality && (
                    <span className="px-2.5 py-1 rounded-full bg-[var(--mb-brand-soft)] text-[var(--mb-accent-primary)] text-xs font-semibold">
                      {t.tv.seasonQuality}: {activeSeasonObj.quality}
                    </span>
                  )}

                  <label className="flex items-center gap-2 text-xs font-medium text-[var(--mb-text-secondary)]">
                    <span>{t.tv.selectSeason}</span>
                    <select
                      aria-label={t.tv.selectSeason}
                      value={activeSeasonObj?.season ?? selectedSeason}
                      onChange={(e) => setSelectedSeason(Number(e.target.value))}
                      className="rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm font-medium text-[var(--mb-text-primary)]"
                    >
                      {info.seasons.map((s) => (
                        <option key={s.season} value={s.season}>
                          {t.common.season} {s.season} ({s.episodes} {t.common.episodes})
                          {s.quality ? ` · ${s.quality}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {episodeNumbers.map((ep) => {
                  const sNum = activeSeasonObj?.season ?? selectedSeason;
                  const saved = getSavedProgressSeconds(buildTvProgressKey(id, sNum, ep));
                  return (
                    <Link
                      key={`s${sNum}-e${ep}`}
                      to={`/watch/tv/${encodeURIComponent(id)}/${sNum}/${ep}`}
                      className="group rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-accent-control)] p-3.5 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
                          {t.common.episodeLabel} {ep}
                        </p>
                        <p className="text-[11px] text-[var(--mb-text-muted)]">
                          {t.common.seasonEpisodeShort
                            .replace('{s}', String(sNum))
                            .replace('{e}', String(ep))}
                          {saved > 0 ? ` · ${t.common.resume}` : ''}
                        </p>
                      </div>
                      <Play
                        className="w-4 h-4 shrink-0 text-[var(--mb-accent-primary)] group-hover:scale-110 transition-transform"
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </VidSrcShell>
  );
};
