import { getToken } from './api.ts';

export interface BrowserTabInfo {
  tabId: string;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  error: string | null;
}

export interface BrowserPermissions {
  roomCode: string;
  hostUsername: string;
  controllerUsername: string;
  downloadAllowedUsers: string[];
  fullAccessUsers?: string[];
  sharedLoginEnabled: boolean;
  adBlockingEnabled: boolean;
  trackerProtectionEnabled: boolean;
  popupBlockingEnabled: boolean;
  compatibilityMode: 'standard' | 'relaxed';
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  tabId: string;
  navigatedBy: string;
  timestamp: string;
}

export type BrowserSessionMode = 'shared' | 'private' | 'youtube';

export interface BrowserSessionState {
  sessionKey: string;
  roomCode: string;
  isPrivate: boolean;
  isYouTube?: boolean;
  ownerUsername: string;
  browserName?: string;
  browserVersion?: string;
  searchEngine?: string;
  newTabUrl?: string;
  activeTabId: string | null;
  tabs: BrowserTabInfo[];
  maxTabs: number;
  adBlockingEnabled: boolean;
  trackerProtectionEnabled: boolean;
  popupBlockingEnabled: boolean;
  compatibilityMode: 'standard' | 'relaxed';
  sharedLoginEnabled: boolean;
  stats: {
    adsBlocked: number;
    trackersBlocked: number;
    popupsBlocked: number;
  };
  history: BrowserHistoryEntry[];
  viewport: {
    width: number;
    height: number;
  };
  permissions?: BrowserPermissions;
}

export interface BrowserDownloadEvent {
  status: 'ready' | 'blocked' | 'rejected';
  downloadId?: string;
  filename: string;
  size?: number;
  contentType?: string;
  actor: string;
  reason?: string;
  isPrivate: boolean;
  isYouTube?: boolean;
}

export interface BrowserFramePayload {
  data?: string;
  binaryData?: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  tabId: string;
  format?: string;
  timestampMs?: number;
  isYouTube?: boolean;
}

const VIDEO_FRAME_HDR_SIZE = 23;
const VIDEO_FRAME_VERSION = 1;
const VIDEO_FRAME_MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
const VIDEO_FRAME_MAX_PACKET_BYTES = VIDEO_FRAME_MAX_PAYLOAD_BYTES + 1024;
const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: true }) : null;

export function parseBinaryVideoFrame(buffer: ArrayBuffer): BrowserFramePayload | null {
  if (!(buffer instanceof ArrayBuffer)) return null;
  const byteLen = buffer.byteLength;
  if (byteLen < VIDEO_FRAME_HDR_SIZE || byteLen > VIDEO_FRAME_MAX_PACKET_BYTES) {
    return null;
  }
  const view = new DataView(buffer);
  // Magic: "SV" (0x53, 0x56), Version: 1
  if (view.getUint8(0) !== 0x53 || view.getUint8(1) !== 0x56) {
    return null;
  }
  if (view.getUint8(2) !== VIDEO_FRAME_VERSION) {
    return null;
  }
  const flags = view.getUint8(3);
  if ((flags & 0xf0) !== 0) {
    return null;
  }
  const isYouTube = (flags & 0x08) !== 0;
  const fmtCode = (flags >> 1) & 0x03;
  if (fmtCode !== 0 && fmtCode !== 1) {
    return null;
  }
  const width = view.getUint16(4, false);
  const height = view.getUint16(6, false);
  if (width < 1 || width > 4096 || height < 1 || height > 4096) {
    return null;
  }
  const timestampMs = view.getFloat64(8, false);
  if (!Number.isFinite(timestampMs) || timestampMs < 0) {
    return null;
  }
  const payloadLen = view.getUint32(16, false);
  if (payloadLen < 1 || payloadLen > VIDEO_FRAME_MAX_PAYLOAD_BYTES) {
    return null;
  }
  const roomLen = view.getUint8(20);
  const ownerLen = view.getUint8(21);
  const tabLen = view.getUint8(22);
  if (roomLen < 1 || tabLen < 1) {
    return null;
  }
  const hdrEnd = VIDEO_FRAME_HDR_SIZE + roomLen + ownerLen + tabLen;
  if (hdrEnd + payloadLen !== byteLen) {
    return null;
  }
  let tabId = '';
  try {
    const tabBytes = new Uint8Array(buffer, VIDEO_FRAME_HDR_SIZE + roomLen + ownerLen, tabLen);
    tabId = utf8Decoder ? utf8Decoder.decode(tabBytes) : String.fromCharCode(...tabBytes);
  } catch {
    return null;
  }
  const binaryData = new Uint8Array(buffer, hdrEnd, payloadLen);
  return {
    binaryData,
    width,
    height,
    tabId,
    format: fmtCode === 1 ? 'webp' : 'jpeg',
    timestampMs,
    isYouTube,
  };
}

