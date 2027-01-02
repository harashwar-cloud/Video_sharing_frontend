import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  FastForward,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Rewind,
  Settings,
  Subtitles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import {
  buildMovieProgressKey,
  buildTvProgressKey,
  createThrottledProgressSaver,
  getSavedProgressSeconds,
} from '../../lib/progress';
import {
  formatVidSrcSeekAction,
  getTrustedEmbedOrigin,
  parsePlayerEventMessage,
  postPlayerControlCommand,
  resolveNextEpisodeTarget,
  vidsrcProvider,
  type PlayerControlAction,
  type VidSrcSeasonSummary,
} from '../../lib/providers/vidsrc';
import { estimateCalibratedTargetTime } from '../../utils/playbackSyncHelpers';
import type { OnlineMovieSyncState } from '../../utils/onlineMoviesHelpers';

export interface VidSrcRoomWaitStatus {
  allReady: boolean;
  waitingUsers: string[];
  wasPlayingBeforeWait?: boolean;
  members?: Array<{
    username: string;
    ready: boolean;
    state: string;
    currentTime?: number;
  }>;
}

export interface VidSrcRoomSyncOptions {
  syncState: OnlineMovieSyncState;
  lastSignalAction?: string | null;
  clockOffsetMs: number;
  currentUsername: string;
  isController: boolean;
  waitStatus?: VidSrcRoomWaitStatus | null;
  onSendSync: (params: {
    action: 'MOVIE_PLAY' | 'MOVIE_PAUSE' | 'MOVIE_SEEK' | 'MOVIE_RATE' | 'MOVIE_HEARTBEAT';
    currentTime: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    revision?: number;
    operationId?: string;
    forcePlay?: boolean;
  }) => void;
  onReportReadiness?: (params: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  }) => void;
  onRequestRoomSync?: () => void;
}

interface VidSrcPlayerProps {
  mode: 'movie' | 'tv';
  mediaId: string;
  title: string;
  season?: number;
  episode?: number;
  tvSeasons?: readonly VidSrcSeasonSummary[];
  onAdvanceEpisode?: (season: number, episode: number) => void;
  roomSync?: VidSrcRoomSyncOptions;
}

