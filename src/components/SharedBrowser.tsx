import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Globe,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Plus,
  X,
  Shield,
  ShieldAlert,
  Lock,
  Unlock,
  Download,
  History,
  Trash2,
  Users,
  AlertTriangle,
  WifiOff,
  CheckCircle2,
  Eye,
  MousePointerClick,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Layers,
  Power,
} from 'lucide-react';

const YouTubeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);
import { api } from '../services/api';
import {
  BrowserSocketClient,
  BrowserVideoSocketClient,
  type BrowserDownloadEvent,
  type BrowserFramePayload,
  type BrowserPermissions,
  type BrowserSessionMode,
  type BrowserSessionState,
} from '../services/browserSocket';
import {
  BrowserAudioSocketClient,
  RemoteBrowserAudioPlayer,
} from '../services/browserAudioSocket';

interface SharedBrowserProps {
  roomCode: string;
  username: string;
  hostUsername: string;
  participants: string[];
  isRoomAdmin?: boolean;
  hasRoomFullAccess?: boolean;
  sessionScope?: 'shared' | 'youtube';
  onCloseSession?: () => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
}

const TARGET_SMOOTH_BUFFER_MS = 2850;
const MAX_SMOOTH_BUFFER_MS = 3250;
const MAX_COMPRESSED_QUEUE_FRAMES = 120;
const MAX_COMPRESSED_QUEUE_BYTES = 8 * 1024 * 1024;
const INTERACTIVE_BYPASS_MS = 1600;
const PREBUFFER_STATIC_TIMEOUT_MS = 1800;

interface PendingFrame {
  data?: string;
  binaryData?: Uint8Array<ArrayBuffer>;
  format: string;
  width: number;
  height: number;
  tabId: string;
  serverTsMs?: number;
  receivedAtMs?: number;
  byteLength?: number;
}

