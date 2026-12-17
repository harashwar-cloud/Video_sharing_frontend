import React, { useEffect, useRef, useState } from 'react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { api } from '../../services/api';
import { resolveDriveProxyThumbnailEndpoint, resolveVideoStreamUrl } from '../../utils/mediaStreamHelpers';

interface VideoThumbnailProps {
  video: MediaVideoItem;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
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
  fallback,
}) => {
  const initialSrc = video.thumbnailUrl || null;
  const [src, setSrc] = useState<string | null>(initialSrc);
  const [triedProxy, setTriedProxy] = useState(false);
  const [triedVideoFrame, setTriedVideoFrame] = useState(false);
  const [failed, setFailed] = useState(!initialSrc);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setSrc(video.thumbnailUrl || null);
    setTriedProxy(false);
    setTriedVideoFrame(false);
    setFailed(!video.thumbnailUrl);
  }, [video.id, video.thumbnailUrl, video.driveFileId]);

  // Generate a real poster from the video itself when no image thumbnail exists.
  useEffect(() => {
    if (src || triedVideoFrame || !isVideoSource(video.source)) return;
    const streamUrl = resolveVideoStreamUrl(video);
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
        ? Math.min(frameVideo.duration * 0.25, 30)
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
  }, [src, triedVideoFrame, video]);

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

  if (failed || !src) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      onError={handleImageError}
    />
  );
};

function isVideoSource(source?: string): boolean {
  return ['upload', 'drive'].includes((source || '').toLowerCase());
}
