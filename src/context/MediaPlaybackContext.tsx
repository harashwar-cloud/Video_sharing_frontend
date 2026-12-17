import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getToken } from '../services/api';
import { GoogleDrivePlaybackProvider } from '../services/playbackProviders/GoogleDrivePlaybackProvider';
import { formatDriveUserError } from '../utils/googleDriveHelpers';
import {
  isPlayableMediaItem,
  resolveVideoStreamUrl,
  shouldRequireDrivePreviewFallback,
} from '../utils/mediaStreamHelpers.ts';

export interface MediaVideoItem {
  id: number | string;
  title: string;
  description?: string;
  fileName?: string | null;
  source?: string;
  uploadDate?: string;
  size?: number;
  duration?: number;
  contentType?: string;
  downloadUrl?: string | null;
  driveFileId?: string | null;
  resolution?: string | null;
  checksum?: string | null;
  thumbnailUrl?: string | null;
  ownerUserId?: string | null;
  visibility?: string | null;
  roomCode?: string | null;
  mediaCategory?: string | null;
  isPlayableVideo?: boolean;
}

export interface ContinueWatchingEntry {
  videoId: string;
  title: string;
  source?: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

interface MediaPlaybackContextValue {
  activeVideo: MediaVideoItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isExpanded: boolean;
  streamError: string;
  continueWatching: ContinueWatchingEntry[];
  videoRef: React.RefObject<HTMLVideoElement | null>;
  playVideo: (video: MediaVideoItem, resumeAtSeconds?: number) => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (nextVol: number) => void;
  toggleMute: () => void;
  setExpanded: (expanded: boolean) => void;
  stopPlayback: () => void;
  syncFromVideoElement: (patch: {
    isPlaying?: boolean;
    currentTime?: number;
    duration?: number;
    error?: string;
  }) => void;
  resolveStreamUrl: (video: MediaVideoItem) => string | null;
}

const CONTINUE_STORAGE_KEY = 'movbee_continue_watching_v1';
const PREF_VOLUME_KEY = 'movbee_player_volume_v1';

const MediaPlaybackContext = createContext<MediaPlaybackContextValue | null>(null);

function loadStoredContinueWatching(): ContinueWatchingEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CONTINUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.videoId === 'string' &&
          typeof item.title === 'string' &&
          typeof item.currentTime === 'number' &&
          typeof item.duration === 'number'
      )
      .slice(0, 12);
  } catch {
    return [];
  }
}

export { resolveVideoStreamUrl, isPlayableMediaItem };

