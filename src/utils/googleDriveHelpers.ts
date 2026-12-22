export interface DriveOAuthStatus {
  configured: {
    oauth: boolean;
    gisClient?: boolean;
    publicApi: boolean;
  };
  connected: boolean;
  connection: {
    id?: string;
    userId?: string;
    username?: string;
    googleAccountEmail?: string;
    grantedScopes?: string[];
    connectionStatus?: 'CONNECTED' | 'EXPIRED' | 'REVOKED' | 'DISCONNECTED' | string;
    connected?: boolean;
    createdAt?: string | null;
    updatedAt?: string | null;
  } | null;
}

export interface DriveFolderEntry {
  folderId: string;
  name: string;
  modifiedTime?: string | null;
  isSharedDrive?: boolean;
}

export interface DriveVideoItem {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  modifiedTime?: string | null;
  thumbnail?: string | null;
  parentFolderId?: string | null;
  durationMillis?: number | null;
  durationSeconds?: number | null;
  width?: number | null;
  height?: number | null;
  resolution?: string | null;
  playableInHtml5: boolean;
  isAdaptiveManifest: boolean;
  adaptiveManifestType?: 'hls' | 'dash' | null;
  playbackRecommendation: string;
  compatibilityNote?: string | null;
  canDownload?: boolean;
}

export interface DriveFolderResolveResponse {
  folderId: string;
  folderName: string;
  resourceKey?: string | null;
  isSharedDrive: boolean;
  folders: DriveFolderEntry[];
  videos: DriveVideoItem[];
  videoCount: number;
  skippedUnsupportedCount: number;
  nextPageToken?: string | null;
  connectionMode: 'oauth' | 'public_api';
}

export interface DrivePlaybackQuality {
  id: string;
  label: string;
  height?: number | null;
  width?: number | null;
  bandwidth?: number | null;
  isOriginal?: boolean;
}

export interface DrivePlaybackSession {
  id?: string;
  sessionId: string;
  roomCode?: string | null;
  provider: string;
  fileId?: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  durationSeconds: number;
  resolution?: string | null;
  playbackMethod:
    | 'direct_authorized_media'
    | 'backend_range_stream'
    | 'adaptive_hls'
    | 'adaptive_dash'
    | 'drive_preview_fallback';
  connectionMode: 'oauth' | 'public_api' | 'direct' | string;
  isPublicAccess: boolean;
  supportsRange: boolean;
  adaptiveSupported: boolean;
  adaptiveManifestType?: 'hls' | 'dash' | null;
  qualities: DrivePlaybackQuality[];
  streamUrl?: string | null;
  manifestUrl?: string | null;
  streamGrant?: string | null;
  directMediaUrl?: string | null;
  previewUrl?: string | null;
  compatibilityWarning?: string | null;
  sessionStatus: 'ACTIVE' | 'EXPIRED' | 'RELEASED' | string;
  playableInHtml5?: boolean;
  thumbnail?: string | null;
  createdAt?: string | null;
  expiresAt?: string | null;
}

export interface PlaybackTelemetrySnapshot {
  provider: string;
  deliveryMethod: string;
  selectedQuality: string;
  startupDelayMs: number | null;
  timeToFirstFrameMs: number | null;
  bufferingCount: number;
  totalBufferingMs: number;
  lastSeekLatencyMs: number | null;
  bufferedAheadSeconds: number;
  errorCount: number;
  lastError: string | null;
}

