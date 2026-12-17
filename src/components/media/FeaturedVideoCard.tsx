import React, { useState } from 'react';
import { Film, Globe, Play, Plus, Tv, Users } from 'lucide-react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { Button } from '../ui';
import { VideoThumbnail } from './VideoThumbnail';
import {
  formatMediaDuration,
  getVideoSourceMeta,
  getVideoSubtitleLine,
} from './mediaFormatters';

interface FeaturedVideoCardProps {
  video?: MediaVideoItem | null;
  playlist?: MediaVideoItem[];
  isAdmin: boolean;
  onSelectVideo?: (video: MediaVideoItem) => void;
  onHeroHoverChange?: (hovered: boolean) => void;
  onPlay?: (video: MediaVideoItem) => void;
  onWatchTogether?: (video: MediaVideoItem) => void;
  onPrimaryFallbackAction: () => void;
  onSecondaryFallbackAction?: () => void;
}

export const FeaturedVideoCard: React.FC<FeaturedVideoCardProps> = ({
  video,
  playlist = [],
  isAdmin,
  onSelectVideo,
  onHeroHoverChange,
  onPlay,
  onWatchTogether,
  onPrimaryFallbackAction,
  onSecondaryFallbackAction,
}) => {
  const [heroHovered, setHeroHovered] = useState(false);
  const [heroPreviewPlaying, setHeroPreviewPlaying] = useState(false);

  if (!video) {
    return (
      <section className="relative overflow-hidden rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 lg:p-10">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#E11D48]/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-12 h-64 w-64 rounded-full bg-[#8B5CF6]/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#E11D48]/30 bg-[#E11D48]/10 px-3 py-1 text-xs font-semibold text-[var(--mb-accent-primary)]">
              <Tv className="h-3.5 w-3.5" aria-hidden="true" />
              Movbee Watch Theater
            </span>
            <h1 className="mt-4 text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[var(--mb-text-primary)]">
              Watch together in sync — videos, YouTube &amp; shared browsing.
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[var(--mb-text-muted)] max-w-xl">
              {isAdmin
                ? 'Your media library is ready for uploads or Google Drive imports. Start a synchronized room anytime for movies or collaborative browsing.'
                : 'Join an active watch room with a room code or explore upcoming media added by your workspace administrators.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" onClick={onPrimaryFallbackAction}>
                {isAdmin ? (
                  <>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create Watch Room
                  </>
                ) : (
                  <>
                    <Users className="h-4 w-4" aria-hidden="true" />
                    Join Watch Room
                  </>
                )}
              </Button>
              {onSecondaryFallbackAction && (
                <Button variant="secondary" size="lg" onClick={onSecondaryFallbackAction}>
                  <Globe className="h-4 w-4 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
                  {isAdmin ? 'Open Admin Library' : 'Explore Rooms'}
                </Button>
              )}
            </div>
          </div>

          <div className="hidden lg:flex h-44 w-72 shrink-0 rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] items-center justify-center">
            <div className="text-center px-6">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-[#E11D48]/15 border border-[#E11D48]/30 flex items-center justify-center">
                <Film className="h-6 w-6 text-[var(--mb-accent-primary)]" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[var(--mb-text-primary)]">Watch. Share. Connect.</p>
              <p className="mt-1 text-xs text-[var(--mb-text-muted)]">Sub-second synchronized playback</p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const sourceMeta = getVideoSourceMeta(video.source);
  const durationLabel = formatMediaDuration(video.duration);
  const metaLine = getVideoSubtitleLine(video);
  const isLocalOnly = (video.source || '').toLowerCase() === 'local';

  return (
    <section
      className="relative isolate min-h-[420px] overflow-hidden rounded-3xl border border-white/10 bg-[#090B10] shadow-2xl sm:min-h-[500px]"
      onMouseEnter={() => {
        setHeroHovered(true);
        onHeroHoverChange?.(true);
      }}
      onMouseLeave={() => {
        setHeroHovered(false);
        onHeroHoverChange?.(false);
      }}
      onFocus={() => {
        setHeroHovered(true);
        onHeroHoverChange?.(true);
      }}
      onBlur={() => {
        setHeroHovered(false);
        onHeroHoverChange?.(false);
      }}
    >
      <div className="absolute inset-0" aria-hidden="true">
        <VideoThumbnail
          video={video}
          alt=""
          className="h-full w-full object-cover"
          loading="eager"
          previewActive={heroHovered}
          onPreviewStateChange={setHeroPreviewPlaying}
          fallback={<div className="h-full w-full bg-[#151821]" />}
        />
      </div>
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(6,8,13,0.98)_0%,rgba(6,8,13,0.86)_31%,rgba(6,8,13,0.42)_58%,rgba(6,8,13,0.08)_100%),linear-gradient(0deg,rgba(6,8,13,0.98)_0%,transparent_42%,rgba(6,8,13,0.12)_100%)]"
        aria-hidden="true"
      />

      <div className="relative z-20 flex min-h-[420px] flex-col justify-end p-6 sm:min-h-[500px] sm:p-9 lg:p-12">
        {/* Info & CTAs */}
        {!heroPreviewPlaying && <div className="max-w-2xl pb-20 sm:pb-24">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E11D48]/15 border border-[#E11D48]/30 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--mb-accent-primary)]">
              Featured in Library
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${sourceMeta.accentClass}`}
            >
              {sourceMeta.label}
            </span>
            {durationLabel && (
              <span className="inline-flex items-center rounded-full border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] px-2.5 py-0.5 text-[11px] font-mono text-[var(--mb-text-secondary)]">
                {durationLabel}
              </span>
            )}
          </div>

          <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl line-clamp-2">
            {video.title}
          </h1>

          <p className="mt-3 max-w-xl text-sm text-white/75 line-clamp-2 sm:text-base">
            {video.description ||
              metaLine ||
              'Ready for instant preview playback or synchronized group streaming inside a Movbee watch room.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {onPlay && !isLocalOnly && (
              <Button variant="brand" size="lg" onClick={() => onPlay(video)}>
                <Play className="h-4 w-4 fill-white" aria-hidden="true" />
                Watch Now
              </Button>
            )}
            {onWatchTogether && (
              <Button variant="secondary" size="lg" onClick={() => onWatchTogether(video)}>
                <Users className="h-4 w-4 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
                Watch Together
              </Button>
            )}
          </div>
        </div>}

        {playlist.length > 1 && (
          <div
            className="absolute bottom-5 right-5 left-5 z-30 flex items-end justify-start gap-2 overflow-x-auto overscroll-x-contain touch-pan-x pb-1 sm:bottom-7 sm:right-8 sm:left-auto sm:max-w-[62%] sm:justify-end sm:gap-3 lg:right-10"
            onMouseEnter={() => {
              setHeroHovered(false);
              onHeroHoverChange?.(false);
            }}
            onMouseLeave={() => {
              setHeroHovered(true);
              onHeroHoverChange?.(true);
            }}
          >
            {playlist.map((item) => {
              const selected = String(item.id) === String(video.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setHeroHovered(false);
                    onHeroHoverChange?.(false);
                    onSelectVideo?.(item);
                  }}
                  aria-label={`Feature ${item.title}`}
                  aria-pressed={selected}
                  className={`relative h-12 w-20 shrink-0 overflow-hidden rounded-md border-2 bg-[#151821] transition sm:h-14 sm:w-24 ${
                    selected ? 'border-white shadow-lg shadow-black/40' : 'border-white/20 opacity-80 hover:opacity-100'
                  }`}
                >
                  <VideoThumbnail
                    video={item}
                    alt=""
                    className="h-full w-full object-cover"
                    fallback={<div className="h-full w-full bg-[#20232D]" />}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