function base64ToBlob(b64: string, mimeType: string): Blob {
  const uint8WithFromBase64 = Uint8Array as unknown as {
    fromBase64?: (input: string) => Uint8Array<ArrayBuffer>;
  };
  if (typeof uint8WithFromBase64.fromBase64 === 'function') {
    return new Blob([uint8WithFromBase64.fromBase64(b64)], { type: mimeType });
  }
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

const SharedBrowserInner: React.FC<SharedBrowserProps> = ({
  roomCode,
  username,
  hostUsername,
  participants,
  isRoomAdmin = false,
  hasRoomFullAccess = false,
  sessionScope = 'shared',
  onCloseSession,
  focusMode: controlledFocusMode,
  onToggleFocusMode,
}) => {
  const isHost = Boolean(isRoomAdmin || (hostUsername && hostUsername === username));
  const isYouTubeScope = sessionScope === 'youtube';

  const sharedRootRef = useRef<HTMLDivElement | null>(null);
  const [internalFocusMode, setInternalFocusMode] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement;
      if (!fsEl) {
        setInternalFocusMode(false);
        return;
      }
      // Distinguish inner HTML5 VideoPlayer fullscreen from Shared Browser fullscreen
      const isVideoFs = Boolean(
        fsEl.tagName === 'VIDEO' ||
        fsEl.classList?.contains('video-js') ||
        fsEl.closest?.('.video-player-container') ||
        fsEl.getAttribute?.('data-video-player') === 'true'
      );
      if (isVideoFs) {
        setInternalFocusMode(false);
        return;
      }
      const isBrowserFs = Boolean(
        fsEl === sharedRootRef.current ||
        sharedRootRef.current?.contains(fsEl) ||
        (controlledFocusMode && (fsEl === document.documentElement || fsEl === document.body))
      );
      setInternalFocusMode(isBrowserFs);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [controlledFocusMode]);

  const focusMode = Boolean(controlledFocusMode || internalFocusMode);

  const handleToggleFocus = useCallback(() => {
    if (onToggleFocusMode) {
      onToggleFocusMode();
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      setInternalFocusMode(false);
      return;
    }
    const target = sharedRootRef.current || document.documentElement;
    if (target && typeof target.requestFullscreen === 'function') {
      target.requestFullscreen().catch(() => {});
    }
    setInternalFocusMode(true);
  }, [onToggleFocusMode]);

  // Window-level ESC handler to guarantee exit even if browser fullscreen event is intercepted
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusMode) {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setInternalFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode]);

  const socketRef = useRef<BrowserSocketClient | null>(null);
  const videoSocketRef = useRef<BrowserVideoSocketClient | null>(null);
  const audioSocketRef = useRef<BrowserAudioSocketClient | null>(null);
  const audioPlayerRef = useRef<RemoteBrowserAudioPlayer | null>(null);
  const latestVideoTsRef = useRef<number>(0);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const pendingFrameRef = useRef<PendingFrame | null>(null);
  const readyBitmapRef = useRef<{ bitmap: ImageBitmap; receivedAtMs?: number; serverTsMs?: number } | null>(null);
  const decodeInFlightRef = useRef(false);
  const renderEpochRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const smoothRafIdRef = useRef<number | null>(null);
  const prebufferWatchdogRef = useRef<number | null>(null);
  const lastTelemetryDropSnapRef = useRef(0);
  const smoothStateRef = useRef<{
    queue: PendingFrame[];
    queueBytes: number;
    queueTabId: string;
    phase: 'live' | 'prebuffering' | 'playing';
    prebufferStartPerfMs: number;
    playoutWallStartMs: number;
    mediaStartTsMs: number;
    lastPlayoutTargetTsMs: number;
    emptySincePerfMs: number;
    interactiveBypassUntilMs: number;
    recentArrivals: number[];
    incomingFps: number;
    lastUiSyncPerfMs: number;
    lastAudioSyncPerfMs: number;
  }>({
    queue: [],
    queueBytes: 0,
    queueTabId: '',
    phase: 'live',
    prebufferStartPerfMs: 0,
    playoutWallStartMs: 0,
    mediaStartTsMs: 0,
    lastPlayoutTargetTsMs: 0,
    emptySincePerfMs: 0,
    interactiveBypassUntilMs: 0,
    recentArrivals: [],
    incomingFps: 0,
    lastUiSyncPerfMs: 0,
    lastAudioSyncPerfMs: 0,
  });
  const videoPerfRef = useRef<{
    startedAtMs: number;
    lastReceivedAtMs: number;
    fpsWindowStartMs: number;
    fpsWindowFrames: number;
    currentFps: number;
    avgFps: number;
    receivedFrames: number;
    displayedFrames: number;
    droppedFrames: number;
    bytesTotal: number;
    decodeTotalMs: number;
    decodeCount: number;
    pipelineTotalMs: number;
    pipelineCount: number;
    interFrameTotalMs: number;
    interFrameCount: number;
  }>({
    startedAtMs: 0,
    lastReceivedAtMs: 0,
    fpsWindowStartMs: 0,
    fpsWindowFrames: 0,
    currentFps: 0,
    avgFps: 0,
    receivedFrames: 0,
    displayedFrames: 0,
    droppedFrames: 0,
    bytesTotal: 0,
    decodeTotalMs: 0,
    decodeCount: 0,
    pipelineTotalMs: 0,
    pipelineCount: 0,
    interFrameTotalMs: 0,
    interFrameCount: 0,
  });
  const wheelAccumRef = useRef<{ dx: number; dy: number; timer: number | null }>({
    dx: 0,
    dy: 0,
    timer: null,
  });
  const typeBatchRef = useRef<{ text: string; timer: number | null }>({
    text: '',
    timer: null,
  });
  const lastSyncedTabRef = useRef<{ id: string | undefined; url: string | undefined }>({
    id: undefined,
    url: undefined,
  });
  const isEditingUrlRef = useRef(false);
  const clientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const baseViewportRef = useRef<{ width: number; height: number } | null>(null);
  const wasFocusModeRef = useRef(false);
  const pointerStateRef = useRef<{
    active: boolean;
    promoted: boolean;
    button: 'left' | 'middle' | 'right';
    downX: number;
    downY: number;
    clickCount: number;
    promoteTimer: number | null;
  }>({
    active: false,
    promoted: false,
    button: 'left',
    downX: 0,
    downY: 0,
    clickCount: 1,
    promoteTimer: null,
  });
  const suppressNextClickRef = useRef(false);
  const mouseMoveRef = useRef<{
    x: number;
    y: number;
    sentX: number;
    sentY: number;
    lastSentAt: number;
    timer: number | null;
  }>({
    x: 0,
    y: 0,
    sentX: -1,
    sentY: -1,
    lastSentAt: 0,
    timer: null,
  });

  const [mode, setMode] = useState<BrowserSessionMode>(() => (isYouTubeScope ? 'youtube' : 'shared'));
  const modeRef = useRef<BrowserSessionMode>(mode);
  modeRef.current = mode;
  const [smoothBufferEnabled, setSmoothBufferEnabled] = useState<boolean>(() => isYouTubeScope);
  const smoothBufferEnabledRef = useRef<boolean>(smoothBufferEnabled);
  smoothBufferEnabledRef.current = smoothBufferEnabled;
  const [bufferUiState, setBufferUiState] = useState<{
    phase: 'live' | 'buffering' | 'smooth';
    bufferMs: number;
    progressPct: number;
  }>({ phase: 'live', bufferMs: 0, progressPct: 0 });
  const [wsConnected, setWsConnected] = useState(false);
  const [audioConnected, setAudioConnected] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const audioMutedRef = useRef(false);
  audioMutedRef.current = audioMuted;
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [audioUnsupported, setAudioUnsupported] = useState(false);
  const [audioVolume, setAudioVolume] = useState(1);
  const remoteCursorRef = useRef<string>('default');
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });
  const frameSizeRef = useRef<{ width: number; height: number }>({ width: 1280, height: 720 });
  const [workerOnline, setWorkerOnline] = useState(true);
  const [workerNotice, setWorkerNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [sessionState, setSessionState] = useState<BrowserSessionState | null>(null);
  const [permissions, setPermissions] = useState<BrowserPermissions | null>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });
  const [urlInput, setUrlInput] = useState<string>('');

  const [activeSubPanel, setActiveSubPanel] = useState<'permissions' | 'history' | 'downloads'>('permissions');
  const [downloadEvents, setDownloadEvents] = useState<BrowserDownloadEvent[]>([]);
  const [busyAction, setBusyAction] = useState(false);

  const activeTab =
    sessionState?.tabs.find((t) => t.tabId === sessionState.activeTabId) ||
    sessionState?.tabs[0] ||
    null;

  const canControl =
    mode === 'private' ||
    hasRoomFullAccess ||
    Boolean(permissions?.fullAccessUsers?.includes(username)) ||
    (permissions ? permissions.controllerUsername === username : isHost);

  const canControlRef = useRef(canControl);
  canControlRef.current = canControl;

  useEffect(() => {
    if (canvasRef.current) {
      canvasRef.current.style.cursor = canControl ? remoteCursorRef.current : 'default';
    }
  }, [canControl]);

  const canDownload =
    mode === 'private'
      ? isHost || Boolean(permissions?.downloadAllowedUsers?.includes(username))
      : isHost || Boolean(permissions?.downloadAllowedUsers?.includes(username));

  const activeTabUrl = activeTab?.url;
  const activeTabId = activeTab?.tabId;
  const remoteWidth = sessionState?.viewport?.width || 1280;
  const remoteHeight = sessionState?.viewport?.height || 720;

  // Keep address bar synced only when the active tab or its server URL actually changes
  useEffect(() => {
    if (isEditingUrlRef.current || activeTabUrl === undefined) return;
    if (
      lastSyncedTabRef.current.id !== activeTabId ||
      lastSyncedTabRef.current.url !== activeTabUrl
    ) {
      lastSyncedTabRef.current = { id: activeTabId, url: activeTabUrl };
      setUrlInput(activeTabUrl === 'about:blank' ? '' : activeTabUrl);
    }
  }, [activeTabId, activeTabUrl]);

  // Measure viewport container so the rendered canvas always preserves exact aspect ratio without cropping/squeezing
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      if (nextW > 0 && nextH > 0) {
        setContainerSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
        );
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [focusMode]);

  // Respect the worker's initial viewport dimensions on connect; only resize when entering
  // fullscreen focusMode, and restore the worker's base viewport when exiting fullscreen.
  useEffect(() => {
    if (!wsConnected || !canControl || !sessionState?.viewport) return;
    const timer = window.setTimeout(() => {
      if (!focusMode) {
        if (wasFocusModeRef.current) {
          wasFocusModeRef.current = false;
          const base = baseViewportRef.current;
          if (base && (remoteWidth !== base.width || remoteHeight !== base.height)) {
            socketRef.current?.sendAction({ action: 'resize', width: base.width, height: base.height });
          }
        }
        return;
      }
      wasFocusModeRef.current = true;
      if (containerSize.width < 640 || containerSize.height < 360) {
        return;
      }
      const containerAspect = containerSize.width / Math.max(1, containerSize.height);
      const maxTargetW = 1280;
      const maxTargetH = 720;
      let targetW = Math.min(maxTargetW, Math.max(960, Math.round(containerSize.width / 2) * 2));
      let targetH = Math.max(540, Math.min(maxTargetH, Math.round((targetW / containerAspect) / 2) * 2));
      if (targetH > maxTargetH) {
        targetH = maxTargetH;
        targetW = Math.max(960, Math.min(maxTargetW, Math.round((targetH * containerAspect) / 2) * 2));
      }
      if (Math.abs(targetW - remoteWidth) > 32 || Math.abs(targetH - remoteHeight) > 32) {
        socketRef.current?.sendAction({ action: 'resize', width: targetW, height: targetH });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [focusMode, containerSize.width, containerSize.height, wsConnected, canControl, remoteWidth, remoteHeight]);

  const syncVideoTelemetry = useCallback(() => {
    const p = videoPerfRef.current;
    const s = smoothStateRef.current;
    const bufferDurationMs =
      s.queue.length >= 2 &&
      typeof s.queue[s.queue.length - 1].serverTsMs === 'number' &&
      typeof s.queue[0].serverTsMs === 'number'
        ? Math.max(0, s.queue[s.queue.length - 1].serverTsMs! - s.queue[0].serverTsMs!)
        : 0;
    const avgPipe = p.pipelineCount > 0 ? p.pipelineTotalMs / p.pipelineCount : 0;
    (window as unknown as { __ssVideoTelemetry?: Record<string, number | string> }).__ssVideoTelemetry = {
      currentFps: Number(p.currentFps.toFixed(2)),
      avgFps: Number(p.avgFps.toFixed(2)),
      avgFrameBytes: p.receivedFrames > 0 ? Math.round(p.bytesTotal / p.receivedFrames) : 0,
      receivedFrames: p.receivedFrames,
      displayedFrames: p.displayedFrames,
      droppedFrames: p.droppedFrames,
      avgDecodeMs: p.decodeCount > 0 ? Number((p.decodeTotalMs / p.decodeCount).toFixed(2)) : 0,
      avgPipelineMs: Number(avgPipe.toFixed(2)),
      avgInterFrameMs: p.interFrameCount > 0 ? Number((p.interFrameTotalMs / p.interFrameCount).toFixed(2)) : 0,
      smoothBufferEnabled: smoothBufferEnabledRef.current ? 1 : 0,
      bufferState: s.phase,
      bufferDurationMs: Math.round(bufferDurationMs),
      bufferedFrames: s.queue.length,
      bufferedBytes: s.queueBytes,
      incomingFps: Number(s.incomingFps.toFixed(2)),
      estimatedLatencyMs: Number(avgPipe.toFixed(2)),
    };
  }, []);

  const scheduleCanvasPaint = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const ready = readyBitmapRef.current;
      if (!ready) return;
      readyBitmapRef.current = null;
      const { bitmap, receivedAtMs, serverTsMs } = ready;
      try {
        const canvas = canvasRef.current;
        if (canvas) {
          if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            ctxRef.current = null;
          }
          if (frameSizeRef.current.width !== bitmap.width || frameSizeRef.current.height !== bitmap.height) {
            frameSizeRef.current = { width: bitmap.width, height: bitmap.height };
            setFrameSize({ width: bitmap.width, height: bitmap.height });
          }
          let ctx = ctxRef.current;
          if (!ctx || ctx.canvas !== canvas) {
            ctx = canvas.getContext('2d', { alpha: false });
            ctxRef.current = ctx;
          }
          ctx?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          setHasFrame((prev) => (prev ? prev : true));

          const nowMs = performance.now();
          if (typeof serverTsMs === 'number' && serverTsMs > 0) {
            latestVideoTsRef.current = serverTsMs;
            audioPlayerRef.current?.notifyVideoPainted(serverTsMs, nowMs);
          }
          const p = videoPerfRef.current;
          if (p.startedAtMs <= 0) {
            p.startedAtMs = nowMs;
            p.fpsWindowStartMs = nowMs;
          }
          p.displayedFrames += 1;
          p.fpsWindowFrames += 1;
          const totalElapsedS = Math.max(0.001, (nowMs - p.startedAtMs) / 1000);
          p.avgFps = p.displayedFrames / totalElapsedS;
          const winElapsedS = (nowMs - p.fpsWindowStartMs) / 1000;
          if (winElapsedS >= 0.5) {
            p.currentFps = p.fpsWindowFrames / winElapsedS;
            p.fpsWindowStartMs = nowMs;
            p.fpsWindowFrames = 0;
          } else if (p.currentFps === 0) {
            p.currentFps = p.avgFps;
          }
          if (typeof receivedAtMs === 'number' && receivedAtMs > 0) {
            p.pipelineTotalMs += Math.max(0, nowMs - receivedAtMs);
            p.pipelineCount += 1;
          }
          syncVideoTelemetry();
        }
      } finally {
        bitmap.close();
      }
    });
  }, [syncVideoTelemetry]);

  const drainDecodeQueue = useCallback(async () => {
    if (decodeInFlightRef.current) return;
    decodeInFlightRef.current = true;
    try {
      while (pendingFrameRef.current) {
        const epoch = renderEpochRef.current;
        const next = pendingFrameRef.current;
        pendingFrameRef.current = null;

        let bitmap: ImageBitmap | null = null;
        try {
          const decStart = performance.now();
          const mime = next.format === 'webp' ? 'image/webp' : 'image/jpeg';
          const blob = next.binaryData
            ? new Blob([next.binaryData], { type: mime })
            : base64ToBlob(next.data || '', mime);
          bitmap = await createImageBitmap(blob);
          const decMs = Math.max(0, performance.now() - decStart);
          const p = videoPerfRef.current;
          p.decodeTotalMs += decMs;
          p.decodeCount += 1;

          if (renderEpochRef.current !== epoch || pendingFrameRef.current !== null) {
            bitmap.close();
            bitmap = null;
            p.droppedFrames += 1;
            syncVideoTelemetry();
            continue;
          }

          const prevReady = readyBitmapRef.current;
          if (prevReady) {
            prevReady.bitmap.close();
            p.droppedFrames += 1;
          }
          readyBitmapRef.current = { bitmap, receivedAtMs: next.receivedAtMs, serverTsMs: next.serverTsMs };
          bitmap = null;
          scheduleCanvasPaint();
        } catch {
          bitmap?.close();
          // Ignore malformed frame payload
        }
      }
    } finally {
      decodeInFlightRef.current = false;
      if (pendingFrameRef.current) {
        void drainDecodeQueue();
      }
    }
  }, [scheduleCanvasPaint, syncVideoTelemetry]);

  const stopSmoothPlayout = useCallback(() => {
    if (smoothRafIdRef.current !== null) {
      window.cancelAnimationFrame(smoothRafIdRef.current);
      smoothRafIdRef.current = null;
    }
    if (prebufferWatchdogRef.current !== null) {
      window.clearTimeout(prebufferWatchdogRef.current);
      prebufferWatchdogRef.current = null;
    }
  }, []);

  const flushSmoothQueue = useCallback(
    (triggerInteractiveBypass: boolean) => {
      const s = smoothStateRef.current;
      const hadBuffer = s.phase !== 'live' || s.queue.length > 0;
      s.queue = [];
      s.queueBytes = 0;
      s.phase = 'live';
      s.emptySincePerfMs = 0;
      if (triggerInteractiveBypass) {
        s.interactiveBypassUntilMs = performance.now() + INTERACTIVE_BYPASS_MS;
      }
      stopSmoothPlayout();
      if (hadBuffer) {
        renderEpochRef.current += 1;
        pendingFrameRef.current = null;
        if (readyBitmapRef.current) {
          readyBitmapRef.current.bitmap.close();
          readyBitmapRef.current = null;
        }
        audioPlayerRef.current?.setExtraVideoDelayMs(0);
        setBufferUiState({ phase: 'live', bufferMs: 0, progressPct: 0 });
        syncVideoTelemetry();
      }
    },
    [stopSmoothPlayout, syncVideoTelemetry]
  );

  const flushSmoothQueueRef = useRef(flushSmoothQueue);
  flushSmoothQueueRef.current = flushSmoothQueue;

  const startSmoothPlayoutLoop = useCallback(() => {
    if (smoothRafIdRef.current !== null) return;
    const tick = () => {
      smoothRafIdRef.current = null;
      const s = smoothStateRef.current;
      if (!smoothBufferEnabledRef.current || modeRef.current === 'private' || s.phase !== 'playing') {
        return;
      }
      const nowPerf = performance.now();
      if (s.queue.length === 0) {
        if (s.emptySincePerfMs === 0) {
          s.emptySincePerfMs = nowPerf;
        }
        if (s.lastPlayoutTargetTsMs > 0) {
          s.playoutWallStartMs = nowPerf - (s.lastPlayoutTargetTsMs - s.mediaStartTsMs);
        }
        if (nowPerf - s.emptySincePerfMs > 1200) {
          s.phase = 'live';
          audioPlayerRef.current?.setExtraVideoDelayMs(0);
          setBufferUiState({ phase: 'live', bufferMs: 0, progressPct: 0 });
          syncVideoTelemetry();
          return;
        }
        smoothRafIdRef.current = window.requestAnimationFrame(tick);
        return;
      }

      s.emptySincePerfMs = 0;
      const newestTs = s.queue[s.queue.length - 1].serverTsMs || nowPerf;
      const headRoomMs = Math.max(0, newestTs - (s.queue[0].serverTsMs || nowPerf));
      if (headRoomMs > MAX_SMOOTH_BUFFER_MS) {
        s.playoutWallStartMs -= 1;
      }

      const targetMediaTs = s.mediaStartTsMs + (nowPerf - s.playoutWallStartMs);
      s.lastPlayoutTargetTsMs = targetMediaTs;

      let chosen: PendingFrame | null = null;
      while (s.queue.length > 0) {
        const head = s.queue[0];
        const headTs = head.serverTsMs || 0;
        if (headTs <= targetMediaTs) {
          s.queue.shift();
          s.queueBytes = Math.max(0, s.queueBytes - (head.byteLength || 0));
          if (chosen !== null) {
            videoPerfRef.current.droppedFrames += 1;
          }
          chosen = head;
        } else {
          break;
        }
      }

      if (chosen) {
        if (pendingFrameRef.current !== null) {
          videoPerfRef.current.droppedFrames += 1;
        }
        pendingFrameRef.current = chosen;
        void drainDecodeQueue();
      }

      if (nowPerf - s.lastAudioSyncPerfMs >= 300) {
        s.lastAudioSyncPerfMs = nowPerf;
        const postHeadRoom =
          s.queue.length >= 2
            ? Math.max(0, (s.queue[s.queue.length - 1].serverTsMs || 0) - (s.queue[0].serverTsMs || 0))
            : headRoomMs;
        audioPlayerRef.current?.setExtraVideoDelayMs(Math.min(3100, postHeadRoom));
      }

      if (nowPerf - s.lastUiSyncPerfMs >= 220) {
        s.lastUiSyncPerfMs = nowPerf;
        const postHeadRoom =
          s.queue.length >= 2
            ? Math.max(0, (s.queue[s.queue.length - 1].serverTsMs || 0) - (s.queue[0].serverTsMs || 0))
            : headRoomMs;
        setBufferUiState({
          phase: 'smooth',
          bufferMs: Math.round(postHeadRoom),
          progressPct: 100,
        });
        syncVideoTelemetry();
      }

      smoothRafIdRef.current = window.requestAnimationFrame(tick);
    };

    smoothRafIdRef.current = window.requestAnimationFrame(tick);
  }, [drainDecodeQueue, syncVideoTelemetry]);

  const scheduleFrameRender = useCallback(() => {
    void drainDecodeQueue();
  }, [drainDecodeQueue]);

  const scheduleFrameRenderRef = useRef(scheduleFrameRender);
  scheduleFrameRenderRef.current = scheduleFrameRender;
  const startSmoothPlayoutLoopRef = useRef(startSmoothPlayoutLoop);
  startSmoothPlayoutLoopRef.current = startSmoothPlayoutLoop;
  const syncVideoTelemetryRef = useRef(syncVideoTelemetry);
  syncVideoTelemetryRef.current = syncVideoTelemetry;

  // Connect dedicated authenticated control WS + dedicated binary video WS + isolated binary audio WS
  useEffect(() => {
    let cancelled = false;
    const initialMode: BrowserSessionMode = isYouTubeScope ? 'youtube' : 'shared';
    const client = new BrowserSocketClient(roomCode);
    socketRef.current = client;

    const videoClient = new BrowserVideoSocketClient(roomCode);
    videoSocketRef.current = videoClient;

    const audioPlayer = new RemoteBrowserAudioPlayer({
      onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
      onUnsupported: () => setAudioUnsupported(true),
    });
    audioPlayerRef.current = audioPlayer;
    void audioPlayer.init().catch(() => {});

    const audioClient = new BrowserAudioSocketClient(roomCode);
    audioSocketRef.current = audioClient;

    const handleIncomingFrame = (frame: BrowserFramePayload) => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      const recvNow = performance.now();
      const byteLen = frame.binaryData
        ? frame.binaryData.byteLength
        : frame.data
          ? Math.floor((frame.data.length * 3) / 4)
          : 0;
      const p = videoPerfRef.current;
      if (p.lastReceivedAtMs > 0) {
        p.interFrameTotalMs += Math.max(0, recvNow - p.lastReceivedAtMs);
        p.interFrameCount += 1;
      }
      p.lastReceivedAtMs = recvNow;
      p.receivedFrames += 1;
      p.bytesTotal += byteLen;

      const s = smoothStateRef.current;
      s.recentArrivals.push(recvNow);
      while (s.recentArrivals.length > 16 || (s.recentArrivals.length > 2 && recvNow - s.recentArrivals[0] > 1500)) {
        s.recentArrivals.shift();
      }
      const spanS = s.recentArrivals.length >= 2 ? (s.recentArrivals[s.recentArrivals.length - 1] - s.recentArrivals[0]) / 1000 : 0;
      const incomingFps = spanS > 0.08 ? (s.recentArrivals.length - 1) / spanS : 0;
      s.incomingFps = incomingFps;

      if (s.queueTabId && frame.tabId !== s.queueTabId) {
        flushSmoothQueueRef.current(false);
      }
      s.queueTabId = frame.tabId;

      const rawTs = typeof frame.timestampMs === 'number' && frame.timestampMs > 0 ? frame.timestampMs : recvNow;
      const prevQueueTs = s.queue.length > 0 ? (s.queue[s.queue.length - 1].serverTsMs || 0) : 0;
      const monotonicTs = prevQueueTs > 0 && rawTs <= prevQueueTs ? prevQueueTs + 1 : rawTs;

      const queuedFrame: PendingFrame = {
        data: frame.data,
        binaryData: frame.binaryData,
        format: frame.format || 'jpeg',
        width: frame.width,
        height: frame.height,
        tabId: frame.tabId,
        serverTsMs: monotonicTs,
        receivedAtMs: recvNow,
        byteLength: byteLen,
      };

      const canSmoothBuffer =
        smoothBufferEnabledRef.current &&
        modeRef.current !== 'private' &&
        recvNow >= s.interactiveBypassUntilMs &&
        (s.phase !== 'live' || incomingFps >= 6.5);

      if (!canSmoothBuffer) {
        if (s.phase !== 'live' || s.queue.length > 0) {
          flushSmoothQueueRef.current(false);
        }
        if (pendingFrameRef.current !== null) {
          p.droppedFrames += 1;
        }
        pendingFrameRef.current = queuedFrame;
        scheduleFrameRenderRef.current();
        return;
      }

      s.queue.push(queuedFrame);
      s.queueBytes += byteLen;

      while (
        s.queue.length > MAX_COMPRESSED_QUEUE_FRAMES ||
        s.queueBytes > MAX_COMPRESSED_QUEUE_BYTES ||
        (s.queue.length > 2 &&
          (s.queue[s.queue.length - 1].serverTsMs || 0) - (s.queue[0].serverTsMs || 0) > MAX_SMOOTH_BUFFER_MS + 500)
      ) {
        const evicted = s.queue.shift()!;
        s.queueBytes = Math.max(0, s.queueBytes - (evicted.byteLength || 0));
        if (s.phase === 'playing') {
          p.droppedFrames += 1;
        }
      }

      const bufferSpanMs =
        s.queue.length >= 2
          ? Math.max(0, (s.queue[s.queue.length - 1].serverTsMs || 0) - (s.queue[0].serverTsMs || 0))
          : 0;

      if (s.phase === 'live') {
        s.phase = 'prebuffering';
        s.prebufferStartPerfMs = recvNow;
      }

      if (s.phase === 'prebuffering') {
        if (incomingFps < 3.5 && recvNow - s.prebufferStartPerfMs >= 1000) {
          const latest = s.queue[s.queue.length - 1];
          s.queue = [];
          s.queueBytes = 0;
          s.phase = 'live';
          audioPlayerRef.current?.setExtraVideoDelayMs(0);
          setBufferUiState({ phase: 'live', bufferMs: 0, progressPct: 0 });
          if (latest) {
            pendingFrameRef.current = latest;
            scheduleFrameRenderRef.current();
          }
          syncVideoTelemetryRef.current();
          return;
        }
        const reachedTarget = bufferSpanMs >= TARGET_SMOOTH_BUFFER_MS;
        const timedOut =
          recvNow - s.prebufferStartPerfMs >= PREBUFFER_STATIC_TIMEOUT_MS + TARGET_SMOOTH_BUFFER_MS &&
          s.queue.length >= 2;
        if (reachedTarget || timedOut) {
          if (prebufferWatchdogRef.current !== null) {
            window.clearTimeout(prebufferWatchdogRef.current);
            prebufferWatchdogRef.current = null;
          }
          s.phase = 'playing';
          s.mediaStartTsMs = s.queue[0].serverTsMs || rawTs;
          s.playoutWallStartMs = recvNow;
          s.lastPlayoutTargetTsMs = s.mediaStartTsMs;
          s.emptySincePerfMs = 0;
          audioPlayerRef.current?.setExtraVideoDelayMs(Math.min(3100, bufferSpanMs));
          setBufferUiState({ phase: 'smooth', bufferMs: Math.round(bufferSpanMs), progressPct: 100 });
          syncVideoTelemetryRef.current();
          startSmoothPlayoutLoopRef.current();
        } else {
          if (prebufferWatchdogRef.current !== null) {
            window.clearTimeout(prebufferWatchdogRef.current);
          }
          prebufferWatchdogRef.current = window.setTimeout(() => {
            prebufferWatchdogRef.current = null;
            const st = smoothStateRef.current;
            if (st.phase !== 'prebuffering') return;
            const latest = st.queue[st.queue.length - 1];
            st.queue = [];
            st.queueBytes = 0;
            st.phase = 'live';
            audioPlayerRef.current?.setExtraVideoDelayMs(0);
            setBufferUiState({ phase: 'live', bufferMs: 0, progressPct: 0 });
            if (latest) {
              pendingFrameRef.current = latest;
              scheduleFrameRenderRef.current();
            }
            syncVideoTelemetryRef.current();
          }, 750);
          if (recvNow - s.lastUiSyncPerfMs >= 160) {
            s.lastUiSyncPerfMs = recvNow;
            const pct = Math.min(99, Math.max(5, Math.round((bufferSpanMs / TARGET_SMOOTH_BUFFER_MS) * 100)));
            setBufferUiState({ phase: 'buffering', bufferMs: Math.round(bufferSpanMs), progressPct: pct });
            syncVideoTelemetryRef.current();
          }
        }
      }
    };

    const connectTimer = window.setTimeout(() => {
      if (cancelled) return;
      client.connect(initialMode, {
      onConnectionChange: (connected) => {
        setWsConnected(connected);
      },
      onWorkerStatus: (online, msg) => {
        setWorkerOnline(online);
        setWorkerNotice(msg || '');
      },
      onState: (state) => {
        if (!wasFocusModeRef.current && state?.viewport?.width && state?.viewport?.height) {
          baseViewportRef.current = { width: state.viewport.width, height: state.viewport.height };
        }
        setSessionState(state);
        setWorkerOnline(true);
        setWorkerNotice('');
        setErrorMsg('');
      },
      onStats: (stats) => {
        setSessionState((prev) => {
          if (!prev) return prev;
          if (
            prev.stats.adsBlocked === stats.adsBlocked &&
            prev.stats.trackersBlocked === stats.trackersBlocked &&
            prev.stats.popupsBlocked === stats.popupsBlocked
          ) {
            return prev;
          }
          return { ...prev, stats };
        });
      },
      onTabUpdate: (upd) => {
        setSessionState((prev) => {
          if (!prev) return prev;
          if (!wasFocusModeRef.current && upd.viewport?.width && upd.viewport?.height) {
            baseViewportRef.current = { width: upd.viewport.width, height: upd.viewport.height };
          }
          const sameTabs =
            prev.activeTabId === upd.activeTabId &&
            prev.tabs.length === upd.tabs.length &&
            prev.tabs.every((t, idx) => {
              const nt = upd.tabs[idx];
              return (
                t.tabId === nt.tabId &&
                t.url === nt.url &&
                t.title === nt.title &&
                t.loading === nt.loading &&
                t.canGoBack === nt.canGoBack &&
                t.canGoForward === nt.canGoForward &&
                t.error === nt.error
              );
            }) &&
            (!upd.viewport ||
              (prev.viewport.width === upd.viewport.width &&
                prev.viewport.height === upd.viewport.height));
          if (sameTabs) return prev;
          return {
            ...prev,
            activeTabId: upd.activeTabId,
            tabs: upd.tabs,
            viewport: upd.viewport || prev.viewport,
          };
        });
      },
      onHistoryEntry: (entry) => {
        setSessionState((prev) => {
          if (!prev) return prev;
          if (prev.history[0]?.id === entry.id) return prev;
          return { ...prev, history: [entry, ...prev.history].slice(0, 200) };
        });
      },
      onHistoryClear: () => {
        setSessionState((prev) => (prev && prev.history.length > 0 ? { ...prev, history: [] } : prev));
      },
      onFrame: handleIncomingFrame,
      onCursor: (cursor) => {
        const next = cursor || 'default';
        remoteCursorRef.current = next;
        if (canvasRef.current) {
          canvasRef.current.style.cursor = canControlRef.current ? next : 'default';
        }
      },
      onPermissions: (perms) => {
        setPermissions(perms);
      },
      onDownload: (ev) => {
        setDownloadEvents((prev) => [ev, ...prev].slice(0, 15));
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
    }, clientIdRef.current);

    videoClient.connect(initialMode, {
      onFrame: handleIncomingFrame,
    }, clientIdRef.current);

      audioClient.connect(initialMode, {
        onConnectionChange: (connected) => {
          setAudioConnected(connected);
        },
        onAudioPacket: (pkt) => {
          audioPlayer.feedPacket(pkt, latestVideoTsRef.current);
        },
        onReset: () => {
          audioPlayer.reset();
        },
      }, clientIdRef.current);
    }, 0);

    const wheelAcc = wheelAccumRef.current;
    const moveAcc = mouseMoveRef.current;

    const unlockOnGesture = () => {
      if (!audioMutedRef.current && audioPlayer.isBlocked()) {
        void audioPlayer.unlock();
      }
    };
    window.addEventListener('pointerdown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });

    const getAdaptiveMaxWidth = () => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const isCoarse = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
      if (vw <= 640 || (isCoarse && vw <= 768)) return 854;
      if (vw <= 1024 || isCoarse) return 960;
      return 1280;
    };

    const sendTelemetryNow = () => {
      const p = videoPerfRef.current;
      const dropDelta = Math.max(0, p.droppedFrames - lastTelemetryDropSnapRef.current);
      lastTelemetryDropSnapRef.current = p.droppedFrames;
      const decAvg = p.decodeCount > 0 ? Number((p.decodeTotalMs / p.decodeCount).toFixed(2)) : 0;
      client.sendTelemetry({
        maxWidth: getAdaptiveMaxWidth(),
        decodeAvgMs: decAvg,
        dropped: dropDelta,
        hidden: typeof document !== 'undefined' ? Boolean(document.hidden) : false,
      });
    };

    const telemetryTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        sendTelemetryNow();
      }
    }, 2000);

    const onVisibilityChange = () => {
      const hidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
      if (hidden) {
        flushSmoothQueue(false);
        renderEpochRef.current += 1;
        pendingFrameRef.current = null;
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        if (readyBitmapRef.current) {
          readyBitmapRef.current.bitmap.close();
          readyBitmapRef.current = null;
        }
        audioPlayer.setTabHidden(true);
      } else {
        renderEpochRef.current += 1;
        pendingFrameRef.current = null;
        audioPlayer.setTabHidden(false);
        void audioPlayer.unlock().catch(() => {});
      }
      sendTelemetryNow();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const releaseOutsidePointer = () => {
      const ps = pointerStateRef.current;
      if (ps.active) {
        if (ps.promoteTimer !== null) {
          window.clearTimeout(ps.promoteTimer);
          ps.promoteTimer = null;
        }
        const wasPromoted = ps.promoted;
        const btn = ps.button;
        const downX = ps.downX;
        const downY = ps.downY;
        const clickCount = ps.clickCount;
        ps.active = false;
        ps.promoted = false;
        if (canControlRef.current) {
          if (wasPromoted) {
            socketRef.current?.sendAction({
              action: 'mouse_up',
              x: mouseMoveRef.current.x,
              y: mouseMoveRef.current.y,
              button: btn,
              clickCount: 1,
            });
          } else {
            socketRef.current?.sendAction({
              action: 'click',
              x: downX,
              y: downY,
              button: btn,
              clickCount,
            });
          }
        }
      }
    };
    window.addEventListener('mouseup', releaseOutsidePointer);

    return () => {
      cancelled = true;
      window.clearTimeout(connectTimer);
      window.removeEventListener('pointerdown', unlockOnGesture, { capture: true });
      window.removeEventListener('keydown', unlockOnGesture, { capture: true });
      window.removeEventListener('touchstart', unlockOnGesture, { capture: true });
      window.clearInterval(telemetryTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('mouseup', releaseOutsidePointer);
      renderEpochRef.current += 1;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (readyBitmapRef.current) {
        readyBitmapRef.current.bitmap.close();
        readyBitmapRef.current = null;
      }
      ctxRef.current = null;
      if (wheelAcc.timer !== null) {
        window.clearTimeout(wheelAcc.timer);
        wheelAcc.timer = null;
      }
      if (moveAcc.timer !== null) {
        window.clearTimeout(moveAcc.timer);
        moveAcc.timer = null;
      }
      if (pointerStateRef.current.promoteTimer !== null) {
        window.clearTimeout(pointerStateRef.current.promoteTimer);
        pointerStateRef.current.promoteTimer = null;
      }
      flushSmoothQueueRef.current(false);
      pendingFrameRef.current = null;
      client.disconnect();
      socketRef.current = null;
      videoClient.disconnect();
      videoSocketRef.current = null;
      audioClient.disconnect();
      audioSocketRef.current = null;
      audioPlayer.destroy();
      audioPlayerRef.current = null;
      setAudioConnected(false);
    };
  }, [roomCode, isYouTubeScope]);

  // Attach non-passive wheel listener so remote page scrolling never scrolls the outer Movbee shell
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!canControlRef.current) return;
      e.preventDefault();
      const acc = wheelAccumRef.current;
      acc.dx += e.deltaX;
      acc.dy += e.deltaY;
      if (acc.timer === null) {
        acc.timer = window.setTimeout(() => {
          const dx = Math.round(acc.dx);
          const dy = Math.round(acc.dy);
          acc.dx = 0;
          acc.dy = 0;
          acc.timer = null;
          if (dx !== 0 || dy !== 0) {
            const ps = pointerStateRef.current;
            if (ps.active && !ps.promoted) {
              if (ps.promoteTimer !== null) {
                window.clearTimeout(ps.promoteTimer);
                ps.promoteTimer = null;
              }
              ps.promoted = true;
              flushSmoothQueueRef.current(true);
              socketRef.current?.sendAction({
                action: 'mouse_down',
                x: ps.downX,
                y: ps.downY,
                button: ps.button,
                clickCount: ps.clickCount,
              });
            }
            flushSmoothQueueRef.current(true);
            socketRef.current?.sendAction({ action: 'wheel', deltaX: dx, deltaY: dy });
          }
        }, 60);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleModeSwitch = (nextMode: BrowserSessionMode) => {
    if (isYouTubeScope && nextMode !== 'youtube') return;
    if (nextMode === mode) return;
    setMode(nextMode);
    flushSmoothQueue(false);
    renderEpochRef.current += 1;
    pendingFrameRef.current = null;
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (readyBitmapRef.current) {
      readyBitmapRef.current.bitmap.close();
      readyBitmapRef.current = null;
    }
    setHasFrame(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = ctxRef.current || canvas.getContext('2d', { alpha: false });
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setErrorMsg('');
    remoteCursorRef.current = 'default';
    if (canvasRef.current) {
      canvasRef.current.style.cursor = 'default';
    }
    isEditingUrlRef.current = false;
    lastSyncedTabRef.current = { id: undefined, url: undefined };
    audioPlayerRef.current?.reset();
    socketRef.current?.setMode(nextMode);
    videoSocketRef.current?.setMode(nextMode);
    audioSocketRef.current?.setMode(nextMode);
  };

  const handleToggleAudioMute = async () => {
    const player = audioPlayerRef.current;
    if (!player) return;
    if (audioBlocked || player.isBlocked()) {
      const ok = await player.unlock();
      if (audioMuted) {
        setAudioMuted(false);
        player.setMuted(false);
      }
      if (ok) return;
    }
    const nextMuted = !audioMuted;
    setAudioMuted(nextMuted);
    player.setMuted(nextMuted);
  };

  const handleAudioVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value);
    setAudioVolume(vol);
    audioPlayerRef.current?.setVolume(vol);
    if (vol > 0 && audioMuted) {
      setAudioMuted(false);
      audioPlayerRef.current?.setMuted(false);
    } else if (vol === 0 && !audioMuted) {
      setAudioMuted(true);
      audioPlayerRef.current?.setMuted(true);
    }
    if (audioBlocked) {
      void audioPlayerRef.current?.unlock();
    }
  };

  const handleToggleSmoothBuffer = () => {
    const next = !smoothBufferEnabled;
    setSmoothBufferEnabled(next);
    smoothBufferEnabledRef.current = next;
    flushSmoothQueue(false);
    smoothStateRef.current.interactiveBypassUntilMs = 0;
  };

  const handleCloseYouTubeSession = async () => {
    if (!isYouTubeScope) return;
    if (isHost) {
      setBusyAction(true);
      setErrorMsg('');
      try {
        await api.closeBrowserSession(roomCode, false, true);
      } catch (err: any) {
        setErrorMsg(err.message || 'Failed to close YouTube session');
        setBusyAction(false);
        return;
      } finally {
        setBusyAction(false);
      }
    }
    flushSmoothQueue(false);
    onCloseSession?.();
  };

  const sendAction = (payload: Record<string, any>) => {
    if (!canControl) {
      setErrorMsg(
        `View-only: ${permissions?.controllerUsername || hostUsername} currently controls the ${isYouTubeScope ? 'YouTube session' : 'shared browser'}.`
      );
      return;
    }
    const act = String(payload?.action || '');
    if (act !== 'mouse_move' && act !== 'resize') {
      flushSmoothQueue(true);
    }
    setErrorMsg('');
    socketRef.current?.sendAction(payload);
  };

  const handleNavigateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    isEditingUrlRef.current = false;
    // Force the address bar to sync with the server's resolved URL once navigation updates state.
    lastSyncedTabRef.current = { id: activeTabId, url: undefined };
    sendAction({ action: 'navigate', url: urlInput.trim(), tabId: activeTab?.tabId });
  };

  const mapCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const vw = remoteWidth;
    const vh = remoteHeight;
    const x = Math.max(0, Math.min(vw, ((e.clientX - rect.left) / Math.max(1, rect.width)) * vw));
    const y = Math.max(0, Math.min(vh, ((e.clientY - rect.top) / Math.max(1, rect.height)) * vh));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const mapButtonName = (btn: number): 'left' | 'middle' | 'right' => {
    if (btn === 1) return 'middle';
    if (btn === 2) return 'right';
    return 'left';
  };

  const cancelPendingMouseMove = () => {
    const mm = mouseMoveRef.current;
    if (mm.timer !== null) {
      window.clearTimeout(mm.timer);
      mm.timer = null;
    }
  };

  const promotePendingPointerDown = () => {
    const ps = pointerStateRef.current;
    if (ps.promoteTimer !== null) {
      window.clearTimeout(ps.promoteTimer);
      ps.promoteTimer = null;
    }
    if (ps.active && !ps.promoted) {
      ps.promoted = true;
      if (canControlRef.current) {
        flushSmoothQueueRef.current(true);
        mouseMoveRef.current.sentX = ps.downX;
        mouseMoveRef.current.sentY = ps.downY;
        socketRef.current?.sendAction({
          action: 'mouse_down',
          x: ps.downX,
          y: ps.downY,
          button: ps.button,
          clickCount: ps.clickCount,
        });
      }
    }
  };

  const handleViewportMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canControl) return;
    const { x, y } = mapCoords(e);
    const mm = mouseMoveRef.current;
    const ps = pointerStateRef.current;
    mm.x = x;
    mm.y = y;

    if (ps.active && (e.buttons & 7) === 0) {
      // Recover cleanly if mouse button was released outside browser focus
      if (ps.promoteTimer !== null) {
        window.clearTimeout(ps.promoteTimer);
        ps.promoteTimer = null;
      }
      ps.active = false;
      ps.promoted = false;
    }

    if (ps.active && !ps.promoted) {
      if (Math.hypot(x - ps.downX, y - ps.downY) < 5) {
        return;
      }
      promotePendingPointerDown();
      cancelPendingMouseMove();
      mm.lastSentAt = performance.now();
      mm.sentX = x;
      mm.sentY = y;
      socketRef.current?.sendAction({ action: 'mouse_move', x, y });
      return;
    }

    if (!ps.active && mm.timer === null && Math.hypot(x - mm.sentX, y - mm.sentY) < 3) {
      return;
    }

    const minInterval = ps.active ? 35 : 55;
    const now = performance.now();
    const elapsed = now - mm.lastSentAt;
    if (elapsed >= minInterval) {
      cancelPendingMouseMove();
      mm.lastSentAt = now;
      mm.sentX = x;
      mm.sentY = y;
      socketRef.current?.sendAction({ action: 'mouse_move', x, y });
    } else if (mm.timer === null) {
      mm.timer = window.setTimeout(() => {
        mm.timer = null;
        mm.lastSentAt = performance.now();
        if (canControlRef.current) {
          mm.sentX = mm.x;
          mm.sentY = mm.y;
          socketRef.current?.sendAction({ action: 'mouse_move', x: mm.x, y: mm.y });
        }
      }, minInterval - elapsed);
    }
  };

  const handleViewportMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    viewportContainerRef.current?.focus({ preventScroll: true });
    if (!audioMuted) {
      void audioPlayerRef.current?.unlock();
    }
    if (!canControl) return;
    e.preventDefault();
    cancelPendingMouseMove();
    promotePendingPointerDown();
    const { x, y } = mapCoords(e);
    const button = mapButtonName(e.button);
    const clickCount = Math.max(1, Math.min(3, e.detail || 1));
    mouseMoveRef.current.x = x;
    mouseMoveRef.current.y = y;
    const promoteTimer = window.setTimeout(() => {
      if (pointerStateRef.current.promoteTimer === promoteTimer) {
        pointerStateRef.current.promoteTimer = null;
        promotePendingPointerDown();
      }
    }, 135);
    pointerStateRef.current = {
      active: true,
      promoted: false,
      button,
      downX: x,
      downY: y,
      clickCount,
      promoteTimer,
    };
  };

  const handleViewportMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const ps = pointerStateRef.current;
    if (!canControl || !ps.active) return;
    cancelPendingMouseMove();
    if (ps.promoteTimer !== null) {
      window.clearTimeout(ps.promoteTimer);
      ps.promoteTimer = null;
    }
    const { x, y } = mapCoords(e);
    const button = mapButtonName(e.button);
    const clickCount = Math.max(1, Math.min(3, e.detail || ps.clickCount || 1));
    const wasPromoted = ps.promoted;
    const movedDist = Math.hypot(x - ps.downX, y - ps.downY);
    ps.active = false;
    ps.promoted = false;
    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 0);
    mouseMoveRef.current.x = x;
    mouseMoveRef.current.y = y;
    mouseMoveRef.current.sentX = x;
    mouseMoveRef.current.sentY = y;

    if (!wasPromoted && movedDist < 5) {
      sendAction({ action: 'click', x, y, button, clickCount });
    } else {
      if (!wasPromoted) {
        sendAction({
          action: 'mouse_down',
          x: ps.downX,
          y: ps.downY,
          button: ps.button,
          clickCount: ps.clickCount,
        });
      }
      sendAction({ action: 'mouse_up', x, y, button, clickCount });
    }
  };

  const handleViewportClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    viewportContainerRef.current?.focus({ preventScroll: true });
    if (!audioMuted) {
      void audioPlayerRef.current?.unlock();
    }
    if (!canControl) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const { x, y } = mapCoords(e);
    sendAction({ action: 'click', x, y, button: 'left', clickCount: 1 });
  };

  const flushTypeBatch = () => {
    const batch = typeBatchRef.current;
    if (batch.timer !== null) {
      window.clearTimeout(batch.timer);
      batch.timer = null;
    }
    if (batch.text) {
      const text = batch.text;
      batch.text = '';
      promotePendingPointerDown();
      sendAction({ action: 'type_text', text });
    }
  };

  const handleViewportKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canControl) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    promotePendingPointerDown();

    if (e.key.length === 1) {
      const batch = typeBatchRef.current;
      batch.text += e.key;
      if (batch.timer === null) {
        batch.timer = window.setTimeout(flushTypeBatch, 25);
      }
    } else {
      flushTypeBatch();
      sendAction({ action: 'key_press', key: e.key });
    }
  };

  const handleGrantControl = async (target: string) => {
    if (!isHost) return;
    setBusyAction(true);
    setErrorMsg('');
    try {
      const updated = await api.grantBrowserControl(roomCode, target);
      setPermissions(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to grant control');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevokeControl = async () => {
    if (!isHost) return;
    setBusyAction(true);
    setErrorMsg('');
    try {
      const updated = await api.revokeBrowserControl(roomCode);
      setPermissions(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to revoke control');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleDownloadPerm = async (target: string, allowed: boolean) => {
    if (!isHost) return;
    setBusyAction(true);
    setErrorMsg('');
    try {
      const updated = await api.setBrowserDownloadPermission(roomCode, target, allowed);
      setPermissions(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update download permission');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdatePolicy = async (patch: Record<string, any>) => {
    setBusyAction(true);
    setErrorMsg('');
    try {
      const state = await api.updateBrowserPolicy(roomCode, {
        isPrivate: mode === 'private',
        isYouTube: isYouTubeScope,
        ...patch,
      });
      setSessionState(state);
      if (state.permissions) setPermissions(state.permissions);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update browser policy');
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearHistory = async () => {
    if (!isHost) return;
    setBusyAction(true);
    setErrorMsg('');
    try {
      const state = await api.clearBrowserHistory(roomCode, isYouTubeScope);
      setSessionState(state);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to clear shared history');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDownloadReadyFile = async (ev: BrowserDownloadEvent) => {
    if (!ev.downloadId) return;
    try {
      await api.downloadAuthorizedBrowserFile(roomCode, ev.downloadId, ev.filename);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to download file');
    }
  };

  const otherParticipants = participants.filter((p) => p !== hostUsername);
  const displaySourceW = hasFrame ? frameSize.width : remoteWidth;
  const displaySourceH = hasFrame ? frameSize.height : remoteHeight;
  const fitScale = Math.min(
    containerSize.width / Math.max(1, displaySourceW),
    containerSize.height / Math.max(1, displaySourceH)
  );
  const displayWidth = Math.max(1, Math.floor(displaySourceW * fitScale));
  const displayHeight = Math.max(1, Math.floor(displaySourceH * fitScale));

  return (
    <div
      ref={sharedRootRef}
      className={focusMode ? 'flex-1 min-h-0 h-full w-full flex flex-col gap-0 overflow-hidden bg-black' : 'space-y-4'}
    >
      {/* Top Mode & Status Bar (collapsed in Focus Mode to maximize browser workspace) */}
      {!focusMode && (
        <div className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isYouTubeScope ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/10 border border-rose-500/30 text-rose-500">
                  <YouTubeIcon className="w-4 h-4 text-rose-500" />
                  YouTube Watch Session (Isolated)
                </span>
                {isHost && onCloseSession && (
                  <button
                    type="button"
                    onClick={handleCloseYouTubeSession}
                    disabled={busyAction}
                    title="Close YouTube session without closing Shared Browser"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--mb-bg-elevated)] hover:bg-rose-500/10 border border-[var(--mb-border-subtle)] hover:border-rose-500/40 text-[var(--mb-text-secondary)] hover:text-rose-500 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <Power className="w-3.5 h-3.5" />
                    Close YouTube
                  </button>
                )}
              </div>
            ) : (
              <div className="inline-flex rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] p-1 gap-1">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('shared')}
                  className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    mode === 'shared'
                      ? 'bg-[var(--mb-accent-control)] text-white'
                      : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  Shared Room Browser
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('private')}
                  className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    mode === 'private'
                      ? 'bg-[var(--mb-accent-primary)] text-white'
                      : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Private Login Mode
                </button>
              </div>
            )}

            {/* Controller Indicator */}
            {mode !== 'private' ? (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  canControl
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                    : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]'
                }`}
              >
                {canControl ? (
                  <>
                    <MousePointerClick className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    You Control Browser
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[var(--mb-accent-control)]" aria-hidden="true" />
                    View Only — Controlled by {permissions?.controllerUsername || hostUsername}
                  </>
                )}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-rose-500/10 border-rose-500/30 text-rose-500">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Isolated Private Session (Only You Can See This)
              </span>
            )}
          </div>

          {/* Protection & Browser Engine Badges */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
            <span className="px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[var(--mb-accent-control)]" aria-hidden="true" />
              Browser: {sessionState?.browserName || 'Google Chrome'}
              {sessionState?.browserVersion ? ` (${sessionState.browserVersion.split('.')[0]})` : ''}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)]">
              Search: {sessionState?.searchEngine || 'Google Search'}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)] flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              Ads: {sessionState?.adBlockingEnabled ?? true ? `On (${sessionState?.stats?.adsBlocked ?? 0})` : 'Off'}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]">
              Trackers: {sessionState?.trackerProtectionEnabled ?? true ? `On (${sessionState?.stats?.trackersBlocked ?? 0})` : 'Off'}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)]">
              Pop-ups: {sessionState?.popupBlockingEnabled ?? true ? `Blocked (${sessionState?.stats?.popupsBlocked ?? 0})` : 'Off'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-md border ${
                canDownload
                  ? 'bg-[var(--mb-accent-soft)] border-[var(--mb-accent-control)]/30 text-[var(--mb-accent-control)]'
                  : 'bg-[var(--mb-bg-elevated)] border-[var(--mb-border-subtle)] text-[var(--mb-text-muted)]'
              }`}
            >
              Downloads: {canDownload ? 'Allowed' : 'Restricted'}
            </span>
          </div>
        </div>
      )}

      {/* Shared Login Warning Banner */}
      {!focusMode && mode === 'shared' && permissions?.sharedLoginEnabled && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-500"
        >
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-[var(--mb-text-primary)]">
            <strong>Shared Login Active:</strong> Everyone in this watch room can see the logged-in
            website displayed in the shared browser viewport. Raw passwords and cookies remain inside
            the isolated browser worker, but do not enter sensitive personal data you do not wish to share visually.
          </p>
        </div>
      )}

      {/* Offline / Error Banners */}
      {(!wsConnected || !workerOnline) && (
        <div className="p-2.5 sm:p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-500 shrink-0">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            {workerNotice ||
              (!wsConnected
                ? isYouTubeScope
                  ? 'Connecting to YouTube Browser channel...'
                  : 'Connecting to Shared Browser channel...'
                : 'Local Browser Worker is offline.')}
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 sm:p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-500 shrink-0">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            aria-label="Dismiss browser error"
            className="p-1 hover:opacity-80"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Browser Chrome: Tabs + Navigation Bar + Viewport (Tabs/Address/Nav hidden in True Fullscreen) */}
      <div
        className={`overflow-hidden ${
          focusMode
            ? 'flex-1 min-h-0 h-full w-full flex flex-col rounded-none border-0 bg-black'
            : 'mb-media-stage bg-[#0b0d12] rounded-xl border border-[var(--mb-border-subtle)]'
        }`}
      >
        {/* Tabs Strip (hidden in Fullscreen) */}
        {!focusMode && (
        <div className="flex items-center gap-1 px-2 pt-1.5 bg-[#090b10] border-b border-[#263044] overflow-x-auto shrink-0">
          {(sessionState?.tabs || []).map((tab) => {
            const isActive = tab.tabId === (sessionState?.activeTabId || activeTab?.tabId);
            return (
              <div
                key={tab.tabId}
                className={`group flex items-center gap-2 px-3 py-1.5 sm:py-2 rounded-t-xl text-xs max-w-[190px] min-w-[100px] border-t border-x transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[#161b29] border-[#263044] text-[#f8fafc] font-semibold'
                    : 'bg-[#111520]/60 border-transparent text-[#94a3b8] hover:text-[#f8fafc] hover:bg-[#161b29]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => sendAction({ action: 'switch_tab', tabId: tab.tabId })}
                  disabled={!canControl}
                  className="flex-1 flex items-center gap-1.5 truncate text-left disabled:cursor-default"
                  title={tab.title || tab.url}
                >
                  {tab.loading ? (
                    <RotateCw className="w-3 h-3 text-[#60a5fa] animate-spin shrink-0" />
                  ) : (
                    <Globe className="w-3 h-3 text-[#94a3b8] shrink-0" />
                  )}
                  <span className="truncate">{tab.title || 'New Tab'}</span>
                </button>
                {canControl && (
                  <button
                    type="button"
                    onClick={() => sendAction({ action: 'close_tab', tabId: tab.tabId })}
                    aria-label={`Close tab ${tab.title || 'New Tab'}`}
                    className="p-0.5 rounded hover:bg-[#263044] text-[#94a3b8] hover:text-white shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {canControl && (
            <button
              type="button"
              onClick={() => sendAction({ action: 'new_tab' })}
              disabled={
                Boolean(
                  sessionState && sessionState.tabs.length >= (sessionState.maxTabs || 6)
                )
              }
              aria-label="Open new browser tab"
              title={`New Tab (${sessionState?.tabs.length ?? 0}/${sessionState?.maxTabs ?? 6})`}
              className="p-2 mb-1 rounded-lg text-[#94a3b8] hover:text-white hover:bg-[#161b29] disabled:opacity-40 transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
        )}

          {!focusMode && (
          <div className="p-2 bg-[#161b29] border-b border-[#263044] flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => sendAction({ action: 'back', tabId: activeTab?.tabId })}
              disabled={!canControl || !activeTab?.canGoBack}
              aria-label="Back"
              className="p-1.5 sm:p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => sendAction({ action: 'forward', tabId: activeTab?.tabId })}
              disabled={!canControl || !activeTab?.canGoForward}
              aria-label="Forward"
              className="p-1.5 sm:p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => sendAction({ action: 'reload', tabId: activeTab?.tabId })}
              disabled={!canControl}
              aria-label="Reload page"
              className="p-1.5 sm:p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <RotateCw className={`w-4 h-4 ${activeTab?.loading ? 'animate-spin text-blue-400' : ''}`} />
            </button>
          </div>

          <form onSubmit={handleNavigateSubmit} className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2">
            <label htmlFor="shared-browser-url" className="sr-only">
              Website URL or search query
            </label>
            <input
              id="shared-browser-url"
              type="text"
              value={urlInput}
              onFocus={() => {
                isEditingUrlRef.current = true;
              }}
              onBlur={() => {
                isEditingUrlRef.current = false;
              }}
              onChange={(e) => setUrlInput(e.target.value)}
              readOnly={!canControl}
              placeholder={
                canControl
                  ? isYouTubeScope
                    ? 'Enter YouTube URL or search query (e.g. youtube.com/watch?v=...)'
                    : 'Search Google or enter a URL (e.g., youtube.com)'
                  : `Controlled by ${permissions?.controllerUsername || hostUsername}`
              }
              className="w-full min-w-0 px-3 py-1.5 sm:py-2 rounded-xl bg-slate-950/90 border border-slate-800 focus:border-blue-500 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
            {canControl && (
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                className="px-3 py-1.5 sm:py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors shrink-0"
              >
                Go
              </button>
            )}
          </form>

          {/* Remote Audio Control & Status */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleAudioMute}
              disabled={audioUnsupported}
              aria-label={
                audioUnsupported
                  ? 'Audio unsupported'
                  : audioBlocked
                  ? 'Enable Audio'
                  : audioMuted
                  ? 'Unmute Browser Audio'
                  : 'Mute Browser Audio'
              }
              title={
                audioUnsupported
                  ? 'WebCodecs AudioDecoder unavailable in this browser'
                  : audioBlocked
                  ? 'Click to enable remote browser audio'
                  : audioConnected
                  ? audioMuted
                    ? 'Audio Muted (Click to unmute)'
                    : 'Audio Connected (Click to mute)'
                  : 'Audio connecting...'
              }
              className={`px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                audioBlocked
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
                  : audioMuted || !audioConnected
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-400'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
              }`}
            >
              {audioMuted || audioBlocked ? (
                <VolumeX className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  !audioConnected
                    ? 'bg-slate-500'
                    : audioBlocked
                    ? 'bg-amber-400'
                    : audioMuted
                    ? 'bg-red-400'
                    : 'bg-emerald-400'
                }`}
              />
              <span className="hidden md:inline">
                {audioBlocked ? 'Enable Audio' : audioMuted ? 'Muted' : audioConnected ? 'Audio' : 'Audio…'}
              </span>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioMuted ? 0 : audioVolume}
              onChange={handleAudioVolumeChange}
              aria-label="Browser audio volume"
              className="hidden lg:block w-14 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-400"
            />
          </div>

          {mode !== 'private' && (
            <button
              type="button"
              onClick={handleToggleSmoothBuffer}
              title={
                smoothBufferEnabled
                  ? '3s Adaptive Smooth Video Buffer active (automatically bypasses on click/type for instant control). Click for raw low-latency.'
                  : 'Low-Latency raw mode. Click to enable 3s Adaptive Smooth Video Buffer for freeze-free playback.'
              }
              aria-label="Toggle Smooth Video Buffer"
              className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 border ${
                smoothBufferEnabled
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {!smoothBufferEnabled
                  ? 'Low Latency'
                  : bufferUiState.phase === 'buffering'
                  ? `Buffering ${bufferUiState.progressPct}%`
                  : bufferUiState.phase === 'smooth'
                  ? `Smooth ${(bufferUiState.bufferMs / 1000).toFixed(1)}s`
                  : 'Smooth 3s'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleFocus}
            aria-label={focusMode ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            title={focusMode ? 'Exit Fullscreen (ESC)' : 'Enter Fullscreen'}
            className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 border ${
              focusMode
                ? 'bg-indigo-600 hover:bg-indigo-500 border-indigo-500 text-white shadow-sm'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            {focusMode ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exit Fullscreen</span>
                <span className="sm:hidden">Exit</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
        )}

        {/* Tab Error Notice */}
        {!focusMode && activeTab?.error && (
          <div className="px-4 py-2 bg-red-950/50 border-b border-red-900/40 text-xs text-red-300 flex items-center gap-2 shrink-0">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <span>{activeTab.error}</span>
          </div>
        )}

        {/* Interactive Remote Browser Viewport */}
        <div
          ref={viewportContainerRef}
          tabIndex={canControl ? 0 : -1}
          onKeyDown={handleViewportKeyDown}
          aria-label="Remote Shared Browser Viewport"
          className={`relative w-full ${
            focusMode ? 'flex-1 min-h-0 h-full bg-black focus:outline-none' : 'aspect-video bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500/60'
          } flex items-center justify-center overflow-hidden select-none cursor-default`}
        >
          {focusMode && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-slate-950/80 backdrop-blur-md border border-slate-800/80 shadow-lg opacity-30 hover:opacity-100 focus-within:opacity-100 transition-opacity"
            >
              <button
                type="button"
                onClick={handleToggleAudioMute}
                disabled={audioUnsupported}
                aria-label={
                  audioUnsupported
                    ? 'Audio unsupported'
                    : audioBlocked
                    ? 'Enable Audio'
                    : audioMuted
                    ? 'Unmute Browser Audio'
                    : 'Mute Browser Audio'
                }
                className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition-colors ${
                  audioBlocked
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : audioMuted || !audioConnected
                    ? 'bg-slate-900/80 border-slate-700 text-slate-300'
                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {audioMuted || audioBlocked ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              {!isYouTubeScope && (
                <div className="inline-flex rounded-lg bg-slate-900/90 border border-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('shared')}
                    aria-label="Shared Room Browser"
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                      mode === 'shared' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Shared
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('private')}
                    aria-label="Private Login Mode"
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                      mode === 'private' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Private
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={handleToggleFocus}
                aria-label="Exit Fullscreen"
                title="Exit Fullscreen (ESC)"
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          )}
          <canvas
            ref={canvasRef}
            onMouseMove={handleViewportMouseMove}
            onMouseDown={handleViewportMouseDown}
            onMouseUp={handleViewportMouseUp}
            onClick={handleViewportClick}
            onContextMenu={(e) => {
              if (canControl) e.preventDefault();
            }}
            onMouseLeave={() => {
              cancelPendingMouseMove();
              promotePendingPointerDown();
              remoteCursorRef.current = 'default';
              if (canvasRef.current) {
                canvasRef.current.style.cursor = 'default';
              }
            }}
            role="img"
            aria-label="Shared Browser Screen"
            style={{
              width: `${displayWidth}px`,
              height: `${displayHeight}px`,
            }}
            className={`block ${hasFrame ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          />

          {!hasFrame && (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="text-center space-y-2">
                {isYouTubeScope ? (
                  <YouTubeIcon className="w-10 h-10 text-red-500/80 mx-auto" />
                ) : (
                  <Globe className="w-10 h-10 text-slate-600 mx-auto" />
                )}
                <p className="text-sm font-semibold text-slate-300">
                  {activeTab?.url === 'about:blank'
                    ? 'Ready — Search Google or enter a URL above'
                    : isYouTubeScope
                    ? 'Loading dedicated YouTube viewport...'
                    : 'Loading Google Chrome viewport...'}
                </p>
                <p className="text-xs text-slate-500">
                  Click inside the viewport after loading a page to interact with keyboard &amp; mouse.
                </p>
              </div>
            </div>
          )}

          {bufferUiState.phase === 'buffering' && smoothBufferEnabled && (
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-1.5 pointer-events-none">
              <Layers className="w-3 h-3 animate-pulse" />
              Buffering smooth video… {bufferUiState.progressPct}%
            </div>
          )}

          {activeTab?.loading && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-800 text-[11px] text-blue-300 flex items-center gap-1.5 pointer-events-none">
              <RotateCw className="w-3 h-3 animate-spin" />
              Loading…
            </div>
          )}
        </div>
      </div>

      {/* Control / Policy / History / Downloads Management Panel (hidden in Focus Mode) */}
      {!focusMode && (
      <div className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-xl overflow-hidden">
        <div role="tablist" aria-label="Shared browser management panels" className="flex flex-wrap border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-nav)] px-2 pt-2 gap-1">
          {[
            { id: 'permissions' as const, label: 'Controls & Protection', icon: Shield },
            { id: 'history' as const, label: 'Shared History', icon: History },
            { id: 'downloads' as const, label: `Downloads (${downloadEvents.length})`, icon: Download },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeSubPanel === id}
              onClick={() => setActiveSubPanel(id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-t-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeSubPanel === id
                  ? 'bg-[var(--mb-bg-surface)] text-[var(--mb-text-primary)] border-t border-x border-[var(--mb-border-subtle)]'
                  : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 text-xs">
          {activeSubPanel === 'permissions' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Control & Download Permissions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-[var(--mb-text-primary)] flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[var(--mb-accent-control)]" />
                    Browser &amp; Download Permissions
                  </h4>
                  {isHost && permissions && permissions.controllerUsername !== hostUsername && (
                    <button
                      type="button"
                      onClick={handleRevokeControl}
                      disabled={busyAction}
                      className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-500 hover:bg-amber-500/20 font-semibold"
                    >
                      Take Control Back
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[var(--mb-text-primary)]">{hostUsername} (Host)</p>
                    <p className="text-[11px] text-[var(--mb-text-muted)]">Default control &amp; download privileges</p>
                  </div>
                  {permissions?.controllerUsername === hostUsername && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-semibold">
                      Controlling
                    </span>
                  )}
                </div>

                {otherParticipants.length === 0 ? (
                  <p className="text-[var(--mb-text-muted)] text-[11px]">
                    No other participants in the room yet. Once someone joins, you can grant control or downloads here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {otherParticipants.map((member) => {
                      const isController = permissions?.controllerUsername === member;
                      const hasDownload = permissions?.downloadAllowedUsers?.includes(member);
                      return (
                        <div
                          key={member}
                          className="p-3 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-[var(--mb-text-primary)]">{member}</span>
                          <div className="flex items-center gap-2">
                            {isHost ? (
                              <>
                                {isController ? (
                                  <button
                                    type="button"
                                    onClick={handleRevokeControl}
                                    disabled={busyAction}
                                    className="px-2.5 py-1 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-500 hover:bg-rose-500/20 font-medium"
                                  >
                                    Revoke Control
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleGrantControl(member)}
                                    disabled={busyAction}
                                    className="px-2.5 py-1 rounded-md bg-[var(--mb-accent-soft)] border border-[var(--mb-accent-control)]/30 text-[var(--mb-accent-control)] hover:opacity-90 font-medium"
                                  >
                                    Grant Control
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleToggleDownloadPerm(member, !hasDownload)}
                                  disabled={busyAction}
                                  className={`px-2.5 py-1 rounded-md border font-medium ${
                                    hasDownload
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500'
                                      : 'bg-[var(--mb-bg-surface)] border-[var(--mb-border-default)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
                                  }`}
                                >
                                  {hasDownload ? 'Download: Allowed' : 'Allow Download'}
                                </button>
                              </>
                            ) : (
                              <>
                                {isController && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px]">
                                    Controlling
                                  </span>
                                )}
                                <span className="text-[10px] text-[var(--mb-text-muted)]">
                                  {hasDownload ? 'Can Download' : 'No Download'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Filtering & Shared Login Settings */}
              <div className="space-y-3">
                <h4 className="font-semibold text-[var(--mb-text-primary)] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-emerald-500" />
                  Protection &amp; Session Settings
                </h4>
                <p className="text-[11px] text-[var(--mb-text-muted)] leading-relaxed">
                  Filtering uses local EasyList/EasyPrivacy-style blocklists. It is best-effort:
                  some ads or trackers may still appear, and some sites may require Relaxed Compatibility mode.
                </p>

                <div className="space-y-2">
                  {[
                    {
                      key: 'adBlockingEnabled',
                      label: 'Ad Blocker (Best-Effort)',
                      checked: sessionState?.adBlockingEnabled ?? true,
                    },
                    {
                      key: 'trackerProtectionEnabled',
                      label: 'Basic Tracker Protection',
                      checked: sessionState?.trackerProtectionEnabled ?? true,
                    },
                    {
                      key: 'popupBlockingEnabled',
                      label: 'Pop-up & Intrusive Redirect Blocker',
                      checked: sessionState?.popupBlockingEnabled ?? true,
                    },
                  ].map((item) => {
                    const editable = isHost || mode === 'private';
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] cursor-pointer"
                      >
                        <span className="text-[var(--mb-text-primary)]">{item.label}</span>
                        <input
                          type="checkbox"
                          checked={item.checked}
                          disabled={!editable || busyAction}
                          onChange={(e) => handleUpdatePolicy({ [item.key]: e.target.checked })}
                          className="accent-[var(--mb-accent-control)] h-4 w-4"
                        />
                      </label>
                    );
                  })}

                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)]">
                    <span className="text-[var(--mb-text-primary)]">Site Compatibility</span>
                    <select
                      value={sessionState?.compatibilityMode || 'standard'}
                      disabled={!(isHost || mode === 'private') || busyAction}
                      onChange={(e) => handleUpdatePolicy({ compatibilityMode: e.target.value })}
                      aria-label="Site Compatibility Mode"
                      className="bg-[var(--mb-bg-input)] border border-[var(--mb-border-default)] rounded-md px-2.5 py-1 text-xs text-[var(--mb-text-primary)]"
                    >
                      <option value="standard">Standard Protection</option>
                      <option value="relaxed">Relaxed Compatibility</option>
                    </select>
                  </div>

                  {mode === 'shared' && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] cursor-pointer">
                      <span className="text-[var(--mb-text-primary)] flex items-center gap-1.5">
                        {permissions?.sharedLoginEnabled ? (
                          <Unlock className="w-3.5 h-3.5 text-amber-500" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" />
                        )}
                        Enable Shared Login Session (Host Only)
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(permissions?.sharedLoginEnabled)}
                        disabled={!isHost || busyAction}
                        onChange={(e) =>
                          handleUpdatePolicy({ sharedLoginEnabled: e.target.checked })
                        }
                        className="accent-amber-500 h-4 w-4"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeSubPanel === 'history' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-[var(--mb-text-primary)]">Shared Room Browsing History</h4>
                  <p className="text-[11px] text-[var(--mb-text-muted)]">
                    Private Login history is never included here. Query tokens and fragments are redacted.
                  </p>
                </div>
                {isHost && mode !== 'private' && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    disabled={busyAction}
                    className="px-3 py-1.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-500 hover:bg-rose-500/20 font-semibold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear History
                  </button>
                )}
              </div>

              {mode === 'private' ? (
                <p className="text-[var(--mb-text-muted)] py-4 text-center">
                  You are currently in Private Login mode. Switch to Shared Room Browser to view shared room history.
                </p>
              ) : !sessionState?.history?.length ? (
                <p className="text-[var(--mb-text-muted)] py-4 text-center">No shared browsing history yet.</p>
              ) : (
                <ul className="space-y-2 max-h-56 overflow-y-auto">
                  {sessionState.history.map((entry) => (
                    <li
                      key={entry.id}
                      className="p-2.5 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--mb-text-primary)] truncate">{entry.title}</p>
                        <p className="text-[11px] text-[var(--mb-accent-control)] truncate font-mono">{entry.url}</p>
                      </div>
                      <div className="text-right shrink-0 text-[10px] text-[var(--mb-text-muted)]">
                        <p>by {entry.navigatedBy}</p>
                        <p>{new Date(entry.timestamp).toLocaleTimeString()}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeSubPanel === 'downloads' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-[var(--mb-text-primary)]">Validated Browser Downloads</h4>
                <span className="text-[11px] text-[var(--mb-text-muted)]">
                  Dangerous executables are blocked; max file size enforced by worker.
                </span>
              </div>

              {downloadEvents.length === 0 ? (
                <p className="text-[var(--mb-text-muted)] py-4 text-center">No download events in this session.</p>
              ) : (
                <ul className="space-y-2 max-h-56 overflow-y-auto">
                  {downloadEvents.map((ev, idx) => (
                    <li
                      key={`${ev.filename}-${idx}`}
                      className="p-3 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--mb-text-primary)] truncate flex items-center gap-1.5">
                          {ev.status === 'ready' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          {ev.filename}
                        </p>
                        <p className="text-[11px] text-[var(--mb-text-muted)] mt-0.5">
                          {ev.status === 'ready'
                            ? `Ready (${Math.round((ev.size || 0) / 1024)} KB) • Requested by ${ev.actor}`
                            : ev.reason || 'Download blocked'}
                        </p>
                      </div>
                      {ev.status === 'ready' && ev.downloadId && (
                        <button
                          type="button"
                          onClick={() => handleDownloadReadyFile(ev)}
                          className="px-3 py-1.5 rounded-md bg-[var(--mb-accent-control)] hover:opacity-90 text-white font-semibold shrink-0"
                        >
                          Save File
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};

export const SharedBrowser = React.memo(SharedBrowserInner);