const DRIVE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function validateGoogleDriveFolderUrl(rawInput: string): {
  valid: boolean;
  folderId?: string;
  error?: string;
} {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Please paste a Google Drive folder URL.' };
  }

  if (DRIVE_ID_RE.test(trimmed)) {
    return { valid: true, folderId: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Please enter a valid Google Drive folder URL (https://drive.google.com/drive/folders/...).',
    };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { valid: false, error: 'URL must start with https://drive.google.com/.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'drive.google.com' && host !== 'docs.google.com') {
    return {
      valid: false,
      error: 'Only official drive.google.com folder URLs are supported.',
    };
  }

  if (parsed.pathname.includes('/file/')) {
    return {
      valid: false,
      error: 'That looks like a single file link. Please paste a Google Drive folder link.',
    };
  }

  const folderMatch = parsed.pathname.match(/\/folders\/([A-Za-z0-9_-]{8,128})/);
  if (folderMatch) {
    return { valid: true, folderId: folderMatch[1] };
  }

  const idParam = parsed.searchParams.get('id')?.trim();
  if (idParam && DRIVE_ID_RE.test(idParam)) {
    return { valid: true, folderId: idParam };
  }

  return {
    valid: false,
    error: 'Could not find a folder ID in that URL. Expected /drive/folders/FOLDER_ID.',
  };
}

export interface ParsedDriveLinkInput {
  valid: boolean;
  kind?: 'folder' | 'file';
  id?: string;
  resourceKey?: string;
  error?: string;
}

/**
 * Parse EITHER a Google Drive folder URL OR a single Google Drive video/file URL.
 */
export function parseGoogleDriveLinkInput(rawInput: string): ParsedDriveLinkInput {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Please paste a Google Drive video or folder link.' };
  }

  if (DRIVE_ID_RE.test(trimmed)) {
    return { valid: true, kind: 'folder', id: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Please enter a valid Google Drive video (/file/d/...) or folder (/drive/folders/...) URL.',
    };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { valid: false, error: 'URL must start with https://drive.google.com/.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'drive.google.com' && host !== 'docs.google.com') {
    return { valid: false, error: 'Only official drive.google.com links are supported.' };
  }

  const resourceKey = parsed.searchParams.get('resourcekey')?.trim() || undefined;

  const fileMatch = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{8,128})/);
  if (fileMatch) {
    return { valid: true, kind: 'file', id: fileMatch[1], resourceKey };
  }

  const folderMatch = parsed.pathname.match(/\/folders\/([A-Za-z0-9_-]{8,128})/);
  if (folderMatch) {
    return { valid: true, kind: 'folder', id: folderMatch[1], resourceKey };
  }

  const idParam = parsed.searchParams.get('id')?.trim();
  if (idParam && DRIVE_ID_RE.test(idParam)) {
    const looksLikeFile =
      parsed.pathname.startsWith('/uc') || parsed.pathname.startsWith('/open');
    return { valid: true, kind: looksLikeFile ? 'file' : 'folder', id: idParam, resourceKey };
  }

  return {
    valid: false,
    error: 'Could not extract a Google Drive video or folder ID from that link.',
  };
}

export function buildDrivePlayableUrl(session: DrivePlaybackSession, rawApiBase = ''): string | null {
  const apiBase = (rawApiBase || '').replace(/\/$/, '').replace(/\/api$/, '');
  if (session.playbackMethod === 'direct_authorized_media' && session.directMediaUrl) {
    return session.directMediaUrl;
  }
  const rawPath =
    session.adaptiveSupported && session.manifestUrl
      ? session.manifestUrl
      : session.streamUrl || null;
  if (!rawPath) return null;

  const resolved =
    rawPath.startsWith('http://') || rawPath.startsWith('https://')
      ? rawPath
      : `${apiBase}${rawPath}`;

  // Attach opaque single-session grant when cross-origin so <video> stays authorized
  // across localhost/127.0.0.1 and third-party cookie restrictions without exposing JWTs.
  if (session.streamGrant && typeof window !== 'undefined' && window.location?.origin) {
    try {
      const targetUrl = new URL(resolved, window.location.origin);
      if (targetUrl.origin !== window.location.origin && !targetUrl.searchParams.has('pb')) {
        targetUrl.searchParams.set('pb', session.streamGrant);
        return targetUrl.toString();
      }
    } catch {
      // Preserve resolved URL unchanged on malformed base
    }
  }
  return resolved;
}

