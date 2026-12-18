import React from 'react';
import { Film, Globe, Play, Plus, Tv, Users } from 'lucide-react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { Button } from '../ui';
import {
  formatMediaDuration,
  getVideoSourceMeta,
  getVideoSubtitleLine,
} from './mediaFormatters';
import { VideoThumbnail } from './VideoThumbnail';

interface FeaturedVideoCardProps {
  video?: MediaVideoItem | null;
  playlist?: MediaVideoItem[];
  isAdmin: boolean;
  onSelectVideo?: (video: MediaVideoItem) => void;
  onHeroHoverChange?: (hovered: boolean) => void;
  onPreviewComplete?: () => void;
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
  onPreviewComplete,
  onPlay,
  onWatchTogether,
  onPrimaryFallbackAction,
  onSecondaryFallbackAction,
}) => {
  if (!video) {
    return (
      <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mb-accent-primary)]">
              <Tv className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Synchronized Cinema &amp; Shared Browser
            </span>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
              Start a room or import media to watch together
            </h2>
            <p className="text-sm text-[var(--mb-text-muted)] leading-relaxed">
              {isAdmin
                ? 'Upload a video file, import a Google Drive folder, or create a live Watch Together session with shared browsing.'
                : 'Enter a room code to join a live screening or check back once your workspace host adds new videos.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <Button variant="brand" size="md" onClick={onPrimaryFallbackAction}>
                {isAdmin ? (
                  <>
                    <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    Create Watch Room
                  </>
                ) : (
                  <>
                    <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    Join Watch Room
                  </>
                )}
              </Button>
              {onSecondaryFallbackAction && (
                <Button variant="secondary" size="md" onClick={onSecondaryFallbackAction}>
                  <Globe className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  {isAdmin ? 'Import Media' : 'Explore Rooms'}
                </Button>
              )}
            </div>
          </div>

          <div className="hidden lg:flex h-36 w-64 shrink-0 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] items-center justify-center p-5 text-center">
            <div>
              <Film className="h-6 w-6 text-[var(--mb-text-muted)] mx-auto" strokeWidth={1.75} aria-hidden="true" />
              <p className="mt-2.5 text-xs font-medium text-[var(--mb-text-primary)]">Sub-second timeline lock</p>
              <p className="mt-0.5 text-[11px] text-[var(--mb-text-muted)]">Upload, Drive &amp; Local sync</p>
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
      aria-label="Featured Movies Showcase"
      className="mb-media-stage relative overflow-hidden rounded-2xl border border-[var(--mb-border-default)] bg-[#090B10] shadow-xl sm:min-h-[460px]"
      onMouseEnter={() => {
        onHeroHoverChange?.(true);
      }}
      onMouseLeave={() => {
        onHeroHoverChange?.(false);
      }}
      onFocus={() => {
        onHeroHoverChange?.(true);
      }}
      onBlur={() => {
        onHeroHoverChange?.(false);
      }}
    >
      {/* Background Video Preview / Artwork */}
      <div className="absolute inset-0" aria-hidden="true">
        <VideoThumbnail
          video={video}
          alt=""
          className="h-full w-full object-cover"
          loading="eager"
          previewActive
          onPreviewComplete={onPreviewComplete}
          fallback={<div className="h-full w-full bg-[#12151e]" />}
        />
      </div>

      {/* High-contrast Cinema Scrim */}
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(6,8,13,0.96)_0%,rgba(6,8,13,0.84)_34%,rgba(6,8,13,0.42)_60%,rgba(6,8,13,0.12)_100%),linear-gradient(0deg,rgba(6,8,13,0.96)_0%,transparent_44%,rgba(6,8,13,0.14)_100%)]"
        aria-hidden="true"
      />

      <div className="relative z-20 flex min-h-[380px] flex-col justify-end p-6 sm:min-h-[460px] sm:p-9 lg:p-11">
        {/* Movie Details & CTAs */}
        <div className="max-w-2xl pb-18 sm:pb-20">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E11D48]/15 border border-[#E11D48]/35 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#FDA4AF]">
              Featured in Library
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${sourceMeta.accentClass}`}
            >
              {sourceMeta.label}
            </span>
            {durationLabel && (
              <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-mono text-white/85 tabular-nums">
                {durationLabel}
              </span>
            )}
          </div>

          <h2 className="mt-3.5 text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-[42px] line-clamp-2">
            {video.title}
          </h2>

          <p className="mt-2.5 max-w-xl text-sm text-white/75 line-clamp-2 sm:text-base">
            {video.description ||
              metaLine ||
              'Ready for instant preview playback or synchronized group streaming inside a Movbee watch room.'}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {onPlay && !isLocalOnly && (
              <Button variant="brand" size="md" onClick={() => onPlay(video)}>
                <Play className="h-4 w-4 fill-white" aria-hidden="true" />
                Watch Now
              </Button>
            )}
            {onWatchTogether && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => onWatchTogether(video)}
                className="!bg-white/10 !border-white/25 !text-white hover:!bg-white/20 backdrop-blur-sm"
              >
                <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Watch Together
              </Button>
            )}
          </div>
        </div>

        {/* Interactive Featured Movie Thumbnail List */}
        {playlist.length > 1 && (
          <div
            className="absolute bottom-5 right-5 left-5 z-30 flex items-end justify-start gap-2 overflow-x-auto overscroll-x-contain touch-pan-x pb-1 sm:bottom-7 sm:right-8 sm:left-auto sm:max-w-[64%] sm:justify-end sm:gap-2.5 lg:right-10"
            onMouseEnter={() => {
              onHeroHoverChange?.(false);
            }}
            onMouseLeave={() => {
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
                    onHeroHoverChange?.(false);
                    onSelectVideo?.(item);
                  }}
                  aria-label={`Feature ${item.title}`}
                  aria-pressed={selected}
                  className={`relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-[#151821] transition sm:h-14 sm:w-24 ${
                    selected
                      ? 'border-white shadow-lg shadow-black/50'
                      : 'border-white/25 opacity-75 hover:opacity-100 hover:border-white/60'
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
