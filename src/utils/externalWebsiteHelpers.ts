export type ExternalSyncMode = 'sdk_youtube' | 'sdk_vimeo' | 'embed_only';

export type ExternalEmbedStatus = 'supported' | 'blocked' | 'unknown';

export interface ExternalWebsiteState {
  url: string;
  embedUrl: string;
  openExternallyUrl: string;
  domain: string;
  provider: string;
  providerLabel: string;
  title: string;
  syncMode: ExternalSyncMode;
  supportsPlaybackSync: boolean;
  embedOrigin: string;
  embeddableStatus: ExternalEmbedStatus;
  blockReason?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
  revision: number;
  playing: boolean;
  currentTime: number;
  updatedAtMs: number;
}

export interface ExternalWebsiteProviderItem {
  key: string;
  label: string;
  domains: string[];
  syncMode: ExternalSyncMode;
  supportsPlaybackSync: boolean;
  description: string;
}

export interface ExternalWebsiteAllowlistResponse {
  providers: ExternalWebsiteProviderItem[];
  allowedDomains: string[];
  requiresHttps: boolean;
}

export interface ExternalWebsiteSyncSignal {
  command?: string;
  playing: boolean;
  currentTime: number;
  revision?: number;
  url?: string;
  provider?: string;
  syncMode?: string;
  updatedAtMs: number;
  controllerUsername?: string;
}

/**
 * Resolve exact origin string from an HTTPS URL (rejecting opaque 'null' origins).
 * Follows the modern-web-guidance origin validation pattern: never use substring/startsWith matching.
 */
export function resolveStrictOrigin(rawUrl: string): string | null {
  try {
    const anyGlobal = globalThis as unknown as {
      Origin?: { from?: (value: unknown) => { opaque?: boolean; origin?: string } };
    };
    if (anyGlobal.Origin && typeof anyGlobal.Origin.from === 'function') {
      const originObj = anyGlobal.Origin.from(rawUrl);
      if (originObj && !originObj.opaque) {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:' && parsed.origin !== 'null') {
          return parsed.origin;
        }
      }
      return null;
    }
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.origin === 'null') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Verify that a MessageEvent came strictly from the expected iframe origin and optional window reference.
 */
export function isTrustedIframeMessageOrigin(
  event: Pick<MessageEvent, 'origin' | 'source'>,
  expectedOrigin: string,
  expectedWindow?: Window | null
): boolean {
  if (!expectedOrigin || expectedOrigin === 'null') return false;
  const normalizedExpected = resolveStrictOrigin(expectedOrigin);
  const normalizedIncoming = resolveStrictOrigin(event.origin);
  if (!normalizedExpected || !normalizedIncoming) return false;
  if (normalizedIncoming !== normalizedExpected) return false;
  if (expectedWindow && event.source && event.source !== expectedWindow) {
    return false;
  }
  return true;
}

/**
 * Sanitize external URL before placing in an href/iframe or window.open call.
 * Only permits https: URLs without embedded credentials.
 */
