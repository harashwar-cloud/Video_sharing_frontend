import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Star, Tv } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { sanitizeMetadataImageUrl } from '../../lib/providers/metadata';
import { sanitizeTmdbPosterUrl, vidsrcProvider } from '../../lib/providers/vidsrc';

interface VidSrcPosterCardProps {
  id: string;
  mediaType: 'movie' | 'tv';
  title: string;
  to: string;
  poster?: string | null;
  quality?: string | null;
  rating?: number | null;
  year?: number | null;
  season?: number;
  episode?: number;
  enrichOnVisible?: boolean;
}

export const VidSrcPosterCard: React.FC<VidSrcPosterCardProps> = ({
  id,
  mediaType,
  title,
  to,
  poster,
  quality,
  rating,
  year,
  season,
  episode,
  enrichOnVisible = true,
}) => {
  const { t } = useAppSettings();
  const cardRef = useRef<HTMLElement | null>(null);

  const [resolvedPoster, setResolvedPoster] = useState<string | null>(() =>
    sanitizeMetadataImageUrl(poster) ?? sanitizeTmdbPosterUrl(poster)
  );
  const [imageError, setImageError] = useState<boolean>(false);
  const [resolvedQuality, setResolvedQuality] = useState<string | null>(quality || null);
  const [resolvedRating, setResolvedRating] = useState<number | null>(rating ?? null);
  const [resolvedYear, setResolvedYear] = useState<number | null>(year ?? null);

  useEffect(() => {
    setResolvedPoster(sanitizeMetadataImageUrl(poster) ?? sanitizeTmdbPosterUrl(poster));
    setImageError(false);
  }, [poster]);

  useEffect(() => {
    if (!enrichOnVisible || resolvedPoster || !id) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();

        const fetchTask =
          mediaType === 'tv' && season !== undefined && episode !== undefined
            ? vidsrcProvider.getEpisodeInfo(id, season, episode)
            : mediaType === 'tv'
              ? vidsrcProvider.getTvInfo(id)
              : vidsrcProvider.getMovieInfo(id);

        fetchTask
          .then((info) => {
            if (cancelled || !info) return;
            const nextPoster = sanitizeTmdbPosterUrl(info.poster);
            if (nextPoster) setResolvedPoster(nextPoster);
            if (info.quality) setResolvedQuality(info.quality);
            if (typeof info.imdb_rating === 'number') setResolvedRating(info.imdb_rating);
            if (typeof info.year === 'number') setResolvedYear(info.year);
          })
          .catch(() => {});
      },
      { rootMargin: '120px' }
    );

    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [enrichOnVisible, resolvedPoster, id, mediaType, season, episode]);

  const badgeText =
    mediaType === 'tv' && season !== undefined && episode !== undefined
      ? t.common.seasonEpisodeShort
          .replace('{s}', String(season))
          .replace('{e}', String(episode))
      : mediaType === 'tv'
        ? t.common.tvSeries
        : t.common.movie;

  return (
    <article
      ref={cardRef}
      className="group w-40 sm:w-44 shrink-0 snap-start flex flex-col rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-strong)] overflow-hidden transition-colors"
    >
      <Link to={to} className="flex flex-col flex-1 focus:outline-none">
        <div className="relative aspect-[2/3] w-full bg-[var(--mb-bg-elevated)] overflow-hidden">
          {resolvedPoster && !imageError ? (
            <img
              src={resolvedPoster}
              alt={title}
              loading="lazy"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3 text-center text-[var(--mb-text-muted)]">
              {mediaType === 'tv' ? (
                <Tv className="w-7 h-7 opacity-60" aria-hidden="true" />
              ) : (
                <Film className="w-7 h-7 opacity-60" aria-hidden="true" />
              )}
              <span className="text-[11px] font-medium line-clamp-3">{title}</span>
            </div>
          )}

          <span className="absolute top-2 start-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-semibold border border-white/10">
            {badgeText}
          </span>

          {resolvedQuality && (
            <span className="absolute top-2 end-2 px-1.5 py-0.5 rounded-md bg-[var(--mb-accent-control)]/90 text-white text-[10px] font-bold">
              {resolvedQuality}
            </span>
          )}

          {typeof resolvedRating === 'number' && resolvedRating > 0 && (
            <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/80 text-amber-300 text-[10px] font-semibold">
              <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
              <span>{resolvedRating.toFixed(1)}</span>
            </span>
          )}
        </div>

        <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
          <h3 className="text-xs sm:text-sm font-semibold text-[var(--mb-text-primary)] line-clamp-2">
            {title}
          </h3>
          {resolvedYear && (
            <p className="text-[11px] text-[var(--mb-text-muted)]">{resolvedYear}</p>
          )}
        </div>
      </Link>
    </article>
  );
};
