import { api } from '../api';
import { buildDrivePlayableUrl, type DrivePlaybackSession } from '../../utils/googleDriveHelpers';

export interface ResolvedPlaybackDescriptor {
  session: DrivePlaybackSession;
  mediaUrl: string | null;
  usesPreviewFallback: boolean;
  requiresCredentialsCookie: boolean;
  browserCanPlayDirect: boolean;
  compatibilityMessage: string | null;
}

/**
 * Provider-specific playback adapter decoupling Google Drive & adaptive streaming from YouTube and local files.
 */
export class GoogleDrivePlaybackProvider {
  private activeSessionId: string | null = null;

  static probeBrowserCodecSupport(mimeType: string, fileName?: string): boolean {
    if (typeof document === 'undefined') return true;
    const probeVideo = document.createElement('video');
    const cleanMime = (mimeType || '').toLowerCase().split(';')[0].trim();
    const ext = (fileName || '').split('.').pop()?.toLowerCase() || '';

    if (cleanMime === 'application/vnd.apple.mpegurl' || cleanMime === 'application/x-mpegurl' || ext === 'm3u8') {
      return Boolean(probeVideo.canPlayType('application/vnd.apple.mpegurl'));
    }
    if (cleanMime === 'application/dash+xml' || ext === 'mpd') {
      return false;
    }
    if (cleanMime === 'video/x-matroska' || ext === 'mkv' || cleanMime === 'video/x-msvideo' || ext === 'avi') {
      return Boolean(probeVideo.canPlayType(cleanMime));
    }
    if (cleanMime) {
      const support = probeVideo.canPlayType(cleanMime);
      if (support === 'probably' || support === 'maybe') return true;
    }
    return ['mp4', 'm4v', 'webm', 'ogv'].includes(ext);
  }

  static buildPlayableUrl(session: DrivePlaybackSession): string | null {
    return buildDrivePlayableUrl(session, import.meta.env?.VITE_API_URL || '');
  }

  async createSession(params: {
    fileId?: string;
    roomCode?: string;
    sourceUrl?: string;
    fileName?: string;
    preferPublic?: boolean;
  }): Promise<ResolvedPlaybackDescriptor> {
    await this.release();

    const session = await api.createDrivePlaybackSession(params);
    this.activeSessionId = session.sessionId;

    const browserCanPlayDirect = GoogleDrivePlaybackProvider.probeBrowserCodecSupport(
      session.mimeType,
      session.fileName
    );
    const mediaUrl = GoogleDrivePlaybackProvider.buildPlayableUrl(session);
    const usesPreviewFallback =
      session.playbackMethod === 'drive_preview_fallback' || !browserCanPlayDirect || !mediaUrl;

    let compatibilityMessage = session.compatibilityWarning || null;
    if (!browserCanPlayDirect && !compatibilityMessage) {
      compatibilityMessage =
        'This file container/codec may not play directly in your browser player. You can use Google Drive preview fallback.';
    }

    return {
      session,
      mediaUrl,
      usesPreviewFallback,
      requiresCredentialsCookie:
        session.playbackMethod === 'backend_range_stream' ||
        (Boolean(session.streamUrl) && !session.streamUrl?.startsWith('http')),
      browserCanPlayDirect,
      compatibilityMessage,
    };
  }

  getActiveSessionId(): string | null {
    return this.activeSessionId;
  }

  async release(): Promise<void> {
    const sid = this.activeSessionId;
    this.activeSessionId = null;
    if (!sid) return;
    try {
      await api.releaseDrivePlaybackSession(sid);
    } catch {
      // Safe best-effort release
    }
  }
}
