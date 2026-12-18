import React from 'react';
import { Cloud, Film, HardDrive, Play, Trash2, Users } from 'lucide-react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { Button } from '../ui';
import {
  formatMediaDuration,
  getVideoSourceMeta,
  getVideoSubtitleLine,
} from './mediaFormatters';
import { VideoThumbnail } from './VideoThumbnail';

interface VideoCardProps {
  video: MediaVideoItem;
  onPlay?: (video: MediaVideoItem) => void;
  onWatchTogether?: (video: MediaVideoItem) => void;
  onDelete?: (video: MediaVideoItem) => void;
  className?: string;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  onPlay,
  onWatchTogether,
  onDelete,
  className = '',
}) => {
  const sourceMeta = getVideoSourceMeta(video.source);
  const durationLabel = formatMediaDuration(video.duration);
  const subtitle = getVideoSubtitleLine(video);
  const isPlayable = video.isPlayableVideo !== false;
  const isLocalOnly = (video.source || '').toLowerCase() === 'local';

  const SourceIcon =
    (video.source || '').toLowerCase() === 'drive'
      ? Cloud
      : isLocalOnly
      ? HardDrive
      : Film;

  return (
    <article
      className={`group relative flex flex-col rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-default)] transition-colors overflow-hidden ${className}`}
    >
      {/* 16:9 Media Poster Stage */}
      <div className="mb-media-stage relative aspect-video w-full overflow-hidden bg-[#0c0e13]">
        {isPlayable ? (
          <VideoThumbnail
            video={video}
            alt={video.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            loading="lazy"
            fallback={
              <div className="h-full w-full flex flex-col items-center justify-center p-4 text-center bg-[#0f1117]">
                <div className="h-10 w-10 rounded-lg border border-white/10 bg-[#171a22] flex items-center justify-center">
                  <SourceIcon className="h-4 w-4 text-[#9ca3b4]" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <span className="mt-2 text-[11px] font-medium text-[#8a93a5]">
                  {video.resolution || sourceMeta.label}
                </span>
              </div>
            }
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center p-4 text-center bg-[#0f1117]">
            <div className="h-10 w-10 rounded-lg border border-white/10 bg-[#171a22] flex items-center justify-center">
              <SourceIcon className="h-4 w-4 text-[#8a93a5]" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <span className="mt-2 text-[11px] font-medium text-[#8a93a5]">
              Unsupported file
            </span>
          </div>
        )}

        {/* Source label */}
        <span className="absolute top-2 left-2 rounded-md border border-white/12 bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
          {sourceMeta.label}
        </span>

        {/* Owner delete trigger */}
        {onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(video);
            }}
            aria-label={`Delete ${video.title}`}
            className="absolute top-2 right-2 h-7 w-7 rounded-md border border-white/12 bg-black/70 text-[#c4c9d4] hover:text-rose-400 hover:border-rose-500/40 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}

        {/* Duration */}
        {durationLabel && (
          <span className="absolute bottom-2 right-2 rounded-md bg-black/80 border border-white/10 px-1.5 py-0.5 text-[11px] font-mono font-medium text-white tabular-nums">
            {durationLabel}
          </span>
        )}

        {/* Center Preview Play */}
        {onPlay && !isLocalOnly && isPlayable && (
          <button
            type="button"
            onClick={() => onPlay(video)}
            aria-label={`Play ${video.title}`}
            className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors focus-visible:bg-black/40"
          >
            <span className="h-10 w-10 rounded-full bg-[var(--mb-accent-primary)] text-white shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
              <Play className="h-4 w-4 fill-white ml-0.5" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>

      {/* Metadata & Actions */}
      <div className="flex flex-1 flex-col justify-between p-3.5 gap-3">
        <div>
          <h3 className="text-sm font-medium text-[var(--mb-text-primary)] line-clamp-1">
            {video.title}
          </h3>
          <p className="mt-1 text-xs text-[var(--mb-text-muted)] line-clamp-1 tabular-nums">
            {subtitle || sourceMeta.label}
          </p>
        </div>

        <div className="flex items-center gap-2 pt-2.5 border-t border-[var(--mb-border-subtle)]">
          {onPlay && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onPlay(video)}
              disabled={isLocalOnly || !isPlayable}
              title={
                !isPlayable
                  ? 'Unsupported file format for playback'
                  : isLocalOnly
                  ? 'Local reference videos are verified inside a watch room'
                  : `Play ${video.title}`
              }
              className="flex-1"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              {!isPlayable ? 'Unsupported' : isLocalOnly ? 'Room Local' : 'Play'}
            </Button>
          )}

          {onWatchTogether && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onWatchTogether(video)}
              className="border border-[var(--mb-border-subtle)]"
            >
              <Users className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Watch Together
            </Button>
          )}
        </div>
      </div>
    </article>
  );
};