export function formatDriveUserError(
  errorOrMessage?: unknown,
  fallback = 'Unable to load Google Drive content right now.'
): string {
  const rawMessage =
    errorOrMessage instanceof Error
      ? errorOrMessage.message
      : typeof errorOrMessage === 'string'
        ? errorOrMessage
        : errorOrMessage && typeof errorOrMessage === 'object' && 'message' in errorOrMessage
          ? String((errorOrMessage as { message?: unknown }).message || '')
          : '';
  const msg = rawMessage.trim();
  if (!msg) return fallback;
  const lower = msg.toLowerCase();

  if (
    lower.includes('access_denied') ||
    lower.includes('verification process') ||
    lower.includes('developer-approved testers')
  ) {
    return 'Google blocked access (Error 403: access_denied) because this Google account is not listed under Test users in Google Cloud Console. Add your email under Google Auth Platform -> Audience -> Test users and try again.';
  }
  if (lower.includes('revoked') || (lower.includes('expired') && lower.includes('access')) || lower.includes('invalid_grant')) {
    return 'Google Drive authorization required. Please reconnect your Google Drive account.';
  }
  if (
    lower.includes('not connected') ||
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('connect your google')
  ) {
    return 'Google Drive sign-in is required to load this link right now. Click Connect Google Drive to choose your Google account and grant read-only access.';
  }
  if (lower.includes('private') || lower.includes('permission') || lower.includes('does not have') || lower.includes('403')) {
    return 'Unable to access this folder or video. Ensure the owner shared it or set link viewing permission.';
  }
  if (lower.includes('unsupported') || lower.includes('codec')) {
    return 'Video format unsupported for direct browser playback. You can open the Google Drive preview fallback instead.';
  }
  if (lower.includes('session expired')) {
    return 'Playback session expired. Click Retry to start a new session.';
  }
  if (lower.includes('quota') || lower.includes('rate limit') || lower.includes('429')) {
    return 'Google Drive download or API quota temporarily exceeded. Please wait and retry.';
  }
  if (lower.includes('network') || lower.includes('timeout')) {
    return 'Internet connection interrupted while contacting Google Drive. Please retry.';
  }
  return msg;
}

export interface SyncThresholdsConfig {
  /** Drift below this threshold applies zero correction (ms). Default: 100ms. */
  noCorrectionMs?: number;
  /** Drift between noCorrectionMs and rateCorrectionMaxMs applies gentle rate nudge (ms). Default: 300ms. */
  rateCorrectionMaxMs?: number;
  /** Minimum interval between hard corrective seeks to prevent keyframe thrashing (ms). Default: 2500ms. */
  seekCooldownMs?: number;
  /** Drift above which a hard seek overrides cooldown during keyframe settling (ms). Default: 1200ms. */
  keyframeGraceDriftMs?: number;
  /** Drift threshold considered a major seek operation (ms). Default: 350ms. */
  majorSeekMs?: number;
  /** Maximum rate delta applied during smooth catchup/slowdown. Default: 0.06 (+/-6%). */
  maxRateDelta?: number;
}

export const DEFAULT_SYNC_THRESHOLDS: Required<SyncThresholdsConfig> = {
  noCorrectionMs: 100,
  rateCorrectionMaxMs: 300,
  seekCooldownMs: 2500,
  keyframeGraceDriftMs: 1200,
  majorSeekMs: 350,
  maxRateDelta: 0.06,
};

export interface ComputeSyncOptions extends SyncThresholdsConfig {
  lastCorrectiveSeekAtMs?: number;
  nowMs?: number;
}

export type SyncAdjustmentAction =
  | { type: 'none'; driftMs: number; signedDriftMs: number }
  | { type: 'rate'; driftMs: number; signedDriftMs: number; rateMultiplier: number }
  | { type: 'seek'; driftMs: number; signedDriftMs: number; targetTime: number };