function makeRoomMovieOpId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export const VidSrcPlayer: React.FC<VidSrcPlayerProps> = ({
  mode,
  mediaId,
  title,
  season = 1,
  episode = 1,
  tvSeasons,
  onAdvanceEpisode,
  roomSync,
}) => {
  const { settings, t } = useAppSettings();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const progressKey =
    mode === 'tv'
      ? buildTvProgressKey(mediaId, season, episode)
      : buildMovieProgressKey(mediaId);

  const isRoomMode = Boolean(roomSync);
  const canControl = !isRoomMode || Boolean(roomSync?.isController);
  const roomRevision = roomSync?.syncState.revision ?? 0;

  const [initialStartAt, setInitialStartAt] = useState<number>(() => {
    if (roomSync) {
      const est = estimateCalibratedTargetTime({
        currentTime: roomSync.syncState.currentTime,
        playing: roomSync.syncState.playing,
        updatedAtMs: roomSync.syncState.updatedAtMs,
        clockOffsetMs: roomSync.clockOffsetMs,
        playbackRate: roomSync.syncState.playbackRate,
      });
      return Math.max(0, Math.floor(est.targetTime));
    }
    return getSavedProgressSeconds(progressKey);
  });

  const [autoplay, setAutoplay] = useState<boolean>(true);
  const [autonext, setAutonext] = useState<boolean>(true);
  const [iframeLoaded, setIframeLoaded] = useState<boolean>(false);
  const [hasReportedPlaying, setHasReportedPlaying] = useState<boolean>(false);
  const [localPlaying, setLocalPlaying] = useState<boolean>(false);
  const [localTime, setLocalTime] = useState<number>(() => initialStartAt);
  const [localDuration, setLocalDuration] = useState<number>(
    () => roomSync?.syncState.duration || 0
  );
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number>(0);
  const [manualBufferingWait, setManualBufferingWait] = useState<boolean>(false);
  const [stalledBuffering, setStalledBuffering] = useState<boolean>(false);
  const [seekingWaitTarget, setSeekingWaitTarget] = useState<number | null>(null);
  const [manualReadyOverride, setManualReadyOverride] = useState<boolean>(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState<boolean>(false);

  const saverRef = useRef(createThrottledProgressSaver(progressKey));
  const roomSyncRef = useRef(roomSync);
  const remoteApplyUntilRef = useRef<number>(0);
  const lastSentOpIdRef = useRef<string | null>(null);
  const lastAppliedRoomKeyRef = useRef<string>('');
  const lastHeartbeatSentAtRef = useRef<number>(0);
  const lastProgressEventAtRef = useRef<number>(Date.now());
  const localTimeRef = useRef<number>(localTime);
  const localDurationRef = useRef<number>(localDuration);
  const localPlayingRef = useRef<boolean>(localPlaying);
  const hasReportedPlayingRef = useRef<boolean>(hasReportedPlaying);
  const manualReadyOverrideRef = useRef<boolean>(manualReadyOverride);
  const seekingWaitTargetRef = useRef<number | null>(seekingWaitTarget);
  const lastReportedReadinessRef = useRef<{ rev: number; ready: boolean; state: string } | null>(
    null
  );
  const pauseFollowupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekTimeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoplayCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  roomSyncRef.current = roomSync;
  localTimeRef.current = localTime;
  localDurationRef.current = localDuration;
  localPlayingRef.current = localPlaying;
  hasReportedPlayingRef.current = hasReportedPlaying;
  manualReadyOverrideRef.current = manualReadyOverride;
  seekingWaitTargetRef.current = seekingWaitTarget;

  const beginRemoteApply = useCallback((durationMs: number = 1400) => {
    remoteApplyUntilRef.current = Date.now() + durationMs;
  }, []);

  const clearScheduledTimers = useCallback(() => {
    if (pauseFollowupTimerRef.current) {
      clearTimeout(pauseFollowupTimerRef.current);
      pauseFollowupTimerRef.current = null;
    }
    if (seekTimeoutTimerRef.current) {
      clearTimeout(seekTimeoutTimerRef.current);
      seekTimeoutTimerRef.current = null;
    }
    if (autoplayCheckTimerRef.current) {
      clearTimeout(autoplayCheckTimerRef.current);
      autoplayCheckTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearScheduledTimers, [clearScheduledTimers]);

  // Re-initialize startAt and reset playback state when switching title/episode/room revision
  useEffect(() => {
    clearScheduledTimers();
    const rs = roomSyncRef.current;
    const nextStart = rs
      ? Math.max(
          0,
          Math.floor(
            estimateCalibratedTargetTime({
              currentTime: rs.syncState.currentTime,
              playing: rs.syncState.playing,
              updatedAtMs: rs.syncState.updatedAtMs,
              clockOffsetMs: rs.clockOffsetMs,
              playbackRate: rs.syncState.playbackRate,
            }).targetTime
          )
        )
      : getSavedProgressSeconds(progressKey);
    setInitialStartAt(nextStart);
    setIframeLoaded(false);
    setHasReportedPlaying(false);
    setLocalPlaying(false);
    setLocalTime(nextStart);
    setLocalDuration(rs?.syncState.duration || 0);
    setManualBufferingWait(false);
    setStalledBuffering(false);
    setSeekingWaitTarget(null);
    setManualReadyOverride(false);
    setAutoplayMutedNotice(false);
    lastAppliedRoomKeyRef.current = '';
    lastReportedReadinessRef.current = null;
    lastSentOpIdRef.current = null;
    lastProgressEventAtRef.current = Date.now();
    saverRef.current = createThrottledProgressSaver(progressKey);
  }, [progressKey, roomRevision, clearScheduledTimers]);

  const sendAction = useCallback((action: PlayerControlAction, value?: number) => {
    return postPlayerControlCommand(iframeRef.current?.contentWindow, action, value);
  }, []);

  const applyIframeTarget = useCallback(
    (targetTime: number, shouldPlay: boolean, forceSeek: boolean = false) => {
      if (!iframeRef.current?.contentWindow) return;
      beginRemoteApply(650);
      const safeTarget = Math.max(0, targetTime);
      const drift = Math.abs(localTimeRef.current - safeTarget);

      if (pauseFollowupTimerRef.current) {
        clearTimeout(pauseFollowupTimerRef.current);
        pauseFollowupTimerRef.current = null;
      }
      if (autoplayCheckTimerRef.current) {
        clearTimeout(autoplayCheckTimerRef.current);
        autoplayCheckTimerRef.current = null;
      }

      if ((forceSeek && drift > 0.5) || drift > 1.2) {
        sendAction(formatVidSrcSeekAction(safeTarget));
        localTimeRef.current = safeTarget;
        setLocalTime(safeTarget);
      }

      if (shouldPlay) {
        sendAction('play');
        autoplayCheckTimerRef.current = setTimeout(() => {
          autoplayCheckTimerRef.current = null;
          const rs = roomSyncRef.current;
          const stillBlockedByWait = Boolean(rs?.waitStatus && !rs.waitStatus.allReady);
          if (
            !stillBlockedByWait &&
            rs?.syncState.playing &&
            hasReportedPlayingRef.current &&
            !localPlayingRef.current
          ) {
            beginRemoteApply(800);
            sendAction('mute');
            setAutoplayMutedNotice(true);
            sendAction('play');
          }
        }, 1200);
      } else {
        sendAction('pause');
        // VidSrc's seek{N} command emits playing immediately; enforce pause shortly after seeking
        if ((forceSeek && drift > 0.5) || drift > 1.2) {
          pauseFollowupTimerRef.current = setTimeout(() => {
            pauseFollowupTimerRef.current = null;
            const rs = roomSyncRef.current;
            const mustStayPaused = Boolean(
              (rs?.waitStatus && !rs.waitStatus.allReady) || !rs?.syncState.playing
            );
            if (mustStayPaused) {
              beginRemoteApply(650);
              sendAction('pause');
            }
          }, 220);
        }
      }
    },
    [beginRemoteApply, sendAction]
  );

  // Report local loading/seeking/buffering/ready status to backend wait barrier
  useEffect(() => {
    if (!roomSync?.onReportReadiness) return;
    const rev = roomSync.syncState.revision;
    let ready = false;
    let state: 'loading' | 'buffering' | 'seeking' | 'ready' = 'loading';

    if (manualBufferingWait || stalledBuffering) {
      ready = false;
      state = 'buffering';
    } else if (seekingWaitTarget !== null) {
      ready = false;
      state = 'seeking';
    } else if (hasReportedPlaying || manualReadyOverride) {
      ready = true;
      state = 'ready';
    } else {
      ready = false;
      state = 'loading';
    }

    const prev = lastReportedReadinessRef.current;
    if (prev && prev.rev === rev && prev.ready === ready && prev.state === state) {
      return;
    }
    lastReportedReadinessRef.current = { rev, ready, state };
    roomSync.onReportReadiness({
      ready,
      state,
      currentTime: localTimeRef.current || roomSync.syncState.currentTime || 0,
      revision: rev,
    });
  }, [
    roomSync,
    hasReportedPlaying,
    manualReadyOverride,
    manualBufferingWait,
    stalledBuffering,
    seekingWaitTarget,
  ]);

  const embedUrl = useMemo(() => {
    const opts = {
      autoplay,
      autonext: mode === 'tv' ? autonext : false,
      startAt: initialStartAt > 0 ? initialStartAt : undefined,
      subtitleLanguages: settings.subtitleLanguages,
      customSubtitleUrl: settings.customSubtitleUrl,
      customSubtitleLabel: settings.customSubtitleLabel,
    };
    return mode === 'tv'
      ? vidsrcProvider.buildTvEmbedUrl(mediaId, season, episode, opts)
      : vidsrcProvider.buildMovieEmbedUrl(mediaId, opts);
  }, [
    mode,
    mediaId,
    season,
    episode,
    autoplay,
    autonext,
    initialStartAt,
    settings.subtitleLanguages,
    settings.customSubtitleUrl,
    settings.customSubtitleLabel,
  ]);

  // Listen to outbound VidSrc PLAYER_EVENT telemetry
  useEffect(() => {
    const trustedOrigin = getTrustedEmbedOrigin();

    const handleMessage = (event: MessageEvent<unknown>) => {
      const iframeWindow = iframeRef.current?.contentWindow;
      const fromIframe = Boolean(iframeWindow && event.source === iframeWindow);
      const fromTrustedOrigin =
        event.origin === trustedOrigin ||
        (typeof window !== 'undefined' && event.origin === window.location.origin);

      if (!fromIframe && !fromTrustedOrigin) return;

      const parsed = parsePlayerEventMessage(event.data);
      if (!parsed) return;

      const firstActivation = !hasReportedPlayingRef.current;
      hasReportedPlayingRef.current = true;
      setHasReportedPlaying(true);
      setIframeLoaded(true);

      const curTime =
        typeof parsed.currentTime === 'number' ? parsed.currentTime : localTimeRef.current;
      const curDuration =
        typeof parsed.duration === 'number' ? parsed.duration : localDurationRef.current;

      if (typeof parsed.currentTime === 'number') {
        localTimeRef.current = parsed.currentTime;
        setLocalTime(parsed.currentTime);
        lastProgressEventAtRef.current = Date.now();
      }
      if (typeof parsed.duration === 'number' && parsed.duration > 0) {
        localDurationRef.current = parsed.duration;
        setLocalDuration(parsed.duration);
      }

      const rs = roomSyncRef.current;
      const inRemoteApplyWindow = Date.now() < remoteApplyUntilRef.current;

      if (parsed.event === 'playing' || parsed.event === 'play' || parsed.event === 'timeupdate') {
        const wasPaused = !localPlayingRef.current;
        localPlayingRef.current = true;
        setLocalPlaying(true);
        setStalledBuffering(false);

        if (!rs) {
          if (typeof parsed.currentTime === 'number') {
            saverRef.current.save(parsed.currentTime, parsed.duration, false);
          }
          return;
        }

        // Clear seek barrier once VidSrc reaches near the sought target
        if (
          seekingWaitTargetRef.current !== null &&
          Math.abs(curTime - seekingWaitTargetRef.current) <= 4.5
        ) {
          if (seekTimeoutTimerRef.current) {
            clearTimeout(seekTimeoutTimerRef.current);
            seekTimeoutTimerRef.current = null;
          }
          setSeekingWaitTarget(null);
        }

        // On first user play activation in room mode, align immediately to authoritative room state
        if (firstActivation) {
          const waitBlocked = Boolean(rs.waitStatus && !rs.waitStatus.allReady);
          const est = estimateCalibratedTargetTime({
            currentTime: rs.syncState.currentTime,
            playing: rs.syncState.playing && !waitBlocked,
            updatedAtMs: rs.syncState.updatedAtMs,
            clockOffsetMs: rs.clockOffsetMs,
            playbackRate: rs.syncState.playbackRate,
          });
          if (!rs.isController || rs.syncState.currentTime > 2 || !rs.syncState.playing || waitBlocked) {
            applyIframeTarget(est.targetTime, Boolean(rs.syncState.playing && !waitBlocked), Math.abs(curTime - est.targetTime) > 2.5);
            return;
          }
        }

        // If wait barrier is active, hold everyone paused
        if (rs.waitStatus && !rs.waitStatus.allReady) {
          applyIframeTarget(rs.syncState.currentTime, false, false);
          return;
        }

        if (rs.isController && !inRemoteApplyWindow) {
          const now = Date.now();
          if (wasPaused || !rs.syncState.playing) {
            const opId = makeRoomMovieOpId('mv_play');
            lastSentOpIdRef.current = opId;
            rs.onSendSync({
              action: 'MOVIE_PLAY',
              currentTime: curTime,
              playing: true,
              playbackRate: rs.syncState.playbackRate || 1,
              duration: curDuration,
              revision: rs.syncState.revision,
              operationId: opId,
            });
          } else if (now - lastHeartbeatSentAtRef.current >= 2500) {
            lastHeartbeatSentAtRef.current = now;
            const opId = makeRoomMovieOpId('mv_hb');
            lastSentOpIdRef.current = opId;
            rs.onSendSync({
              action: 'MOVIE_HEARTBEAT',
              currentTime: curTime,
              playing: true,
              playbackRate: rs.syncState.playbackRate || 1,
              duration: curDuration,
              revision: rs.syncState.revision,
              operationId: opId,
            });
          }
        } else if (!rs.isController && !inRemoteApplyWindow && !rs.syncState.playing) {
          // Follower pressed play locally while room is paused -> align back to pause
          applyIframeTarget(rs.syncState.currentTime, false, false);
        }
        return;
      }

      if (parsed.event === 'seeked') {
        setStalledBuffering(false);
        if (!rs) {
          if (typeof parsed.currentTime === 'number') {
            saverRef.current.save(parsed.currentTime, parsed.duration, !localPlayingRef.current);
          }
          return;
        }
        if (
          seekingWaitTargetRef.current !== null &&
          Math.abs(curTime - seekingWaitTargetRef.current) <= 4.5
        ) {
          if (seekTimeoutTimerRef.current) {
            clearTimeout(seekTimeoutTimerRef.current);
            seekTimeoutTimerRef.current = null;
          }
          setSeekingWaitTarget(null);
        }

        if (rs.isController && !inRemoteApplyWindow) {
          const opId = makeRoomMovieOpId('mv_seek');
          lastSentOpIdRef.current = opId;
          rs.onSendSync({
            action: 'MOVIE_SEEK',
            currentTime: curTime,
            playing: localPlayingRef.current,
            playbackRate: rs.syncState.playbackRate || 1,
            duration: curDuration,
            revision: rs.syncState.revision,
            operationId: opId,
          });
        } else if (!rs.isController && !inRemoteApplyWindow) {
          const waitBlocked = Boolean(rs.waitStatus && !rs.waitStatus.allReady);
          const est = estimateCalibratedTargetTime({
            currentTime: rs.syncState.currentTime,
            playing: rs.syncState.playing && !waitBlocked,
            updatedAtMs: rs.syncState.updatedAtMs,
            clockOffsetMs: rs.clockOffsetMs,
            playbackRate: rs.syncState.playbackRate,
          });
          if (Math.abs(curTime - est.targetTime) > 3.5) {
            applyIframeTarget(est.targetTime, Boolean(rs.syncState.playing && !waitBlocked), true);
          }
        }
        return;
      }

      if (parsed.event === 'pause' || parsed.event === 'paused') {
        localPlayingRef.current = false;
        setLocalPlaying(false);
        if (!rs) {
          if (typeof parsed.currentTime === 'number') {
            saverRef.current.save(parsed.currentTime, parsed.duration, true);
          }
          return;
        }

        if (rs.isController && !inRemoteApplyWindow && rs.syncState.playing) {
          const opId = makeRoomMovieOpId('mv_pause');
          lastSentOpIdRef.current = opId;
          rs.onSendSync({
            action: 'MOVIE_PAUSE',
            currentTime: curTime,
            playing: false,
            playbackRate: rs.syncState.playbackRate || 1,
            duration: curDuration,
            revision: rs.syncState.revision,
            operationId: opId,
          });
        } else if (
          !rs.isController &&
          !inRemoteApplyWindow &&
          rs.syncState.playing &&
          (!rs.waitStatus || rs.waitStatus.allReady)
        ) {
          // Viewer locally paused while room is playing -> restore play at synced target
          const est = estimateCalibratedTargetTime({
            currentTime: rs.syncState.currentTime,
            playing: true,
            updatedAtMs: rs.syncState.updatedAtMs,
            clockOffsetMs: rs.clockOffsetMs,
            playbackRate: rs.syncState.playbackRate,
          });
          applyIframeTarget(est.targetTime, true, Math.abs(curTime - est.targetTime) > 2.5);
        }
        return;
      }

      if (parsed.event === 'completed' || parsed.event === 'ended') {
        localPlayingRef.current = false;
        setLocalPlaying(false);
        saverRef.current.clear();
        if (mode === 'tv' && onAdvanceEpisode && canControl) {
          const next = resolveNextEpisodeTarget(tvSeasons, season, episode);
          if (next) {
            onAdvanceEpisode(next.season, next.episode);
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [mode, tvSeasons, season, episode, onAdvanceEpisode, canControl, applyIframeTarget]);

  // Smooth local timeline interpolation & buffering stall detector while playing
  useEffect(() => {
    const id = window.setInterval(() => {
      if (localPlayingRef.current) {
        const nextT = localTimeRef.current + 0.25;
        const maxD = localDurationRef.current;
        const clamped = maxD > 0 ? Math.min(maxD, nextT) : nextT;
        localTimeRef.current = clamped;
        setLocalTime(clamped);
      }

      const rs = roomSyncRef.current;
      if (
        rs &&
        hasReportedPlayingRef.current &&
        rs.syncState.playing &&
        (!rs.waitStatus || rs.waitStatus.allReady) &&
        seekingWaitTargetRef.current === null &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        const silentMs = Date.now() - lastProgressEventAtRef.current;
        if (silentMs > 3500) {
          setStalledBuffering(true);
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  // Apply authoritative room state updates (play / pause / seek / wait barrier) to VidSrc iframe
  useEffect(() => {
    if (!roomSync) return;
    const sync = roomSync.syncState;
    if (sync.duration > 0 && localDurationRef.current <= 0) {
      localDurationRef.current = sync.duration;
      setLocalDuration(sync.duration);
    }

    const waitBlocked = Boolean(roomSync.waitStatus && !roomSync.waitStatus.allReady);
    const key = `${sync.revision}:${sync.syncSeq}:${sync.lastAction ?? ''}:${sync.operationId ?? ''}:${waitBlocked ? 'W' : 'R'}`;
    if (lastAppliedRoomKeyRef.current === key) return;
    lastAppliedRoomKeyRef.current = key;

    const isSelfEcho =
      Boolean(sync.operationId) &&
      lastSentOpIdRef.current === sync.operationId &&
      !sync.pausedForLoading &&
      !waitBlocked;
    if (isSelfEcho) return;

    const est = estimateCalibratedTargetTime({
      currentTime: sync.currentTime,
      playing: sync.playing && !waitBlocked,
      updatedAtMs: sync.updatedAtMs,
      clockOffsetMs: roomSync.clockOffsetMs,
      playbackRate: sync.playbackRate,
      scheduledStartAt: sync.scheduledStartAt ?? null,
    });

    const isSeekEvent = sync.lastAction === 'MOVIE_SEEK';
    if (isSeekEvent && sync.awaitingSeekReady && !roomSync.isController && hasReportedPlayingRef.current) {
      setSeekingWaitTarget(sync.currentTime);
      if (seekTimeoutTimerRef.current) clearTimeout(seekTimeoutTimerRef.current);
      seekTimeoutTimerRef.current = setTimeout(() => {
        seekTimeoutTimerRef.current = null;
        setSeekingWaitTarget(null);
      }, 3000);
    } else if (sync.lastAction === 'MOVIE_PLAY' && !waitBlocked) {
      setSeekingWaitTarget(null);
    }

    if (!hasReportedPlayingRef.current) {
      localTimeRef.current = est.targetTime;
      setLocalTime(est.targetTime);
      return;
    }

    const forceSeek = isSeekEvent || Math.abs(localTimeRef.current - est.targetTime) > 1.2;
    if (est.waitingForScheduledStart && est.scheduledDelayMs > 0) {
      applyIframeTarget(est.targetTime, false, forceSeek);
      if (autoplayCheckTimerRef.current) clearTimeout(autoplayCheckTimerRef.current);
      autoplayCheckTimerRef.current = setTimeout(() => {
        autoplayCheckTimerRef.current = null;
        const rs = roomSyncRef.current;
        if (rs?.syncState.playing && (!rs.waitStatus || rs.waitStatus.allReady)) {
          applyIframeTarget(est.targetTime, true, false);
        }
      }, est.scheduledDelayMs);
    } else {
      applyIframeTarget(est.targetTime, Boolean(sync.playing && !waitBlocked), forceSeek);
    }
  }, [
    roomSync,
    roomSync?.syncState.revision,
    roomSync?.syncState.syncSeq,
    roomSync?.syncState.lastAction,
    roomSync?.syncState.playing,
    roomSync?.syncState.currentTime,
    roomSync?.syncState.operationId,
    roomSync?.waitStatus?.allReady,
    roomSync?.waitStatus?.waitingUsers?.length,
    roomSync?.clockOffsetMs,
    applyIframeTarget,
  ]);

  // Periodic viewer drift guard (prevents drift while VidSrc plays independently)
  useEffect(() => {
    if (!roomSync) return;
    const id = window.setInterval(() => {
      const rs = roomSyncRef.current;
      if (!rs || rs.isController || !hasReportedPlayingRef.current) return;
      if (Date.now() < remoteApplyUntilRef.current) return;
      const waitBlocked = Boolean(rs.waitStatus && !rs.waitStatus.allReady);
      const shouldPlay = Boolean(rs.syncState.playing && !waitBlocked);
      if (!shouldPlay) {
        if (localPlayingRef.current) {
          applyIframeTarget(rs.syncState.currentTime, false, false);
        }
        return;
      }
      const est = estimateCalibratedTargetTime({
        currentTime: rs.syncState.currentTime,
        playing: true,
        updatedAtMs: rs.syncState.updatedAtMs,
        clockOffsetMs: rs.clockOffsetMs,
        playbackRate: rs.syncState.playbackRate,
        scheduledStartAt: rs.syncState.scheduledStartAt ?? null,
      });
      if (!est.waitingForScheduledStart && (Math.abs(localTimeRef.current - est.targetTime) > 1.25 || !localPlayingRef.current)) {
        applyIframeTarget(est.targetTime, true, Math.abs(localTimeRef.current - est.targetTime) > 1.25);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [Boolean(roomSync), applyIframeTarget]);

  const handleTogglePlayPause = (targetPlay: boolean) => {
    if (!canControl || !hasReportedPlaying) return;
    if (roomSync) {
      const opId = makeRoomMovieOpId(targetPlay ? 'mv_play' : 'mv_pause');
      lastSentOpIdRef.current = opId;
      beginRemoteApply(1400);
      if (!targetPlay) {
        sendAction('pause');
        localPlayingRef.current = false;
        setLocalPlaying(false);
      } else {
        if (!roomSync.waitStatus || roomSync.waitStatus.allReady) {
          sendAction('play');
        }
      }
      roomSync.onSendSync({
        action: targetPlay ? 'MOVIE_PLAY' : 'MOVIE_PAUSE',
        currentTime: localTimeRef.current,
        playing: targetPlay,
        playbackRate: roomSync.syncState.playbackRate || 1,
        duration: localDurationRef.current,
        revision: roomSync.syncState.revision,
        operationId: opId,
      });
      return;
    }
    sendAction(targetPlay ? 'play' : 'pause');
  };

  const handleSeekTo = (targetSeconds: number) => {
    if (!canControl || !hasReportedPlaying) return;
    const dur = localDurationRef.current;
    const clamped = dur > 0 ? Math.max(0, Math.min(dur, targetSeconds)) : Math.max(0, targetSeconds);
    beginRemoteApply(1500);
    localTimeRef.current = clamped;
    setLocalTime(clamped);
    sendAction(formatVidSrcSeekAction(clamped));
    if (roomSync) {
      const wantPlaying = Boolean(roomSync.syncState.playing || roomSync.waitStatus?.wasPlayingBeforeWait);
      if (!wantPlaying) {
        setTimeout(() => sendAction('pause'), 180);
      }
      const opId = makeRoomMovieOpId('mv_seek');
      lastSentOpIdRef.current = opId;
      roomSync.onSendSync({
        action: 'MOVIE_SEEK',
        currentTime: clamped,
        playing: wantPlaying,
        playbackRate: roomSync.syncState.playbackRate || 1,
        duration: dur,
        revision: roomSync.syncState.revision,
        operationId: opId,
      });
    }
  };

  const handleSkipWaitAndPlay = () => {
    if (!roomSync?.isController) return;
    const opId = makeRoomMovieOpId('mv_force');
    lastSentOpIdRef.current = opId;
    beginRemoteApply(1400);
    if (hasReportedPlayingRef.current) {
      sendAction('play');
    }
    roomSync.onSendSync({
      action: 'MOVIE_PLAY',
      currentTime: localTimeRef.current || roomSync.syncState.currentTime || 0,
      playing: true,
      playbackRate: roomSync.syncState.playbackRate || 1,
      duration: localDurationRef.current || roomSync.syncState.duration || 0,
      revision: roomSync.syncState.revision,
      operationId: opId,
      forcePlay: true,
    });
  };

  const effectiveDuration = Math.max(localDuration, roomSync?.syncState.duration || 0);
  const displayTime = isScrubbing ? scrubTime : localTime;
  const waitStatus = roomSync?.waitStatus ?? null;
  const isWaitingForMembers = Boolean(roomSync && waitStatus && !waitStatus.allReady);
  const waitingUsersList = waitStatus?.waitingUsers ?? [];
  const amWaiting = Boolean(
    roomSync && waitingUsersList.includes(roomSync.currentUsername)
  );
  const isEffectivePaused = roomSync
    ? !roomSync.syncState.playing || isWaitingForMembers
    : !localPlaying;

  return (
    <div className="space-y-3" data-testid="vidsrc-player">
      {/* Room Loading / Buffering Wait Barrier Banner */}
      {isRoomMode && isWaitingForMembers && (
        <div
          data-testid="vidsrc-wait-banner"
          className="rounded-xl border border-[var(--mb-status-warning-border)] bg-[var(--mb-status-warning-bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-[var(--mb-status-warning)]">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                Waiting for {waitingUsersList.join(', ')} to finish loading...
              </p>
              {amWaiting && !hasReportedPlaying && (
                <p className="text-[11px] opacity-90">
                  Click Play inside the VidSrc video below so playback syncs with the room.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {amWaiting && !hasReportedPlaying && (
              <button
                type="button"
                data-testid="vidsrc-mark-ready-btn"
                onClick={() => setManualReadyOverride(true)}
                className="px-2.5 py-1 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-default)] text-[11px] font-semibold text-[var(--mb-text-primary)]"
              >
                Mark Ready
              </button>
            )}
            {(manualBufferingWait || stalledBuffering) && (
              <button
                type="button"
                onClick={() => {
                  setManualBufferingWait(false);
                  setStalledBuffering(false);
                  lastProgressEventAtRef.current = Date.now();
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
              >
                Resume Ready
              </button>
            )}
            {roomSync?.isController && (
              <button
                type="button"
                data-testid="vidsrc-skip-wait-btn"
                onClick={handleSkipWaitAndPlay}
                className="px-2.5 py-1 rounded-lg bg-[var(--mb-accent-primary)] text-white text-[11px] font-semibold"
              >
                Play Anyway
              </button>
            )}
          </div>
        </div>
      )}

      {autoplayMutedNotice && (
        <div className="rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mb-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <VolumeX className="w-4 h-4 text-[var(--mb-status-warning)]" aria-hidden="true" />
            <span>Muted automatically to keep playback synchronized.</span>
          </span>
          <button
            type="button"
            onClick={() => {
              sendAction('unmute');
              setAutoplayMutedNotice(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--mb-accent-control)] text-white font-semibold text-[11px]"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Unmute</span>
          </button>
        </div>
      )}

      {/* Responsive 16:9 Iframe Container */}
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[var(--mb-border-subtle)] shadow-lg">
        <iframe
          ref={iframeRef}
          key={`${mode}-${mediaId}-${season}-${episode}-${embedUrl}`}
          src={embedUrl}
          title={title}
          loading="eager"
          allowFullScreen
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          onLoad={() => setIframeLoaded(true)}
          className="w-full h-full border-0 block"
        />
        {!iframeLoaded && (
          <div className="absolute inset-0 bg-black/70 flex items-center justify-center gap-2 text-xs text-white/90 pointer-events-none">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>Loading Server 1 (VidSrc)...</span>
          </div>
        )}
      </div>

      {/* Controls, Timeline Duration Scrubber & Options Strip */}
      <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-3 sm:p-4 space-y-3">
        {/* Timeline / Duration Scrubber */}
        <div className="flex items-center gap-3">
          <span
            data-testid="vidsrc-time-display"
            className="text-xs font-mono tabular-nums text-[var(--mb-text-secondary)] shrink-0"
          >
            {formatClock(displayTime)} / {effectiveDuration > 0 ? formatClock(effectiveDuration) : '--:--'}
          </span>

          <input
            type="range"
            aria-label="Seek video duration"
            data-testid="vidsrc-timeline-scrubber"
            min={0}
            max={effectiveDuration > 0 ? effectiveDuration : 100}
            step={1}
            value={
              effectiveDuration > 0
                ? Math.min(effectiveDuration, Math.max(0, Math.round(displayTime)))
                : 0
            }
            disabled={!canControl || !hasReportedPlaying || effectiveDuration <= 0}
            onChange={(e) => {
              setIsScrubbing(true);
              setScrubTime(Number(e.target.value));
            }}
            onMouseUp={(e) => {
              if (!isScrubbing) return;
              const val = Number((e.target as HTMLInputElement).value);
              setIsScrubbing(false);
              handleSeekTo(val);
            }}
            onTouchEnd={(e) => {
              if (!isScrubbing) return;
              const val = Number((e.target as HTMLInputElement).value);
              setIsScrubbing(false);
              handleSeekTo(val);
            }}
            onKeyUp={(e) => {
              if (!isScrubbing) return;
              const val = Number((e.target as HTMLInputElement).value);
              setIsScrubbing(false);
              handleSeekTo(val);
            }}
            className="w-full accent-[var(--mb-accent-primary)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          />

          {isRoomMode && (
            <span
              data-testid="vidsrc-room-status-pill"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[11px] font-medium text-[var(--mb-text-secondary)] shrink-0"
            >
              {isWaitingForMembers ? (
                <>
                  <Clock className="w-3 h-3 text-[var(--mb-status-warning)]" aria-hidden="true" />
                  <span>Waiting</span>
                </>
              ) : isEffectivePaused ? (
                <>
                  <Pause className="w-3 h-3" aria-hidden="true" />
                  <span>Paused</span>
                </>
              ) : (
                <>
                  <Users className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                  <span>Synced</span>
                </>
              )}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* PostMessage Control Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="vidsrc-play-btn"
              disabled={!hasReportedPlaying || !canControl}
              onClick={() => handleTogglePlayPause(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--mb-accent-control)] text-white disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>{t.player.customPlay}</span>
            </button>
            <button
              type="button"
              data-testid="vidsrc-pause-btn"
              disabled={!hasReportedPlaying || !canControl}
              onClick={() => handleTogglePlayPause(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)] disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.player.customPause}</span>
            </button>
            <button
              type="button"
              data-testid="vidsrc-seek-back-btn"
              disabled={!hasReportedPlaying || !canControl}
              onClick={() => handleSeekTo(localTimeRef.current - 10)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)] disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              <Rewind className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.player.seekBack10}</span>
            </button>
            <button
              type="button"
              data-testid="vidsrc-seek-fwd-btn"
              disabled={!hasReportedPlaying || !canControl}
              onClick={() => handleSeekTo(localTimeRef.current + 10)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)] disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.player.seekForward10}</span>
            </button>

            {isRoomMode && (
              <button
                type="button"
                data-testid="vidsrc-buffer-wait-btn"
                onClick={() => {
                  const nextWait = !(manualBufferingWait || stalledBuffering);
                  setManualBufferingWait(nextWait);
                  if (!nextWait) {
                    setStalledBuffering(false);
                    lastProgressEventAtRef.current = Date.now();
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  manualBufferingWait || stalledBuffering
                    ? 'bg-[var(--mb-status-warning-bg)] border-[var(--mb-status-warning-border)] text-[var(--mb-status-warning)]'
                    : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)]'
                }`}
              >
                <Loader2
                  className={`w-3.5 h-3.5 ${manualBufferingWait || stalledBuffering ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {manualBufferingWait || stalledBuffering ? 'Done Loading' : 'Loading / Wait'}
                </span>
              </button>
            )}

            {isRoomMode && !canControl && roomSync?.onRequestRoomSync && (
              <button
                type="button"
                onClick={() => {
                  roomSync.onRequestRoomSync?.();
                  if (hasReportedPlayingRef.current) {
                    const est = estimateCalibratedTargetTime({
                      currentTime: roomSync.syncState.currentTime,
                      playing: Boolean(roomSync.syncState.playing && !isWaitingForMembers),
                      updatedAtMs: roomSync.syncState.updatedAtMs,
                      clockOffsetMs: roomSync.clockOffsetMs,
                      playbackRate: roomSync.syncState.playbackRate,
                    });
                    applyIframeTarget(
                      est.targetTime,
                      Boolean(roomSync.syncState.playing && !isWaitingForMembers),
                      true
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Re-sync</span>
              </button>
            )}
          </div>

          {/* Toggles: Autoplay, Autonext (TV), Language Shortcut */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--mb-text-secondary)]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoplay}
                onChange={(e) => setAutoplay(e.target.checked)}
                className="rounded border-[var(--mb-border-default)]"
              />
              <span>{t.player.autoplay}</span>
            </label>

            {mode === 'tv' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autonext}
                  onChange={(e) => setAutonext(e.target.checked)}
                  className="rounded border-[var(--mb-border-default)]"
                />
                <span>{t.player.autonext}</span>
              </label>
            )}

            <Link
              to="/settings"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mb-accent-control)] hover:underline"
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.common.openSettings}</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mb-text-muted)] pt-2 border-t border-[var(--mb-border-subtle)]">
          <span>
            {isRoomMode && !canControl
              ? 'Playback is controlled by the Room Admin or a Full Control member.'
              : hasReportedPlaying
                ? t.player.controlsHintReady
                : t.player.controlsHintDisabled}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {initialStartAt > 0 && (
              <span className="font-mono text-[var(--mb-accent-control)]">
                {t.player.resumedFrom} {formatClock(initialStartAt)}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Subtitles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {t.player.subtitleActive}:{' '}
                {settings.subtitleLanguages.length > 0
                  ? settings.subtitleLanguages.join(',')
                  : t.player.subtitleOff}
                {settings.customSubtitleUrl ? ` + ${t.player.customSubActive}` : ''}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