export const MediaPlaybackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingResumeRef = useRef<number | null>(null);
  const driveProviderRef = useRef<GoogleDrivePlaybackProvider>(new GoogleDrivePlaybackProvider());
  const [resolvedDriveStream, setResolvedDriveStream] = useState<{
    videoId: string;
    url: string;
  } | null>(null);

  const [activeVideo, setActiveVideo] = useState<MediaVideoItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isExpanded, setExpanded] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [volume, setVolumeState] = useState<number>(() => {
    if (typeof window === 'undefined') return 0.85;
    const saved = Number(window.localStorage.getItem(PREF_VOLUME_KEY));
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  });
  const [isMuted, setIsMuted] = useState(false);
  const [continueWatching, setContinueWatching] = useState<ContinueWatchingEntry[]>(() =>
    loadStoredContinueWatching()
  );

  const persistContinueEntry = useCallback(
    (video: MediaVideoItem, timeSec: number, durSec: number) => {
      if (!video || !Number.isFinite(timeSec) || !Number.isFinite(durSec) || durSec <= 0) return;
      if (timeSec < 1) return;
      const vidId = String(video.id);
      setContinueWatching((prev) => {
        const filtered = prev.filter((e) => e.videoId !== vidId);
        // Remove finished entries (> 96% watched)
        if (timeSec / durSec >= 0.96) {
          try {
            window.localStorage.setItem(CONTINUE_STORAGE_KEY, JSON.stringify(filtered));
          } catch {}
          return filtered;
        }
        const next: ContinueWatchingEntry[] = [
          {
            videoId: vidId,
            title: video.title,
            source: video.source,
            currentTime: timeSec,
            duration: durSec,
            updatedAt: Date.now(),
          },
          ...filtered,
        ].slice(0, 12);
        try {
          window.localStorage.setItem(CONTINUE_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    []
  );

  const playVideo = useCallback(
    (video: MediaVideoItem, resumeAtSeconds?: number) => {
      setStreamError('');
      if (!isPlayableMediaItem(video)) {
        setActiveVideo(video);
        setIsPlaying(false);
        setCurrentTime(0);
        setDuration(0);
        setStreamError(
          'This file is not a supported video format for playback.'
        );
        return;
      }
      const isDrive = (video.source || '').toLowerCase() === 'drive' && Boolean(video.driveFileId);
      if (isDrive && video.driveFileId) {
        const saved = continueWatching.find((e) => e.videoId === String(video.id));
        const startAt =
          typeof resumeAtSeconds === 'number'
            ? resumeAtSeconds
            : saved && saved.currentTime > 1 && saved.currentTime < (saved.duration || 99999) - 2
              ? saved.currentTime
              : 0;
        pendingResumeRef.current = startAt;
        setResolvedDriveStream(null);
        setActiveVideo(video);
        setCurrentTime(startAt);
        setDuration(Number(video.duration || 0));
        setIsPlaying(false);

        driveProviderRef.current
          .createSession({ fileId: video.driveFileId })
          .then((desc) => {
            if (shouldRequireDrivePreviewFallback(desc) || !desc.mediaUrl) {
              void driveProviderRef.current.release();
              setStreamError(
                desc.compatibilityMessage ||
                  'Direct HTML5 preview is unavailable for this video format. Open it in a Watch Together room to use Google Drive preview.'
              );
              return;
            }
            setResolvedDriveStream({ videoId: String(video.id), url: desc.mediaUrl });
            setIsPlaying(true);
            window.setTimeout(() => {
              const el = videoRef.current;
              if (!el) return;
              el.volume = isMuted ? 0 : volume;
              void el.play().catch(() => setIsPlaying(false));
            }, 40);
          })
          .catch((err: unknown) => {
            setStreamError(
              formatDriveUserError(err instanceof Error ? err.message : 'Unable to stream Drive video.')
            );
          });
        return;
      }

      const streamUrl = resolveVideoStreamUrl(video);
      if (!streamUrl) {
        setActiveVideo(video);
        setIsPlaying(false);
        setCurrentTime(0);
        setDuration(Number(video.duration || 0));
        setStreamError(
          'This local video is verified directly inside Watch Together rooms using your local file copy.'
        );
        return;
      }

      const saved = continueWatching.find((e) => e.videoId === String(video.id));
      const startAt =
        typeof resumeAtSeconds === 'number'
          ? resumeAtSeconds
          : saved && saved.currentTime > 1 && saved.currentTime < (saved.duration || 99999) - 2
            ? saved.currentTime
            : 0;

      pendingResumeRef.current = startAt;
      setResolvedDriveStream(null);
      setActiveVideo(video);
      setCurrentTime(startAt);
      setDuration(Number(video.duration || 0));
      setIsPlaying(true);

      // Kick play if clicking a new video while element is mounted
      window.setTimeout(() => {
        const el = videoRef.current;
        if (!el) return;
        if (startAt > 0 && Number.isFinite(el.duration) && el.duration > startAt) {
          el.currentTime = startAt;
          pendingResumeRef.current = null;
        }
        el.volume = isMuted ? 0 : volume;
        void el.play().catch(() => {
          setIsPlaying(false);
        });
      }, 30);
    },
    [continueWatching, isMuted, volume]
  );

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || !activeVideo) return;
    if (el.paused) {
      void el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [activeVideo]);

  const seekTo = useCallback(
    (seconds: number) => {
      const el = videoRef.current;
      if (!el || !activeVideo) return;
      const clamped = Math.max(0, Math.min(seconds, el.duration || duration || seconds));
      el.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [activeVideo, duration]
  );

  const setVolume = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(1, nextVol));
      setVolumeState(clamped);
      if (clamped > 0 && isMuted) setIsMuted(false);
      if (videoRef.current) {
        videoRef.current.volume = clamped;
        videoRef.current.muted = clamped === 0;
      }
      try {
        window.localStorage.setItem(PREF_VOLUME_KEY, String(clamped));
      } catch {}
    },
    [isMuted]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
        videoRef.current.volume = next ? 0 : volume;
      }
      return next;
    });
  }, [volume]);

  const stopPlayback = useCallback(() => {
    const el = videoRef.current;
    if (el) {
      el.pause();
    }
    void driveProviderRef.current.release();
    setResolvedDriveStream(null);
    setActiveVideo(null);
    setIsPlaying(false);
    setExpanded(false);
    setStreamError('');
  }, []);

  const syncFromVideoElement = useCallback(
    (patch: { isPlaying?: boolean; currentTime?: number; duration?: number; error?: string }) => {
      if (typeof patch.isPlaying === 'boolean') setIsPlaying(patch.isPlaying);
      if (typeof patch.currentTime === 'number') setCurrentTime(patch.currentTime);
      if (typeof patch.duration === 'number') setDuration(patch.duration);
      if (typeof patch.error === 'string') setStreamError(patch.error);

      if (
        activeVideo &&
        typeof patch.currentTime === 'number' &&
        (typeof patch.duration === 'number' || duration > 0)
      ) {
        const effDuration = typeof patch.duration === 'number' ? patch.duration : duration;
        if (Math.floor(patch.currentTime) % 3 === 0) {
          persistContinueEntry(activeVideo, patch.currentTime, effDuration);
        }
      }

      if (pendingResumeRef.current && videoRef.current && videoRef.current.readyState >= 1) {
        const target = pendingResumeRef.current;
        pendingResumeRef.current = null;
        if (target > 0 && target < (videoRef.current.duration || target + 1)) {
          videoRef.current.currentTime = target;
        }
      }
    },
    [activeVideo, duration, persistContinueEntry]
  );

  // Stop background preview automatically if auth token disappears
  useEffect(() => {
    if (!getToken() && activeVideo) {
      stopPlayback();
    }
  }, [activeVideo, stopPlayback]);

  const value = useMemo<MediaPlaybackContextValue>(
    () => ({
      activeVideo,
      isPlaying,
      currentTime,
      duration,
      volume,
      isMuted,
      isExpanded,
      streamError,
      continueWatching,
      videoRef,
      playVideo,
      togglePlay,
      seekTo,
      setVolume,
      toggleMute,
      setExpanded,
      stopPlayback,
      syncFromVideoElement,
      resolveStreamUrl: (video: MediaVideoItem) => {
        if ((video.source || '').toLowerCase() === 'drive') {
          if (resolvedDriveStream && resolvedDriveStream.videoId === String(video.id)) {
            return resolvedDriveStream.url;
          }
          return null;
        }
        return resolveVideoStreamUrl(video);
      },
    }),
    [
      activeVideo,
      isPlaying,
      currentTime,
      duration,
      volume,
      isMuted,
      isExpanded,
      streamError,
      continueWatching,
      resolvedDriveStream,
      playVideo,
      togglePlay,
      seekTo,
      setVolume,
      toggleMute,
      stopPlayback,
      syncFromVideoElement,
    ]
  );

  return <MediaPlaybackContext.Provider value={value}>{children}</MediaPlaybackContext.Provider>;
};

export function useMediaPlayback(): MediaPlaybackContextValue {
  const ctx = useContext(MediaPlaybackContext);
  if (!ctx) {
    throw new Error('useMediaPlayback must be used inside MediaPlaybackProvider');
  }
  return ctx;
}