/**
 * Configurable tiered drift threshold engine with keyframe cooldown protection:
 * - < 100ms (configurable): no correction
 * - 100ms - 300ms (configurable): gentle proportional playbackRate nudge when playing
 * - > 300ms (configurable): seek directly to targetTime (protected by seekCooldownMs so
 *   keyframe snapping does not trigger repeated seek loops)
 */
export function computeSyncAdjustment(
  localTimeSeconds: number,
  targetTimeSeconds: number,
  isPlaying: boolean,
  options?: ComputeSyncOptions
): SyncAdjustmentAction {
  if (!Number.isFinite(localTimeSeconds) || !Number.isFinite(targetTimeSeconds)) {
    return { type: 'none', driftMs: 0, signedDriftMs: 0 };
  }
  const cfg = {
    noCorrectionMs: Math.max(20, Number(options?.noCorrectionMs ?? DEFAULT_SYNC_THRESHOLDS.noCorrectionMs)),
    rateCorrectionMaxMs: Math.max(
      80,
      Number(options?.rateCorrectionMaxMs ?? DEFAULT_SYNC_THRESHOLDS.rateCorrectionMaxMs)
    ),
    seekCooldownMs: Math.max(0, Number(options?.seekCooldownMs ?? DEFAULT_SYNC_THRESHOLDS.seekCooldownMs)),
    keyframeGraceDriftMs: Math.max(
      300,
      Number(options?.keyframeGraceDriftMs ?? DEFAULT_SYNC_THRESHOLDS.keyframeGraceDriftMs)
    ),
    maxRateDelta: Math.min(0.15, Math.max(0.02, Number(options?.maxRateDelta ?? DEFAULT_SYNC_THRESHOLDS.maxRateDelta))),
  };

  const diffSec = targetTimeSeconds - localTimeSeconds;
  const signedDriftMs = Math.round(diffSec * 1000);
  const absDriftMs = Math.abs(diffSec) * 1000;

  if (absDriftMs < cfg.noCorrectionMs) {
    return { type: 'none', driftMs: Math.round(absDriftMs), signedDriftMs };
  }

  if (isPlaying && absDriftMs <= cfg.rateCorrectionMaxMs) {
    const span = Math.max(1, cfg.rateCorrectionMaxMs - cfg.noCorrectionMs);
    const ratio = Math.min(1, Math.max(0.25, (absDriftMs - cfg.noCorrectionMs) / span));
    const delta = Number((0.02 + ratio * (cfg.maxRateDelta - 0.02)).toFixed(3));
    return {
      type: 'rate',
      driftMs: Math.round(absDriftMs),
      signedDriftMs,
      rateMultiplier: Number((diffSec > 0 ? 1 + delta : 1 - delta).toFixed(3)),
    };
  }

  const lastSeekAt = Number(options?.lastCorrectiveSeekAtMs || 0);
  const nowMs = Number(options?.nowMs ?? Date.now());
  const inSeekCooldown = lastSeekAt > 0 && nowMs - lastSeekAt < cfg.seekCooldownMs;

  if (isPlaying && inSeekCooldown && absDriftMs < cfg.keyframeGraceDriftMs) {
    // Allow brief decoder/keyframe catchup using max gentle rate instead of repeatedly re-seeking
    return {
      type: 'rate',
      driftMs: Math.round(absDriftMs),
      signedDriftMs,
      rateMultiplier: Number((diffSec > 0 ? 1 + cfg.maxRateDelta : 1 - cfg.maxRateDelta).toFixed(3)),
    };
  }

  return {
    type: 'seek',
    driftMs: Math.round(absDriftMs),
    signedDriftMs,
    targetTime: Math.max(0, targetTimeSeconds),
  };
}

export function formatDriveFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDriveDuration(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const totalSec = Math.floor(seconds);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
