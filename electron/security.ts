import path from 'node:path';

export const NETMIRROR_ENTRY_URL = 'https://netmirror.fast/';
export const NETMIRROR_FALLBACK_OPEN_URL = 'https://netmirror.fast/';
export const NETMIRROR_ALLOWED_BASE_DOMAINS: readonly string[] = [
  'netmirror.fast',
  'netmirror.show',
  'netmirror.mov',
  'netmirror.film',
  'netmirror.cc',
  'netmirror.gg',
  'netmirror.to',
  'netmirror.live',
];

const ROTATED_NETMIRROR_HOST_RE = /^([a-z0-9-]+\.)*netmirror\.[a-z0-9-]{2,16}$/;

/**
 * Validate whether an HTTPS URL matches a rotated official NetMirror mirror domain
 * during server-initiated redirects from the entry URL (never matches evil suffix/prefix lookalikes).
 */
export function isDynamicRotatedNetMirrorUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    const normalizedHost = parsed.hostname.trim().toLowerCase().replace(/\.+$/, '');
    return ROTATED_NETMIRROR_HOST_RE.test(normalizedHost);
  } catch {
    return false;
  }
}

export interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ContentDimensions {
  width: number;
  height: number;
}

export interface DesktopDeepLinkPayload {
  url: string;
  nextPath: string;
  code: string | null;
}

export interface DesktopMediaCommand {
  action: 'play' | 'pause' | 'seek' | 'rate';
  currentTime?: number;
  playbackRate?: number;
}

export function sanitizeMediaCommand(raw: unknown): DesktopMediaCommand | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Partial<Record<keyof DesktopMediaCommand, unknown>>;
  if (
    candidate.action !== 'play' &&
    candidate.action !== 'pause' &&
    candidate.action !== 'seek' &&
    candidate.action !== 'rate'
  ) {
    return null;
  }
  const out: DesktopMediaCommand = { action: candidate.action };
  if (typeof candidate.currentTime === 'number' && Number.isFinite(candidate.currentTime)) {
    out.currentTime = Math.max(0, candidate.currentTime);
  }
  if (typeof candidate.playbackRate === 'number' && Number.isFinite(candidate.playbackRate)) {
    out.playbackRate = Math.max(0.25, Math.min(2.0, candidate.playbackRate));
  }
  if (candidate.action === 'seek' && out.currentTime === undefined) {
    return null;
  }
  if (candidate.action === 'rate' && out.playbackRate === undefined) {
    return null;
  }
  return out;
}

const SAFE_DEEP_LINK_QUERY_KEYS = new Set(['mode', 'server', 'language']);

/**
 * Parse and strictly validate incoming movbee:// OS deep links before forwarding to renderer.
 */
export function parseDesktopDeepLinkUrl(rawUrl: string): DesktopDeepLinkPayload | null {
  if (!rawUrl || rawUrl.length > 1024 || /[\u0000-\u001f\u007f\\]/.test(rawUrl)) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'movbee:' || parsed.username || parsed.password) {
      return null;
    }

    const rawNext = (parsed.searchParams.get('next') || '/movies?server=2').trim();
    let nextPath = '/movies?server=2';
    if (
      rawNext &&
      rawNext.length <= 512 &&
      rawNext.startsWith('/') &&
      !rawNext.startsWith('//') &&
      !rawNext.includes('@') &&
      !rawNext.includes('#') &&
      !/[\u0000-\u001f\u007f\\]/.test(rawNext)
    ) {
      const nextParsed = new URL(rawNext, 'https://movbee.local');
      if (nextParsed.origin === 'https://movbee.local') {
        const cleanQuery = new URLSearchParams();
        nextParsed.searchParams.forEach((value, key) => {
          if (SAFE_DEEP_LINK_QUERY_KEYS.has(key) && value.length <= 64) {
            cleanQuery.set(key, value);
          }
        });

        const pathOnly = nextParsed.pathname;
        if (pathOnly === '/movies') {
          cleanQuery.set('server', '2');
          nextPath = `/movies?${cleanQuery.toString()}`;
        } else if (/^\/watch\/movie\/(?:tt\d{5,12}|\d{1,12})$/i.test(pathOnly)) {
          cleanQuery.set('server', '2');
          nextPath = `${pathOnly}?${cleanQuery.toString()}`;
        } else if (/^\/watch\/tv\/(?:tt\d{5,12}|\d{1,12})\/\d{1,4}\/\d{1,4}$/i.test(pathOnly)) {
          cleanQuery.set('server', '2');
          nextPath = `${pathOnly}?${cleanQuery.toString()}`;
        } else {
          const roomMatch = pathOnly.match(/^\/room\/([A-Za-z0-9_-]{3,24})$/);
          if (roomMatch) {
            cleanQuery.set('mode', 'movies');
            cleanQuery.set('server', '2');
            nextPath = `/room/${roomMatch[1].toUpperCase()}?${cleanQuery.toString()}`;
          }
        }
      }
    }

    const rawCode = (parsed.searchParams.get('code') || '').trim();
    const code =
      rawCode.length >= 16 && rawCode.length <= 256 && /^[A-Za-z0-9_-]+$/.test(rawCode)
        ? rawCode
        : null;

    return {
      url: rawUrl.trim(),
      nextPath,
      code,
    };
  } catch {
    return null;
  }
}

