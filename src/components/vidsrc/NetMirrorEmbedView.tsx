import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  FastForward,
  FolderOpen,
  Globe,
  Home,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import { api, getToken, type RoomSummary } from '../../services/api';
import { estimateCalibratedTargetTime } from '../../utils/playbackSyncHelpers';
import {
  NETMIRROR_EXTERNAL_URL,
  buildDesktopHandoffTargetPath,
  buildDesktopProtocolUrl,
  detectClientPlatform,
  getMovbeeDesktopBridge,
  openNetMirrorExternally,
  sanitizeDesktopDownloadUrl,
  sanitizeMobileDownloadUrl,
  sanitizeNetMirrorEmbedOrigin,
  type DesktopExtensionStatus,
  type DesktopMediaStatus,
  type DesktopNetMirrorState,
  type NetMirrorRoomSyncState,
  type NetMirrorWaitStatus,
} from '../../lib/desktopBridge';

export interface NetMirrorRoomSyncProps {
  syncState: NetMirrorRoomSyncState | null;
  lastSignalAction?: string | null;
  clockOffsetMs: number;
  currentUsername: string;
  isController: boolean;
  waitStatus?: NetMirrorWaitStatus | null;
  onRoomUpdated?: (room: RoomSummary) => void;
  onSendSync?: (params: {
    action:
      | 'NETMIRROR_NAVIGATE'
      | 'NETMIRROR_PLAY'
      | 'NETMIRROR_PAUSE'
      | 'NETMIRROR_SEEK'
      | 'NETMIRROR_RATE'
      | 'NETMIRROR_HEARTBEAT';
    url?: string;
    title?: string;
    currentTime?: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    hasVideoControl?: boolean;
    revision?: number;
    operationId?: string;
    forcePlay?: boolean;
  }) => boolean | void;
  onReportReadiness?: (params: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  }) => void;
  onRequestRoomSync?: () => void;
}

export interface NetMirrorEmbedViewProps {
  roomCode?: string | null;
  roomSync?: NetMirrorRoomSyncProps | null;
  onSwitchToServer1?: () => void;
  occluded?: boolean;
  className?: string;
}

