import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';

const YouTubeMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);
import { api, type RoomSummary, type YouTubeSyncState } from '../../services/api';
import { AlertBanner, Button, EmptyState, InputField, StatusBadge } from '../ui';
import { openExternalWebsiteSafely, sanitizeSafeExternalHref } from '../../utils/externalWebsiteHelpers';
import { estimateCalibratedTargetTime } from '../../utils/playbackSyncHelpers';
import {
  computeYouTubeDriftDecision,
  describeYouTubePlayerError,
  formatYouTubeClock,
  parseYouTubeInputClient,
} from '../../utils/youtubeSyncHelpers';
import {
  loadYouTubeIframeApi,
  type YTPlayerInstance,
} from '../../utils/youtubeIframeLoader';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export interface YouTubeSyncPanelProps {
  roomCode: string;
  youtubeSync: YouTubeSyncState | null;
  lastSignalAction?: string | null;
  clockOffsetMs: number;
  isRoomAdmin: boolean;
  onRoomUpdated: (room: RoomSummary) => void;
  onSendYouTubeSync: (params: {
    action: 'YT_PLAY' | 'YT_PAUSE' | 'YT_SEEK' | 'YT_RATE' | 'YT_HEARTBEAT';
    currentTime: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    revision?: number;
    operationId?: string;
  }) => void;
  onRequestRoomSync: () => void;
}

