import React, { useEffect } from 'react';
import {
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Users,
  Volume2,
  VolumeX,
  X,
  Fullscreen,
} from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { useMediaPlayback } from '../../context/MediaPlaybackContext';
import { StatusBadge } from '../ui';

function formatClock(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

interface MiniPlayerProps {
  onWatchTogether?: (videoId: string | number) => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({ onWatchTogether }) => {
  const {
    activeVideo,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isExpanded,
    streamError,
    videoRef,
    togglePlay,
    seekTo,
    setVolume,
    toggleMute,
    setExpanded,
    stopPlayback,
    syncFromVideoElement,
    resolveStreamUrl,
  } = useMediaPlayback();

  useEffect(() => {
    if (!isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded, setExpanded]);

  if (!activeVideo) return null;

  const streamUrl = resolveStreamUrl(activeVideo);
  const progressMax = duration > 0 ? duration : 100;
  const progressValue = Math.min(currentTime, progressMax);
  const progressPct = progressMax > 0 ? Math.min(100, (progressValue / progressMax) * 100) : 0;

  const handleNativeFullscreen = () => {
    const el = videoRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  };

  return (
    <>
      {/* Backdrop scrim when Theater Mode is expanded (single video element moves above it seamlessly) */}
      {isExpanded && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm"
          onClick={() => setExpanded(false)}
          aria-hidden="true"
        />
      )}

      {/* Persistent Fixed Bottom Media Player Bar */}
      <aside
        aria-label="Persistent media player"
        className="fixed bottom-0 inset-x-0 z-40 bg-[var(--mb-bg-nav)]/95 backdrop-blur-md border-t border-[var(--mb-border-subtle)] shadow-2xl"
      >
        {/* Top slim progress bar */}
        <div className="h-1 w-full bg-[var(--mb-bg-elevated)] relative">
          <div
            className="h-full bg-gradient-to-r from-[#E11D48] to-[#8B5CF6] transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="max-w-[1920px] mx-auto px-3 sm:px-5 h-[64px] flex items-center justify-between gap-3">
          {/* Left: Single Shared <video> Container + Title */}
          <div className="flex items-center gap-3 min-w-0 flex-1 sm:flex-initial sm:w-64 lg:w-80">
            <div
              className={
                isExpanded
                  ? 'mb-media-stage fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-[min(92vw,880px)] bg-[#181B24] rounded-2xl overflow-hidden shadow-2xl border border-white/[0.12] flex flex-col'
                  : 'mb-media-stage w-14 h-9 rounded-lg overflow-hidden bg-black border border-[var(--mb-border-subtle)] shrink-0 flex items-center justify-center'
              }
            >
              {isExpanded && (
                <div className="px-4 py-3 bg-[#11141B] border-b border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Film className="w-4 h-4 text-[#E11D48] shrink-0" aria-hidden="true" />
                    <span className="text-sm font-bold text-white truncate">
                      {activeVideo.title}
                    </span>
                    {activeVideo.source === 'drive' && (
                      <StatusBadge tone="info">Google Drive</StatusBadge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onWatchTogether && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpanded(false);
                          onWatchTogether(activeVideo.id);
                        }}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" aria-hidden="true" />
                        Watch Together
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpanded(false)}
                      aria-label="Minimize theater player"
                      className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg bg-[#20232D] border border-white/[0.08] text-[#A1A1AA] hover:text-white transition-colors"
                    >
                      <Minimize2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              <div className={isExpanded ? 'aspect-video bg-black flex items-center justify-center' : 'w-full h-full flex items-center justify-center'}>
                {streamUrl && !streamError ? (
                  <video
                    ref={videoRef}
                    src={streamUrl}
                    crossOrigin={activeVideo.source === 'drive' ? 'use-credentials' : undefined}
                    controls={isExpanded}
                    playsInline
                    preload="metadata"
                    onPlay={() => syncFromVideoElement({ isPlaying: true })}
                    onPause={() => syncFromVideoElement({ isPlaying: false })}
                    onTimeUpdate={(e) =>
                      syncFromVideoElement({
                        currentTime: e.currentTarget.currentTime,
                        duration: e.currentTarget.duration || duration,
                      })
                    }
                    onLoadedMetadata={(e) =>
                      syncFromVideoElement({
                        duration: e.currentTarget.duration || duration,
                      })
                    }
                    onEnded={() => syncFromVideoElement({ isPlaying: false })}
                    onError={() =>
                      syncFromVideoElement({
                        isPlaying: false,
                        error:
                          'Unable to preview this video directly. Open it in a Watch Together room for full sync.',
                      })
                    }
                    className="w-full h-full object-contain"
                  />
                ) : isExpanded ? (
                  <div className="p-6 text-center space-y-3">
                    <Film className="w-10 h-10 text-[#E11D48] mx-auto" aria-hidden="true" />
                    <p className="text-sm text-white max-w-md">{streamError || 'Preview unavailable.'}</p>
                    {onWatchTogether && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpanded(false);
                          onWatchTogether(activeVideo.id);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                      >
                        <Users className="w-4 h-4" aria-hidden="true" />
                        Open in Watch Together
                      </button>
                    )}
                  </div>
                ) : (
                  <Film className="w-4 h-4 text-[#E11D48]" aria-hidden="true" />
                )}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-semibold text-[var(--mb-text-primary)] truncate">
                {activeVideo.title}
              </p>
              <p className="text-xs text-[var(--mb-text-muted)] truncate">
                {streamError
                  ? 'Room playback only'
                  : activeVideo.source === 'drive'
                    ? 'Google Drive Stream'
                    : 'Movbee Library'}
              </p>
            </div>
          </div>

          {/* Center: Play/Pause + Progress Bar */}
          <div className="flex items-center gap-2 sm:gap-3 flex-1 max-w-xl justify-center">
            <button
              type="button"
              onClick={togglePlay}
              disabled={!streamUrl || Boolean(streamError)}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] disabled:bg-[var(--mb-bg-elevated)] disabled:text-[var(--mb-text-placeholder)] text-white inline-flex items-center justify-center transition-colors shrink-0"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
              )}
            </button>

            <div className="hidden md:flex items-center gap-2.5 flex-1">
              <span className="text-xs font-mono text-[var(--mb-text-muted)] tabular-nums w-10 text-right">
                {formatClock(currentTime)}
              </span>
              <input
                type="range"
                aria-label="Seek video progress"
                min={0}
                max={progressMax}
                step={0.5}
                value={progressValue}
                disabled={!streamUrl || Boolean(streamError)}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="w-full h-1.5 bg-[var(--mb-bg-elevated)] rounded-lg appearance-none cursor-pointer accent-[#E11D48] disabled:cursor-not-allowed"
              />
              <span className="text-xs font-mono text-[var(--mb-text-muted)] tabular-nums w-10">
                {formatClock(duration)}
              </span>
            </div>
          </div>

          {/* Right: Volume + Watch Together + Expand + Fullscreen + Close */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden lg:flex items-center gap-1.5">
              <IconButton
                icon={
                  isMuted ? (
                    <VolumeX className="w-4 h-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )
                }
                label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                variant="ghost"
                size="sm"
                onClick={toggleMute}
                className="min-w-[36px] min-h-[36px]"
              />
              <input
                type="range"
                aria-label="Preview player volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-20 h-1 bg-[var(--mb-bg-elevated)] rounded-lg appearance-none cursor-pointer accent-[#8B5CF6]"
              />
            </div>

            {onWatchTogether && (
              <button
                type="button"
                onClick={() => onWatchTogether(activeVideo.id)}
                title="Watch Together in a room"
                aria-label="Watch Together in a room"
                className="hidden sm:inline-flex min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[var(--mb-purple-soft)] hover:opacity-90 border border-[var(--mb-accent-secondary)]/30 text-[var(--mb-accent-secondary)] text-xs font-semibold items-center gap-1.5 transition-colors"
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Watch Together</span>
              </button>
            )}

            <IconButton
              icon={
                isExpanded ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )
              }
              label={isExpanded ? 'Minimize video player' : 'Expand video player'}
              tooltip={isExpanded ? 'Minimize' : 'Expand player'}
              variant="ghost"
              size="sm"
              onClick={() => setExpanded(!isExpanded)}
              className="min-w-[36px] min-h-[36px]"
            />

            <IconButton
              icon={<Fullscreen className="w-4 h-4" aria-hidden="true" />}
              label="Fullscreen preview player"
              tooltip="Fullscreen"
              variant="ghost"
              size="sm"
              isDisabled={!streamUrl || Boolean(streamError)}
              onClick={handleNativeFullscreen}
              className="hidden sm:inline-flex min-w-[36px] min-h-[36px]"
            />

            <IconButton
              icon={<X className="w-4 h-4" aria-hidden="true" />}
              label="Close persistent player"
              tooltip="Close player"
              variant="ghost"
              size="sm"
              onClick={stopPlayback}
              className="min-w-[36px] min-h-[36px]"
            />
          </div>
        </div>
      </aside>
    </>
  );
};
