import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  RefreshCw,
  AlertTriangle,
  Cloud,
  Users,
  Headphones,
  Gauge,
  Activity,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import {
  computeSyncAdjustment,
  type DrivePlaybackQuality,
  type PlaybackTelemetrySnapshot,
} from '../utils/googleDriveHelpers';
import {
  estimateCalibratedTargetTime,
  resolveAuthoritativeDuration,
} from '../utils/playbackSyncHelpers';

/**
 * videoSource controls all loading/buffering overlay behavior:
 *
 *  'local'  — blob:// URL from local file picker.
 *             - Never shows buffering/stalled overlays
 *             - Fires onBufferedReady immediately on canplay
 *             - Does NOT broadcast BUFFERING action on 'waiting'
 *             - Seeking is instant (no spinner)
 *
 *  'drive'  — remote Google Drive / backend stream.
 *             - Shows Drive pre-loading overlay (progress bar)
 *             - Shows buffering spinner on 'waiting'/'seeking'
 *             - Fires onBufferedReady when >= MIN_BUFFER_SECONDS downloaded
 *             - Broadcasts BUFFERING action on 'waiting' (admin only)
 *
 *  'remote' — any other HTTP stream (same as 'drive' behavior)
 */
export type VideoSource = 'local' | 'drive' | 'remote';
const EMPTY_QUALITIES: DrivePlaybackQuality[] = [];

export interface AudioTrackInfo {
  id: string;
  label: string;
  language: string;
  enabled: boolean;
  index: number;
}