function formatSyncClock(rawSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(rawSeconds || 0)));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function normalizeComparableNetMirrorUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath =
      parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : '/';
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ''}${cleanPath}${parsed.search}`;
  } catch {
    return trimmed;
  }
}

const INITIAL_DESKTOP_STATE: DesktopNetMirrorState = {
  status: 'loading',
  visible: true,
  currentUrl: NETMIRROR_EXTERNAL_URL,
  title: 'NetMirror',
  canGoBack: false,
  canGoForward: false,
  isHtmlFullscreen: false,
  isWindowFullscreen: false,
  popupCount: 0,
};

function hasActiveDomOverlay(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  if (document.hidden) {
    return true;
  }
  const candidates = document.querySelectorAll(
    'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'
  );
  for (const el of candidates) {
    if (el instanceof HTMLDialogElement && !el.open) {
      continue;
    }
    const computed = window.getComputedStyle(el);
    if (computed.display === 'none' || computed.visibility === 'hidden') {
      continue;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return true;
    }
  }
  return false;
}

export const NetMirrorEmbedView: React.FC<NetMirrorEmbedViewProps> = ({
  roomCode = null,
  roomSync = null,
  onSwitchToServer1,
  occluded = false,
  className = '',
}) => {
  const desktop = getMovbeeDesktopBridge();
  const isAndroidRuntime = desktop?.platform === 'android';
  const clientPlatform = detectClientPlatform();
  const isMobileBrowser = !desktop && (clientPlatform === 'android' || clientPlatform === 'ios');
  const configuredWebOrigin = sanitizeNetMirrorEmbedOrigin(
    import.meta.env?.VITE_NETMIRROR_EMBED_ORIGIN
  );
  const desktopDownloadUrl = sanitizeDesktopDownloadUrl(
    import.meta.env?.VITE_DESKTOP_DOWNLOAD_URL
  );
  const mobileDownloadUrl = sanitizeMobileDownloadUrl(
    import.meta.env?.VITE_MOBILE_DOWNLOAD_URL
  );
  const activeDownloadUrl = isMobileBrowser ? mobileDownloadUrl : desktopDownloadUrl;
  const activeDownloadFilename = isMobileBrowser
    ? 'Movbee-Mobile.apk'
    : 'Movbee-Desktop-Setup.exe';
  const activeDownloadLabel = isMobileBrowser
    ? 'Download Movbee Mobile (.apk)'
    : 'Download Movbee Desktop';
  const activeAppDisplayName = isMobileBrowser ? 'Movbee Mobile' : 'Movbee Desktop';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const overlayRafRef = useRef<number | null>(null);
  const lastSentBoundsRef = useRef<string | null>(null);

  const [desktopState, setDesktopState] = useState<DesktopNetMirrorState>(INITIAL_DESKTOP_STATE);
  const [extensionStatus, setExtensionStatus] = useState<DesktopExtensionStatus | null>(null);
  const [isCheckingExtension, setIsCheckingExtension] = useState<boolean>(false);
  const [domOverlayOpen, setDomOverlayOpen] = useState<boolean>(() => hasActiveDomOverlay());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [iframeLoading, setIframeLoading] = useState<boolean>(Boolean(configuredWebOrigin));
  const [iframeError, setIframeError] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [isLaunchingDesktop, setIsLaunchingDesktop] = useState<boolean>(false);
  const [isCheckingDesktopApp, setIsCheckingDesktopApp] = useState<boolean>(false);
  const [isPushingRoomPage, setIsPushingRoomPage] = useState<boolean>(false);
  const [isClearingPopups, setIsClearingPopups] = useState<boolean>(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(null);
  const [desktopNotDetected, setDesktopNotDetected] = useState<boolean>(false);
  const [localMediaStatus, setLocalMediaStatus] = useState<DesktopMediaStatus | null>(null);
  const [syncDriftMs, setSyncDriftMs] = useState<number>(0);
  const launchTimerRef = useRef<number | null>(null);

  const roomSyncRef = useRef<NetMirrorRoomSyncProps | null>(roomSync);
  const desktopStateRef = useRef<DesktopNetMirrorState>(desktopState);
  roomSyncRef.current = roomSync;
  desktopStateRef.current = desktopState;

  const suppressControllerUntilRef = useRef<number>(0);
  const lastControllerSampleRef = useRef<(DesktopMediaStatus & { sampledAtMs: number }) | null>(
    null
  );
  const lastControllerHeartbeatAtRef = useRef<number>(0);
  const lastSyncedNavUrlRef = useRef<string>('');
  const initialRemoteSyncedRef = useRef<boolean>(false);
  const lastAppliedRemoteKeyRef = useRef<string>('');
  const lastViewerLoadedKeyRef = useRef<string>('');
  const lastViewerSeekAtRef = useRef<number>(0);
  const lastReportedReadyKeyRef = useRef<string>('');
  const pollInFlightRef = useRef<boolean>(false);
  const lastControllerPlaySyncAtRef = useRef<number>(0);
  const lastPausedByWaitRef = useRef<boolean>(false);
  const isLaunchingDesktopRef = useRef<boolean>(false);
  const autoLaunchedSyncKeyRef = useRef<string>('');

  const activeExternalUrl = desktop
    ? desktopState.currentUrl || NETMIRROR_EXTERNAL_URL
    : configuredWebOrigin || NETMIRROR_EXTERNAL_URL;

  const isObstructed = occluded || domOverlayOpen;

  const syncDesktopBounds = useCallback(() => {
    if (!desktop) {
      return;
    }
    if (
      !isObstructed &&
      (desktopStateRef.current.isHtmlFullscreen || desktopStateRef.current.isWindowFullscreen)
    ) {
      // Main process owns edge-to-edge WebContentsView bounds during active Desktop fullscreen.
      lastSentBoundsRef.current = 'fullscreen';
      return;
    }
    const el = viewportRef.current;
    if (!el || isObstructed) {
      if (lastSentBoundsRef.current !== 'hidden') {
        lastSentBoundsRef.current = 'hidden';
        void desktop.netmirror.hide();
      }
      return;
    }
    const rect = el.getBoundingClientRect();
    const clippedLeft = Math.max(0, Math.round(rect.left));
    const clippedTop = Math.max(0, Math.round(rect.top));
    const clippedRight = Math.min(window.innerWidth, Math.round(rect.right));
    const clippedBottom = Math.min(window.innerHeight, Math.round(rect.bottom));
    const visibleWidth = Math.max(0, clippedRight - clippedLeft);
    const visibleHeight = Math.max(0, clippedBottom - clippedTop);

    if (visibleWidth < 4 || visibleHeight < 4) {
      if (lastSentBoundsRef.current !== 'hidden') {
        lastSentBoundsRef.current = 'hidden';
        void desktop.netmirror.hide();
      }
      return;
    }

    const boundsKey = `${clippedLeft}:${clippedTop}:${visibleWidth}:${visibleHeight}`;
    if (lastSentBoundsRef.current === boundsKey) {
      return;
    }
    lastSentBoundsRef.current = boundsKey;

    void desktop.netmirror.updateBounds(
      {
        x: clippedLeft,
        y: clippedTop,
        width: visibleWidth,
        height: visibleHeight,
      },
      true
    );
  }, [desktop, isObstructed]);

  const scheduleBoundsSync = useCallback(() => {
    if (!desktop) {
      return;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      syncDesktopBounds();
    });
  }, [desktop, syncDesktopBounds]);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(containerRef.current && document.fullscreenElement === containerRef.current));
      scheduleBoundsSync();
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, [scheduleBoundsSync]);

  useEffect(() => {
    if (!desktop) {
      return;
    }

    const unsubscribeState = desktop.netmirror.onStateChange((next) => {
      setDesktopState(next);
    });

    const el = viewportRef.current;
    const initialRect = el?.getBoundingClientRect();
    void desktop.netmirror
      .mount({
        x: Math.round(initialRect?.left ?? 0),
        y: Math.round(initialRect?.top ?? 0),
        width: Math.round(initialRect?.width ?? 0),
        height: Math.round(initialRect?.height ?? 0),
      })
      .then((initial) => {
        if (initial) {
          setDesktopState(initial);
        }
        scheduleBoundsSync();
      });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && el
        ? new ResizeObserver(() => {
            scheduleBoundsSync();
          })
        : null;
    if (resizeObserver && el) {
      resizeObserver.observe(el);
    }

    const scheduleOverlayCheck = () => {
      if (overlayRafRef.current !== null) {
        return;
      }
      overlayRafRef.current = requestAnimationFrame(() => {
        overlayRafRef.current = null;
        const nextOverlay = hasActiveDomOverlay();
        setDomOverlayOpen((prev) => (prev === nextOverlay ? prev : nextOverlay));
      });
    };

    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            scheduleOverlayCheck();
          })
        : null;
    if (mutationObserver && typeof document !== 'undefined' && document.body) {
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['role', 'aria-modal', 'open'],
      });
    }

    const onVisibilityChange = () => {
      scheduleOverlayCheck();
      scheduleBoundsSync();
    };

    window.addEventListener('resize', scheduleBoundsSync);
    window.addEventListener('scroll', scheduleBoundsSync, true);
    window.visualViewport?.addEventListener('resize', scheduleBoundsSync);
    window.visualViewport?.addEventListener('scroll', scheduleBoundsSync);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      unsubscribeState();
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', scheduleBoundsSync);
      window.removeEventListener('scroll', scheduleBoundsSync, true);
      window.visualViewport?.removeEventListener('resize', scheduleBoundsSync);
      window.visualViewport?.removeEventListener('scroll', scheduleBoundsSync);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (overlayRafRef.current !== null) {
        cancelAnimationFrame(overlayRafRef.current);
        overlayRafRef.current = null;
      }
      lastSentBoundsRef.current = null;
      void desktop.netmirror.unmount();
    };
  }, [desktop, scheduleBoundsSync]);

  useEffect(() => {
    scheduleBoundsSync();
  }, [
    isObstructed,
    isFullscreen,
    desktopState.isHtmlFullscreen,
    desktopState.isWindowFullscreen,
    scheduleBoundsSync,
  ]);

  const applyTargetPlaybackToWebView = useCallback(
    async (sync: NetMirrorRoomSyncState, forceSeek = false) => {
      if (!desktop?.netmirror.getMediaStatus || !desktop.netmirror.applyMediaCommand) {
        return;
      }
      const media = await desktop.netmirror.getMediaStatus();
      setLocalMediaStatus(media);
      if (!media.found) {
        return;
      }
      const clockOffsetMs = roomSyncRef.current?.clockOffsetMs || 0;
      const calibrated = estimateCalibratedTargetTime({
        currentTime: sync.currentTime,
        playing: sync.playing,
        updatedAtMs: sync.updatedAtMs,
        clockOffsetMs,
        playbackRate: sync.playbackRate || 1,
        scheduledStartAt: sync.scheduledStartAt ?? null,
      });
      const targetTime =
        sync.duration > 0 ? Math.min(calibrated.targetTime, sync.duration) : calibrated.targetTime;

      const baseRate = Number(sync.playbackRate || 1);
      const signedDrift = media.currentTime - targetTime;
      const driftSec = Math.abs(signedDrift);
      const now = Date.now();
      const shouldPlayNow = Boolean(sync.playing && !calibrated.waitingForScheduledStart);

      // Two-tier drift correction:
      // 1) Large drift (> 1.2s, or explicit seek > 0.2s): hard seek
      // 2) Moderate drift (0.25s..1.2s while playing): smooth playbackRate nudge (0.95x / 1.05x)
      if (
        media.readyState >= 1 &&
        ((forceSeek && driftSec > 0.2) ||
          (driftSec > (shouldPlayNow ? 1.2 : 0.45) && now - lastViewerSeekAtRef.current >= 900))
      ) {
        lastViewerSeekAtRef.current = now;
        await desktop.netmirror.applyMediaCommand({ action: 'seek', currentTime: targetTime });
        if (Math.abs(media.playbackRate - baseRate) > 0.02) {
          await desktop.netmirror.applyMediaCommand({ action: 'rate', playbackRate: baseRate });
        }
      } else if (shouldPlayNow && media.playing && media.readyState >= 2 && driftSec > 0.25 && driftSec <= 1.2) {
        const nudgeRate = signedDrift < 0 ? Math.min(2.0, baseRate * 1.05) : Math.max(0.25, baseRate * 0.95);
        if (Math.abs(media.playbackRate - nudgeRate) > 0.015) {
          await desktop.netmirror.applyMediaCommand({ action: 'rate', playbackRate: nudgeRate });
        }
      } else if (Math.abs(media.playbackRate - baseRate) > 0.02) {
        await desktop.netmirror.applyMediaCommand({ action: 'rate', playbackRate: baseRate });
      }

      if (shouldPlayNow && !media.playing) {
        await desktop.netmirror.applyMediaCommand({ action: 'play' });
      } else if (!shouldPlayNow && media.playing) {
        await desktop.netmirror.applyMediaCommand({ action: 'pause' });
      }
      setSyncDriftMs(Math.round((media.currentTime - targetTime) * 1000));
    },
    [desktop]
  );

  // Sync incoming remote room NetMirror state (URL navigation + play/pause/seek) in Desktop WebContentsView
  useEffect(() => {
    if (!desktop || !roomCode || !roomSync) {
      return;
    }
    const sync = roomSync.syncState;
    if (!sync?.url) {
      return;
    }

    const normTargetUrl = normalizeComparableNetMirrorUrl(sync.url);
    const normCurrentUrl = normalizeComparableNetMirrorUrl(desktopStateRef.current.currentUrl);
    const signalKey = `${sync.revision}:${sync.syncSeq}:${sync.operationId || ''}:${sync.playing ? 1 : 0}`;
    if (lastAppliedRemoteKeyRef.current === signalKey && initialRemoteSyncedRef.current) {
      return;
    }
    lastAppliedRemoteKeyRef.current = signalKey;

    const isSelfEcho =
      roomSync.isController &&
      initialRemoteSyncedRef.current &&
      sync.updatedBy === roomSync.currentUsername &&
      !sync.operationId?.startsWith('nm_wait_') &&
      !sync.operationId?.startsWith('nm_resume_');

    if (isSelfEcho) {
      lastSyncedNavUrlRef.current = normTargetUrl;
      return;
    }

    if (roomSync.isController) {
      if (sync.operationId?.startsWith('nm_wait_')) {
        lastPausedByWaitRef.current = true;
      } else if (sync.playing || roomSync.lastSignalAction === 'NETMIRROR_NAVIGATE') {
        lastPausedByWaitRef.current = false;
      }
      suppressControllerUntilRef.current = Date.now() + 650;
    }

    const navKey = `${sync.revision}:${normTargetUrl}`;
    const needsLoad =
      normTargetUrl !== '' &&
      normTargetUrl !== normCurrentUrl &&
      lastViewerLoadedKeyRef.current !== navKey;

    initialRemoteSyncedRef.current = true;
    lastSyncedNavUrlRef.current = normTargetUrl;

    if (needsLoad && desktop.netmirror.loadUrl) {
      lastViewerLoadedKeyRef.current = navKey;
      if (lastReportedReadyKeyRef.current !== `${sync.revision}:loading`) {
        lastReportedReadyKeyRef.current = `${sync.revision}:loading`;
        roomSync.onReportReadiness?.({
          ready: false,
          state: 'loading',
          currentTime: 0,
          revision: sync.revision,
        });
      }
      void desktop.netmirror.loadUrl(sync.url).then((next) => {
        if (next) {
          setDesktopState(next);
        }
        scheduleBoundsSync();
      });
      return;
    }

    const isExplicitSignal =
      roomSync.lastSignalAction === 'NETMIRROR_SEEK' ||
      roomSync.lastSignalAction === 'NETMIRROR_PLAY' ||
      roomSync.lastSignalAction === 'NETMIRROR_PAUSE' ||
      roomSync.lastSignalAction === 'SYNC_STATE';

    void applyTargetPlaybackToWebView(sync, isExplicitSignal);
  }, [
    desktop,
    roomCode,
    roomSync,
    applyTargetPlaybackToWebView,
    scheduleBoundsSync,
  ]);

  // Immediately sync duration once a viewer navigation inside NetMirror finishes settling on the target page
  useEffect(() => {
    if (
      !desktop ||
      !roomCode ||
      !roomSync ||
      roomSync.isController ||
      desktopState.status !== 'ready' ||
      desktopState.navigating
    ) {
      return;
    }
    const sync = roomSync.syncState;
    if (!sync?.url) {
      return;
    }
    const normTarget = normalizeComparableNetMirrorUrl(sync.url);
    const normCurrent = normalizeComparableNetMirrorUrl(desktopState.currentUrl);
    if (normTarget && normTarget === normCurrent) {
      void applyTargetPlaybackToWebView(sync, true);
    }
  }, [
    desktop,
    roomCode,
    roomSync,
    desktopState.status,
    desktopState.navigating,
    desktopState.currentUrl,
    applyTargetPlaybackToWebView,
  ]);

  // Controller: broadcast NetMirror navigation changes once the Desktop WebContentsView settles on a page
  useEffect(() => {
    if (!desktop || !roomCode || !roomSync?.isController) {
      return;
    }
    if (desktopState.status !== 'ready' || desktopState.navigating) {
      return;
    }
    const normCurrent = normalizeComparableNetMirrorUrl(desktopState.currentUrl);
    if (!normCurrent) {
      return;
    }
    const normRemote = normalizeComparableNetMirrorUrl(roomSync.syncState?.url);

    if (!initialRemoteSyncedRef.current && normRemote) {
      initialRemoteSyncedRef.current = true;
      lastSyncedNavUrlRef.current = normRemote;
      if (normCurrent !== normRemote && desktop.netmirror.loadUrl) {
        lastViewerLoadedKeyRef.current = `${roomSync.syncState?.revision || 1}:${normRemote}`;
        void desktop.netmirror.loadUrl(roomSync.syncState!.url);
        return;
      }
    }

    if (normCurrent === lastSyncedNavUrlRef.current || normCurrent === normRemote) {
      initialRemoteSyncedRef.current = true;
      return;
    }

    initialRemoteSyncedRef.current = true;
    lastSyncedNavUrlRef.current = normCurrent;
    lastControllerSampleRef.current = null;

    const sentViaWs =
      roomSync.onSendSync?.({
        action: 'NETMIRROR_NAVIGATE',
        url: desktopState.currentUrl,
        title: desktopState.title || 'NetMirror',
        hasVideoControl: Boolean(localMediaStatus?.found),
        operationId: `nm_nav_${Date.now().toString(36)}`,
      }) === true;

    if (!sentViaWs) {
      void api
        .setRoomNetMirrorSync(roomCode, {
          url: desktopState.currentUrl,
          title: desktopState.title || 'NetMirror',
          hasVideoControl: Boolean(localMediaStatus?.found),
        })
        .then((updatedRoom) => {
          roomSync.onRoomUpdated?.(updatedRoom);
        })
        .catch(() => {});
    }
  }, [
    desktop,
    roomCode,
    roomSync,
    desktopState.status,
    desktopState.navigating,
    desktopState.currentUrl,
    desktopState.title,
    localMediaStatus?.found,
  ]);

  // 600ms Desktop Media Poll & Drift Loop (Controller emits video events; Viewer enforces sync & readiness)
  const hasRoomSync = Boolean(roomSync);
  useEffect(() => {
    if (!desktop || !roomCode || !hasRoomSync || !desktop.netmirror.getMediaStatus) {
      return;
    }
    let cancelled = false;

    const tick = async () => {
      if (cancelled || pollInFlightRef.current) {
        return;
      }
      pollInFlightRef.current = true;
      try {
        const media = await desktop.netmirror.getMediaStatus?.();
        if (cancelled || !media) {
          return;
        }
        setLocalMediaStatus(media);

        const currentRoomSync = roomSyncRef.current;
        const currentDesktop = desktopStateRef.current;
        const sync = currentRoomSync?.syncState;
        const now = Date.now();

        if (sync) {
          const calibrated = estimateCalibratedTargetTime({
            currentTime: sync.currentTime,
            playing: sync.playing,
            updatedAtMs: sync.updatedAtMs,
            clockOffsetMs: currentRoomSync?.clockOffsetMs || 0,
            playbackRate: sync.playbackRate || 1,
          });
          const targetTime =
            sync.duration > 0 ? Math.min(calibrated.targetTime, sync.duration) : calibrated.targetTime;
          if (media.found) {
            setSyncDriftMs(Math.round((media.currentTime - targetTime) * 1000));
          }

          const pageReady = currentDesktop.status === 'ready' && !currentDesktop.navigating;
          const isReadyNow = currentRoomSync?.isController
            ? pageReady
            : pageReady && (!media.found || (!media.buffering && media.readyState >= 2));
          const readyStateLabel: 'loading' | 'buffering' | 'ready' = !pageReady
            ? 'loading'
            : !currentRoomSync?.isController &&
                media.found &&
                (media.buffering || media.readyState < 2)
              ? 'buffering'
              : 'ready';
          const readyKey = `${sync.revision}:${isReadyNow ? '1' : '0'}:${readyStateLabel}`;
          if (lastReportedReadyKeyRef.current !== readyKey) {
            lastReportedReadyKeyRef.current = readyKey;
            currentRoomSync?.onReportReadiness?.({
              ready: isReadyNow,
              state: readyStateLabel,
              currentTime: media.currentTime || 0,
              revision: sync.revision,
            });
          }
        }

        if (currentRoomSync?.isController) {
          if (
            currentDesktop.status === 'ready' &&
            !currentDesktop.navigating &&
            now >= suppressControllerUntilRef.current
          ) {
            const prev = lastControllerSampleRef.current;
            if (!prev) {
              lastControllerSampleRef.current = { ...media, sampledAtMs: now };
              if (
                media.found &&
                media.playing &&
                sync &&
                !sync.playing &&
                !lastPausedByWaitRef.current &&
                now - lastControllerPlaySyncAtRef.current >= 1500
              ) {
                lastControllerPlaySyncAtRef.current = now;
                currentRoomSync.onSendSync?.({
                  action: 'NETMIRROR_PLAY',
                  currentTime: media.currentTime,
                  playing: true,
                  playbackRate: media.playbackRate,
                  duration: media.duration,
                  hasVideoControl: true,
                  revision: sync.revision,
                  operationId: `nm_play_${now.toString(36)}`,
                });
              }
            } else if (media.found) {
              const dtSec = Math.max(0, (now - prev.sampledAtMs) / 1000);
              const expectedTime = prev.playing
                ? prev.currentTime + dtSec * (prev.playbackRate || 1)
                : prev.currentTime;

              if (
                ((!prev.found || !prev.playing) && media.playing) ||
                (media.playing &&
                  sync &&
                  !sync.playing &&
                  !lastPausedByWaitRef.current &&
                  now - lastControllerPlaySyncAtRef.current >= 1500)
              ) {
                lastControllerPlaySyncAtRef.current = now;
                lastPausedByWaitRef.current = false;
                currentRoomSync.onSendSync?.({
                  action: 'NETMIRROR_PLAY',
                  currentTime: media.currentTime,
                  playing: true,
                  playbackRate: media.playbackRate,
                  duration: media.duration,
                  hasVideoControl: true,
                  revision: sync?.revision,
                  operationId: `nm_play_${now.toString(36)}`,
                });
                lastControllerHeartbeatAtRef.current = now;
              } else if (prev.found && prev.playing && !media.playing) {
                currentRoomSync.onSendSync?.({
                  action: 'NETMIRROR_PAUSE',
                  currentTime: media.currentTime,
                  playing: false,
                  playbackRate: media.playbackRate,
                  duration: media.duration,
                  hasVideoControl: true,
                  revision: sync?.revision,
                  operationId: `nm_pause_${now.toString(36)}`,
                });
              } else if (prev.found && Math.abs(media.currentTime - expectedTime) > 0.9) {
                currentRoomSync.onSendSync?.({
                  action: 'NETMIRROR_SEEK',
                  currentTime: media.currentTime,
                  playing: media.playing,
                  playbackRate: media.playbackRate,
                  duration: media.duration,
                  hasVideoControl: true,
                  revision: sync?.revision,
                  operationId: `nm_seek_${now.toString(36)}`,
                });
                lastControllerHeartbeatAtRef.current = now;
              } else if (
                prev.found &&
                Math.abs(media.playbackRate - prev.playbackRate) > 0.05
              ) {
                currentRoomSync.onSendSync?.({
                  action: 'NETMIRROR_RATE',
                  currentTime: media.currentTime,
                  playing: media.playing,
                  playbackRate: media.playbackRate,
                  duration: media.duration,
                  hasVideoControl: true,
                  revision: sync?.revision,
                  operationId: `nm_rate_${now.toString(36)}`,
                });
              } else if (media.playing && now - lastControllerHeartbeatAtRef.current >= 2000) {
                currentRoomSync.onSendSync?.({
                  action: 'NETMIRROR_HEARTBEAT',
                  currentTime: media.currentTime,
                  playing: true,
                  playbackRate: media.playbackRate,
                  duration: media.duration,
                  hasVideoControl: true,
                  revision: sync?.revision,
                });
                lastControllerHeartbeatAtRef.current = now;
              }
              lastControllerSampleRef.current = { ...media, sampledAtMs: now };
            } else {
              lastControllerSampleRef.current = { ...media, sampledAtMs: now };
            }
          }
        } else if (sync && currentDesktop.status === 'ready' && !currentDesktop.navigating && media.found) {
          await applyTargetPlaybackToWebView(sync, false);
        }
      } finally {
        pollInFlightRef.current = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void tick();
    }, 250);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [desktop, roomCode, hasRoomSync, applyTargetPlaybackToWebView]);

  const handleToggleFullscreen = async () => {
    if (desktop?.netmirror.toggleFullscreen) {
      if (desktopState.isHtmlFullscreen || desktopState.isWindowFullscreen) {
        await desktop.netmirror.toggleFullscreen();
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }
        scheduleBoundsSync();
        return;
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
        scheduleBoundsSync();
        return;
      }
      const enteredPlayerFs = await desktop.netmirror.toggleFullscreen();
      if (enteredPlayerFs) {
        scheduleBoundsSync();
        return;
      }
    }
    const target = containerRef.current;
    if (!target) {
      return;
    }
    try {
      if (document.fullscreenElement === target) {
        await document.exitFullscreen();
      } else if (typeof target.requestFullscreen === 'function') {
        await target.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on restricted embeds.
    }
  };

  const handleOpenInNewTab = () => {
    void openNetMirrorExternally(activeExternalUrl);
  };

  const handleReload = () => {
    if (desktop) {
      void desktop.netmirror.reload().then((next) => {
        if (next) {
          setDesktopState(next);
        }
        scheduleBoundsSync();
      });
      return;
    }
    if (configuredWebOrigin) {
      setIframeError(false);
      setIframeLoading(true);
      setIframeKey((k) => k + 1);
    }
  };

  const handleClearPopupAds = async () => {
    if (!desktop?.netmirror.clearPopupAds || isClearingPopups) {
      return;
    }
    setIsClearingPopups(true);
    try {
      await desktop.netmirror.clearPopupAds();
      setDesktopState((prev) => ({
        ...prev,
        popupCount: 0,
        lastPopupUrl: undefined,
      }));
    } finally {
      setIsClearingPopups(false);
    }
  };

  useEffect(() => {
    if (!desktop?.netmirror.getExtensionStatus) {
      return;
    }
    let cancelled = false;
    void desktop.netmirror
      .getExtensionStatus()
      .then((status) => {
        if (!cancelled) {
          setExtensionStatus(status);
          scheduleBoundsSync();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [desktop, scheduleBoundsSync]);

  const handleRescanExtension = async () => {
    if (!desktop?.netmirror.rescanExtension || isCheckingExtension) {
      return;
    }
    setIsCheckingExtension(true);
    try {
      const next = await desktop.netmirror.rescanExtension();
      setExtensionStatus(next);
      scheduleBoundsSync();
    } finally {
      setIsCheckingExtension(false);
    }
  };

  const handleSelectExtensionFolder = async () => {
    if (!desktop?.netmirror.selectExtensionFolder || isCheckingExtension) {
      return;
    }
    setIsCheckingExtension(true);
    try {
      const next = await desktop.netmirror.selectExtensionFolder();
      setExtensionStatus(next);
      scheduleBoundsSync();
    } finally {
      setIsCheckingExtension(false);
    }
  };

  const handleOpenExtensionStore = () => {
    void openNetMirrorExternally(
      extensionStatus?.storeUrl ||
        'https://chromewebstore.google.com/detail/netmirror-extension/imeeoinlogcehkhfjcopabijecfobcod'
    );
  };

  const handlePushCurrentPage = async () => {
    if (!desktop || !roomCode || !roomSync?.isController || isPushingRoomPage) {
      return;
    }
    setIsPushingRoomPage(true);
    try {
      const urlToPush = desktopState.currentUrl || NETMIRROR_EXTERNAL_URL;
      const titleToPush = (desktopState.title || '').trim() || 'NetMirror';
      const media = await desktop.netmirror.getMediaStatus?.();
      lastSyncedNavUrlRef.current = normalizeComparableNetMirrorUrl(urlToPush);
      const updated = await api.setRoomNetMirrorSync(roomCode, {
        url: urlToPush,
        title: titleToPush,
        hasVideoControl: Boolean(media?.found),
      });
      roomSync.onRoomUpdated?.(updated);
    } catch {
      // Fall back to socket navigation sync when REST is temporarily unavailable.
      roomSync.onSendSync?.({
        action: 'NETMIRROR_NAVIGATE',
        url: desktopState.currentUrl || NETMIRROR_EXTERNAL_URL,
        title: (desktopState.title || '').trim() || 'NetMirror',
        hasVideoControl: Boolean(localMediaStatus?.found),
      });
    } finally {
      setIsPushingRoomPage(false);
    }
  };

  const handleControllerCommand = async (
    action: 'NETMIRROR_PLAY' | 'NETMIRROR_PAUSE' | 'NETMIRROR_SEEK',
    deltaSeconds = 0,
    forcePlay = false
  ) => {
    if (!desktop || !roomSync?.isController) {
      return;
    }
    const sync = roomSync.syncState;
    const media = localMediaStatus?.found
      ? localMediaStatus
      : await desktop.netmirror.getMediaStatus?.();
    const baseTime = media?.found
      ? media.currentTime
      : sync
        ? estimateCalibratedTargetTime({
            currentTime: sync.currentTime,
            playing: sync.playing,
            updatedAtMs: sync.updatedAtMs,
            clockOffsetMs: roomSync.clockOffsetMs,
            playbackRate: sync.playbackRate || 1,
          }).targetTime
        : 0;
    const nextTime = Math.max(0, baseTime + deltaSeconds);
    const nextPlaying =
      action === 'NETMIRROR_PLAY'
        ? true
        : action === 'NETMIRROR_PAUSE'
          ? false
          : Boolean(media?.found ? media.playing : sync?.playing);
    suppressControllerUntilRef.current = Date.now() + 1400;

    if (media?.found && desktop.netmirror.applyMediaCommand) {
      if (action === 'NETMIRROR_SEEK') {
        await desktop.netmirror.applyMediaCommand({ action: 'seek', currentTime: nextTime });
      } else if (action === 'NETMIRROR_PLAY') {
        await desktop.netmirror.applyMediaCommand({ action: 'play' });
      } else if (action === 'NETMIRROR_PAUSE') {
        await desktop.netmirror.applyMediaCommand({ action: 'pause' });
      }
      if (lastControllerSampleRef.current) {
        lastControllerSampleRef.current = {
          ...lastControllerSampleRef.current,
          playing: nextPlaying,
          currentTime: nextTime,
          sampledAtMs: Date.now(),
        };
      }
    }

    roomSync.onSendSync?.({
      action,
      currentTime: nextTime,
      playing: nextPlaying,
      playbackRate: media?.found ? media.playbackRate : sync?.playbackRate || 1,
      duration: media?.found ? media.duration : sync?.duration || 0,
      hasVideoControl: Boolean(media?.found),
      revision: sync?.revision,
      operationId: `nm_btn_${Date.now().toString(36)}`,
      ...(forcePlay ? { forcePlay: true } : {}),
    });
  };

  const handleViewerResync = async () => {
    if (!desktop || !roomSync) {
      return;
    }
    roomSync.onRequestRoomSync?.();
    const sync = roomSync.syncState;
    if (!sync?.url) {
      return;
    }
    const normCurrent = normalizeComparableNetMirrorUrl(desktopState.currentUrl);
    const normTarget = normalizeComparableNetMirrorUrl(sync.url);
    if (normTarget && normCurrent !== normTarget && desktop.netmirror.loadUrl) {
      lastViewerLoadedKeyRef.current = `${sync.revision}:${normTarget}`;
      await desktop.netmirror.loadUrl(sync.url);
      scheduleBoundsSync();
      return;
    }
    await applyTargetPlaybackToWebView(sync, true);
  };

  useEffect(() => {
    return () => {
      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
        launchTimerRef.current = null;
      }
    };
  }, []);

  const handleOpenDesktopApp = useCallback(async () => {
    if (isLaunchingDesktopRef.current) {
      return;
    }
    isLaunchingDesktopRef.current = true;
    setIsLaunchingDesktop(true);
    setIsCheckingDesktopApp(true);
    setLaunchError(null);
    setDesktopNotDetected(false);
    if (launchTimerRef.current !== null) {
      window.clearTimeout(launchTimerRef.current);
      launchTimerRef.current = null;
    }

    try {
      const pathname = typeof window !== 'undefined' ? window.location.pathname : '/movies';
      const search = typeof window !== 'undefined' ? window.location.search : '';
      const targetPath = buildDesktopHandoffTargetPath({ roomCode, pathname, search });

      let handoffCode: string | null = null;
      let resolvedPath = targetPath;
      if (getToken()) {
        const handoff = await api.createDesktopHandoff(targetPath);
        handoffCode = handoff.code;
        resolvedPath = handoff.redirectPath || targetPath;
      }

      const protocolUrl = buildDesktopProtocolUrl({
        code: handoffCode,
        nextPath: resolvedPath,
      });
      setPendingDeepLink(protocolUrl);

      let protocolHandled = false;
      const cleanup = () => {
        window.removeEventListener('blur', onWindowBlur);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (launchTimerRef.current !== null) {
          window.clearTimeout(launchTimerRef.current);
          launchTimerRef.current = null;
        }
      };
      const markHandled = () => {
        if (protocolHandled) {
          return;
        }
        protocolHandled = true;
        setDesktopNotDetected(false);
        setIsCheckingDesktopApp(false);
        cleanup();
      };
      const onWindowBlur = () => {
        markHandled();
      };
      const onVisibilityChange = () => {
        if (document.hidden) {
          markHandled();
        }
      };

      window.addEventListener('blur', onWindowBlur, { once: true });
      document.addEventListener('visibilitychange', onVisibilityChange);

      launchTimerRef.current = window.setTimeout(() => {
        cleanup();
        setIsCheckingDesktopApp(false);
        if (!protocolHandled) {
          setDesktopNotDetected(true);
        }
      }, 1500);

      window.location.assign(protocolUrl);
    } catch (err) {
      setIsCheckingDesktopApp(false);
      setLaunchError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not prepare Movbee Desktop launch. Please verify your connection.'
      );
    } finally {
      isLaunchingDesktopRef.current = false;
      setIsLaunchingDesktop(false);
    }
  }, [roomCode]);

  // Automatically open Movbee Desktop/Mobile App when Admin plays/navigates Server 2 while Viewer is in browser
  useEffect(() => {
    if (desktop || configuredWebOrigin || !roomCode || !roomSync || roomSync.isController) {
      return;
    }
    const syncUrl = roomSync.syncState?.url;
    if (!syncUrl || !getToken()) {
      return;
    }
    const syncRev = roomSync.syncState?.revision ?? 1;
    const isPlayTrigger =
      roomSync.lastSignalAction === 'NETMIRROR_PLAY' || Boolean(roomSync.syncState?.playing);
    const launchKey = `${roomCode}:${syncRev}:${isPlayTrigger ? 'play' : 'nav'}`;
    if (autoLaunchedSyncKeyRef.current === launchKey) {
      return;
    }
    if (desktopNotDetected && !isPlayTrigger) {
      return;
    }
    autoLaunchedSyncKeyRef.current = launchKey;
    void handleOpenDesktopApp();
  }, [
    desktop,
    configuredWebOrigin,
    roomCode,
    roomSync,
    desktopNotDetected,
    handleOpenDesktopApp,
  ]);

  const showDesktopSkeleton = desktop && desktopState.status === 'loading';
  const showDesktopError = desktop && desktopState.status === 'error';
  const anyFullscreen =
    isFullscreen || Boolean(desktopState.isHtmlFullscreen) || Boolean(desktopState.isWindowFullscreen);

  return (
    <div
      ref={containerRef}
      data-testid="netmirror-embed-view"
      className={`rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden flex flex-col ${
        anyFullscreen ? 'fixed inset-0 z-50 w-screen h-screen rounded-none border-0 bg-black' : ''
      } ${className}`}
    >
      {/* Top Toolbar */}
      {!anyFullscreen && (
      <div
        data-testid="netmirror-toolbar"
        className="px-3.5 py-2.5 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <StatusBadge tone="neutral">
            <Globe className="w-3 h-3" aria-hidden="true" />
            <span>Server 2 (full site)</span>
          </StatusBadge>
          {desktop ? (
            <span className="text-xs text-[var(--mb-text-muted)] truncate max-w-[260px]">
              {desktopState.status === 'loading' || desktopState.navigating
                ? `Loading ${(() => { try { return new URL(desktopState.currentUrl || NETMIRROR_EXTERNAL_URL).hostname; } catch { return 'NetMirror'; } })()}...`
                : desktopState.currentUrl}
            </span>
          ) : (
            <span className="text-xs text-[var(--mb-text-muted)]">
              {configuredWebOrigin
                ? configuredWebOrigin
                : isMobileBrowser
                  ? 'Movbee Mobile App'
                  : 'Movbee Desktop App'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {desktop && (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!desktopState.canGoBack}
                onClick={() => void desktop.netmirror.goBack()}
                aria-label="NetMirror Back"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!desktopState.canGoForward}
                onClick={() => void desktop.netmirror.goForward()}
                aria-label="NetMirror Forward"
              >
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void desktop.netmirror.navigateHome()}
                aria-label="NetMirror Home"
              >
                <Home className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleReload}
                aria-label="Reload NetMirror"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </>
          )}

          {desktop && desktop.netmirror.clearPopupAds && (
            <Button
              type="button"
              size="sm"
              variant={Number(desktopState.popupCount || 0) > 0 ? 'primary' : 'secondary'}
              disabled={isClearingPopups}
              onClick={() => void handleClearPopupAds()}
              data-testid="netmirror-clear-popup-ads"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {Number(desktopState.popupCount || 0) > 0
                  ? `Clear Popup Ads (${desktopState.popupCount})`
                  : 'Clear Popup Ads'}
              </span>
            </Button>
          )}

          {desktop && !isAndroidRuntime && extensionStatus && (
            <span data-testid="netmirror-extension-badge" className="inline-flex">
              <StatusBadge tone={extensionStatus.loaded ? 'success' : 'warning'}>
                {extensionStatus.loaded ? (
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                )}
                <span>
                  {extensionStatus.loaded
                    ? `Extension Ready${extensionStatus.version ? ` v${extensionStatus.version}` : ''}`
                    : 'Extension Required'}
                </span>
              </StatusBadge>
            </span>
          )}

          {(desktop || (configuredWebOrigin && !iframeError)) && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleToggleFullscreen()}
              data-testid="netmirror-fullscreen-toggle"
            >
              {anyFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{anyFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleOpenInNewTab}
            data-testid="netmirror-open-new-tab"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open in new tab</span>
          </Button>

          {onSwitchToServer1 && !desktop && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onSwitchToServer1}
            >
              <Server className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Server 1</span>
            </Button>
          )}
        </div>
      </div>
      )}

      {/* Desktop Extension Missing / Link Strip (Desktop Electron only; Android WebView plays natively) */}
      {!anyFullscreen && desktop && !isAndroidRuntime && extensionStatus && !extensionStatus.loaded && (
        <div
          data-testid="netmirror-extension-banner"
          className="px-3.5 py-2 border-b border-amber-500/30 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Puzzle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              {extensionStatus.error ||
                'Netmirror Extension is required for video playback on Server 2.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isCheckingExtension}
              onClick={() => void handleRescanExtension()}
              data-testid="netmirror-extension-rescan"
            >
              {isCheckingExtension ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Auto-Detect</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isCheckingExtension}
              onClick={() => void handleSelectExtensionFolder()}
              data-testid="netmirror-extension-select"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Select Folder</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={handleOpenExtensionStore}
              data-testid="netmirror-extension-install"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Install Extension</span>
            </Button>
          </div>
        </div>
      )}

      {/* Desktop Room Synchronization Bar (Controller + Viewer Controls + Wait-Barrier) */}
      {!anyFullscreen && desktop && roomCode && roomSync && (
        <div
          data-testid="netmirror-room-sync-bar"
          className="px-3.5 py-2 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] flex flex-col gap-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <StatusBadge tone={roomSync.isController ? 'success' : 'neutral'}>
                <span>{roomSync.isController ? 'Room Controller' : 'Synced Viewer'}</span>
              </StatusBadge>
              {roomSync.syncState?.title && (
                <span className="text-xs font-medium text-[var(--mb-text-primary)] truncate max-w-[220px]">
                  {roomSync.syncState.title}
                </span>
              )}
              {(localMediaStatus?.found || roomSync.syncState) && (
                <span className="text-[11px] font-mono text-[var(--mb-text-secondary)]">
                  {formatSyncClock(
                    localMediaStatus?.found
                      ? localMediaStatus.currentTime
                      : roomSync.syncState?.currentTime || 0
                  )}
                  {(localMediaStatus?.duration || roomSync.syncState?.duration || 0) > 0
                    ? ` / ${formatSyncClock(
                        localMediaStatus?.duration || roomSync.syncState?.duration || 0
                      )}`
                    : ''}
                </span>
              )}
              {localMediaStatus?.found && !roomSync.isController && (
                <StatusBadge
                  tone={Math.abs(syncDriftMs) > 1500 ? 'warning' : 'success'}
                >
                  <span>{Math.abs(syncDriftMs) <= 1500 ? 'In Sync' : `Drift ${syncDriftMs}ms`}</span>
                </StatusBadge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {roomSync.isController ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isPushingRoomPage}
                    onClick={() => void handlePushCurrentPage()}
                    data-testid="netmirror-sync-page-btn"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isPushingRoomPage ? 'Syncing...' : 'Sync Page'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleControllerCommand('NETMIRROR_SEEK', -10)}
                    aria-label="Rewind 10 seconds"
                    data-testid="netmirror-seek-back-btn"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>-10s</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      void handleControllerCommand(
                        (localMediaStatus?.found ? localMediaStatus.playing : roomSync.syncState?.playing)
                          ? 'NETMIRROR_PAUSE'
                          : 'NETMIRROR_PLAY'
                      )
                    }
                    data-testid="netmirror-play-pause-btn"
                  >
                    {(localMediaStatus?.found
                      ? localMediaStatus.playing
                      : roomSync.syncState?.playing) ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause All</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Play All</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleControllerCommand('NETMIRROR_SEEK', 10)}
                    aria-label="Forward 10 seconds"
                    data-testid="netmirror-seek-forward-btn"
                  >
                    <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+10s</span>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleViewerResync()}
                  data-testid="netmirror-viewer-resync-btn"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resync to Room</span>
                </Button>
              )}
            </div>
          </div>

          {roomSync.waitStatus && !roomSync.waitStatus.allReady && roomSync.waitStatus.waitingUsers.length > 0 && (
            <div
              data-testid="netmirror-wait-banner"
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200"
            >
              <span>
                Waiting for participants to load/buffer:{' '}
                {roomSync.waitStatus.waitingUsers.join(', ')}
              </span>
              {roomSync.isController && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleControllerCommand('NETMIRROR_PLAY', 0, true)}
                  data-testid="netmirror-force-play-btn"
                >
                  Force Play Now
                </Button>
              )}
            </div>
          )}

          {desktopState.status === 'ready' && localMediaStatus && !localMediaStatus.found && (
            <p className="text-[11px] text-[var(--mb-text-muted)]">
              Page URL sync is active. Start a video in NetMirror to synchronize Play, Pause, and Timeline across room members.
            </p>
          )}
        </div>
      )}

      {/* Website Room Server 2 Live Status Summary (shows Admin playback even in browser before launching app) */}
      {!anyFullscreen && !desktop && roomCode && roomSync?.syncState?.url && (
        <div
          data-testid="netmirror-web-room-sync-banner"
          className="px-3.5 py-2 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <StatusBadge tone={roomSync.syncState.playing ? 'success' : 'neutral'}>
              <span>{roomSync.syncState.playing ? 'App Playing' : 'App Paused'}</span>
            </StatusBadge>
            <span className="font-medium text-[var(--mb-text-primary)] truncate max-w-[240px]">
              {roomSync.syncState.title || 'NetMirror'}
            </span>
            <span className="font-mono text-[11px] text-[var(--mb-text-secondary)]">
              {formatSyncClock(roomSync.syncState.currentTime)}
              {roomSync.syncState.duration > 0 ? ` / ${formatSyncClock(roomSync.syncState.duration)}` : ''}
            </span>
          </div>
          <span className="text-[11px] text-[var(--mb-text-muted)]">
            Open Application to jump to this synced page &amp; timeline
          </span>
        </div>
      )}

      {/* Third-Party Disclaimer */}
      {!anyFullscreen && (
        <div
          data-testid="netmirror-disclaimer"
          className="px-3.5 py-1.5 bg-[var(--mb-bg-surface)] border-b border-[var(--mb-border-subtle)] text-[11px] text-[var(--mb-text-muted)] flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            NetMirror is a third-party external website not affiliated with Movbee. Browsing, accounts, and streams are served directly by NetMirror.
          </span>
          {(Number(desktopState.popupCount || 0) > 0 || desktopState.lastPopupUrl) && (
            <span className="text-[var(--mb-text-secondary)]">
              {Number(desktopState.popupCount || 0) > 0
                ? `${desktopState.popupCount} background popup ad${desktopState.popupCount === 1 ? '' : 's'} hidden — use Clear Popup Ads`
                : 'Popup opened quietly inside app'}
            </span>
          )}
        </div>
      )}

      {/* Main Viewport Container */}
      <div
        ref={viewportRef}
        data-testid="netmirror-viewport"
        className={`relative w-full bg-black ${
          anyFullscreen
            ? 'flex-1 min-h-0 h-full w-full'
            : desktop
              ? isAndroidRuntime
                ? 'h-[60dvh] min-h-[320px]'
                : 'h-[calc(100dvh-185px)] min-h-[460px]'
              : 'aspect-video max-h-[72vh] min-h-[420px]'
        }`}
      >
        {desktop ? (
          showDesktopError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--mb-bg-surface)] space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center text-amber-400">
                <AlertTriangle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)]">
                  Unable to load NetMirror in Desktop View
                </h3>
                <p className="text-xs text-[var(--mb-text-secondary)]">
                  {desktopState.errorDescription || 'The remote NetMirror host did not complete loading.'}
                  {typeof desktopState.errorCode === 'number' ? ` (Error ${desktopState.errorCode})` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button type="button" size="sm" variant="primary" onClick={handleReload}>
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={handleOpenInNewTab}>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open in new tab</span>
                </Button>
                {onSwitchToServer1 && (
                  <Button type="button" size="sm" variant="ghost" onClick={onSwitchToServer1}>
                    Switch to Server 1
                  </Button>
                )}
              </div>
            </div>
          ) : showDesktopSkeleton || isObstructed ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--mb-bg-surface)] space-y-3">
              <div className="w-full max-w-lg space-y-3 animate-pulse">
                <div className="h-6 w-48 mx-auto rounded-lg bg-[var(--mb-bg-elevated)]" />
                <div className="h-44 w-full rounded-xl bg-[var(--mb-bg-elevated)]" />
                <div className="grid grid-cols-3 gap-2">
                  <div className="h-16 rounded-lg bg-[var(--mb-bg-elevated)]" />
                  <div className="h-16 rounded-lg bg-[var(--mb-bg-elevated)]" />
                  <div className="h-16 rounded-lg bg-[var(--mb-bg-elevated)]" />
                </div>
              </div>
              <p className="text-xs text-[var(--mb-text-muted)]">
                {isObstructed
                  ? 'Desktop browser view paused while modal dialog is open.'
                  : `Loading ${desktopState.currentUrl || NETMIRROR_EXTERNAL_URL} inside ${isAndroidRuntime ? 'Movbee Mobile' : 'Movbee Desktop'}...`}
              </p>
            </div>
          ) : (
            <div className="sr-only">NetMirror desktop view active</div>
          )
        ) : configuredWebOrigin && !iframeError ? (
          <>
            {iframeLoading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 bg-[var(--mb-bg-surface)] space-y-3">
                <div className="w-full max-w-lg space-y-3 animate-pulse">
                  <div className="h-6 w-44 mx-auto rounded-lg bg-[var(--mb-bg-elevated)]" />
                  <div className="h-48 w-full rounded-xl bg-[var(--mb-bg-elevated)]" />
                </div>
                <p className="text-xs text-[var(--mb-text-muted)]">
                  Loading Server 2 full site...
                </p>
              </div>
            )}
            <iframe
              key={iframeKey}
              src={configuredWebOrigin}
              title="NetMirror Full Site (Server 2)"
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="origin"
              onLoad={() => setIframeLoading(false)}
              onError={() => {
                setIframeLoading(false);
                setIframeError(true);
              }}
              className="w-full h-full border-0 bg-black"
            />
          </>
        ) : (() => {
          const isDirectInstallerDownload = /\.(?:exe|apk)$/i.test(activeDownloadUrl);
          const DeviceIcon = isMobileBrowser ? Smartphone : Monitor;
          return (
            <div
              data-testid="netmirror-blocked-fallback"
              className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--mb-bg-surface)] space-y-4 overflow-y-auto"
            >
              <div className="w-12 h-12 rounded-2xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center text-[var(--mb-accent-primary)]">
                {isMobileBrowser ? (
                  <Smartphone className="w-6 h-6" aria-hidden="true" />
                ) : (
                  <AppWindow className="w-6 h-6" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1.5 max-w-lg">
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)]">
                  {desktopNotDetected
                    ? isMobileBrowser
                      ? 'Movbee Mobile is not installed on this device'
                      : 'Movbee Desktop is not installed on this PC'
                    : isMobileBrowser
                      ? 'Open Movbee Mobile app to continue'
                      : 'Open application in your PC to continue'}
                </h3>
                <p className="text-xs text-[var(--mb-text-secondary)] leading-relaxed">
                  {desktopNotDetected
                    ? roomCode
                      ? isMobileBrowser
                        ? 'Download and install Movbee Mobile (.apk) once for Android, then reopen Server 2 to join this Watch Room automatically.'
                        : 'Download and install Movbee Desktop once for Windows, then reopen Server 2 to join this Watch Room automatically.'
                      : isMobileBrowser
                        ? 'Download and install Movbee Mobile (.apk) once for Android to open Server 2 directly with your account signed in.'
                        : 'Download and install Movbee Desktop once for Windows to open Server 2 directly with your account signed in.'
                    : roomCode
                    ? `Server 2 opens directly inside ${activeAppDisplayName} with your account signed in and connects you to this Watch Room for synchronized playback.`
                    : `Click Open Application to launch ${activeAppDisplayName} if installed, or download the ${isMobileBrowser ? 'Android APK' : 'Windows installer'} in one click below.`}
                </p>
                {isMobileBrowser && clientPlatform === 'ios' && (
                  <p className="text-[11px] text-amber-400">
                    The downloadable installer package (.apk) targets Android devices.
                  </p>
                )}
                {roomCode && (
                  <p className="text-[11px] text-[var(--mb-text-muted)]">
                    Keep this browser tab open until {activeAppDisplayName} joins the room so the host session stays active.
                  </p>
                )}
              </div>

              {launchError && (
                <div
                  role="alert"
                  className="max-w-md rounded-xl border border-[var(--mb-status-error-border)] bg-[var(--mb-status-error-bg)] px-3 py-2 text-xs text-[var(--mb-status-error)]"
                >
                  {launchError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                {desktopNotDetected ? (
                  <>
                    <a
                      href={activeDownloadUrl}
                      download={isDirectInstallerDownload ? activeDownloadFilename : undefined}
                      target={isDirectInstallerDownload ? undefined : '_blank'}
                      rel="noopener noreferrer"
                      data-testid="netmirror-download-desktop-app"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3.5 py-1.5 text-xs font-medium rounded-[10px] bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-[var(--mb-text-on-accent)] border border-transparent transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{activeDownloadLabel}</span>
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isLaunchingDesktop || isCheckingDesktopApp}
                      onClick={() => void handleOpenDesktopApp()}
                      data-testid="netmirror-open-desktop-app"
                    >
                      {isLaunchingDesktop || isCheckingDesktopApp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <DeviceIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isLaunchingDesktop
                          ? 'Preparing handoff...'
                          : isCheckingDesktopApp
                          ? `Checking ${activeAppDisplayName}...`
                          : 'Retry Open Application'}
                      </span>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={isLaunchingDesktop || isCheckingDesktopApp}
                      onClick={() => void handleOpenDesktopApp()}
                      data-testid="netmirror-open-desktop-app"
                    >
                      {isLaunchingDesktop || isCheckingDesktopApp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <DeviceIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isLaunchingDesktop
                          ? 'Preparing handoff...'
                          : isCheckingDesktopApp
                          ? `Checking ${activeAppDisplayName}...`
                          : 'Open Application'}
                      </span>
                    </Button>
                    <a
                      href={activeDownloadUrl}
                      download={isDirectInstallerDownload ? activeDownloadFilename : undefined}
                      target={isDirectInstallerDownload ? undefined : '_blank'}
                      rel="noopener noreferrer"
                      data-testid="netmirror-download-desktop-app"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-[10px] bg-[var(--mb-bg-elevated)] hover:bg-[var(--mb-bg-surface)] text-[var(--mb-text-primary)] border border-[var(--mb-border-default)] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                      <span>{activeDownloadLabel}</span>
                    </a>
                  </>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleOpenInNewTab}
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open in new tab</span>
                </Button>
                {configuredWebOrigin && (
                  <Button type="button" size="sm" variant="secondary" onClick={handleReload}>
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry Embed</span>
                  </Button>
                )}
                {onSwitchToServer1 && (
                  <Button type="button" size="sm" variant="ghost" onClick={onSwitchToServer1}>
                    <Server className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Switch to Server 1</span>
                  </Button>
                )}
              </div>

              {desktopNotDetected ? (
                <div
                  data-testid="netmirror-desktop-not-detected"
                  className="max-w-md rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] px-3.5 py-2.5 text-left space-y-1.5"
                >
                  <p className="text-xs font-semibold text-[var(--mb-text-primary)]">
                    Already installed {activeAppDisplayName}?
                  </p>
                  <p className="text-[11px] text-[var(--mb-text-secondary)]">
                    Finish installing {activeDownloadFilename} if you just downloaded it, then click Retry Open Application.
                  </p>
                  {pendingDeepLink && (
                    <a
                      href={pendingDeepLink}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--mb-accent-primary)] hover:underline pt-0.5"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      <span>Launch {activeAppDisplayName} link</span>
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-[var(--mb-text-muted)] max-w-md">
                  First time on {isMobileBrowser ? 'Android' : 'Windows'}? Click <span className="text-[var(--mb-text-secondary)] font-medium">{activeDownloadLabel}</span> to install in one step, then use <span className="text-[var(--mb-text-secondary)] font-medium">Open Application</span>.
                </p>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
