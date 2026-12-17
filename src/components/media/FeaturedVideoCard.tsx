import React from 'react';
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
    <section className="relative overflow-hidden rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)]">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(225,29,72,0.16),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(139,92,246,0.14),transparent_55%)]"
        aria-hidden="true"
      />

      <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 sm:p-7 lg:p-8 items-center">
        {/* Info & CTAs */}
        <div className="lg:col-span-7 flex flex-col items-start">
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

          <h1 className="mt-4 text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[var(--mb-text-primary)] leading-tight line-clamp-2">
            {video.title}
          </h1>

          <p className="mt-2.5 text-sm text-[var(--mb-text-muted)] line-clamp-2 max-w-xl">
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
        </div>

        {/* Right visual preview tile (kept cinema-dark) */}
        <div className="lg:col-span-5">
          <div className="mb-media-stage relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-[#10131A] shadow-2xl">
            <VideoThumbnail
              video={video}
              alt={video.title}
              className="h-full w-full object-cover"
              loading="eager"
              fallback={
                <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-[radial-gradient(circle_at_center,rgba(225,29,72,0.18),transparent_70%)]">
                  <div className="h-14 w-14 rounded-2xl bg-[#181B24] border border-white/10 flex items-center justify-center shadow-lg">
                    <Film className="h-7 w-7 text-[#E11D48]" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-white line-clamp-1">
                    {video.title}
                  </p>
                  {metaLine && (
                    <p className="mt-1 text-xs text-[#A1A1AA]">{metaLine}</p>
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
