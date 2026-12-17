import React from 'react';
import { Cloud, Film, HardDrive, Play, Trash2, Users } from 'lucide-react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { Button } from '../ui';
import { VideoThumbnail } from './VideoThumbnail';
import {
  formatMediaDuration,
  getVideoSourceMeta,
  getVideoSubtitleLine,
} from './mediaFormatters';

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
      className={`group relative flex flex-col rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)] transition-all duration-200 overflow-hidden ${className}`}
    >
      {/* 16:9 Media Visual Poster (cinema-dark regardless of page theme) */}
      <div className="mb-media-stage relative aspect-video w-full overflow-hidden bg-[#10131A]">
        <div
          className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(225,29,72,0.18),transparent_55%),radial-gradient(circle_at_80%_80%,rgba(139,92,246,0.16),transparent_55%)]"
          aria-hidden="true"
        />

        {isPlayable ? (
          <VideoThumbnail
            video={video}
            alt={video.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
            fallback={
              <div className="relative h-full w-full flex flex-col items-center justify-center p-4 text-center">
                <div className="h-12 w-12 rounded-2xl border border-white/10 bg-[#181B24]/90 flex items-center justify-center shadow-lg">
                  <SourceIcon className="h-5 w-5 text-[#E11D48]" aria-hidden="true" />
                </div>
                <span className="mt-2.5 text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                  {video.resolution || sourceMeta.label}
                </span>
              </div>
            }
          />
        ) : (
          <div className="relative h-full w-full flex flex-col items-center justify-center p-4 text-center">
            <div className="h-12 w-12 rounded-2xl border border-white/10 bg-[#181B24]/90 flex items-center justify-center shadow-lg">
              <SourceIcon className="h-5 w-5 text-[#A1A1AA]" aria-hidden="true" />
            </div>
            <span className="mt-2.5 text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
              Unsupported File
            </span>
          </div>
        )}

        {/* Top-left source chip */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold backdrop-blur-md ${sourceMeta.accentClass}`}
          >
            {sourceMeta.label}
          </span>
        </div>

        {/* Top-right admin delete button */}
        {onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(video);
            }}
            aria-label={`Delete ${video.title}`}
            className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full border border-white/10 bg-black/60 text-[#A1A1AA] hover:text-[#F87171] hover:border-[#EF4444]/40 hover:bg-black/80 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {/* Bottom-right duration badge */}
        {durationLabel && (
          <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/75 border border-white/10 px-1.5 py-0.5 text-[11px] font-mono font-medium text-white backdrop-blur-sm">
            {durationLabel}
          </span>
        )}

        {/* Center Play overlay button */}
        {onPlay && !isLocalOnly && isPlayable && (
          <button
            type="button"
            onClick={() => onPlay(video)}
            aria-label={`Play ${video.title}`}
            className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors focus-visible:bg-black/40"
          >
            <span className="h-11 w-11 rounded-full bg-[#E11D48] text-white shadow-lg flex items-center justify-center scale-90 opacity-0 group-hover:opacity-100 group-hover:scale-100 focus-visible:opacity-100 transition-all duration-200">
              <Play className="h-5 w-5 fill-white ml-0.5" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>

      {/* Metadata & Actions */}
      <div className="flex flex-1 flex-col justify-between p-3.5 gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] line-clamp-1">
            {video.title}
          </h3>
          <p className="mt-1 text-xs text-[var(--mb-text-muted)] line-clamp-1">
            {subtitle || sourceMeta.label}
          </p>
        </div>

        <div className="flex items-center gap-2 pt-1 border-t border-[var(--mb-border-subtle)]">
          {onPlay && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onPlay(video)}
              disabled={isLocalOnly || !isPlayable}
              title={
                !isPlayable
                  ? 'This file format cannot be played in browser video players'
                  : isLocalOnly
                  ? 'Local reference videos are selected directly inside a watch room'
                  : `Play ${video.title}`
              }
              className="flex-1 !min-h-[34px] !py-1.5 !px-2.5 !text-xs"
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
              className="border border-[var(--mb-border-subtle)] !min-h-[34px] !py-1.5 !px-2.5 !text-xs"
            >
              <Users className="h-3.5 w-3.5 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
              Watch Together
            </Button>
          )}
        </div>
      </div>
    </article>
  );
};
