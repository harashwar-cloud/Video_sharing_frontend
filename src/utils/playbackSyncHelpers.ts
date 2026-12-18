export interface CalibratedTargetInput {
  currentTime: number;
  playing: boolean;
  updatedAtMs: number;
  clockOffsetMs?: number;
  playbackRate?: number;
  nowMs?: number;
}

/** Prefer the room/server duration so clients never use different local metadata. */
export function resolveAuthoritativeDuration(
  remoteDuration: number | undefined,
  localDuration: number | undefined,
): number {
  if (Number.isFinite(remoteDuration) && Number(remoteDuration) > 0) return Number(remoteDuration);
  if (Number.isFinite(localDuration) && Number(localDuration) > 0) return Number(localDuration);
  return 0;
}

/**
 * Compute server-clock-calibrated expected playback position and propagation latency.
 * Positive clockOffsetMs means server epoch is ahead of local Date.now().
 */
export function estimateCalibratedTargetTime({
  currentTime,
  playing,
  updatedAtMs,
  clockOffsetMs = 0,
  playbackRate = 1.0,
  nowMs = Date.now(),
}: CalibratedTargetInput): { targetTime: number; latencyMs: number; rate: number } {
  const rate = Number(playbackRate || 1.0);
  const baseTime = Math.max(0, Number(currentTime || 0));
  if (!playing) {
    return { targetTime: baseTime, latencyMs: 0, rate };
  }
  const estServerNow = nowMs + Number(clockOffsetMs || 0);
  const rawElapsedMs = Math.max(0, estServerNow - Number(updatedAtMs || nowMs));
  const elapsedSec = (rawElapsedMs / 1000) * rate;
  return {
    targetTime: baseTime + elapsedSec,
    latencyMs: Math.round(rawElapsedMs),
    rate,
  };
}

export function shouldAcceptSyncSequence(
  prevSeq: number | undefined,
  nextSeq: number | undefined,
  action?: string
): boolean {
  if (action === 'SYNC_STATE' || prevSeq === undefined || nextSeq === undefined) {
    return true;
  }
  return nextSeq >= prevSeq;
}

export function shouldPreserveSelectedLocalVideo(
  selectedLocalKey: string | null,
  activeVideoKey: string,
  hasObjectUrl: boolean
): boolean {
  return Boolean(selectedLocalKey && activeVideoKey && selectedLocalKey === activeVideoKey && hasObjectUrl);
}
