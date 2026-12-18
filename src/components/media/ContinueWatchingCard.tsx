import React from 'react';
import { Play } from 'lucide-react';
import type { ContinueWatchingEntry, MediaVideoItem } from '../../context/MediaPlaybackContext';
import { formatMediaDuration } from './mediaFormatters';
import { VideoThumbnail } from './VideoThumbnail';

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
      className="group w-64 sm:w-72 shrink-0 snap-start text-left rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-default)] overflow-hidden transition-colors"
    >
      <div className="mb-media-stage relative aspect-video w-full bg-[#0c0e13] flex items-center justify-center overflow-hidden">
        {video ? (
          <VideoThumbnail
            video={video}
            alt={title}
            className="h-full w-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
            fallback={<div className="w-full h-full bg-[#0f1117]" />}
          />
        ) : (
          <div className="w-full h-full bg-[#0f1117]" />
        )}

        <span className="absolute h-10 w-10 rounded-full bg-[var(--mb-accent-primary)] text-white shadow-md flex items-center justify-center">
          <Play className="h-4 w-4 fill-white ml-0.5" aria-hidden="true" />
        </span>

        <span className="absolute bottom-2.5 right-2 rounded-md bg-black/80 border border-white/10 px-1.5 py-0.5 text-[11px] font-mono text-white tabular-nums">
          {formatMediaDuration(entry.currentTime) || '0:00'}
          {duration > 0 ? ` / ${formatMediaDuration(duration)}` : ''}
        </span>

        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
          <div className="h-full bg-[var(--mb-accent-primary)]" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="p-3">
        <p className="text-sm font-medium text-[var(--mb-text-primary)] line-clamp-1">{title}</p>
        <p className="mt-0.5 text-xs text-[var(--mb-text-muted)] tabular-nums">
          Resume at {formatMediaDuration(entry.currentTime) || '0:00'} ({pct}%)
        </p>
      </div>
    </button>
  );
};
