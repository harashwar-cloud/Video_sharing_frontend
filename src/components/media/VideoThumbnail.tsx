import React, { useEffect, useRef, useState } from 'react';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { api } from '../../services/api';
import { resolveDriveProxyThumbnailEndpoint } from '../../utils/mediaStreamHelpers';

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
 * 3) Graceful artwork fallback if both fail or video is non-Drive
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
  const [failed, setFailed] = useState(!initialSrc);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setSrc(video.thumbnailUrl || null);
    setTriedProxy(false);
    setFailed(!video.thumbnailUrl);
  }, [video.id, video.thumbnailUrl, video.driveFileId]);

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
