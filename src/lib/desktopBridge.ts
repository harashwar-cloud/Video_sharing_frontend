export const NETMIRROR_EXTERNAL_URL = 'https://netmirror.fast/';
export const DEFAULT_DESKTOP_DOWNLOAD_URL =
  'https://github.com/movbeeofficial/movbee/releases/latest/download/Movbee-Desktop-Setup.exe';
export const DEFAULT_MOBILE_DOWNLOAD_URL =
  'https://github.com/movbeeofficial/movbee/releases/latest/download/Movbee-Mobile.apk';
export const DESKTOP_PROTOCOL_SCHEME = 'movbee:';
const PENDING_ROOM_GRANT_PREFIX = 'movbee_desktop_room_grant_';

export interface DesktopViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopNetMirrorState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  navigating?: boolean;
  visible: boolean;
  currentUrl: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isHtmlFullscreen: boolean;
  isWindowFullscreen: boolean;
  errorCode?: number;
  errorDescription?: string;
  lastPopupUrl?: string;
  popupCount?: number;
}

export interface DesktopHandoffCreateResponse {
  code: string;
  redirectPath: string;
  expiresInSeconds: number;
  expiresAt: string;
}

export interface DesktopHandoffExchangeResponse {
  token: string;
  tokenType: string;
  username: string;
  fullName?: string | null;
  role: string;
  isTeamMember: boolean;
  redirectPath: string;
  verifiedRoomCode?: string | null;
  roomEntryGrant?: string | null;
}

export interface NetMirrorRoomSyncState {
  url: string;
  title: string;
  playing: boolean;
  currentTime: number;
  playbackRate: number;
  duration: number;
  hasVideoControl: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
  updatedAtMs: number;
  serverTimestamp: number;
  scheduledStartAt?: number | null;
  revision: number;
  syncSeq: number;
  operationId?: string | null;
}

export interface NetMirrorWaitMemberStatus {
  username: string;
  ready: boolean;
  state: 'loading' | 'buffering' | 'seeking' | 'ready';
  currentTime: number;
}

export interface NetMirrorWaitStatus {
  type: 'NETMIRROR_WAIT_STATUS';
  roomCode: string;
  revision: number;
  allReady: boolean;
  waitingUsers: string[];
  wasPlayingBeforeWait: boolean;
  members: NetMirrorWaitMemberStatus[];
}

export interface DesktopDeepLinkPayload {
  url: string;
  nextPath: string;
  code: string | null;
}

export interface DesktopMediaStatus {
  found: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  buffering: boolean;
  readyState: number;
}

export interface DesktopMediaCommand {
  action: 'play' | 'pause' | 'seek' | 'rate';
  currentTime?: number;
  playbackRate?: number;
}

export interface DesktopExtensionStatus {
  loaded: boolean;
  id: string | null;
  name: string;
  version: string | null;
  source: 'custom' | 'appdata' | 'chrome' | 'edge' | 'brave' | 'none';
  sourcePath: string | null;
  storeUrl: string;
  error?: string | null;
}

export interface MovbeeDesktopBridge {
  isDesktop: true;
  platform: string;
  netmirror: {
    mount: (bounds: DesktopViewportBounds) => Promise<DesktopNetMirrorState | null>;
    updateBounds: (bounds: DesktopViewportBounds, visible: boolean) => Promise<void>;
    hide: () => Promise<void>;
    reload: () => Promise<DesktopNetMirrorState | null>;
    navigateHome: () => Promise<DesktopNetMirrorState | null>;
    goBack: () => Promise<void>;
    goForward: () => Promise<void>;
    unmount: () => Promise<void>;
    loadUrl?: (url: string) => Promise<DesktopNetMirrorState | null>;
    getMediaStatus?: () => Promise<DesktopMediaStatus>;
    applyMediaCommand?: (command: DesktopMediaCommand) => Promise<boolean>;
    getExtensionStatus?: () => Promise<DesktopExtensionStatus>;
    rescanExtension?: () => Promise<DesktopExtensionStatus>;
    selectExtensionFolder?: () => Promise<DesktopExtensionStatus>;
    getState?: () => Promise<DesktopNetMirrorState | null>;
    clearPopupAds?: () => Promise<number>;
    toggleFullscreen?: () => Promise<boolean>;
    openExternal: (url?: string) => Promise<boolean>;
    onStateChange: (listener: (state: DesktopNetMirrorState) => void) => () => void;
  };
  consumePendingDeepLink?: () => Promise<DesktopDeepLinkPayload | null>;
  onDeepLink?: (listener: (payload: DesktopDeepLinkPayload) => void) => () => void;
}

declare global {
  interface Window {
    movbeeDesktop?: MovbeeDesktopBridge;
  }
}

