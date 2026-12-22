export interface PlayableVideoDescriptor {
  id: number | string;
  title?: string | null;
  fileName?: string | null;
  source?: string;
  contentType?: string | null;
  downloadUrl?: string | null;
  driveFileId?: string | null;
  mediaCategory?: string | null;
  isPlayableVideo?: boolean;
}

const SUPPORTED_VIDEO_EXTENSIONS = new Set([
  'mp4',
  'm4v',
  'webm',
  'mov',
  'mkv',
  'avi',
  'mpg',
  'mpeg',
  'wmv',
  'flv',
  '3gp',
  'ts',
  'm2ts',
  'ogv',
  'ogg',
  'm3u8',
  'mpd',
]);

const MANIFEST_MIME_TYPES = new Set([
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'audio/mpegurl',
  'application/dash+xml',
]);

/**
 * Strip trailing `/api` or `/` from configured VITE_API_URL before joining `/api/...` paths.
 */
export function normalizeMediaApiOrigin(rawApiBase?: string): string {
  return (rawApiBase || '').trim().replace(/\/+$/, '').replace(/\/api$/, '');
}

/**
 * Return false for non-video documents (.docx, .pdf, images, text, etc.) even if legacy metadata claims video/mp4.
 */
export function isPlayableMediaItem(video: PlayableVideoDescriptor | null | undefined): boolean {
  if (!video) {
    return false;
  }
  if (video.isPlayableVideo === false) {
    return false;
  }
  if (video.mediaCategory && String(video.mediaCategory).trim().toLowerCase() !== 'video') {
    return false;
  }

  const candidateName = String(video.fileName || video.title || '').trim().toLowerCase();
  if (candidateName.includes('.')) {
    const ext = candidateName.split('.').pop()?.split('?')[0]?.trim() || '';
    if (ext && ext.length <= 8 && /^[a-z0-9]+$/.test(ext) && !SUPPORTED_VIDEO_EXTENSIONS.has(ext)) {
      if ((video.source || '').toLowerCase() === 'drive' || Boolean(video.fileName)) {
        return false;
      }
    }
  }

  const ct = String(video.contentType || '').split(';')[0].trim().toLowerCase();
  if (ct) {
    return (
      ct.startsWith('video/') ||
      MANIFEST_MIME_TYPES.has(ct) ||
      ct === 'application/ogg' ||
      ct === 'application/octet-stream'
    );
  }
  return true;
}

/**
 * Resolve stream URL for non-local library/Drive videos without duplicating `/api`.
 */
export function resolveVideoStreamUrl(
  video: PlayableVideoDescriptor | null,
  rawApiBase: string | undefined = import.meta.env?.VITE_API_URL
): string | null {
  if (!video || video.source === 'local' || !isPlayableMediaItem(video)) {
    return null;
  }
  const apiBase = normalizeMediaApiOrigin(rawApiBase);
  if (video.downloadUrl) {
    if (video.downloadUrl.startsWith('/')) {
      return `${apiBase}${video.downloadUrl}`;
    }
    return video.downloadUrl;
  }
  if (video.source === 'public_library') {
    return `${apiBase}/api/public-library/items/${encodeURIComponent(String(video.id))}/stream`;
  }
  if (video.source === 'drive' && video.driveFileId) {
    return `${apiBase}/api/drive/stream/${encodeURIComponent(video.driveFileId)}`;
  }
  return `${apiBase}/api/videos/${encodeURIComponent(String(video.id))}/stream`;
}

/**
 * Resolve backend authenticated thumbnail proxy URL for a Drive video.
 */
export function resolveDriveProxyThumbnailEndpoint(driveFileId?: string | null): string | null {
  const clean = (driveFileId || '').trim();
  if (!clean) return null;
  return `/google-drive/files/${encodeURIComponent(clean)}/thumbnail`;
}

/**
 * Return true when MiniPlayer/MediaPlaybackContext must block native <video> playback and point to Room preview fallback.
 */
export function shouldRequireDrivePreviewFallback(descriptor: {
  mediaUrl: string | null;
  usesPreviewFallback: boolean;
}): boolean {
  return !descriptor.mediaUrl || Boolean(descriptor.usesPreviewFallback);
}