export function sanitizeSafeExternalHref(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    if (parsed.port && parsed.port !== '443') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Parse official YouTube or Vimeo player postMessage JSON notifications safely.
 */
export function parseOfficialPlayerPostMessage(
  syncMode: ExternalSyncMode,
  rawData: unknown
): {
  type: 'ready' | 'state';
  playing?: boolean;
  currentTime?: number;
} | null {
  let payload: any = rawData;
  if (typeof rawData === 'string') {
    if (rawData.length > 8192) return null;
    try {
      payload = JSON.parse(rawData);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== 'object') return null;

  if (syncMode === 'sdk_youtube') {
    if (payload.event === 'onReady') {
      return { type: 'ready' };
    }
    if (payload.event === 'onStateChange' && typeof payload.info === 'number') {
      // YouTube PlayerState: 1 = PLAYING, 2 = PAUSED, 0 = ENDED
      if (payload.info === 1) return { type: 'state', playing: true };
      if (payload.info === 2 || payload.info === 0) return { type: 'state', playing: false };
      return null;
    }
    if (payload.event === 'infoDelivery' && payload.info && typeof payload.info === 'object') {
      const info = payload.info as Record<string, unknown>;
      const ps = typeof info.playerState === 'number' ? info.playerState : undefined;
      const ct = typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)
        ? Math.max(0, info.currentTime)
        : undefined;
      if (ps !== undefined || ct !== undefined) {
        return {
          type: 'state',
          playing: ps === 1 ? true : ps === 2 || ps === 0 ? false : undefined,
          currentTime: ct,
        };
      }
    }
  }

  if (syncMode === 'sdk_vimeo') {
    const evtName = typeof payload.event === 'string' ? payload.event : '';
    const dataObj = payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : {};
    const sec = typeof dataObj.seconds === 'number' && Number.isFinite(dataObj.seconds)
      ? Math.max(0, dataObj.seconds)
      : undefined;
    if (evtName === 'ready') {
      return { type: 'ready' };
    }
    if (evtName === 'play') {
      return { type: 'state', playing: true, currentTime: sec };
    }
    if (evtName === 'pause' || evtName === 'ended') {
      return { type: 'state', playing: false, currentTime: sec };
    }
    if (evtName === 'seeked') {
      return { type: 'state', currentTime: sec };
    }
    if (evtName === 'timeupdate') {
      return { type: 'state', playing: true, currentTime: sec };
    }
  }

  return null;
}

/**
 * Format official YouTube / Vimeo postMessage command JSON without script injection.
 */
export function buildOfficialPlayerCommand(
  syncMode: ExternalSyncMode,
  command: 'listening' | 'play' | 'pause' | 'seek' | 'subscribe',
  value?: number | string
): string | null {
  if (syncMode === 'sdk_youtube') {
    if (command === 'listening') {
      return JSON.stringify({ event: 'listening', id: 'movbee_ext', channel: 'widget' });
    }
    if (command === 'play') {
      return JSON.stringify({ event: 'command', func: 'playVideo', args: [] });
    }
    if (command === 'pause') {
      return JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] });
    }
    if (command === 'seek') {
      const target = Math.max(0, Number(value || 0));
      return JSON.stringify({ event: 'command', func: 'seekTo', args: [target, true] });
    }
  }

  if (syncMode === 'sdk_vimeo') {
    if (command === 'subscribe') {
      return JSON.stringify({ method: 'addEventListener', value: String(value || 'play') });
    }
    if (command === 'play') {
      return JSON.stringify({ method: 'play' });
    }
    if (command === 'pause') {
      return JSON.stringify({ method: 'pause' });
    }
    if (command === 'seek') {
      const target = Math.max(0, Number(value || 0));
      return JSON.stringify({ method: 'setCurrentTime', value: target });
    }
  }

  return null;
}

/**
 * Compute target timestamp accounting cleanly for elapsed time since an authoritative play state.
 */
export function computeSyncedExternalTimestamp(
  state: Pick<ExternalWebsiteState, 'playing' | 'currentTime' | 'updatedAtMs'>,
  nowMs: number = Date.now()
): number {
  const base = Math.max(0, Number(state.currentTime || 0));
  if (!state.playing || !state.updatedAtMs || state.updatedAtMs <= 0) {
    return base;
  }
  const elapsedSec = Math.max(0, Math.min(43200, (nowMs - state.updatedAtMs) / 1000));
  return Number((base + elapsedSec).toFixed(2));
}

/**
 * Safely open an external website URL in a new browser tab with opener isolation.
 */
export function openExternalWebsiteSafely(rawUrl: string | null | undefined): boolean {
  const safeHref = sanitizeSafeExternalHref(rawUrl);
  if (!safeHref || typeof window === 'undefined') return false;
  const win = window.open(safeHref, '_blank', 'noopener,noreferrer');
  if (win) {
    win.opener = null;
  }
  return true;
}
