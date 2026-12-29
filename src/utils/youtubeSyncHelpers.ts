import { shouldAcceptSyncSequence } from './playbackSyncHelpers.ts';

export type YouTubeSyncAction =
  | 'YT_LOAD'
  | 'YT_PLAY'
  | 'YT_PAUSE'
  | 'YT_SEEK'
  | 'YT_RATE'
  | 'YT_HEARTBEAT'
  | 'YT_CLEAR';

export interface YouTubeSyncState {
  videoId: string | null;
  playlistId: string | null;
  canonicalUrl: string;
  embedUrl: string;
  embedOrigin: string;
  title: string;
  playing: boolean;
  currentTime: number;
  playbackRate: number;
  duration: number;
  updatedBy?: string | null;
  updatedAt?: string | null;
  updatedAtMs: number;
  serverTimestamp?: number;
  revision: number;
  syncSeq: number;
  operationId?: string | null;
  scheduledStartAt?: number | null;
  lastAction?: string;
}

export interface YouTubeDriftDecision {
  shouldSeek: boolean;
  targetTime: number;
  playStateAction: 'play' | 'pause' | null;
  targetRate: number;
  absDrift: number;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_RE = /^[A-Za-z0-9_-]{10,64}$/;
const YOUTUBE_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export function parseYouTubeInputClient(rawInput: string): {
  videoId: string | null;
  playlistId: string | null;
  normalizedInput: string;
} | null {
  const candidate = (rawInput || '').trim();
  if (!candidate || candidate.length > 2048) return null;
  for (let i = 0; i < candidate.length; i += 1) {
    const code = candidate.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  if (YOUTUBE_ID_RE.test(candidate)) {
    return {
      videoId: candidate,
      playlistId: null,
      normalizedInput: `https://www.youtube.com/watch?v=${candidate}`,
    };
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase();
    if (!YOUTUBE_ALLOWED_HOSTS.has(host)) return null;

    const segments = parsed.pathname.split('/').filter(Boolean);
    const vParam = parsed.searchParams.get('v');
    const listParam = parsed.searchParams.get('list');
    let videoId: string | null = null;
    let playlistId: string | null = null;

    if ((host === 'youtu.be' || host === 'www.youtu.be') && segments[0] && YOUTUBE_ID_RE.test(segments[0])) {
      videoId = segments[0];
    } else if (segments[0] === 'watch' && vParam && YOUTUBE_ID_RE.test(vParam)) {
      videoId = vParam;
    } else if (
      ['embed', 'shorts', 'live', 'v'].includes((segments[0] || '').toLowerCase()) &&
      segments[1]
    ) {
      if (segments[0].toLowerCase() === 'embed' && segments[1] === 'videoseries' && listParam && YOUTUBE_PLAYLIST_RE.test(listParam)) {
        playlistId = listParam;
      } else if (YOUTUBE_ID_RE.test(segments[1])) {
        videoId = segments[1];
      }
    } else if (vParam && YOUTUBE_ID_RE.test(vParam)) {
      videoId = vParam;
    }

    if (listParam && YOUTUBE_PLAYLIST_RE.test(listParam)) {
      playlistId = listParam;
    }
    if (!videoId && !playlistId) return null;
    return {
      videoId,
      playlistId,
      normalizedInput: parsed.toString(),
    };
  } catch {
    return null;
  }
}

export function formatYouTubeClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

export function computeYouTubeDriftDecision(params: {
  localTime: number;
  targetTime: number;
  localPlaying: boolean;
  remotePlaying: boolean;
  localRate: number;
  remoteRate: number;
  forceSeek?: boolean;
  availableRates?: number[];
}): YouTubeDriftDecision {
  const safeTarget = Math.max(0, Number(params.targetTime || 0));
  const safeLocal = Math.max(0, Number(params.localTime || 0));
  const diff = safeTarget - safeLocal;
  const absDrift = Math.abs(diff);
  const baseRate = Math.max(0.25, Math.min(2.0, Number(params.remoteRate || 1)));

  const shouldSeek = Boolean(params.forceSeek) || absDrift >= 0.85;
  let playStateAction: 'play' | 'pause' | null = null;
  if (params.remotePlaying && !params.localPlaying) {
    playStateAction = 'play';
  } else if (!params.remotePlaying && params.localPlaying) {
    playStateAction = 'pause';
  }

  let targetRate = baseRate;
  if (!shouldSeek && params.remotePlaying && absDrift >= 0.32 && absDrift < 0.85) {
    const rates = (params.availableRates && params.availableRates.length > 0
      ? params.availableRates
      : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
    ).slice().sort((a, b) => a - b);
    if (diff > 0) {
      const faster = rates.find((r) => r > baseRate + 0.05 && r <= baseRate + 0.3);
      if (faster !== undefined) targetRate = faster;
    } else {
      const slower = rates
        .slice()
        .reverse()
        .find((r) => r < baseRate - 0.05 && r >= baseRate - 0.3);
      if (slower !== undefined) targetRate = slower;
    }
  }

  return {
    shouldSeek,
    targetTime: Number(safeTarget.toFixed(2)),
    playStateAction,
    targetRate,
    absDrift: Number(absDrift.toFixed(3)),
  };
}

export function mergeYouTubeSyncSignal(
  prev: YouTubeSyncState | null,
  signal: Record<string, any> | null | undefined
): YouTubeSyncState | null {
  if (!signal || typeof signal !== 'object') return prev;
  const action = String(signal.action || '');
  if (action === 'YT_CLEAR') {
    return null;
  }

  const nextRevision = Number(signal.revision || prev?.revision || 1);
  const incomingVideoId =
    signal.videoId !== undefined ? (signal.videoId ? String(signal.videoId) : null) : prev?.videoId ?? null;
  const incomingPlaylistId =
    signal.playlistId !== undefined
      ? (signal.playlistId ? String(signal.playlistId) : null)
      : prev?.playlistId ?? null;

  if (!incomingVideoId && !incomingPlaylistId && !signal.canonicalUrl && !prev?.canonicalUrl) {
    return null;
  }

  const sameMediaRevision =
    Boolean(prev) &&
    prev!.revision === nextRevision &&
    prev!.videoId === incomingVideoId &&
    prev!.playlistId === incomingPlaylistId;

  const nextSeq = typeof signal.syncSeq === 'number' ? signal.syncSeq : prev?.syncSeq;
  const nextOpId = typeof signal.operationId === 'string' ? signal.operationId : null;

  if (
    action !== 'YT_LOAD' &&
    action !== 'SYNC_STATE' &&
    sameMediaRevision &&
    (!shouldAcceptSyncSequence(
      prev?.syncSeq,
      nextSeq,
      action,
      prev?.operationId,
      nextOpId,
      prev?.lastAction
    ) ||
      (prev?.syncSeq !== undefined &&
        nextSeq === prev.syncSeq &&
        Boolean(prev?.operationId) &&
        Boolean(nextOpId) &&
        prev?.operationId === nextOpId))
  ) {
    return prev;
  }

  return {
    videoId: incomingVideoId,
    playlistId: incomingPlaylistId,
    canonicalUrl: String(signal.canonicalUrl || prev?.canonicalUrl || ''),
    embedUrl: String(signal.embedUrl || prev?.embedUrl || ''),
    embedOrigin: String(signal.embedOrigin || prev?.embedOrigin || 'https://www.youtube-nocookie.com'),
    title: String(signal.title || prev?.title || 'YouTube Video'),
    playing: signal.playing !== undefined ? Boolean(signal.playing) : Boolean(prev?.playing),
    currentTime:
      typeof signal.currentTime === 'number' && Number.isFinite(signal.currentTime)
        ? Math.max(0, signal.currentTime)
        : Number(prev?.currentTime || 0),
    playbackRate:
      typeof signal.playbackRate === 'number' && Number.isFinite(signal.playbackRate)
        ? Math.max(0.25, Math.min(2.0, signal.playbackRate))
        : Number(prev?.playbackRate || 1),
    duration:
      typeof signal.duration === 'number' && Number.isFinite(signal.duration) && signal.duration > 0
        ? signal.duration
        : Number(prev?.duration || 0),
    updatedBy:
      typeof signal.controllerUsername === 'string'
        ? signal.controllerUsername
        : typeof signal.updatedBy === 'string'
          ? signal.updatedBy
          : typeof signal.sender === 'string'
            ? signal.sender
            : prev?.updatedBy ?? null,
    updatedAt: typeof signal.updatedAt === 'string' ? signal.updatedAt : prev?.updatedAt ?? null,
    updatedAtMs: Number(signal.updatedAtMs || signal.serverTimestamp || Date.now()),
    serverTimestamp:
      typeof signal.serverTimestamp === 'number' ? signal.serverTimestamp : prev?.serverTimestamp,
    revision: nextRevision,
    syncSeq: typeof nextSeq === 'number' ? nextSeq : 1,
    operationId: nextOpId ?? prev?.operationId ?? null,
    scheduledStartAt:
      typeof signal.scheduledStartAt === 'number' ? signal.scheduledStartAt : null,
    lastAction: action || prev?.lastAction,
  };
}

export function describeYouTubePlayerError(errorCode: number): string {
  switch (Number(errorCode)) {
    case 2:
      return 'Invalid YouTube video ID or playback parameter.';
    case 5:
      return 'Your browser HTML5 player encountered an error loading this YouTube video.';
    case 100:
      return 'This YouTube video was removed or marked private.';
    case 101:
    case 150:
      return 'The channel owner has disabled embedded playback for this video on external sites.';
    default:
      return 'YouTube IFrame player could not load this video.';
  }
}
