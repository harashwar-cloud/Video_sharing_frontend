import React, { useEffect, useRef, useState } from 'react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { api } from '../../services/api';
import { GoogleDrivePlaybackProvider } from '../../services/playbackProviders/GoogleDrivePlaybackProvider';
import { resolveDriveProxyThumbnailEndpoint, resolveVideoStreamUrl } from '../../utils/mediaStreamHelpers';

interface VideoThumbnailProps {
  video: MediaVideoItem;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  previewActive?: boolean;
  onPreviewStateChange?: (playing: boolean) => void;
  onPreviewComplete?: () => void;
  fallback: React.ReactNode;
}

/**
 * Renders video poster thumbnails with automatic fallback:
 * 1) Direct thumbnailUrl if present
 * 2) Authenticated Movbee Drive proxy (/api/google-drive/files/:id/thumbnail) via Blob URL
 * 3) A frame captured from the video stream
 * 4) Graceful artwork fallback if all poster sources fail
 */
export const VideoThumbnail: React.FC<VideoThumbnailProps> = ({
  video,
  alt,
  className = 'h-full w-full object-cover',
  loading = 'lazy',
  previewActive,
  onPreviewStateChange,
  onPreviewComplete,
  fallback,
}) => {
  const rawInitialSrc = video.thumbnailUrl || null;
  const isPublicLibrary = (video.source || '').toLowerCase() === 'public_library';
  const initialNeedsAuthorizedFetch = Boolean(
    rawInitialSrc &&
      (isPublicLibrary || rawInitialSrc.includes('/api/public-library/'))
  );
  const initialSrc = initialNeedsAuthorizedFetch ? null : rawInitialSrc;
  const [src, setSrc] = useState<string | null>(initialSrc);
  const [triedProxy, setTriedProxy] = useState(false);
  const [triedVideoFrame, setTriedVideoFrame] = useState(false);
  const [failed, setFailed] = useState(!initialSrc);
  const objectUrlRef = useRef<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStartRef = useRef(0);
  const previewCompletedRef = useRef(false);
  const previewProviderRef = useRef<GoogleDrivePlaybackProvider | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [authorizedPreviewUrl, setAuthorizedPreviewUrl] = useState<string | null>(null);
  const isPreviewActive = previewActive ?? isHovered;
  const isDriveVideo = (video.source || '').toLowerCase() === 'drive' && Boolean(video.driveFileId);
  const previewUrl = isDriveVideo
    ? authorizedPreviewUrl
    : isVideoSource(video.source)
      ? resolveVideoStreamUrl(video)
      : null;

  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setTriedProxy(false);
    setTriedVideoFrame(false);
    setIsHovered(false);
    setPreviewFailed(false);
    setAuthorizedPreviewUrl(null);
    void previewProviderRef.current?.release();
    previewProviderRef.current = null;

    if (video.thumbnailUrl && (video.source || '').toLowerCase() === 'public_library') {
      let cancelled = false;
      const pubIdx = video.thumbnailUrl.indexOf('/api/public-library/');
      const endpoint =
        pubIdx >= 0
          ? video.thumbnailUrl.slice(pubIdx + 4)
          : video.thumbnailUrl.startsWith('/api/')
            ? video.thumbnailUrl.slice(4)
            : video.thumbnailUrl;
      setSrc(null);
      setFailed(true);
      api
        .fetchAuthorizedBlobUrl(endpoint)
        .then((blobUrl) => {
          if (cancelled) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = blobUrl;
          setSrc(blobUrl);
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
      return () => {
        cancelled = true;
      };
    }

    setSrc(video.thumbnailUrl || null);
    setFailed(!video.thumbnailUrl);
  }, [video.id, video.thumbnailUrl, video.driveFileId, video.source]);

  // Native video requests cannot attach the app's Bearer token. Create the same
  // short-lived, per-user Drive playback session used by the room player first.
  useEffect(() => {
    if (!isPreviewActive || !isDriveVideo || !video.driveFileId) {
      setAuthorizedPreviewUrl(null);
      void previewProviderRef.current?.release();
      previewProviderRef.current = null;
      return;
    }

    let cancelled = false;
    const provider = new GoogleDrivePlaybackProvider();
    previewProviderRef.current = provider;
    setPreviewFailed(false);

    void provider
      .createSession({ fileId: video.driveFileId })
      .then((descriptor) => {
        if (cancelled) return;
        if (!descriptor.mediaUrl) {
          setPreviewFailed(true);
          return;
        }
        setAuthorizedPreviewUrl(descriptor.mediaUrl);
      })
      .catch(() => {
        if (!cancelled) setPreviewFailed(true);
      });

    return () => {
      cancelled = true;
      setAuthorizedPreviewUrl(null);
      if (previewProviderRef.current === provider) {
        previewProviderRef.current = null;
      }
      void provider.release();
    };
  }, [isDriveVideo, isPreviewActive, video.driveFileId]);

  // Generate a real poster from the video itself when no image thumbnail exists.
  useEffect(() => {
    if (triedVideoFrame || src || !isVideoSource(video.source)) return;
    const streamUrl = isDriveVideo ? authorizedPreviewUrl : resolveVideoStreamUrl(video);
    if (!streamUrl) return;

    let cancelled = false;
    const frameVideo = document.createElement('video');
    frameVideo.muted = true;
    frameVideo.playsInline = true;
    frameVideo.preload = 'metadata';
    frameVideo.crossOrigin = 'use-credentials';

    const finish = (poster: string | null) => {
      if (cancelled) return;
      setTriedVideoFrame(true);
      if (poster) {
        setSrc(poster);
        setFailed(false);
      }
    };

    frameVideo.onloadedmetadata = () => {
      const target = Number.isFinite(frameVideo.duration) && frameVideo.duration > 0
        ? frameVideo.duration * 0.4
        : 3;
      frameVideo.currentTime = target;
    };
    frameVideo.onseeked = () => {
      try {
        const width = frameVideo.videoWidth || 640;
        const height = frameVideo.videoHeight || 360;
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 640 / width);
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        canvas.getContext('2d')?.drawImage(frameVideo, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.82));
      } catch {
        finish(null);
      }
    };
    frameVideo.onerror = () => finish(null);
    frameVideo.src = streamUrl;
    frameVideo.load();

    return () => {
      cancelled = true;
      frameVideo.onloadedmetadata = null;
      frameVideo.onseeked = null;
      frameVideo.onerror = null;
      frameVideo.removeAttribute('src');
      frameVideo.load();
    };
  }, [authorizedPreviewUrl, isDriveVideo, src, triedVideoFrame, video]);

  useEffect(() => {
    const previewVideo = previewVideoRef.current;
    if (!isPreviewActive || !previewVideo || !previewUrl || previewFailed) {
      onPreviewStateChange?.(false);
      return;
    }

    previewVideo.muted = true;
    previewVideo.currentTime = 0;
    previewCompletedRef.current = false;
    onPreviewStateChange?.(false);

    const handleMetadata = () => {
      const start = Number.isFinite(previewVideo.duration) && previewVideo.duration > 0
        ? previewVideo.duration * 0.4
        : 3;
      previewStartRef.current = start;
      previewVideo.currentTime = start;
    };
    const handleSeeked = () => {
      void previewVideo.play()
        .then(() => onPreviewStateChange?.(true))
        .catch(() => {
          onPreviewStateChange?.(false);
          setPreviewFailed(true);
        });
    };
    const completePreview = () => {
      if (previewCompletedRef.current) return;
      previewCompletedRef.current = true;
      previewVideo.pause();
      onPreviewComplete?.();
    };
    const handleTimeUpdate = () => {
      if (previewVideo.currentTime >= previewStartRef.current + 20) completePreview();
    };
    const handleEnded = () => completePreview();
    const handleError = () => setPreviewFailed(true);

    previewVideo.addEventListener('loadedmetadata', handleMetadata);
    previewVideo.addEventListener('seeked', handleSeeked, { once: true });
    previewVideo.addEventListener('timeupdate', handleTimeUpdate);
    previewVideo.addEventListener('ended', handleEnded);
    previewVideo.addEventListener('error', handleError);
    previewVideo.load();
    return () => {
      previewVideo.removeEventListener('loadedmetadata', handleMetadata);
      previewVideo.removeEventListener('seeked', handleSeeked);
      previewVideo.removeEventListener('timeupdate', handleTimeUpdate);
      previewVideo.removeEventListener('ended', handleEnded);
      previewVideo.removeEventListener('error', handleError);
      previewVideo.pause();
      onPreviewStateChange?.(false);
    };
  }, [isPreviewActive, onPreviewComplete, onPreviewStateChange, previewFailed, previewUrl]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleImageError = () => {
    const isDrive = (video.source || '').toLowerCase() === 'drive' && Boolean(video.driveFileId);
    const proxyEndpoint = resolveDriveProxyThumbnailEndpoint(video.driveFileId);
    if (!triedProxy && isDrive && proxyEndpoint) {
      setTriedProxy(true);
      api
        .fetchAuthorizedBlobUrl(proxyEndpoint)
        .then((blobUrl) => {
          if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current);
          }
          objectUrlRef.current = blobUrl;
          setSrc(blobUrl);
          setFailed(false);
        })
        .catch(() => {
          setFailed(true);
        });
      return;
    }
    setFailed(true);
  };

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
    >
      {failed || !src ? (
        fallback
      ) : (
        <img
          src={src}
          alt={alt}
          className="absolute inset-0 h-full w-full object-cover"
          loading={loading}
          onError={handleImageError}
        />
      )}
      {isPreviewActive && previewUrl && !previewFailed && (
        <video
          ref={previewVideoRef}
          src={previewUrl}
          muted
          playsInline
          preload="metadata"
          crossOrigin="use-credentials"
          aria-label={`${alt} preview`}
          className="absolute inset-0 z-10 h-full w-full object-cover"
        />
      )}
    </div>
  );
};

function isVideoSource(source?: string): boolean {
  return ['upload', 'drive', 'public_library'].includes((source || '').toLowerCase());
}