export function getMovbeeDesktopBridge(): MovbeeDesktopBridge | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const bridge = window.movbeeDesktop;
  if (!bridge || bridge.isDesktop !== true || typeof bridge.netmirror?.mount !== 'function') {
    return null;
  }
  return bridge;
}

export type ClientDevicePlatform = 'android' | 'ios' | 'desktop';

export function detectClientPlatform(
  userAgent?: string,
  maxTouchPoints?: number
): ClientDevicePlatform {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  const touchPoints =
    maxTouchPoints !== undefined
      ? maxTouchPoints
      : typeof navigator !== 'undefined'
        ? Number(navigator.maxTouchPoints || 0)
        : 0;

  if (/android/i.test(ua)) {
    return 'android';
  }
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touchPoints > 1)) {
    return 'ios';
  }
  return 'desktop';
}

export function isMovbeeDesktopApp(): boolean {
  return getMovbeeDesktopBridge() !== null;
}

export function isAndroidApp(): boolean {
  return getMovbeeDesktopBridge()?.platform === 'android';
}

export function resolveInitialServerSelection(search?: string): 'server1' | 'server2' {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  try {
    const params = new URLSearchParams(rawSearch);
    return params.get('server') === '2' ? 'server2' : 'server1';
  } catch {
    return 'server1';
  }
}

export function buildDesktopHandoffTargetPath(options: {
  roomCode?: string | null;
  pathname?: string | null;
  search?: string | null;
}): string {
  const cleanRoom = (options.roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleanRoom) {
    return `/room/${cleanRoom}?mode=movies&server=2`;
  }
  const pathname = (options.pathname || '/movies').trim();
  if (/^\/watch\/movie\/(?:tt\d{5,12}|\d{1,12})$/i.test(pathname)) {
    return `${pathname}?server=2`;
  }
  if (/^\/watch\/tv\/(?:tt\d{5,12}|\d{1,12})\/\d{1,4}\/\d{1,4}$/i.test(pathname)) {
    return `${pathname}?server=2`;
  }
  return '/movies?server=2';
}