/**
 * Check whether a hostname belongs strictly to NetMirror or one of its subdomains.
 */
export function isAllowedNetMirrorHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized) {
    return false;
  }
  return NETMIRROR_ALLOWED_BASE_DOMAINS.some(
    (domain) => normalized === domain || normalized.endsWith(`.${domain}`)
  );
}

/**
 * Validate whether a navigation target is permitted inside the NetMirror WebContentsView.
 */
export function isAllowedNetMirrorUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return isAllowedNetMirrorHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Return a safe NetMirror navigation URL, defaulting to the canonical NetMirror homepage.
 */
export function normalizeSafeNetMirrorTarget(rawUrl?: string | null): string {
  if (typeof rawUrl === 'string' && isAllowedNetMirrorUrl(rawUrl)) {
    return new URL(rawUrl).toString();
  }
  return NETMIRROR_ENTRY_URL;
}

/**
 * Validate external popup/link URLs before passing to shell.openExternal.
 */
export function sanitizeExternalPopupUrl(rawUrl: string): string | null {
  if (!rawUrl || rawUrl.length > 2048 || /[\r\n\t]/.test(rawUrl)) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validate top-level main BrowserWindow navigations to prevent hijacking the privileged UI shell.
 */
export function isAllowedAppNavigation(
  targetUrl: string,
  appOrigin: string,
  extraAllowedOrigins: readonly string[] = []
): boolean {
  try {
    const parsedTarget = new URL(targetUrl);
    const parsedAppOrigin = new URL(appOrigin);
    if (parsedTarget.origin === parsedAppOrigin.origin) {
      return true;
    }
    if (
      parsedTarget.protocol === 'https:' &&
      (parsedTarget.hostname === 'accounts.google.com' ||
        parsedTarget.hostname.endsWith('.accounts.google.com'))
    ) {
      return true;
    }
    return extraAllowedOrigins.some((origin) => {
      try {
        return new URL(origin).origin === parsedTarget.origin;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/**
 * Clamp IPC-supplied container coordinates cleanly within BrowserWindow content dimensions.
 */
export function sanitizeViewportBounds(
  input: unknown,
  contentSize: ContentDimensions
): ViewportBounds | null {
  if (!input || typeof input !== 'object') {
    return null;
  }
  const candidate = input as Partial<Record<keyof ViewportBounds, unknown>>;
  if (
    typeof candidate.x !== 'number' ||
    typeof candidate.y !== 'number' ||
    typeof candidate.width !== 'number' ||
    typeof candidate.height !== 'number' ||
    !Number.isFinite(candidate.x) ||
    !Number.isFinite(candidate.y) ||
    !Number.isFinite(candidate.width) ||
    !Number.isFinite(candidate.height)
  ) {
    return null;
  }

  const maxW = Math.max(0, Math.floor(contentSize.width));
  const maxH = Math.max(0, Math.floor(contentSize.height));

  const x = Math.min(maxW, Math.max(0, Math.round(candidate.x)));
  const y = Math.min(maxH, Math.max(0, Math.round(candidate.y)));
  const clampedRight = Math.min(maxW, Math.max(x, Math.round(candidate.x + candidate.width)));
  const clampedBottom = Math.min(maxH, Math.max(y, Math.round(candidate.height + candidate.y)));
  const width = Math.max(0, clampedRight - x);
  const height = Math.max(0, clampedBottom - y);

  return { x, y, width, height };
}

/**
 * Resolve a requested path inside the local production dist directory without directory traversal.
 */
export function resolveSafeDistFile(requestPathname: string, distRoot: string): string | null {
  try {
    const cleanPath = decodeURIComponent(requestPathname.split('?')[0] ?? '/');
    const relative = cleanPath.replace(/^\/+/, '');
    const resolvedRoot = path.resolve(distRoot);
    const resolvedTarget = path.resolve(resolvedRoot, relative || 'index.html');
    if (
      resolvedTarget !== resolvedRoot &&
      !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
    ) {
      return null;
    }
    return resolvedTarget;
  } catch {
    return null;
  }
}