export class BrowserSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string;
  private mode: BrowserSessionMode = 'shared';
  private clientId?: string;
  private closedByUser = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: {
    onConnectionChange?: (connected: boolean) => void;
    onWorkerStatus?: (connected: boolean, message?: string) => void;
    onState?: (state: BrowserSessionState) => void;
    onStats?: (stats: BrowserSessionState['stats']) => void;
    onTabUpdate?: (update: {
      activeTabId: string | null;
      tabs: BrowserTabInfo[];
      viewport?: { width: number; height: number };
    }) => void;
    onHistoryEntry?: (entry: BrowserHistoryEntry) => void;
    onHistoryClear?: () => void;
    onFrame?: (frame: BrowserFramePayload) => void;
    onCursor?: (cursor: string) => void;
    onPermissions?: (perms: BrowserPermissions) => void;
    onDownload?: (ev: BrowserDownloadEvent) => void;
    onError?: (message: string) => void;
  } = {};

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  connect(
    mode: BrowserSessionMode,
    callbacks: typeof this.callbacks,
    clientId?: string
  ) {
    this.mode = mode;
    this.callbacks = callbacks;
    if (clientId) {
      this.clientId = clientId;
    }
    this.closedByUser = false;
    this._open();
  }

  private _open() {
    if (this.closedByUser) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error on superseded socket
      }
      this.ws = null;
    }
    const token = getToken();
    if (!token) {
      this.callbacks.onError?.('Authentication required for Shared Browser.');
      return;
    }

    const apiUrl = import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8080';
    const wsBase = apiUrl.startsWith('https')
      ? apiUrl.replace(/^https/, 'wss')
      : apiUrl.replace(/^http/, 'ws');

    const ws = new WebSocket(`${wsBase}/ws-browser/${this.roomCode}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      ws.send(
        JSON.stringify({
          type: 'AUTH',
          token,
          mode: this.mode,
          ...(this.clientId ? { clientId: this.clientId } : {}),
        })
      );
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (ev.data instanceof ArrayBuffer) {
        const frame = parseBinaryVideoFrame(ev.data);
        if (frame) {
          this.callbacks.onFrame?.(frame);
        }
        return;
      }
      if (typeof ev.data !== 'string') return;
      try {
        const msg = JSON.parse(ev.data);
        switch (msg.type) {
          case 'AUTH_OK':
            this.callbacks.onConnectionChange?.(true);
            if (msg.permissions) {
              this.callbacks.onPermissions?.(msg.permissions);
            }
            break;
          case 'WORKER_STATUS':
            this.callbacks.onWorkerStatus?.(Boolean(msg.connected), msg.message);
            break;
          case 'STATE':
            this.callbacks.onState?.(msg as BrowserSessionState);
            if (msg.permissions) {
              this.callbacks.onPermissions?.(msg.permissions);
            }
            break;
          case 'STATS_UPDATE':
            if (msg.stats) {
              this.callbacks.onStats?.(msg.stats as BrowserSessionState['stats']);
            }
            break;
          case 'TAB_UPDATE':
            if (Array.isArray(msg.tabs)) {
              this.callbacks.onTabUpdate?.({
                activeTabId: msg.activeTabId ?? null,
                tabs: msg.tabs as BrowserTabInfo[],
                viewport: msg.viewport,
              });
            }
            break;
          case 'HISTORY_ENTRY':
            if (msg.entry) {
              this.callbacks.onHistoryEntry?.(msg.entry as BrowserHistoryEntry);
            }
            break;
          case 'HISTORY_CLEAR':
            this.callbacks.onHistoryClear?.();
            break;
          case 'FRAME':
            this.callbacks.onFrame?.({
              data: msg.data,
              width: msg.width,
              height: msg.height,
              tabId: msg.tabId,
              format: msg.format,
              timestampMs: typeof msg.timestampMs === 'number' ? msg.timestampMs : undefined,
              isYouTube: Boolean(msg.isYouTube),
            });
            break;
          case 'CURSOR':
            if (typeof msg.cursor === 'string') {
              this.callbacks.onCursor?.(msg.cursor);
            }
            break;
          case 'PERMISSIONS_UPDATE':
            if (msg.permissions) {
              this.callbacks.onPermissions?.(msg.permissions);
            }
            break;
          case 'DOWNLOAD_EVENT':
            this.callbacks.onDownload?.(msg as BrowserDownloadEvent);
            break;
          case 'ERROR':
            this.callbacks.onError?.(msg.message || 'Browser error');
            break;
          case 'SESSION_CLOSED':
            this.callbacks.onError?.(msg.reason || 'Browser session closed');
            break;
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.callbacks.onConnectionChange?.(false);
      if (ev.code === 1008) {
        this.closedByUser = true;
        return;
      }
      if (!this.closedByUser && !this.reconnectTimer) {
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this._open();
        }, 2500);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.callbacks.onConnectionChange?.(false);
    };
  }

  setMode(mode: BrowserSessionMode) {
    this.mode = mode;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'SET_MODE', mode }));
    }
  }

  sendAction(payload: Record<string, any>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const clientSentAtMs = Date.now();
      const perfTarget = window as unknown as {
        __ssLastInputSent?: { action: string; clientSentAtMs: number; perfMs: number };
      };
      perfTarget.__ssLastInputSent = {
        action: String(payload?.action || 'unknown'),
        clientSentAtMs,
        perfMs: typeof performance !== 'undefined' ? performance.now() : clientSentAtMs,
      };
      this.ws.send(JSON.stringify({ type: 'ACTION', payload, clientSentAtMs }));
    }
  }

  sendTelemetry(telemetry: {
    maxWidth?: number;
    decodeAvgMs?: number;
    dropped?: number;
    hidden?: boolean;
  }) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'CLIENT_TELEMETRY', ...telemetry }));
    }
  }

  disconnect() {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export class BrowserVideoSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string;
  private mode: BrowserSessionMode = 'shared';
  private clientId?: string;
  private closedByUser = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private callbacks: {
    onConnectionChange?: (connected: boolean) => void;
    onFrame?: (frame: BrowserFramePayload) => void;
    onError?: (message: string) => void;
  } = {};

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  connect(mode: BrowserSessionMode, callbacks: typeof this.callbacks, clientId?: string) {
    this.mode = mode;
    this.callbacks = callbacks;
    if (clientId) {
      this.clientId = clientId;
    }
    this.closedByUser = false;
    this.reconnectAttempt = 0;
    this._open();
  }

  private _open() {
    if (this.closedByUser) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error on superseded socket
      }
      this.ws = null;
    }
    const token = getToken();
    if (!token) return;

    const apiUrl = import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8080';
    const wsBase = apiUrl.startsWith('https')
      ? apiUrl.replace(/^https/, 'wss')
      : apiUrl.replace(/^http/, 'ws');

    const ws = new WebSocket(`${wsBase}/ws-browser/${this.roomCode}/video`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      ws.send(
        JSON.stringify({
          type: 'AUTH',
          token,
          mode: this.mode,
          ...(this.clientId ? { clientId: this.clientId } : {}),
        })
      );
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (ev.data instanceof ArrayBuffer) {
        const frame = parseBinaryVideoFrame(ev.data);
        if (frame) {
          this.callbacks.onFrame?.(frame);
        }
        return;
      }
      if (typeof ev.data !== 'string') return;
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'VIDEO_AUTH_OK') {
          this.reconnectAttempt = 0;
          this.callbacks.onConnectionChange?.(true);
        } else if (msg.type === 'FRAME') {
          this.callbacks.onFrame?.({
            data: msg.data,
            width: msg.width,
            height: msg.height,
            tabId: msg.tabId,
            format: msg.format,
            timestampMs: typeof msg.timestampMs === 'number' ? msg.timestampMs : undefined,
            isYouTube: Boolean(msg.isYouTube),
          });
        } else if (msg.type === 'ERROR') {
          this.callbacks.onError?.(msg.message || 'Video stream error');
        }
      } catch {
        // Ignore malformed control messages
      }
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.callbacks.onConnectionChange?.(false);
      if (ev.code === 1008) {
        this.closedByUser = true;
        return;
      }
      if (!this.closedByUser && !this.reconnectTimer) {
        const delayMs = Math.min(2500, 400 * Math.pow(2, Math.min(3, this.reconnectAttempt)));
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this._open();
        }, delayMs);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.callbacks.onConnectionChange?.(false);
    };
  }

  setMode(mode: BrowserSessionMode) {
    this.mode = mode;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'SET_MODE', mode }));
    }
  }

  disconnect() {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
