import type { MediaVideoItem } from '../../context/MediaPlaybackContext';

export const formatMediaDuration = (seconds?: number | null): string => {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export const formatMediaSize = (bytes?: number | null): string => {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export const formatMediaDate = (isoDate?: string | null): string => {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const getVideoSourceMeta = (
  source?: string
): { label: string; accentClass: string; badgeTone: 'info' | 'brand' | 'neutral' } => {
  const normalized = (source || 'upload').toLowerCase();
  if (normalized === 'public_library') {
    return {
      label: 'Public Library',
      accentClass: 'bg-[#2563EB]/15 text-[#93C5FD] border-[#2563EB]/30',
      badgeTone: 'info',
    };
  }
  if (normalized === 'drive') {
    return {
      label: 'Google Drive',
      accentClass: 'bg-[#8B5CF6]/15 text-[#C4B5FD] border-[#8B5CF6]/30',
      badgeTone: 'info',
    };
  }
  if (normalized === 'local') {
    return {
      label: 'Local File',
      accentClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      badgeTone: 'neutral',
    };
  }
  return {
    label: 'Uploaded',
    accentClass: 'bg-[#E11D48]/15 text-[#FDA4AF] border-[#E11D48]/30',
    badgeTone: 'brand',
  };
};

export const getVideoSubtitleLine = (video: Pick<MediaVideoItem, 'resolution' | 'size' | 'uploadDate'>): string => {
  const parts: string[] = [];
  if (video.resolution) parts.push(video.resolution);
  const size = formatMediaSize(video.size);
  if (size) parts.push(size);
  const date = formatMediaDate(video.uploadDate);
  if (date) parts.push(date);
  return parts.join(' • ');
};

/**
 * Return a shallow copy of media items shuffled with Fisher-Yates.
 */
export function shuffleMediaItems<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

/**
 * Return the next item in a featured playlist when preview playback advances.
 */
export function getNextPlaylistVideo<T extends { id: string | number }>(
  playlist: readonly T[],
  currentId?: string | number | null
): T | null {
  if (playlist.length < 2) return null;
  const currentIndex = playlist.findIndex((item) => String(item.id) === String(currentId ?? ''));
  return playlist[(currentIndex + 1) % playlist.length] || null;
}