interface VideoPlayerProps {
  videoUrl: string;
  isAdmin: boolean;
  isHeartbeatEmitter?: boolean;
  clockOffsetMs?: number;
  currentUsername?: string;
  /** Source type — determines loading/buffering behavior */
  videoSource?: VideoSource;
  crossOrigin?: 'anonymous' | 'use-credentials';
  /** When true the player shows a "Loading from Drive..." overlay until canplay fires */
  isPreloading?: boolean;
  isPlayDisabled?: boolean;
  adaptiveSupported?: boolean;
  adaptiveManifestType?: 'hls' | 'dash' | null;
  qualities?: DrivePlaybackQuality[];
  previewFallbackUrl?: string | null;
  compatibilityWarning?: string | null;
  initialPlaybackMethod?: string | null;
  onPlaybackChange?: (
    action: 'PLAY' | 'PAUSE' | 'SEEK' | 'BUFFERING' | 'TIME_HEARTBEAT' | 'ERROR' | 'VIDEO_ENDED',
    time: number,
    extra?: { playbackRate?: number; playing?: boolean; duration?: number }
  ) => void;
  onDurationLoaded?: (duration: number) => void;
  /** Called once the video has buffered enough to play without stalling */
  onCanPlayReady?: () => void;
  /** Called once ready for playback (local: on canplay; remote: after MIN_BUFFER_SECONDS) */
  onBufferedReady?: (bufferedSeconds: number) => void;
  onRetry?: () => void;
  onQualityChange?: (qualityLabel: string) => void;
  onPlaybackEnded?: (time: number) => void;
  syncState?: {
    action:
      | 'PLAY'
      | 'PAUSE'
      | 'SEEK'
      | 'BUFFERING'
      | 'ERROR'
      | 'CHANGE_VIDEO'
      | 'SYNC_STATE'
      | 'TIME_HEARTBEAT'
      | 'VIDEO_SELECTED'
      | 'VIDEO_ENDED';
    playing: boolean;
    currentTime: number;
    /** Duration reported by the authoritative room timeline, when available. */
    duration?: number;
    playbackRate?: number;
    updatedAt: number;
    syncSeq?: number;
    sender?: string;
    targetUsername?: string;
  };
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  videoUrl,
  isAdmin,
  isHeartbeatEmitter,
  clockOffsetMs = 0,
  currentUsername = '',
  videoSource = 'remote',
  crossOrigin,
  isPreloading = false,
  isPlayDisabled = false,
  adaptiveSupported = false,
  adaptiveManifestType = null,
  qualities = EMPTY_QUALITIES,
  previewFallbackUrl = null,
  compatibilityWarning = null,
  initialPlaybackMethod = null,
  onPlaybackChange,
  onDurationLoaded,
  onCanPlayReady,
  onBufferedReady,
  onRetry,
  onQualityChange,
  onPlaybackEnded,
  syncState,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  // isBuffering: only meaningful for drive/remote — never shown for local
  const [isBuffering, setIsBuffering] = useState(false);
  const [latencyText, setLatencyText] = useState('0ms');
  const [localError, setLocalError] = useState<string | null>(null);

  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isHoveringControls, setIsHoveringControls] = useState(false);
  const [isDraggingScrubber, setIsDraggingScrubber] = useState(false);

  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [audioTracks, setAudioTracks] = useState<AudioTrackInfo[]>([]);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [hasAudioTrackSupport, setHasAudioTrackSupport] = useState(false);
  const audioMenuRef = useRef<HTMLDivElement>(null);

  // Speed, Quality, Diagnostics, and Google Drive Preview fallback states
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState<string>(
    adaptiveSupported ? 'Auto' : qualities[0]?.label || 'Original'
  );
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [usePreviewIframe, setUsePreviewIframe] = useState(false);

  const loadStartMsRef = useRef<number>(Date.now());
  const bufferingStartedMsRef = useRef<number | null>(null);
  const seekStartedMsRef = useRef<number | null>(null);
  const clockOffsetMsRef = useRef<number>(Number(clockOffsetMs || 0));
  clockOffsetMsRef.current = Number(clockOffsetMs || 0);
  const lastManualSeekRef = useRef<{ time: number; at: number } | null>(null);
  const emitHeartbeat = isHeartbeatEmitter ?? isAdmin;
  const [telemetry, setTelemetry] = useState<PlaybackTelemetrySnapshot>({
    provider: videoSource,
    deliveryMethod: initialPlaybackMethod || (videoSource === 'local' ? 'local_blob' : 'stream'),
    selectedQuality: adaptiveSupported ? 'Auto' : qualities[0]?.label || 'Original',
    startupDelayMs: null,
    timeToFirstFrameMs: null,
    bufferingCount: 0,
    totalBufferingMs: 0,
    lastSeekLatencyMs: null,
    bufferedAheadSeconds: 0,
    errorCount: 0,
    lastError: null,
  });

  const updateAudioTracks = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const tracksList = (video as any).audioTracks;
    if (tracksList) {
      const tracks: AudioTrackInfo[] = [];
      for (let i = 0; i < tracksList.length; i++) {
        const t = tracksList[i];
        tracks.push({
          id: t.id || `track-${i}`,
          label: t.label || `Track ${i + 1}`,
          language: t.language || 'unknown',
          enabled: t.enabled,
          index: i
        });
      }
      setAudioTracks(tracks);
    } else {
      setAudioTracks([]);
    }
  }, []);

  // Check native audio tracks API support
  useEffect(() => {
    if (videoRef.current) {
      setHasAudioTrackSupport(typeof (videoRef.current as any).audioTracks !== 'undefined');
    } else {
      const tempVideo = document.createElement('video');
      setHasAudioTrackSupport(typeof (tempVideo as any).audioTracks !== 'undefined');
    }
  }, []);

  // Listen for audio track updates
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const tracksList = (video as any).audioTracks;
    if (tracksList) {
      const handleTrackChange = () => {
        updateAudioTracks();
      };

      tracksList.addEventListener('addtrack', handleTrackChange);
      tracksList.addEventListener('removetrack', handleTrackChange);
      tracksList.addEventListener('change', handleTrackChange);

      // Initial read
      updateAudioTracks();

      return () => {
        tracksList.removeEventListener('addtrack', handleTrackChange);
        tracksList.removeEventListener('removetrack', handleTrackChange);
        tracksList.removeEventListener('change', handleTrackChange);
      };
    }
  }, [videoUrl, updateAudioTracks]);

  // Close audio menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (audioMenuRef.current && !audioMenuRef.current.contains(event.target as Node)) {
        setShowAudioMenu(false);
      }
    };

    if (showAudioMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showAudioMenu]);

  const selectAudioTrack = (index: number) => {
    const video = videoRef.current;
    if (!video) return;

    const tracksList = (video as any).audioTracks;
    if (tracksList && tracksList[index]) {
      for (let i = 0; i < tracksList.length; i++) {
        tracksList[i].enabled = (i === index);
      }
      updateAudioTracks();
    }
    setShowAudioMenu(false);
  };

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    setShowControls(true);

    if (!isPlaying || isHoveringControls || isDraggingScrubber) {
      return;
    }

    inactivityTimerRef.current = setTimeout(() => {
      setShowControls(false);
    }, 2500);
  }, [isPlaying, isHoveringControls, isDraggingScrubber]);

  const handleInteraction = useCallback(() => {
    resetInactivityTimer();
  }, [resetInactivityTimer]);

  useEffect(() => {
    if (!isDraggingScrubber) return;
    const handleMouseUp = () => {
      setIsDraggingScrubber(false);
    };
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchend', handleMouseUp);
    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchend', handleMouseUp);
    };
  }, [isDraggingScrubber]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFull = !!(
        document.fullscreenElement &&
        (document.fullscreenElement === containerRef.current ||
          containerRef.current?.contains(document.fullscreenElement))
      );
      setIsFullscreen(isFull);
      handleInteraction();
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [handleInteraction]);

  useEffect(() => {
    const handleKeyDown = () => {
      const isPlayerFocused = containerRef.current?.contains(document.activeElement);
      const isFullscreenActive = !!document.fullscreenElement;
      if (isPlayerFocused || isFullscreenActive) {
        handleInteraction();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleInteraction]);

  useEffect(() => {
    resetInactivityTimer();
  }, [isPlaying, isHoveringControls, isDraggingScrubber, resetInactivityTimer]);

  useEffect(() => {
    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
    };
  }, []);

  // Drive pre-loading overlay (drive/remote only)
  const [showDriveLoader, setShowDriveLoader] = useState(isPreloading);
  const [driveProgress, setDriveProgress] = useState(0);
  const driveProgressRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [showSyncOverlay, setShowSyncOverlay] = useState(false);
  const [hostBuffering, setHostBuffering] = useState(false);
  const [hostError, setHostError] = useState(false);
  const [isAdminBuffering, setIsAdminBuffering] = useState(false);
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const currentUsernameRef = useRef(currentUsername);
  currentUsernameRef.current = currentUsername;
  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;
  const bufferingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearBufferingIndicators = useCallback(() => {
    if (bufferingTimerRef.current) {
      clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    setIsBuffering(false);
    setIsAdminBuffering(false);
  }, []);

  // For local files: track canplay fired (used to fire onBufferedReady exactly once)
  const viewerReadySentRef = useRef(false);
  const MIN_BUFFER_SECONDS = 5; // only used for drive/remote

  const isLocal = videoSource === 'local';

  // Reset on videoUrl change
  useEffect(() => {
    setDuration(0);
    setCurrentTime(0);
    clearBufferingIndicators();
    setHostBuffering(false);
    setHostError(false);
    viewerReadySentRef.current = false;
    setAudioTracks([]);
    setShowAudioMenu(false);
    setShowSpeedMenu(false);
    setShowQualityMenu(false);
    setLocalError(null);
    setUsePreviewIframe(false);
    setPlaybackRate(1);
    const initialQual = adaptiveSupported ? 'Auto' : qualities[0]?.label || 'Original';
    setSelectedQuality(initialQual);
    loadStartMsRef.current = Date.now();
    bufferingStartedMsRef.current = null;
    seekStartedMsRef.current = null;
    setTelemetry({
      provider: videoSource,
      deliveryMethod:
        initialPlaybackMethod || (videoSource === 'local' ? 'local_blob' : 'range_stream'),
      selectedQuality: initialQual,
      startupDelayMs: null,
      timeToFirstFrameMs: null,
      bufferingCount: 0,
      totalBufferingMs: 0,
      lastSeekLatencyMs: null,
      bufferedAheadSeconds: 0,
      errorCount: 0,
      lastError: null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  // Drive loader overlay: only for drive/remote
  useEffect(() => {
    if (isLocal) return; // no overlay for local files

    if (isPreloading) {
      setShowDriveLoader(true);
      setDriveProgress(0);
      let progress = 0;
      driveProgressRef.current = setInterval(() => {
        progress += Math.max(0.5, (90 - progress) * 0.04);
        if (progress >= 90) {
          progress = 90;
          if (driveProgressRef.current) clearInterval(driveProgressRef.current);
        }
        setDriveProgress(Math.round(progress));
      }, 150);
    } else {
      if (driveProgressRef.current) clearInterval(driveProgressRef.current);
      setDriveProgress(100);
      setTimeout(() => setShowDriveLoader(false), 600);
    }
    return () => {
      if (driveProgressRef.current) clearInterval(driveProgressRef.current);
    };
  }, [isPreloading, isLocal]);

  const isSyncingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (bufferingTimerRef.current) {
        clearTimeout(bufferingTimerRef.current);
      }
    };
  }, []);

  const applySyncStateToVideo = useCallback(
    (state: NonNullable<VideoPlayerProps['syncState']>, forceImmediateSeek = false) => {
      const video = videoRef.current;
      if (!video) return;
      const action = state.action;

      if (Number.isFinite(state.duration) && Number(state.duration) > 0) {
        setDuration(Number(state.duration));
      }

      if (action === 'BUFFERING') {
        if (!isLocal) {
          setHostBuffering(true);
          setHostError(false);
          if (!video.paused) video.pause();
          setIsPlaying(false);
        }
        return;
      }
      if (action === 'ERROR') {
        if (!isAdminRef.current) {
          setHostError(true);
        }
        setHostBuffering(false);
        if (!video.paused) video.pause();
        setIsPlaying(false);
        return;
      }

      setHostBuffering(false);
      setHostError(false);

      // Controllers do not self-seek/rewind on their own echoed PLAY/PAUSE/SEEK updates;
      // only apply remote controller overrides or an explicit SYNC_STATE aimed at this tab.
      if (isAdminRef.current) {
        const isTargetedJoinSync =
          action === 'SYNC_STATE' &&
          (!state.targetUsername ||
            !currentUsernameRef.current ||
            state.targetUsername === currentUsernameRef.current);
        const isFromDifferentController = Boolean(
          state.sender && currentUsernameRef.current && state.sender !== currentUsernameRef.current
        );
        if (!isTargetedJoinSync && !isFromDifferentController) {
          return;
        }
      }

      const {
        targetTime,
        latencyMs,
        rate: targetRate,
      } = estimateCalibratedTargetTime({
        currentTime: state.currentTime,
        playing: state.playing,
        updatedAtMs: state.updatedAt,
        clockOffsetMs: clockOffsetMsRef.current,
        playbackRate: state.playbackRate,
      });
      if (state.playing) {
        setLatencyText(`${latencyMs > 0 ? latencyMs : 5}ms`);
      } else {
        setLatencyText('Synced');
      }

      // If metadata has not loaded yet, wait for loadedmetadata before seeking/playing from 0:00
      if (video.readyState < 1) {
        setPlaybackRate(targetRate);
        return;
      }

      isSyncingRef.current = true;
      setPlaybackRate(targetRate);

      const clampedTarget = Math.min(targetTime, video.duration || targetTime);
      const adj = computeSyncAdjustment(video.currentTime, clampedTarget, state.playing);
      if (forceImmediateSeek && Math.abs(video.currentTime - clampedTarget) > 0.35) {
        video.playbackRate = targetRate;
        video.currentTime = clampedTarget;
      } else if (adj.type === 'seek') {
        video.playbackRate = targetRate;
        video.currentTime = Math.min(adj.targetTime, video.duration || adj.targetTime);
      } else if (adj.type === 'rate') {
        video.playbackRate = Number((targetRate * adj.rateMultiplier).toFixed(2));
      } else {
        video.playbackRate = targetRate;
      }

      if (state.playing) {
        if (video.paused) {
          video
            .play()
            .then(() => {
              setShowSyncOverlay(false);
            })
            .catch(() => {
              setIsMuted(true);
              video.muted = true;
              video
                .play()
                .then(() => {
                  setShowSyncOverlay(false);
                })
                .catch(() => {
                  setShowSyncOverlay(true);
                });
            });
        } else {
          setShowSyncOverlay(false);
        }
      } else {
        setShowSyncOverlay(false);
        if (!video.paused) video.pause();
      }

      setIsPlaying(state.playing);
      setTimeout(() => {
        isSyncingRef.current = false;
      }, 150);
    },
    [isLocal]
  );

  // Sync state handler for viewers and newly joining tabs
  useEffect(() => {
    if (!syncState) return;
    applySyncStateToVideo(syncState);
  }, [syncState, applySyncStateToVideo]);

  // Single active controller sends lightweight live timestamp heartbeats while playing
  useEffect(() => {
    if (!emitHeartbeat) return;
    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 1) return;
      onPlaybackChange?.('TIME_HEARTBEAT', video.currentTime, {
        playbackRate: video.playbackRate || 1,
        playing: !video.paused,
        duration: Number.isFinite(video.duration) ? video.duration : undefined,
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [emitHeartbeat, onPlaybackChange]);

  // Periodic tiered drift check for viewers using server-calibrated clock offset
  useEffect(() => {
    if (isAdmin) return;
    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || !syncState) return;
      const { targetTime: expectedTime, rate: targetRate } = estimateCalibratedTargetTime({
        currentTime: syncState.currentTime,
        playing: syncState.playing,
        updatedAtMs: syncState.updatedAt,
        clockOffsetMs: clockOffsetMsRef.current,
        playbackRate: syncState.playbackRate,
      });
      const adj = computeSyncAdjustment(video.currentTime, expectedTime, syncState.playing);
      if (adj.type === 'seek' && syncState.playing) {
        isSyncingRef.current = true;
        video.playbackRate = targetRate;
        video.currentTime = Math.min(adj.targetTime, video.duration || adj.targetTime);
        setTimeout(() => { isSyncingRef.current = false; }, 100);
      } else if (adj.type === 'rate' && syncState.playing) {
        video.playbackRate = Number((targetRate * adj.rateMultiplier).toFixed(2));
      } else if (video.playbackRate !== targetRate) {
        video.playbackRate = targetRate;
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [syncState, isAdmin]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    };
  }, []);

  const handleSyncClick = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setIsMuted(false);
    isSyncingRef.current = true;
    video.play()
      .then(() => {
        setShowSyncOverlay(false);
        if (syncState) {
          const { targetTime } = estimateCalibratedTargetTime({
            currentTime: syncState.currentTime,
            playing: syncState.playing,
            updatedAtMs: syncState.updatedAt,
            clockOffsetMs: clockOffsetMsRef.current,
            playbackRate: syncState.playbackRate,
          });
          video.currentTime = Math.min(targetTime, video.duration || targetTime);
        }
      })
      .catch(console.error)
      .finally(() => { setTimeout(() => { isSyncingRef.current = false; }, 150); });
  };

  // ── Event handlers — behavior differs by videoSource ────────────────────────

  /**
   * 'waiting' fires when the browser stalls waiting for data.
   * - LOCAL: this should NEVER happen (blob URL). If it somehow fires, ignore it.
   * - DRIVE/REMOTE: show spinner, broadcast BUFFERING to viewers.
   */
  const handleWaiting = () => {
    const video = videoRef.current;
    if (isLocal || !video || video.readyState >= 3) return;
    if (bufferingStartedMsRef.current === null) {
      bufferingStartedMsRef.current = Date.now();
      setTelemetry((prev) => ({ ...prev, bufferingCount: prev.bufferingCount + 1 }));
    }
    if (bufferingTimerRef.current) return;

    const delayMs = isAdminRef.current ? 1800 : 450;
    bufferingTimerRef.current = setTimeout(() => {
      bufferingTimerRef.current = null;
      const v = videoRef.current;
      if (!v || v.readyState >= 3) return;
      if (isAdminRef.current && v.paused) return;
      if (!isAdminRef.current && !syncStateRef.current?.playing && !v.seeking) return;
      setIsBuffering(true);
      if (isAdminRef.current && !isSyncingRef.current) {
        setIsAdminBuffering(true);
        onPlaybackChange?.('BUFFERING', v.currentTime || 0);
      }
    }, delayMs);
  };

  const handlePlaying = () => {
    const wasAdminBuffering = isAdminBuffering;
    setIsPlaying(true);
    setLocalError(null);
    setHostError(false);
    setHostBuffering(false);
    clearBufferingIndicators();
    const now = Date.now();
    if (bufferingStartedMsRef.current !== null) {
      const elapsed = Math.max(0, now - bufferingStartedMsRef.current);
      bufferingStartedMsRef.current = null;
      setTelemetry((prev) => ({ ...prev, totalBufferingMs: prev.totalBufferingMs + elapsed }));
    }
    setTelemetry((prev) => ({
      ...prev,
      timeToFirstFrameMs: prev.timeToFirstFrameMs ?? Math.max(0, now - loadStartMsRef.current),
    }));
    if (isAdmin && !isSyncingRef.current && wasAdminBuffering) {
      onPlaybackChange?.('PLAY', videoRef.current?.currentTime || 0, { playbackRate });
    }
  };

  const handleNativeError = () => {
    const errorObj = videoRef.current?.error;
    let message = 'A media loading error occurred.';
    if (errorObj) {
      if (errorObj.code === 2) {
        message = 'Network interruption prevented video streaming. Click Retry or check your connection.';
      } else if (errorObj.code === 3) {
        message = 'Playback failed: The video stream appears corrupted or uses an unsupported decoder.';
      } else if (errorObj.code === 4) {
        message = previewFallbackUrl
          ? 'Video format or codec is not directly supported in this browser player. Use Retry or switch to Google Drive Preview.'
          : 'Video format or codec could not be played directly in this browser. Click Retry Playback or check stream availability.';
      }
    }
    setLocalError(message);
    setTelemetry((prev) => ({
      ...prev,
      errorCount: prev.errorCount + 1,
      lastError: message,
    }));
    if (isAdmin && !isSyncingRef.current) {
      onPlaybackChange?.('ERROR', videoRef.current?.currentTime || 0);
    }
  };

  const handleRetryPlayback = () => {
    setLocalError(null);
    setHostError(false);
    setHostBuffering(false);
    setUsePreviewIframe(false);
    if (onRetry) {
      onRetry();
      return;
    }
    const video = videoRef.current;
    if (video) {
      const resumeAt = currentTime;
      loadStartMsRef.current = Date.now();
      video.load();
      if (resumeAt > 0) {
        video.currentTime = resumeAt;
      }
    }
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setTelemetry((prev) => ({
      ...prev,
      startupDelayMs: prev.startupDelayMs ?? Math.max(0, Date.now() - loadStartMsRef.current),
    }));
    updateAudioTracks();
    if (syncStateRef.current) {
      applySyncStateToVideo(syncStateRef.current, true);
    }
  };

  const handlePlay = () => {
    setIsPlaying(true);
    if (isAdmin && !isSyncingRef.current) {
      onPlaybackChange?.('PLAY', videoRef.current?.currentTime || 0, { playbackRate });
    }
  };

  const handlePause = () => {
    setIsPlaying(false);
    if (isAdmin && !isSyncingRef.current) {
      onPlaybackChange?.('PAUSE', videoRef.current?.currentTime || 0, { playbackRate });
    }
  };

  const lastEndedEmitMsRef = useRef<number>(0);

  const handleEnded = () => {
    setIsPlaying(false);
    const t = videoRef.current?.duration || currentTime;
    const nowPerf = performance.now();
    if (nowPerf - lastEndedEmitMsRef.current < 500) {
      return;
    }
    lastEndedEmitMsRef.current = nowPerf;
    onPlaybackEnded?.(t);
    if (isAdmin && !isSyncingRef.current) {
      onPlaybackChange?.('VIDEO_ENDED', t, { playbackRate });
    }
  };

  const handleSeeked = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    if (seekStartedMsRef.current !== null) {
      const seekLat = Math.max(0, Date.now() - seekStartedMsRef.current);
      seekStartedMsRef.current = null;
      setTelemetry((prev) => ({ ...prev, lastSeekLatencyMs: seekLat }));
    }
    if (isLocal || !syncStateRef.current?.playing || video.readyState >= 3) {
      clearBufferingIndicators();
    }
    const recentManual = lastManualSeekRef.current;
    const isDuplicateSeek =
      recentManual !== null &&
      performance.now() - recentManual.at < 350 &&
      Math.abs(video.currentTime - recentManual.time) < 0.35;
    if (isAdmin && !isSyncingRef.current && !isDuplicateSeek) {
      onPlaybackChange?.('SEEK', video.currentTime, { playbackRate });
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    if (isBuffering && !video.paused && video.readyState >= 3) {
      setIsBuffering(false);
    }
    if (video.buffered.length > 0) {
      for (let i = 0; i < video.buffered.length; i++) {
        if (
          video.currentTime >= video.buffered.start(i) &&
          video.currentTime <= video.buffered.end(i)
        ) {
          const ahead = Math.max(0, video.buffered.end(i) - video.currentTime);
          setTelemetry((prev) => ({
            ...prev,
            bufferedAheadSeconds: Number(ahead.toFixed(1)),
          }));
          break;
        }
      }
    }
  };

  const handleDurationChange = () => {
    if (!videoRef.current) return;
    const dur = videoRef.current.duration;
    const authoritative = syncStateRef.current?.duration;
    const nextDuration = resolveAuthoritativeDuration(authoritative, dur);
    setDuration(nextDuration);
    onDurationLoaded?.(nextDuration);
  };

  const handleSeeking = () => {
    seekStartedMsRef.current = Date.now();
    if (!isLocal) setIsBuffering(true);
  };

  /**
   * 'canplay' fires when the browser has enough data.
   * - LOCAL: fire onBufferedReady immediately — the entire file is available.
   * - DRIVE/REMOTE: clear Drive overlay, check buffered range.
   */
  const handleCanPlay = useCallback(() => {
    clearBufferingIndicators();
    setLocalError(null);
    setHostError(false);
    setHostBuffering(false);
    updateAudioTracks();

    if (isLocal) {
      // Local file: immediately ready — fire once
      if (!viewerReadySentRef.current) {
        viewerReadySentRef.current = true;
        // Pass full duration as "buffered" to signal complete readiness
        onBufferedReady?.(videoRef.current?.duration || 999);
      }
      onCanPlayReady?.();
      return;
    }

    // Drive/remote: finish Drive overlay
    if (showDriveLoader) {
      if (driveProgressRef.current) clearInterval(driveProgressRef.current);
      setDriveProgress(100);
      setTimeout(() => setShowDriveLoader(false), 500);
    }
    onCanPlayReady?.();

    // Check if enough data already downloaded
    const video = videoRef.current;
    if (video && !viewerReadySentRef.current && video.buffered.length > 0) {
      const buf = video.buffered.end(video.buffered.length - 1) - video.buffered.start(0);
      if (buf >= MIN_BUFFER_SECONDS) {
        viewerReadySentRef.current = true;
        onBufferedReady?.(buf);
      }
    }
  }, [showDriveLoader, onCanPlayReady, onBufferedReady, isLocal, clearBufferingIndicators]);

  /**
   * 'progress' fires as the browser downloads more data.
   * - LOCAL: not needed (entire file is available); skip.
   * - DRIVE/REMOTE: detect when MIN_BUFFER_SECONDS downloaded.
   */
  const handleProgress = useCallback(() => {
    if (isLocal) return; // local blob is fully available — no download progress
    const video = videoRef.current;
    if (!video || viewerReadySentRef.current || video.buffered.length === 0) return;
    const buf = video.buffered.end(video.buffered.length - 1) - video.buffered.start(0);
    if (buf >= MIN_BUFFER_SECONDS) {
      viewerReadySentRef.current = true;
      onBufferedReady?.(buf);
    }
  }, [onBufferedReady, isLocal]);

  const handleSelectPlaybackRate = (nextRate: number) => {
    if (!isAdmin || !videoRef.current) return;
    setPlaybackRate(nextRate);
    videoRef.current.playbackRate = nextRate;
    setShowSpeedMenu(false);
    onPlaybackChange?.(isPlaying ? 'PLAY' : 'PAUSE', videoRef.current.currentTime, {
      playbackRate: nextRate,
    });
  };

  const handleSelectQuality = (label: string) => {
    setSelectedQuality(label);
    setTelemetry((prev) => ({ ...prev, selectedQuality: label }));
    setShowQualityMenu(false);
    onQualityChange?.(label);
  };

  const togglePlay = useCallback(() => {
    if (!isAdmin || isPlayDisabled || !videoRef.current) return;
    if (videoRef.current.paused) videoRef.current.play();
    else videoRef.current.pause();
  }, [isAdmin, isPlayDisabled]);

  const handleVideoClick = useCallback(() => {
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = null;
      togglePlay();
    }, 220);
  }, [togglePlay]);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const toggleMute = useCallback(() => {
    if (!videoRef.current) return;
    const nextMuted = !videoRef.current.muted;
    setIsMuted(nextMuted);
    videoRef.current.muted = nextMuted;
    if (!nextMuted && videoRef.current.volume === 0) {
      setVolume(0.5);
      videoRef.current.volume = 0.5;
    }
  }, []);

  const handleScrubberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin || !videoRef.current) return;
    const seekTarget = parseFloat(e.target.value);
    isSyncingRef.current = true;
    seekStartedMsRef.current = Date.now();
    lastManualSeekRef.current = { time: seekTarget, at: performance.now() };
    videoRef.current.currentTime = seekTarget;
    setCurrentTime(seekTarget);
    onPlaybackChange?.('SEEK', seekTarget, { playbackRate });
    setTimeout(() => { isSyncingRef.current = false; }, isLocal ? 50 : 150);
  };

  const toggleFullScreen = useCallback(() => {
    if (!videoRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      const container = containerRef.current || videoRef.current.parentElement;
      if (container) container.requestFullscreen().catch(() => videoRef.current?.requestFullscreen());
      else videoRef.current.requestFullscreen();
    }
  }, []);

  const handleVideoDoubleClick = useCallback(() => {
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    toggleFullScreen();
  }, [toggleFullScreen]);

  // Keyboard shortcuts when container is focused or in fullscreen (ignore when typing in inputs)
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || activeEl?.isContentEditable) {
        return;
      }
      const inScope =
        Boolean(document.fullscreenElement && containerRef.current?.contains(document.fullscreenElement)) ||
        Boolean(containerRef.current?.contains(activeEl));
      if (!inScope || usePreviewIframe) return;

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        if (isAdmin) {
          e.preventDefault();
          togglePlay();
        }
      } else if (key === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullScreen();
      } else if (key === 'arrowleft' && isAdmin && videoRef.current) {
        e.preventDefault();
        const t = Math.max(0, videoRef.current.currentTime - 5);
        lastManualSeekRef.current = { time: t, at: performance.now() };
        videoRef.current.currentTime = t;
        setCurrentTime(t);
        onPlaybackChange?.('SEEK', t, { playbackRate });
      } else if (key === 'arrowright' && isAdmin && videoRef.current) {
        e.preventDefault();
        const t = Math.min(videoRef.current.duration || currentTime + 5, videoRef.current.currentTime + 5);
        lastManualSeekRef.current = { time: t, at: performance.now() };
        videoRef.current.currentTime = t;
        setCurrentTime(t);
        onPlaybackChange?.('SEEK', t, { playbackRate });
      } else if (key === 'arrowup' && videoRef.current) {
        e.preventDefault();
        const nextVol = Math.min(1, Number((videoRef.current.volume + 0.1).toFixed(2)));
        videoRef.current.volume = nextVol;
        videoRef.current.muted = false;
        setVolume(nextVol);
        setIsMuted(false);
      } else if (key === 'arrowdown' && videoRef.current) {
        e.preventDefault();
        const nextVol = Math.max(0, Number((videoRef.current.volume - 0.1).toFixed(2)));
        videoRef.current.volume = nextVol;
        videoRef.current.muted = nextVol === 0;
        setVolume(nextVol);
        setIsMuted(nextVol === 0);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [currentTime, isAdmin, onPlaybackChange, playbackRate, toggleFullScreen, toggleMute, togglePlay, usePreviewIframe]);

  const formatTime = (time: number) => {
    if (isNaN(time)) return '0:00';
    const m = Math.floor(time / 60);
    const s = Math.floor(time % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Whether to show any buffering indicator — NEVER for local files
  const showBufferingIndicator = !isLocal && (isBuffering || isAdminBuffering || hostBuffering);

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onMouseMove={handleInteraction}
      onTouchStart={handleInteraction}
      className={`mb-media-stage relative w-full aspect-video bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 shadow-2xl transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] ${
        isFullscreen && !showControls ? 'cursor-none' : ''
      }`}
    >

      {/* Google Drive Preview Iframe Fallback (explicit compatibility fallback only) */}
      {usePreviewIframe && previewFallbackUrl ? (
        <div className="relative w-full h-full bg-black">
          <iframe
            src={previewFallbackUrl}
            title="Google Drive Official Preview Player"
            allow="autoplay; fullscreen"
            className="w-full h-full border-0"
          />
          <button
            type="button"
            onClick={() => setUsePreviewIframe(false)}
            className="absolute top-3 right-3 z-40 px-3 py-1.5 rounded-lg bg-[#11141B]/90 border border-white/20 text-xs font-semibold text-white hover:bg-[#181B24]"
          >
            Return to Movbee Player
          </button>
        </div>
      ) : (
        /* Native Custom HTML5 Video Element */
        <video
          ref={videoRef}
          src={videoUrl}
          crossOrigin={crossOrigin}
          className={`w-full h-full object-contain ${!isAdmin ? 'pointer-events-none' : ''}`}
          onClick={handleVideoClick}
          onDoubleClick={handleVideoDoubleClick}
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={handlePlay}
          onPause={handlePause}
          onEnded={handleEnded}
          onSeeked={handleSeeked}
          onTimeUpdate={handleTimeUpdate}
          onDurationChange={handleDurationChange}
          onSeeking={handleSeeking}
          onCanPlay={handleCanPlay}
          onProgress={handleProgress}
          onWaiting={handleWaiting}
          onPlaying={handlePlaying}
          onError={handleNativeError}
          preload="metadata"
          playsInline
        />
      )}

      {/* Audio Track Selector Popover */}
      {showAudioMenu && showControls && (
        <div
          ref={audioMenuRef}
          className="absolute bottom-20 right-4 bg-slate-950/95 backdrop-blur-md border border-slate-800 p-3.5 rounded-2xl shadow-2xl z-40 w-64 flex flex-col gap-2 transition-all animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <div className="flex items-center justify-between border-b border-slate-800/60 pb-2 mb-1">
            <span className="text-xs font-bold text-slate-200">Audio Language</span>
            <span className="text-[10px] text-slate-500 font-mono">
              {!hasAudioTrackSupport ? 'Experimental' : `${audioTracks.length} tracks`}
            </span>
          </div>

          {!hasAudioTrackSupport ? (
            <div className="text-left text-xs p-2 text-slate-400 bg-slate-900/40 rounded-xl leading-relaxed border border-slate-800/40">
              <p className="font-semibold text-slate-300 mb-1 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                Browser Setup Required
              </p>
              <p className="text-xs text-[#94a3b8] mb-2 leading-normal">
                Native audio track selection is hidden behind a flag in Chrome and Firefox.
              </p>
              <div className="bg-[#090b10] border border-[#263044] p-2 rounded-lg text-xs font-mono select-all text-[#cbd5e1] break-all">
                chrome://flags/#enable-experimental-web-platform-features
              </div>
              <p className="text-xs mt-2 text-[#60a5fa] leading-normal">
                Enable <b>Experimental Web Platform features</b> and relaunch your browser.
              </p>
            </div>
          ) : audioTracks.length === 0 ? (
            <div className="text-center text-xs py-4 text-[#94a3b8]">
              Default system audio track
            </div>
          ) : (
            <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
              {audioTracks.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => selectAudioTrack(track.index)}
                  className={`w-full min-h-[38px] text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-colors ${
                    track.enabled
                      ? 'bg-[#2563eb]/15 border border-[#2563eb]/35 text-[#93c5fd] font-semibold'
                      : 'hover:bg-[#161b29] border border-transparent text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="capitalize">{track.label}</span>
                    {track.language && track.language !== 'unknown' && (
                      <span className="text-xs text-[#94a3b8] font-mono">{track.language.toUpperCase()}</span>
                    )}
                  </div>
                  {track.enabled && (
                    <div className="w-2 h-2 rounded-full bg-[#60a5fa]" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Viewer guard overlay */}
      {!isAdmin && (
        <div className="absolute inset-0 bg-transparent cursor-not-allowed" />
      )}

      {/* ── Drive Pre-loading Overlay (drive/remote only) ────────────────── */}
      {!isLocal && showDriveLoader && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-md z-30 transition-opacity duration-500">
          <div className="flex flex-col items-center gap-4 mb-8">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full bg-blue-600/10 border border-blue-500/20 animate-ping" />
              <div className="relative w-16 h-16 rounded-full bg-gradient-to-br from-blue-700 to-indigo-700 border border-blue-500/30 flex items-center justify-center shadow-xl shadow-blue-900/40">
                <Cloud className="w-7 h-7 text-white" />
              </div>
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-white tracking-wide">Loading from Google Drive</p>
              <p className="text-[11px] text-slate-400 mt-1">Buffering video — playback will start shortly…</p>
            </div>
          </div>
          <div className="w-64">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] text-slate-500 font-mono">Buffering</span>
              <span className="text-[10px] text-blue-400 font-mono font-semibold">{driveProgress}%</span>
            </div>
            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-300 ease-out"
                style={{ width: `${driveProgress}%` }}
              />
            </div>
            <p className="text-[9px] text-slate-600 text-center mt-3 font-mono">
              {driveProgress < 90 ? 'Pre-fetching stream…' : 'Almost ready…'}
            </p>
          </div>
        </div>
      )}

      {/* ── Buffering Spinner (drive/remote only — NEVER for local) ─────── */}
      {showBufferingIndicator && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 backdrop-blur-xs transition-opacity z-20">
          <div className="flex flex-col items-center gap-3">
            <RefreshCw className="w-12 h-12 text-blue-500 animate-spin" />
            <span className="text-sm font-semibold text-slate-200">
              {hostBuffering
                ? 'Host is buffering... Please wait'
                : isAdminBuffering ? 'Buffering (Notifying viewers)...' : 'Synchronizing...'}
            </span>
          </div>
        </div>
      )}

      {/* ── Host Network Error Overlay ───────────────────────────────────── */}
      {hostError && !isAdmin && !localError && !usePreviewIframe && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/75 backdrop-blur-xs z-25 transition-opacity p-4">
          <div className="flex flex-col items-center gap-3 max-w-sm text-center p-6 bg-[#111520] border border-[#263044] rounded-3xl shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <span className="text-sm font-bold text-white">Host Stream Connection Error</span>
            <span className="text-xs text-[#cbd5e1] leading-relaxed">
              The host&apos;s player encountered a network or media loading error. Playback is paused.
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleRetryPlayback}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry Stream
              </button>
              {previewFallbackUrl && (
                <button
                  type="button"
                  onClick={() => setUsePreviewIframe(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#181B24] border border-white/[0.15] hover:bg-white/[0.08] text-white text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Use Google Drive Preview
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Playback Error & Recovery Overlay ───────────────────────────── */}
      {localError && !usePreviewIframe && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/85 backdrop-blur-xs z-30 transition-opacity p-4">
          <div className="flex flex-col items-center gap-3 max-w-md text-center p-6 bg-[#111520] border border-[#263044] rounded-2xl shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <span className="text-sm font-bold text-rose-300">Playback Interrupted or Format Unsupported</span>
            <span className="text-xs text-[#cbd5e1] leading-relaxed">
              {localError}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleRetryPlayback}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry Playback
              </button>
              {previewFallbackUrl && (
                <button
                  type="button"
                  onClick={() => setUsePreviewIframe(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#181B24] border border-white/[0.15] hover:bg-white/[0.08] text-white text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Use Google Drive Preview
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Playback Diagnostics Panel */}
      {showDiagnostics && !usePreviewIframe && (
        <div className="absolute top-14 right-4 z-40 w-72 rounded-2xl border border-white/[0.12] bg-[#0B0D14]/95 backdrop-blur-md p-3.5 text-[11px] text-[#cbd5e1] space-y-1.5 shadow-2xl tabular-nums">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Playback Diagnostics
            </span>
            <button
              type="button"
              onClick={() => setShowDiagnostics(false)}
              className="text-[#A1A1AA] hover:text-white text-xs"
            >
              Close
            </button>
          </div>
          <div className="flex justify-between"><span>Source:</span><span className="text-white font-mono">{telemetry.provider}</span></div>
          <div className="flex justify-between"><span>Delivery:</span><span className="text-white font-mono">{telemetry.deliveryMethod}</span></div>
          <div className="flex justify-between"><span>Quality:</span><span className="text-white">{selectedQuality}</span></div>
          <div className="flex justify-between"><span>Metadata Startup:</span><span className="text-white">{telemetry.startupDelayMs !== null ? `${telemetry.startupDelayMs} ms` : '—'}</span></div>
          <div className="flex justify-between"><span>Time to First Frame:</span><span className="text-white">{telemetry.timeToFirstFrameMs !== null ? `${telemetry.timeToFirstFrameMs} ms` : '—'}</span></div>
          <div className="flex justify-between"><span>Buffer Ahead:</span><span className="text-white">{telemetry.bufferedAheadSeconds} s</span></div>
          <div className="flex justify-between"><span>Buffering Events:</span><span className="text-white">{telemetry.bufferingCount} ({telemetry.totalBufferingMs} ms)</span></div>
          <div className="flex justify-between"><span>Last Seek Latency:</span><span className="text-white">{telemetry.lastSeekLatencyMs !== null ? `${telemetry.lastSeekLatencyMs} ms` : '—'}</span></div>
          {compatibilityWarning && (
            <p className="text-amber-300 text-[10px] pt-1 border-t border-white/[0.08]">{compatibilityWarning}</p>
          )}
        </div>
      )}

      {/* ── Autoplay / Click to Sync Overlay ────────────────────────────── */}
      {!isAdmin && showSyncOverlay && (
        <div
          onClick={handleSyncClick}
          className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-xs cursor-pointer z-35 transition-all hover:bg-black/70"
        >
          <div className="flex flex-col items-center gap-3 p-6 bg-slate-900/90 border border-slate-800 rounded-3xl shadow-2xl max-w-xs text-center">
            <div className="w-16 h-16 rounded-full bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400 animate-pulse">
              <Play className="w-8 h-8 fill-blue-400" />
            </div>
            <h4 className="text-sm font-bold text-white">Join Live Playback</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              The host has started the video. Tap anywhere to sync audio and video.
            </p>
          </div>
        </div>
      )}

      {/* ── Latency / Status Badge ───────────────────────────────────────── */}
      <div className={`absolute top-4 left-4 bg-slate-950/80 backdrop-blur-md border border-slate-800 px-3 py-1 rounded-full flex items-center gap-2 transition-opacity duration-300 ${
        showControls && !showBufferingIndicator ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}>
        <span className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
        <span className="text-xs text-slate-300 font-mono">
          {isAdmin
            ? (isLocal ? 'Host · Local File' : 'Host Controller')
            : (isLocal ? `Viewer · Local · ${latencyText}` : `Viewer · ${latencyText}`)}
        </span>
      </div>

      {/* ── Source Badge (local only) ───────────────────────────────────── */}
      {isLocal && (
        <div className={`absolute top-4 right-4 flex items-center gap-1.5 bg-slate-950/80 backdrop-blur-md border border-emerald-800/40 px-2.5 py-1 rounded-full transition-opacity duration-300 ${
          showControls && !showBufferingIndicator ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="text-[10px] text-emerald-400 font-semibold font-mono">Local File</span>
        </div>
      )}

      {/* ── Admin: Waiting for Participants (local only, play disabled) ──── */}
      {isAdmin && isLocal && isPlayDisabled && (
        <div className={`absolute bottom-20 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-slate-950/90 backdrop-blur-md border border-blue-800/40 px-4 py-2 rounded-xl z-10 pointer-events-none transition-opacity duration-300 ${
          showControls && !showBufferingIndicator ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          <Users className="w-3.5 h-3.5 text-blue-400" />
          <span className="text-[11px] text-blue-300 font-semibold">Waiting for all participants to be ready…</span>
        </div>
      )}

      {/* ── Controls HUD ────────────────────────────────────────────────── */}
      <div
        onMouseEnter={() => setIsHoveringControls(true)}
        onMouseLeave={() => setIsHoveringControls(false)}
        className={`absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent transition-opacity duration-300 flex flex-col gap-3 ${
          showControls && !showBufferingIndicator ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >

        {/* Progress bar / Scrubber */}
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-mono text-[#e2e8f0] tabular-nums">{formatTime(currentTime)}</span>
          <input
            type="range"
            aria-label="Seek video playback timeline"
            min={0}
            max={duration || 100}
            step={0.1}
            value={currentTime}
            onChange={handleScrubberChange}
            onMouseDown={() => setIsDraggingScrubber(true)}
            onTouchStart={() => setIsDraggingScrubber(true)}
            disabled={!isAdmin}
            className={`w-full h-1.5 bg-[#263044] rounded-lg appearance-none cursor-pointer accent-[#e11d48] ${
              isAdmin ? 'hover:h-2 transition-all' : 'cursor-not-allowed'
            }`}
          />
          <span className="text-xs font-mono text-[#e2e8f0] tabular-nums">{formatTime(duration)}</span>
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            {/* Play/Pause */}
            {isAdmin ? (
              <button
                type="button"
                onClick={togglePlay}
                disabled={isPlayDisabled}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className={`min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-full transition-colors text-white ${
                  isPlayDisabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-white/10'
                }`}
                title={isPlayDisabled ? 'Waiting for all participants to be ready' : 'Play/Pause'}
              >
                {isPlaying ? <Pause className="w-5 h-5" aria-hidden="true" /> : <Play className="w-5 h-5 fill-white" aria-hidden="true" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSyncClick}
                disabled={!showSyncOverlay}
                aria-label={showSyncOverlay ? 'Join synchronized playback' : 'Playback locked to host'}
                className={`min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-full transition-colors ${
                  showSyncOverlay
                    ? 'hover:bg-white/10 text-[#60a5fa]'
                    : 'text-[#94a3b8] opacity-50 cursor-not-allowed'
                }`}
                title={showSyncOverlay ? 'Click to join playback' : 'Playback locked to Host'}
              >
                {isPlaying ? <Pause className="w-5 h-5" aria-hidden="true" /> : <Play className="w-5 h-5 fill-white" aria-hidden="true" />}
              </button>
            )}

            {/* Volume */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center hover:bg-white/10 rounded-full transition-colors text-[#e2e8f0]"
              >
                {isMuted ? <VolumeX className="w-5 h-5 text-rose-400" aria-hidden="true" /> : <Volume2 className="w-5 h-5" aria-hidden="true" />}
              </button>
              <input
                type="range"
                aria-label="Volume control"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-20 h-1.5 bg-[#263044] rounded-lg appearance-none cursor-pointer accent-[#60a5fa]"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {!isAdmin && (
              <span className="text-xs px-2.5 py-1 bg-[#111520] border border-[#263044] text-[#94a3b8] rounded-md select-none">
                Locked
              </span>
            )}

            {/* Playback Speed Control */}
            <div className="relative">
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() => {
                  setShowSpeedMenu(!showSpeedMenu);
                  setShowQualityMenu(false);
                }}
                aria-label="Playback speed"
                className={`min-h-[36px] px-2 rounded-lg text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors ${
                  isAdmin ? 'hover:bg-white/10 text-[#e2e8f0]' : 'opacity-60 text-[#94a3b8] cursor-not-allowed'
                }`}
                title="Playback Speed"
              >
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                {playbackRate}x
              </button>
              {showSpeedMenu && isAdmin && (
                <div className="absolute bottom-11 right-0 z-40 rounded-xl bg-[#0B0D14]/95 border border-white/[0.12] p-1.5 shadow-2xl flex flex-col gap-0.5 min-w-[78px]">
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rateOpt) => (
                    <button
                      key={rateOpt}
                      type="button"
                      onClick={() => handleSelectPlaybackRate(rateOpt)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono text-left ${
                        playbackRate === rateOpt
                          ? 'bg-[#E11D48] text-white'
                          : 'text-[#cbd5e1] hover:bg-white/10'
                      }`}
                    >
                      {rateOpt}x
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quality Display / Adaptive Quality Selector */}
            {(adaptiveSupported || qualities.length > 0) && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (adaptiveSupported && qualities.length > 0) {
                      setShowQualityMenu(!showQualityMenu);
                      setShowSpeedMenu(false);
                    }
                  }}
                  title={
                    adaptiveSupported
                      ? `Adaptive ${adaptiveManifestType?.toUpperCase() || ''} Quality`
                      : 'Fixed-resolution original stream'
                  }
                  className="min-h-[36px] px-2 rounded-lg text-[11px] font-semibold bg-white/[0.06] border border-white/[0.1] text-[#e2e8f0] hover:bg-white/10"
                >
                  {selectedQuality}
                </button>
                {showQualityMenu && adaptiveSupported && qualities.length > 0 && (
                  <div className="absolute bottom-11 right-0 z-40 rounded-xl bg-[#0B0D14]/95 border border-white/[0.12] p-1.5 shadow-2xl flex flex-col gap-0.5 min-w-[110px]">
                    <button
                      type="button"
                      onClick={() => handleSelectQuality('Auto')}
                      className={`px-2.5 py-1 rounded-lg text-xs text-left ${
                        selectedQuality === 'Auto' ? 'bg-[#E11D48] text-white' : 'text-[#cbd5e1] hover:bg-white/10'
                      }`}
                    >
                      Auto
                    </button>
                    {qualities.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => handleSelectQuality(q.label)}
                        className={`px-2.5 py-1 rounded-lg text-xs text-left ${
                          selectedQuality === q.label
                            ? 'bg-[#E11D48] text-white'
                            : 'text-[#cbd5e1] hover:bg-white/10'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Playback Diagnostics Toggle */}
            <Tooltip content={showDiagnostics ? 'Hide Playback Diagnostics' : 'Playback Diagnostics'}>
              <button
                type="button"
                onClick={() => setShowDiagnostics(!showDiagnostics)}
                aria-label="Toggle playback diagnostics"
                className={`min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-full transition-colors ${
                  showDiagnostics ? 'text-emerald-400 bg-white/10' : 'text-[#e2e8f0] hover:bg-white/10'
                }`}
              >
                <Activity className="w-4 h-4" aria-hidden="true" />
              </button>
            </Tooltip>

            {/* Google Drive Preview Fallback Shortcut */}
            {previewFallbackUrl && !usePreviewIframe && (
              <Tooltip content="Switch to Google Drive Preview Fallback">
                <button
                  type="button"
                  onClick={() => setUsePreviewIframe(true)}
                  aria-label="Open Google Drive preview fallback"
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center hover:bg-white/10 rounded-full transition-colors text-[#e2e8f0]"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </button>
              </Tooltip>
            )}

            {/* Audio Track Selector Button */}
            <Tooltip content="Audio Tracks">
              <button
                type="button"
                onClick={() => setShowAudioMenu(!showAudioMenu)}
                aria-expanded={showAudioMenu}
                aria-label="Audio tracks"
                className={`min-w-[36px] min-h-[36px] inline-flex items-center justify-center hover:bg-white/10 rounded-full transition-colors ${
                  showAudioMenu ? 'text-[#60a5fa] bg-white/10' : 'text-[#e2e8f0]'
                }`}
              >
                <Headphones className="w-4 h-4" aria-hidden="true" />
              </button>
            </Tooltip>
            <Tooltip content={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}>
              <button
                type="button"
                onClick={toggleFullScreen}
                aria-label="Toggle fullscreen video"
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center hover:bg-white/10 rounded-full transition-colors text-[#e2e8f0]"
              >
                <Maximize className="w-4 h-4" aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  );
};
