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
  isAdmin: boolean;
  onPlay?: (video: MediaVideoItem) => void;
  onWatchTogether?: (video: MediaVideoItem) => void;
  onPrimaryFallbackAction: () => void;
  onSecondaryFallbackAction?: () => void;
}

export const FeaturedVideoCard: React.FC<FeaturedVideoCardProps> = ({
  video,
  isAdmin,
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
    <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 sm:p-6 items-center">
        <div className="lg:col-span-7 flex flex-col items-start">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--mb-brand-soft)] border border-[var(--mb-accent-primary)]/25 px-2 py-0.5 font-medium text-[var(--mb-accent-primary)]">
              Latest Media
            </span>
            <span className="rounded-md border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] px-2 py-0.5 font-medium text-[var(--mb-text-secondary)]">
              {sourceMeta.label}
            </span>
            {durationLabel && (
              <span className="font-mono text-[var(--mb-text-muted)] tabular-nums">
                {durationLabel}
              </span>
            )}
          </div>

          <h2 className="mt-3 text-xl sm:text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)] line-clamp-2">
            {video.title}
          </h2>

          <p className="mt-2 text-sm text-[var(--mb-text-muted)] line-clamp-2 max-w-xl">
            {video.description ||
              metaLine ||
              'Ready for instant preview playback or synchronized group streaming inside a Movbee room.'}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {onPlay && !isLocalOnly && (
              <Button variant="brand" size="md" onClick={() => onPlay(video)}>
                <Play className="h-4 w-4 fill-white" aria-hidden="true" />
                Watch Now
              </Button>
            )}
            {onWatchTogether && (
              <Button variant="secondary" size="md" onClick={() => onWatchTogether(video)}>
                <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Watch Together
              </Button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="mb-media-stage relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--mb-border-default)] bg-[#0c0e13]">
            <VideoThumbnail
              video={video}
              alt={video.title}
              className="h-full w-full object-cover"
              loading="eager"
              fallback={
                <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-[#0f1117]">
                  <div className="h-12 w-12 rounded-xl bg-[#171a22] border border-white/10 flex items-center justify-center">
                    <Film className="h-5 w-5 text-[#e11d48]" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-xs font-medium text-white line-clamp-1">
                    {video.title}
                  </p>
                  {metaLine && (
                    <p className="mt-1 text-[11px] text-[#8a93a5] tabular-nums">{metaLine}</p>
                  )}
                </div>
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
};
