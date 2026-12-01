import { getToken } from './api';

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

export interface BrowserSessionState {
  sessionKey: string;
  roomCode: string;
  isPrivate: boolean;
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
}

export class BrowserSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string;
  private mode: 'shared' | 'private' = 'shared';
  private closedByUser = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: {
    onConnectionChange?: (connected: boolean) => void;
    onWorkerStatus?: (connected: boolean, message?: string) => void;
    onState?: (state: BrowserSessionState) => void;
    onFrame?: (frame: { data: string; width: number; height: number; tabId: string; format?: string; timestampMs?: number }) => void;
    onCursor?: (cursor: string) => void;
    onPermissions?: (perms: BrowserPermissions) => void;
    onDownload?: (ev: BrowserDownloadEvent) => void;
    onError?: (message: string) => void;
  } = {};

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  connect(
    mode: 'shared' | 'private',
    callbacks: typeof this.callbacks
  ) {
    this.mode = mode;
    this.callbacks = callbacks;
    this.closedByUser = false;
    this._open();
  }

  private _open() {
    if (this.closedByUser) return;
    const token = getToken();
    if (!token) {
      this.callbacks.onError?.('Authentication required for Shared Browser.');
      return;
    }

    const apiUrl = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';
    const wsBase = apiUrl.startsWith('https')
      ? apiUrl.replace(/^https/, 'wss')
      : apiUrl.replace(/^http/, 'ws');

    const ws = new WebSocket(`${wsBase}/ws-browser/${this.roomCode}`);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'AUTH',
          token,
          mode: this.mode,
        })
      );
    };

    ws.onmessage = (ev) => {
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
          case 'FRAME':
            this.callbacks.onFrame?.({
              data: msg.data,
              width: msg.width,
              height: msg.height,
              tabId: msg.tabId,
              format: msg.format,
              timestampMs: typeof msg.timestampMs === 'number' ? msg.timestampMs : undefined,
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

    ws.onclose = () => {
      this.callbacks.onConnectionChange?.(false);
      if (!this.closedByUser) {
        this.reconnectTimer = setTimeout(() => this._open(), 2500);
      }
    };

    ws.onerror = () => {
      this.callbacks.onConnectionChange?.(false);
    };
  }

  setMode(mode: 'shared' | 'private') {
    this.mode = mode;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'SET_MODE', mode }));
    }
  }

  sendAction(payload: Record<string, any>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ACTION', payload }));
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
