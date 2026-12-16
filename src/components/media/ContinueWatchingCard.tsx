import React from 'react';
import { Play } from 'lucide-react';
import type { ContinueWatchingEntry, MediaVideoItem } from '../../context/MediaPlaybackContext';
import { formatMediaDuration } from './mediaFormatters';

interface ContinueWatchingCardProps {
  entry: ContinueWatchingEntry;
  video?: MediaVideoItem;
  onResume: (videoId: string, startTime: number) => void;
}

export const ContinueWatchingCard: React.FC<ContinueWatchingCardProps> = ({
  entry,
  video,
  onResume,
}) => {
  const duration = video?.duration || entry.duration || 0;
  const pct = duration > 0 ? Math.min(98, Math.max(4, Math.round((entry.currentTime / duration) * 100))) : 25;
  const title = video?.title || entry.title;

  return (
    <button
      type="button"
      onClick={() => onResume(entry.videoId, entry.currentTime)}
      className="group w-64 sm:w-72 shrink-0 snap-start text-left rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)] overflow-hidden transition-all"
    >
      <div className="mb-media-stage relative aspect-video w-full bg-[#10131A] flex items-center justify-center">
        <div
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(225,29,72,0.16),transparent_65%)]"
          aria-hidden="true"
        />
        <span className="h-11 w-11 rounded-full bg-[#E11D48] text-white shadow-lg flex items-center justify-center group-hover:scale-105 transition-transform">
          <Play className="h-5 w-5 fill-white ml-0.5" aria-hidden="true" />
        </span>

        <span className="absolute bottom-3 right-2.5 rounded-md bg-black/75 border border-white/10 px-1.5 py-0.5 text-[11px] font-mono text-white">
          {formatMediaDuration(entry.currentTime) || '0:00'}
          {duration > 0 ? ` / ${formatMediaDuration(duration)}` : ''}
        </span>

        {/* Progress track */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
          <div
            className="h-full bg-[#E11D48] transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="p-3.5">
        <p className="text-sm font-semibold text-[var(--mb-text-primary)] line-clamp-1">{title}</p>
        <p className="mt-1 text-xs text-[var(--mb-text-muted)]">
          Resume playback • {pct}% watched
        </p>
      </div>
    </button>
  );
};