function makeOperationId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const YouTubeSyncPanel: React.FC<YouTubeSyncPanelProps> = ({
  roomCode,
  youtubeSync,
  lastSignalAction = null,
  clockOffsetMs,
  isRoomAdmin,
  onRoomUpdated,
  onSendYouTubeSync,
  onRequestRoomSync,
}) => {
  const [urlInput, setUrlInput] = useState(youtubeSync?.canonicalUrl || '');
  const [isLoadingVideo, setIsLoadingVideo] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [uiTime, setUiTime] = useState(Number(youtubeSync?.currentTime || 0));
  const [uiDuration, setUiDuration] = useState(Number(youtubeSync?.duration || 0));
  const [uiPlaying, setUiPlaying] = useState(Boolean(youtubeSync?.playing));
  const [uiBuffering, setUiBuffering] = useState(false);
  const [uiRate, setUiRate] = useState(Number(youtubeSync?.playbackRate || 1));
  const [isMuted, setIsMuted] = useState(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [driftMsDisplay, setDriftMsDisplay] = useState<number>(0);

  const mountHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const latestSyncRef = useRef<YouTubeSyncState | null>(youtubeSync);
  const latestClockOffsetRef = useRef<number>(clockOffsetMs);
  const isRoomAdminRef = useRef<boolean>(isRoomAdmin);
  const isScrubbingRef = useRef<boolean>(false);
  const remoteApplyUntilRef = useRef<number>(0);
  const lastSentOpIdRef = useRef<string | null>(null);
  const lastAppliedSyncKeyRef = useRef<string>('');
  const lastAdminSampleRef = useRef<{ time: number; atMs: number }>({ time: 0, atMs: 0 });
  const autoplayCheckTimerRef = useRef<number | null>(null);

  latestSyncRef.current = youtubeSync;
  latestClockOffsetRef.current = clockOffsetMs;
  isRoomAdminRef.current = isRoomAdmin;
  isScrubbingRef.current = isScrubbing;

  const hasYoutubeSync = Boolean(youtubeSync);
  const ytCanonicalUrl = youtubeSync?.canonicalUrl || '';

  useEffect(() => {
    if (ytCanonicalUrl) {
      setUrlInput(ytCanonicalUrl);
    } else if (!hasYoutubeSync) {
      setPlayerError(null);
      setPlayerReady(false);
      setAutoplayMutedNotice(false);
      setUiTime(0);
      setUiDuration(0);
      setUiPlaying(false);
      setDriftMsDisplay(0);
    }
  }, [hasYoutubeSync, ytCanonicalUrl, youtubeSync?.revision]);

  const beginRemoteApply = useCallback((durationMs = 950) => {
    remoteApplyUntilRef.current = Date.now() + durationMs;
  }, []);

  const attemptSyncedPlay = useCallback(
    (
      player: YTPlayerInstance,
      options?: { targetSeconds?: number; ensurePlaying?: boolean }
    ) => {
      if (autoplayCheckTimerRef.current !== null) {
        window.clearTimeout(autoplayCheckTimerRef.current);
        autoplayCheckTimerRef.current = null;
      }
      try {
        player.playVideo();
      } catch {
        return;
      }
      autoplayCheckTimerRef.current = window.setTimeout(() => {
        autoplayCheckTimerRef.current = null;
        try {
          const st = player.getPlayerState();
          const curSync = latestSyncRef.current;
          const shouldBePlaying = Boolean(options?.ensurePlaying || curSync?.playing);
          // State 1 = PLAYING, 3 = BUFFERING. If blocked by browser autoplay policy, mute & seek+play cleanly.
          if (shouldBePlaying && st !== 1 && st !== 3) {
            beginRemoteApply(1200);
            player.mute();
            setIsMuted(true);
            setAutoplayMutedNotice(true);
            const fallbackTarget = curSync
              ? estimateCalibratedTargetTime({
                  currentTime: curSync.currentTime,
                  playing: curSync.playing,
                  updatedAtMs: curSync.updatedAtMs,
                  clockOffsetMs: latestClockOffsetRef.current,
                  playbackRate: curSync.playbackRate,
                  scheduledStartAt: curSync.scheduledStartAt ?? null,
                }).targetTime
              : Number(options?.targetSeconds || 0);
            const curNow = Number(player.getCurrentTime?.() || 0);
            if (fallbackTarget > 0.3 && Math.abs(curNow - fallbackTarget) > 1.0) {
              player.seekTo(fallbackTarget, true);
              setUiTime(fallbackTarget);
            }
            player.playVideo();
          }
        } catch {
          // Ignore player teardown races
        }
      }, 650);
    },
    [beginRemoteApply]
  );

  const applyTargetStateToPlayer = useCallback(
    (
      player: YTPlayerInstance,
      sync: YouTubeSyncState,
      options?: { forceSeek?: boolean }
    ) => {
      const target = estimateCalibratedTargetTime({
        currentTime: sync.currentTime,
        playing: sync.playing,
        updatedAtMs: sync.updatedAtMs,
        clockOffsetMs: latestClockOffsetRef.current,
        playbackRate: sync.playbackRate,
        scheduledStartAt: sync.scheduledStartAt ?? null,
      });

      let localTime = sync.currentTime;
      let localState = 2;
      let localRate = sync.playbackRate || 1;
      let availRates: number[] | undefined;
      try {
        localTime = Number(player.getCurrentTime() || 0);
        localState = player.getPlayerState();
        localRate = Number(player.getPlaybackRate() || 1);
        availRates = player.getAvailablePlaybackRates?.();
      } catch {
        // Player may be initial cueing
      }

      const localPlaying = localState === 1 || localState === 3;
      const decision = computeYouTubeDriftDecision({
        localTime,
        targetTime: target.targetTime,
        localPlaying,
        remotePlaying: sync.playing,
        localRate,
        remoteRate: target.rate,
        forceSeek: options?.forceSeek,
        availableRates: availRates,
      });

      setDriftMsDisplay(Math.round((localTime - target.targetTime) * 1000));

      const needsAction =
        decision.shouldSeek ||
        decision.playStateAction !== null ||
        Math.abs(localRate - decision.targetRate) > 0.04;
      if (!needsAction) return;

      beginRemoteApply(decision.shouldSeek ? 1150 : 800);
      if (decision.shouldSeek) {
        player.seekTo(decision.targetTime, true);
        setUiTime(decision.targetTime);
        setDriftMsDisplay(0);
      }
      if (Math.abs(localRate - decision.targetRate) > 0.04) {
        player.setPlaybackRate(decision.targetRate);
        setUiRate(decision.targetRate);
      }
      if (decision.playStateAction === 'play') {
        attemptSyncedPlay(player, { targetSeconds: decision.targetTime });
        setUiPlaying(true);
      } else if (decision.playStateAction === 'pause') {
        player.pauseVideo();
        setUiPlaying(false);
        setAutoplayMutedNotice(false);
      }
    },
    [attemptSyncedPlay, beginRemoteApply]
  );

  // Mount / destroy official YouTube IFrame player whenever active video/playlist/revision changes
  const activeKey = youtubeSync
    ? `${youtubeSync.revision}:${youtubeSync.videoId || ''}:${youtubeSync.playlistId || ''}`
    : '';

  useEffect(() => {
    const syncSnapshot = latestSyncRef.current;
    if (!activeKey || !syncSnapshot || (!syncSnapshot.videoId && !syncSnapshot.playlistId)) {
      return;
    }

    let cancelled = false;
    playerReadyRef.current = false;
    setPlayerReady(false);
    setPlayerError(null);
    setUiBuffering(false);

    const mountNode = mountHostRef.current;
    if (!mountNode) return;

    mountNode.innerHTML = '';
    const slot = document.createElement('div');
    slot.className = 'w-full h-full';
    slot.dataset.testid = 'youtube-player-frame';
    mountNode.appendChild(slot);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !mountHostRef.current) return;

        const playerVars: Record<string, string | number | undefined> = {
          enablejsapi: 1,
          autoplay: 0,
          controls: isRoomAdmin ? 1 : 0,
          disablekb: isRoomAdmin ? 0 : 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        };
        const initialSeekSec = Math.max(0, Math.floor(syncSnapshot.currentTime || 0));
        if (initialSeekSec > 0) {
          playerVars.start = initialSeekSec;
        }
        if (syncSnapshot.playlistId && !syncSnapshot.videoId) {
          playerVars.listType = 'playlist';
          playerVars.list = syncSnapshot.playlistId;
        } else if (syncSnapshot.playlistId) {
          playerVars.list = syncSnapshot.playlistId;
        }

        const instance = new YT.Player(slot, {
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          videoId: syncSnapshot.videoId || undefined,
          playerVars,
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              playerRef.current = ev.target;
              playerReadyRef.current = true;
              setPlayerReady(true);

              try {
                const dur = ev.target.getDuration();
                if (Number.isFinite(dur) && dur > 0) {
                  setUiDuration(dur);
                }
                setIsMuted(Boolean(ev.target.isMuted()));
              } catch {
                // Ignore transient startup getter failure
              }

              const currentSync = latestSyncRef.current;
              if (currentSync) {
                applyTargetStateToPlayer(ev.target, currentSync, { forceSeek: true });
                lastAppliedSyncKeyRef.current = `${currentSync.revision}:${currentSync.syncSeq}:${currentSync.operationId || ''}`;
                lastAdminSampleRef.current = {
                  time: Number(ev.target.getCurrentTime?.() || currentSync.currentTime || 0),
                  atMs: Date.now(),
                };
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const st = Number(ev.data);
              setUiBuffering(st === 3);

              // Never treat BUFFERING (3) as pause, and ignore events fired during remote sync application
              if (st === 1) {
                setUiPlaying(true);
              } else if (st === 2 || st === 0) {
                setUiPlaying(false);
              }

              if (!isRoomAdminRef.current) return;
              if (Date.now() < remoteApplyUntilRef.current) return;
              const currentSync = latestSyncRef.current;
              if (!currentSync) return;

              let curTime = currentSync.currentTime;
              let dur = currentSync.duration;
              let rate = currentSync.playbackRate;
              try {
                curTime = Number(ev.target.getCurrentTime() || 0);
                const d = Number(ev.target.getDuration() || 0);
                if (Number.isFinite(d) && d > 0) dur = d;
                rate = Number(ev.target.getPlaybackRate() || 1);
              } catch {
                // Ignore getter errors
              }

              if (st === 1 && !currentSync.playing) {
                const opId = makeOperationId('yt_play');
                lastSentOpIdRef.current = opId;
                onSendYouTubeSync({
                  action: 'YT_PLAY',
                  currentTime: curTime,
                  playing: true,
                  playbackRate: rate,
                  duration: dur,
                  revision: currentSync.revision,
                  operationId: opId,
                });
              } else if ((st === 2 || st === 0) && currentSync.playing) {
                const opId = makeOperationId('yt_pause');
                lastSentOpIdRef.current = opId;
                onSendYouTubeSync({
                  action: 'YT_PAUSE',
                  currentTime: curTime,
                  playing: false,
                  playbackRate: rate,
                  duration: dur,
                  revision: currentSync.revision,
                  operationId: opId,
                });
              }
            },
            onPlaybackRateChange: (ev) => {
              if (cancelled) return;
              const nextRate = Number(ev.data || 1);
              setUiRate(nextRate);
              if (!isRoomAdminRef.current) return;
              if (Date.now() < remoteApplyUntilRef.current) return;
              const currentSync = latestSyncRef.current;
              if (!currentSync) return;
              const opId = makeOperationId('yt_rate');
              lastSentOpIdRef.current = opId;
              onSendYouTubeSync({
                action: 'YT_RATE',
                currentTime: Number(ev.target.getCurrentTime?.() || currentSync.currentTime || 0),
                playing: currentSync.playing,
                playbackRate: nextRate,
                duration: Number(ev.target.getDuration?.() || currentSync.duration || 0),
                revision: currentSync.revision,
                operationId: opId,
              });
            },
            onError: (ev) => {
              if (cancelled) return;
              setPlayerError(describeYouTubePlayerError(ev.data));
            },
          },
        });
        playerRef.current = instance;
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Unable to initialize YouTube IFrame API.';
        setPlayerError(msg);
      });

    return () => {
      cancelled = true;
      playerReadyRef.current = false;
      if (autoplayCheckTimerRef.current !== null) {
        window.clearTimeout(autoplayCheckTimerRef.current);
        autoplayCheckTimerRef.current = null;
      }
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
      }
      mountNode.innerHTML = '';
    };
  }, [activeKey, isRoomAdmin, applyTargetStateToPlayer, onSendYouTubeSync]);

  // Apply remote WebSocket / REST state changes cleanly to the active YT.Player
  useEffect(() => {
    const player = playerRef.current;
    if (!youtubeSync || !player || !playerReadyRef.current) return;

    const key = `${youtubeSync.revision}:${youtubeSync.syncSeq}:${youtubeSync.operationId || ''}`;
    if (key === lastAppliedSyncKeyRef.current) return;
    lastAppliedSyncKeyRef.current = key;

    if (youtubeSync.operationId && lastSentOpIdRef.current === youtubeSync.operationId) {
      return;
    }

    const forceSeek = lastSignalAction === 'YT_SEEK' || lastSignalAction === 'SYNC_STATE';
    applyTargetStateToPlayer(player, youtubeSync, { forceSeek });
  }, [youtubeSync, lastSignalAction, applyTargetStateToPlayer]);

  // Continuous UI clock tick, Viewer drift monitor (1s), and Admin heartbeat / iframe scrub detection (2.5s)
  useEffect(() => {
    if (!activeKey) return;

    let lastDriftCheckAt = 0;
    let lastHeartbeatAt = 0;

    const intervalId = window.setInterval(() => {
      const player = playerRef.current;
      const sync = latestSyncRef.current;
      if (!player || !playerReadyRef.current || !sync) return;

      const now = Date.now();
      let cur = 0;
      let dur = Number(sync.duration || 0);
      let state = 2;
      let rate = 1;
      try {
        cur = Number(player.getCurrentTime() || 0);
        const rawDur = Number(player.getDuration() || 0);
        if (Number.isFinite(rawDur) && rawDur > 0) dur = rawDur;
        state = player.getPlayerState();
        rate = Number(player.getPlaybackRate() || 1);
      } catch {
        return;
      }

      if (!isScrubbingRef.current) {
        setUiTime(cur);
      }
      if (dur > 0) setUiDuration(dur);
      setUiPlaying(state === 1);
      setUiBuffering(state === 3);
      setUiRate(rate);

      // Admin: detect manual seeks performed inside the YouTube iframe + send 2.5s heartbeat while playing
      if (isRoomAdminRef.current) {
        const prevSample = lastAdminSampleRef.current;
        if (now > remoteApplyUntilRef.current && prevSample.atMs > 0) {
          const dtSec = (now - prevSample.atMs) / 1000;
          const expectedAdvance = state === 1 ? dtSec * rate : 0;
          const unexpectedJump = Math.abs((cur - prevSample.time) - expectedAdvance);
          if (dtSec < 1.2 && unexpectedJump > 1.85) {
            const opId = makeOperationId('yt_seek');
            lastSentOpIdRef.current = opId;
            onSendYouTubeSync({
              action: 'YT_SEEK',
              currentTime: cur,
              playing: state === 1,
              playbackRate: rate,
              duration: dur,
              revision: sync.revision,
              operationId: opId,
            });
          }
        }
        lastAdminSampleRef.current = { time: cur, atMs: now };

        if (state === 1 && now > remoteApplyUntilRef.current && now - lastHeartbeatAt >= 2500) {
          lastHeartbeatAt = now;
          const opId = makeOperationId('yt_hb');
          lastSentOpIdRef.current = opId;
          onSendYouTubeSync({
            action: 'YT_HEARTBEAT',
            currentTime: cur,
            playing: true,
            playbackRate: rate,
            duration: dur,
            revision: sync.revision,
            operationId: opId,
          });
        }
        return;
      }

      // Viewer: enforce continuous drift convergence once per second and keep status badge live
      if (state !== 3) {
        const liveEst = estimateCalibratedTargetTime({
          currentTime: sync.currentTime,
          playing: sync.playing,
          updatedAtMs: sync.updatedAtMs,
          clockOffsetMs: latestClockOffsetRef.current,
          playbackRate: sync.playbackRate,
          scheduledStartAt: sync.scheduledStartAt ?? null,
        });
        setDriftMsDisplay(Math.round((cur - liveEst.targetTime) * 1000));
      }
      if (now - lastDriftCheckAt >= 1000 && now > remoteApplyUntilRef.current) {
        lastDriftCheckAt = now;
        if (state === 3) return; // Wait cleanly while viewer player buffers
        applyTargetStateToPlayer(player, sync, { forceSeek: false });
      }
    }, 250);

    return () => window.clearInterval(intervalId);
  }, [activeKey, applyTargetStateToPlayer, onSendYouTubeSync]);

  const handleLoadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRoomAdmin || isLoadingVideo) return;

    const trimmed = urlInput.trim();
    const previewParsed = parseYouTubeInputClient(trimmed);
    if (!previewParsed) {
      setActionError('Enter a valid official HTTPS YouTube URL or 11-character video ID.');
      return;
    }

    setIsLoadingVideo(true);
    setActionError(null);
    setPlayerError(null);
    try {
      const updated = await api.setRoomYouTube(roomCode, { url: previewParsed.normalizedInput });
      onRoomUpdated(updated);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error && err.message ? err.message : 'Failed to load YouTube video in room.'
      );
    } finally {
      setIsLoadingVideo(false);
    }
  };

  const handleClear = async () => {
    if (!isRoomAdmin || isClearing) return;
    setIsClearing(true);
    setActionError(null);
    try {
      const updated = await api.clearRoomYouTube(roomCode);
      setUrlInput('');
      onRoomUpdated(updated);
    } catch (err: unknown) {
      setActionError(err instanceof Error && err.message ? err.message : 'Failed to clear YouTube session.');
    } finally {
      setIsClearing(false);
    }
  };

  const handleAdminTogglePlay = () => {
    if (!isRoomAdmin || !youtubeSync || !playerRef.current || !playerReady) return;
    const player = playerRef.current;
    const cur = Number(player.getCurrentTime?.() || uiTime || 0);
    const dur = Number(player.getDuration?.() || uiDuration || 0);
    const rate = Number(player.getPlaybackRate?.() || uiRate || 1);
    const nextPlaying = !uiPlaying;

    beginRemoteApply(1200);
    if (nextPlaying) {
      attemptSyncedPlay(player, { targetSeconds: cur, ensurePlaying: true });
    } else {
      player.pauseVideo();
      setAutoplayMutedNotice(false);
    }
    setUiPlaying(nextPlaying);

    const opId = makeOperationId(nextPlaying ? 'yt_play' : 'yt_pause');
    lastSentOpIdRef.current = opId;
    onSendYouTubeSync({
      action: nextPlaying ? 'YT_PLAY' : 'YT_PAUSE',
      currentTime: cur,
      playing: nextPlaying,
      playbackRate: rate,
      duration: dur,
      revision: youtubeSync.revision,
      operationId: opId,
    });
  };

  const handleAdminSeekTo = (targetSeconds: number) => {
    if (!isRoomAdmin || !youtubeSync || !playerRef.current || !playerReady) return;
    const player = playerRef.current;
    const dur = Number(player.getDuration?.() || uiDuration || 0);
    const clamped = dur > 0 ? Math.max(0, Math.min(dur, targetSeconds)) : Math.max(0, targetSeconds);
    const rate = Number(player.getPlaybackRate?.() || uiRate || 1);

    beginRemoteApply(1150);
    player.seekTo(clamped, true);
    setUiTime(clamped);

    const opId = makeOperationId('yt_seek');
    lastSentOpIdRef.current = opId;
    onSendYouTubeSync({
      action: 'YT_SEEK',
      currentTime: clamped,
      playing: uiPlaying,
      playbackRate: rate,
      duration: dur,
      revision: youtubeSync.revision,
      operationId: opId,
    });
  };

  const handleAdminRateChange = (nextRate: number) => {
    if (!isRoomAdmin || !youtubeSync || !playerRef.current || !playerReady) return;
    const player = playerRef.current;
    const cur = Number(player.getCurrentTime?.() || uiTime || 0);
    const dur = Number(player.getDuration?.() || uiDuration || 0);

    beginRemoteApply(800);
    player.setPlaybackRate(nextRate);
    setUiRate(nextRate);

    const opId = makeOperationId('yt_rate');
    lastSentOpIdRef.current = opId;
    onSendYouTubeSync({
      action: 'YT_RATE',
      currentTime: cur,
      playing: uiPlaying,
      playbackRate: nextRate,
      duration: dur,
      revision: youtubeSync.revision,
      operationId: opId,
    });
  };

  const handleToggleMute = () => {
    const player = playerRef.current;
    if (!player || !playerReady) return;
    try {
      if (isMuted) {
        player.unMute();
        setIsMuted(false);
        setAutoplayMutedNotice(false);
      } else {
        player.mute();
        setIsMuted(true);
      }
    } catch {
      // Ignore mute errors during initialization
    }
  };

  const handleViewerResync = () => {
    onRequestRoomSync();
    if (playerRef.current && playerReady && latestSyncRef.current) {
      applyTargetStateToPlayer(playerRef.current, latestSyncRef.current, { forceSeek: true });
    }
  };

  const safeHref = sanitizeSafeExternalHref(youtubeSync?.canonicalUrl);
  const absDriftMs = Math.abs(driftMsDisplay);
  const syncTone = playerError
    ? 'danger'
    : !youtubeSync
      ? 'neutral'
      : uiBuffering
        ? 'warning'
        : absDriftMs <= 600
          ? 'success'
          : 'warning';
  const syncLabel = playerError
    ? 'Player Error'
    : !youtubeSync
      ? 'Idle'
      : uiBuffering
        ? 'Buffering'
        : !uiPlaying
          ? 'Paused · Synced'
          : absDriftMs <= 600
            ? 'Synced · IFrame API'
            : `Aligning (${(absDriftMs / 1000).toFixed(1)}s)`;

  const maxScrub = uiDuration > 0 ? uiDuration : Math.max(uiTime + 10, 100);
  const displayCurrent = isScrubbing ? scrubTime : uiTime;

  return (
    <section
      aria-label="YouTube Sync Workspace"
      data-testid="youtube-sync-panel"
      className="flex-1 flex flex-col min-h-[420px] rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden"
    >
      {/* Top Bar */}
      <div className="p-3 sm:p-4 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <YouTubeMark className="w-4 h-4 text-[var(--mb-accent-red)] shrink-0" />
            <h2 className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
              {youtubeSync?.title || 'YouTube Native Sync'}
            </h2>
            <span data-testid="youtube-sync-status" className="inline-flex">
              <StatusBadge tone={syncTone}>{syncLabel}</StatusBadge>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isRoomAdmin ? (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--mb-text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                Room Admin
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--mb-text-muted)]">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                Room Viewer
              </span>
            )}
            {safeHref && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => openExternalWebsiteSafely(safeHref)}
              >
                Open on YouTube
              </Button>
            )}
          </div>
        </div>

        {isRoomAdmin ? (
          <form onSubmit={handleLoadSubmit} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
              <div className="flex-1 min-w-0">
                <InputField
                  label="YouTube URL or Video ID"
                  placeholder="https://www.youtube.com/watch?v=aqz-KE-bpKQ or aqz-KE-bpKQ"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  disabled={isLoadingVideo}
                  aria-label="YouTube URL or Video ID"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={isLoadingVideo}
                  disabled={isLoadingVideo || isClearing}
                >
                  Load Video
                </Button>
                {youtubeSync && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                    onClick={handleClear}
                    disabled={isLoadingVideo || isClearing}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-[var(--mb-text-muted)]">
              Plays via the official YouTube IFrame Player API on every participant&apos;s own device. Zero screen capture or server proxy streaming.
            </p>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mb-text-muted)]">
            <span>
              {youtubeSync?.updatedBy
                ? `Controlled by ${youtubeSync.updatedBy} via Official YouTube IFrame API.`
                : 'Waiting for a Room Admin to load a YouTube video.'}
            </span>
            {youtubeSync && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={handleViewerResync}
              >
                Re-sync
              </Button>
            )}
          </div>
        )}

        {actionError && (
          <AlertBanner tone="error" title="YouTube URL Error">
            {actionError}
          </AlertBanner>
        )}

        {autoplayMutedNotice && (
          <AlertBanner tone="info" title="Muted for Browser Autoplay">
            Your browser muted synchronized playback until interaction.{' '}
            <button
              type="button"
              onClick={handleToggleMute}
              className="underline font-semibold ml-1 text-[var(--mb-text-primary)] cursor-pointer"
            >
              Click to unmute
            </button>
          </AlertBanner>
        )}
      </div>

      {/* Player Canvas */}
      {!youtubeSync ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <EmptyState
            icon={<YouTubeMark className="w-7 h-7" />}
            title="No YouTube Video Loaded"
            description={
              isRoomAdmin
                ? 'Paste a YouTube watch link, Shorts link, share URL (youtu.be), or 11-character video ID above to play synchronously with everyone in the room.'
                : 'A Room Admin has not selected a YouTube video yet. Each participant loads and plays the official YouTube embed directly.'
            }
          />
        </div>
      ) : playerError ? (
        <div className="flex-1 flex items-center justify-center p-6" data-testid="youtube-player-error">
          <EmptyState
            icon={<YouTubeMark className="w-7 h-7" />}
            title="YouTube Embed Restricted"
            description={playerError}
            action={
              safeHref ? (
                <Button
                  type="button"
                  variant="primary"
                  icon={<ExternalLink className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => openExternalWebsiteSafely(safeHref)}
                >
                  Watch Directly on YouTube
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between bg-[var(--mb-bg-surface)]">
          <div className="relative w-full aspect-video max-h-[540px] bg-black overflow-hidden">
            <div ref={mountHostRef} className="w-full h-full" />
          </div>

          {/* Synchronized Transport Controls */}
          <div className="p-3 sm:p-4 border-t border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] space-y-3">
            <div className="flex items-center gap-3">
              <span
                data-testid="youtube-live-time"
                className="text-xs font-mono text-[var(--mb-text-secondary)] shrink-0 tabular-nums"
              >
                {formatYouTubeClock(displayCurrent)} / {formatYouTubeClock(uiDuration)}
              </span>

              <input
                type="range"
                aria-label="YouTube playback timeline"
                min={0}
                max={maxScrub}
                step={0.5}
                value={Math.min(displayCurrent, maxScrub)}
                disabled={!isRoomAdmin || !playerReady}
                onChange={(e) => {
                  if (!isRoomAdmin) return;
                  setIsScrubbing(true);
                  setScrubTime(Number(e.target.value));
                }}
                onMouseUp={() => {
                  if (!isRoomAdmin || !isScrubbing) return;
                  setIsScrubbing(false);
                  handleAdminSeekTo(scrubTime);
                }}
                onTouchEnd={() => {
                  if (!isRoomAdmin || !isScrubbing) return;
                  setIsScrubbing(false);
                  handleAdminSeekTo(scrubTime);
                }}
                onKeyUp={() => {
                  if (!isRoomAdmin || !isScrubbing) return;
                  setIsScrubbing(false);
                  handleAdminSeekTo(scrubTime);
                }}
                className="flex-1 h-1.5 accent-[var(--mb-accent-red)] cursor-pointer disabled:cursor-default disabled:opacity-70"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {isRoomAdmin && (
                  <>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={!playerReady}
                      icon={
                        uiPlaying ? (
                          <Pause className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Play className="w-4 h-4" aria-hidden="true" />
                        )
                      }
                      onClick={handleAdminTogglePlay}
                    >
                      {uiPlaying ? 'Pause' : 'Play'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!playerReady}
                      icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => handleAdminSeekTo(uiTime - 10)}
                    >
                      -10s
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!playerReady}
                      icon={<RotateCw className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => handleAdminSeekTo(uiTime + 10)}
                    >
                      +10s
                    </Button>
                  </>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!playerReady}
                  icon={
                    isMuted ? (
                      <VolumeX className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                    )
                  }
                  onClick={handleToggleMute}
                >
                  {isMuted ? 'Unmute' : 'Mute'}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isRoomAdmin && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--mb-text-muted)]">
                    <span>Speed</span>
                    <select
                      aria-label="YouTube playback speed"
                      value={uiRate}
                      disabled={!playerReady}
                      onChange={(e) => handleAdminRateChange(Number(e.target.value))}
                      className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] px-2 py-1 text-xs text-[var(--mb-text-primary)]"
                    >
                      {SPEED_OPTIONS.map((rateOption) => (
                        <option key={rateOption} value={rateOption}>
                          {rateOption}x
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <span className="text-[11px] font-mono text-[var(--mb-text-muted)]">
                  Rev #{youtubeSync.revision} · Seq #{youtubeSync.syncSeq}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default YouTubeSyncPanel;