export function buildDesktopProtocolUrl(options: {
  code?: string | null;
  nextPath: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('next', options.nextPath || '/movies?server=2');
  const cleanCode = (options.code || '').trim();
  if (cleanCode) {
    qs.set('code', cleanCode);
  }
  return `movbee://open?${qs.toString()}`;
}

export function savePendingRoomHandoffGrant(roomCode: string, grant: string): void {
  if (typeof window === 'undefined' || !roomCode || !grant) {
    return;
  }
  const cleanCode = roomCode.trim().toUpperCase();
  if (!cleanCode) {
    return;
  }
  try {
    window.sessionStorage.setItem(`${PENDING_ROOM_GRANT_PREFIX}${cleanCode}`, grant);
  } catch {
    // Ignore restricted sessionStorage contexts.
  }
}

export function peekPendingRoomHandoffGrant(roomCode: string): string | null {
  if (typeof window === 'undefined' || !roomCode) {
    return null;
  }
  const cleanCode = roomCode.trim().toUpperCase();
  if (!cleanCode) {
    return null;
  }
  try {
    return window.sessionStorage.getItem(`${PENDING_ROOM_GRANT_PREFIX}${cleanCode}`) || null;
  } catch {
    return null;
  }
}

export function consumePendingRoomHandoffGrant(roomCode: string): string | null {
  const value = peekPendingRoomHandoffGrant(roomCode);
  if (value && typeof window !== 'undefined') {
    const cleanCode = roomCode.trim().toUpperCase();
    try {
      window.sessionStorage.removeItem(`${PENDING_ROOM_GRANT_PREFIX}${cleanCode}`);
    } catch {
      // Ignore restricted sessionStorage contexts.
    }
  }
  return value;
}

export function mergeNetMirrorSyncSignal(
  prev: NetMirrorRoomSyncState | null,
  signal: Record<string, unknown>
): NetMirrorRoomSyncState | null {
  const action = String(signal?.action || '');
  if (action === 'NETMIRROR_CLEAR') {
    return null;
  }
  const incomingUrl = typeof signal?.url === 'string' ? signal.url.trim() : prev?.url || '';
  if (!incomingUrl) {
    return null;
  }
  const nextRevision =
    typeof signal.revision === 'number' && Number.isFinite(signal.revision)
      ? Math.max(1, Math.floor(signal.revision))
      : Math.max(1, prev?.revision || 1);
  if (prev && action !== 'SYNC_STATE' && action !== 'NETMIRROR_NAVIGATE' && nextRevision < prev.revision) {
    return prev;
  }
  const nextSeq =
    typeof signal.syncSeq === 'number' && Number.isFinite(signal.syncSeq)
      ? Math.max(1, Math.floor(signal.syncSeq))
      : Math.max(1, (prev?.syncSeq || 0) + 1);
  const sameRevision = Boolean(prev && nextRevision === prev.revision && incomingUrl === prev.url);
  if (
    prev &&
    sameRevision &&
    action !== 'SYNC_STATE' &&
    action !== 'NETMIRROR_NAVIGATE' &&
    nextSeq < prev.syncSeq
  ) {
    return prev;
  }

  return {
    url: incomingUrl,
    title: String(signal.title || prev?.title || 'NetMirror'),
    playing: signal.playing !== undefined ? Boolean(signal.playing) : Boolean(prev?.playing),
    currentTime:
      typeof signal.currentTime === 'number' && Number.isFinite(signal.currentTime)
        ? Math.max(0, signal.currentTime)
        : Number(prev?.currentTime || 0),
    playbackRate:
      typeof signal.playbackRate === 'number' && Number.isFinite(signal.playbackRate)
        ? Math.max(0.25, Math.min(2.0, signal.playbackRate))
        : Number(prev?.playbackRate || 1),
    duration:
      typeof signal.duration === 'number' && Number.isFinite(signal.duration) && signal.duration > 0
        ? signal.duration
        : Number(prev?.duration || 0),
    hasVideoControl:
      signal.hasVideoControl !== undefined
        ? Boolean(signal.hasVideoControl)
        : prev?.hasVideoControl ?? true,
    updatedBy:
      typeof signal.updatedBy === 'string'
        ? signal.updatedBy
        : typeof signal.controllerUsername === 'string'
          ? signal.controllerUsername
          : typeof signal.sender === 'string'
            ? signal.sender
            : prev?.updatedBy ?? null,
    updatedAt: typeof signal.updatedAt === 'string' ? signal.updatedAt : prev?.updatedAt ?? null,
    updatedAtMs: Number(signal.updatedAtMs || signal.serverTimestamp || Date.now()),
    serverTimestamp:
      typeof signal.serverTimestamp === 'number' ? signal.serverTimestamp : prev?.serverTimestamp ?? Date.now(),
    scheduledStartAt:
      typeof signal.scheduledStartAt === 'number' && Number.isFinite(signal.scheduledStartAt)
        ? signal.scheduledStartAt
        : signal.scheduledStartAt === null
          ? null
          : prev?.scheduledStartAt ?? null,
    revision: nextRevision,
    syncSeq: nextSeq,
    operationId:
      typeof signal.operationId === 'string' ? signal.operationId : prev?.operationId ?? null,
  };
}

/**
 * Validate optional VITE_NETMIRROR_EMBED_ORIGIN so only clean HTTPS or loopback URLs are accepted.
 */
export function sanitizeNetMirrorEmbedOrigin(rawOrigin?: string): string | null {
  const trimmed = (rawOrigin || '').trim();
  if (!trimmed || /[\r\n\t]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === '127.0.0.1' || host === 'localhost';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
      return null;
    }
    return `${parsed.origin}/`;
  } catch {
    return null;
  }
}

export function sanitizeDesktopDownloadUrl(rawUrl?: string | null): string {
  const candidate = (rawUrl || '').trim();
  if (!candidate || /[\r\n\t]/.test(candidate)) {
    return DEFAULT_DESKTOP_DOWNLOAD_URL;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      return parsed.toString();
    }
  } catch {
    // Fallback to default public desktop release page.
  }
  return DEFAULT_DESKTOP_DOWNLOAD_URL;
}

export function sanitizeMobileDownloadUrl(rawUrl?: string | null): string {
  const candidate = (rawUrl || '').trim();
  if (!candidate || /[\r\n\t]/.test(candidate)) {
    return DEFAULT_MOBILE_DOWNLOAD_URL;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      return parsed.toString();
    }
  } catch {
    // Fallback to default public mobile APK release URL.
  }
  return DEFAULT_MOBILE_DOWNLOAD_URL;
}

/**
 * Sanitize external NetMirror fallback URLs before opening externally or in a new browser tab.
 */
export function sanitizeNetMirrorExternalHref(rawUrl?: string | null): string {
  const candidate = (rawUrl || '').trim();
  if (!candidate) {
    return NETMIRROR_EXTERNAL_URL;
  }
  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password) {
      return parsed.toString();
    }
  } catch {
    // Fallback to canonical NetMirror homepage.
  }
  return NETMIRROR_EXTERNAL_URL;
}

export async function openNetMirrorExternally(rawUrl?: string | null): Promise<boolean> {
  const safeHref = sanitizeNetMirrorExternalHref(rawUrl);
  const desktop = getMovbeeDesktopBridge();
  if (desktop) {
    return desktop.netmirror.openExternal(safeHref);
  }
  if (typeof window === 'undefined') {
    return false;
  }
  const opened = window.open(safeHref, '_blank', 'noopener,noreferrer');
  if (opened) {
    opened.opener = null;
    return true;
  }
  return false;
}
