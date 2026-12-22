import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';

interface AuthorizedThumbnailProps {
  thumbnailUrl?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallback: React.ReactNode;
}

function toApiEndpointPath(rawUrl: string): string | null {
  const clean = (rawUrl || '').trim();
  if (!clean) return null;
  if (clean.startsWith('blob:') || clean.startsWith('data:')) return null;
  if (clean.startsWith('/api/')) return clean.slice(4);
  if (clean.startsWith('/public-library/')) return clean;
  try {
    const parsed = new URL(clean);
    if (parsed.pathname.startsWith('/api/public-library/')) {
      return `${parsed.pathname.slice(4)}${parsed.search}`;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Fetches Movbee backend-proxied thumbnails using Authorization headers cleanly
 * so <img> elements never emit 401 requests or expose raw Drive URLs.
 */
export const AuthorizedThumbnail: React.FC<AuthorizedThumbnailProps> = ({
  thumbnailUrl,
  alt,
  className = 'h-full w-full object-cover',
  loading = 'lazy',
  fallback,
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setFailed(false);

    if (!thumbnailUrl) {
      setResolvedSrc(null);
      return;
    }

    const endpoint = toApiEndpointPath(thumbnailUrl);
    if (!endpoint) {
      setResolvedSrc(thumbnailUrl);
      return;
    }

    setResolvedSrc(null);
    api
      .fetchAuthorizedBlobUrl(endpoint)
      .then((blobUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdBlobUrl = blobUrl;
        setResolvedSrc(blobUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [thumbnailUrl]);

  if (!thumbnailUrl || failed || !resolvedSrc) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      loading={loading}
      onError={() => setFailed(true)}
    />
  );
};
