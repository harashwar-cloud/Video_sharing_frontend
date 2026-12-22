export interface CalibratedTargetInput {
  currentTime: number;
  playing: boolean;
  updatedAtMs: number;
  clockOffsetMs?: number;
  playbackRate?: number;
  scheduledStartAt?: number | null;
  nowMs?: number;
}

export interface CalibratedTargetResult {
  targetTime: number;
  latencyMs: number;
  rate: number;
  waitingForScheduledStart: boolean;
  scheduledDelayMs: number;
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
 * Compute server-clock-calibrated expected playback position, propagation latency,
 * and coordinated scheduled start delay.
 * Positive clockOffsetMs means server epoch is ahead of local Date.now().
 */
export function estimateCalibratedTargetTime({
  currentTime,
  playing,
  updatedAtMs,
  clockOffsetMs = 0,
  playbackRate = 1.0,
  scheduledStartAt = null,
  nowMs = Date.now(),
}: CalibratedTargetInput): CalibratedTargetResult {
  const rate = Number(playbackRate || 1.0);
  const baseTime = Math.max(0, Number(currentTime || 0));
  if (!playing) {
    return {
      targetTime: baseTime,
      latencyMs: 0,
      rate,
      waitingForScheduledStart: false,
      scheduledDelayMs: 0,
    };
  }
  const estServerNow = nowMs + Number(clockOffsetMs || 0);
  const schedStart = typeof scheduledStartAt === 'number' && Number.isFinite(scheduledStartAt) ? scheduledStartAt : null;
  if (schedStart !== null && schedStart > estServerNow) {
    return {
      targetTime: baseTime,
      latencyMs: Math.round(Math.max(0, estServerNow - Number(updatedAtMs || nowMs))),
      rate,
      waitingForScheduledStart: true,
      scheduledDelayMs: Math.round(Math.min(5000, schedStart - estServerNow)),
    };
  }
  const originServerMs =
    schedStart !== null && schedStart > Number(updatedAtMs || 0)
      ? schedStart
      : Number(updatedAtMs || nowMs);
  const rawElapsedMs = Math.max(0, estServerNow - originServerMs);
  const elapsedSec = (rawElapsedMs / 1000) * rate;
  return {
    targetTime: baseTime + elapsedSec,
    latencyMs: Math.round(Math.max(0, estServerNow - Number(updatedAtMs || nowMs))),
    rate,
    waitingForScheduledStart: false,
    scheduledDelayMs: 0,
  };
}

export function shouldAcceptSyncSequence(
  prevSeq: number | undefined,
  nextSeq: number | undefined,
  action?: string,
  prevOpId?: string | null,
  nextOpId?: string | null,
  prevAction?: string
): boolean {
  if (action === 'SYNC_STATE' || prevSeq === undefined || nextSeq === undefined) {
    return true;
  }
  if (nextSeq < prevSeq) {
    return false;
  }
  if (
    nextSeq === prevSeq &&
    prevOpId &&
    nextOpId &&
    prevOpId === nextOpId &&
    prevAction &&
    prevAction === action
  ) {
    return false;
  }
  return true;
}

export function shouldPreserveSelectedLocalVideo(
  selectedLocalKey: string | null,
  activeVideoKey: string,
  hasObjectUrl: boolean
): boolean {
  return Boolean(selectedLocalKey && activeVideoKey && selectedLocalKey === activeVideoKey && hasObjectUrl);
}
