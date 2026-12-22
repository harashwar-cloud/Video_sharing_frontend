import test from 'node:test';
import assert from 'node:assert/strict';

import { GoogleDrivePlaybackProvider } from '../src/services/playbackProviders/GoogleDrivePlaybackProvider.ts';
import { RoomSocketClient } from '../src/services/websocket.ts';
import { computeSyncAdjustment } from '../src/utils/googleDriveHelpers.ts';
import { estimateCalibratedTargetTime } from '../src/utils/playbackSyncHelpers.ts';

test('GoogleDrivePlaybackProvider seedSession reuses hostPlayback without duplicate createSession call', async () => {
  let fetchCount = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetchCount += 1;
    return new Response(JSON.stringify({ released: true }), { status: 200 });
  }) as typeof fetch;

  try {
    const provider = new GoogleDrivePlaybackProvider();
    const descriptor = provider.seedSession({
      sessionId: 'pb_host_seeded_1',
      provider: 'google_drive',
      fileId: 'FILE_SEEDED_01',
      fileName: 'Movie.mp4',
      mimeType: 'video/mp4',
      fileSize: 1024 * 1024 * 20,
      durationSeconds: 300,
      resolution: '1920x1080',
      playbackMethod: 'backend_range_stream',
      connectionMode: 'oauth',
      isPublicAccess: false,
      supportsRange: true,
      adaptiveSupported: false,
      adaptiveManifestType: null,
      qualities: [{ id: 'original', label: 'Original (1080p)', adaptive: false }],
      streamUrl: '/api/google-drive/playback/pb_host_seeded_1/stream',
      manifestUrl: null,
      directMediaUrl: null,
      previewUrl: 'https://drive.google.com/file/d/FILE_SEEDED_01/preview',
      compatibilityWarning: null,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    assert.equal(provider.getActiveSessionId(), 'pb_host_seeded_1');
    assert.equal(descriptor.mediaUrl, '/api/google-drive/playback/pb_host_seeded_1/stream');
    assert.equal(descriptor.usesPreviewFallback, false);
    assert.equal(fetchCount, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('two simulated participants converge within 100ms under clock skew and coordinated seek barriers', () => {
  const serverBaseTime = 240.0;
  const serverBroadcastAt = 1_700_500_000_000;
  const scheduledStartAt = serverBroadcastAt + 200;

  // Participant A has local clock 450ms behind server (+450ms offset)
  const calcA = estimateCalibratedTargetTime({
    currentTime: serverBaseTime,
    playing: true,
    updatedAtMs: serverBroadcastAt,
    scheduledStartAt,
    clockOffsetMs: 450,
    nowMs: serverBroadcastAt + 1750, // actual server time = +2200 -> 2.0s past scheduledStartAt
  });
  // Participant B has local clock 1200ms ahead of server (-1200ms offset)
  const calcB = estimateCalibratedTargetTime({
    currentTime: serverBaseTime,
    playing: true,
    updatedAtMs: serverBroadcastAt,
    scheduledStartAt,
    clockOffsetMs: -1200,
    nowMs: serverBroadcastAt + 3400, // actual server time = +2200 -> 2.0s past scheduledStartAt
  });

  assert.ok(Math.abs(calcA.targetTime - 242.0) < 1e-6);
  assert.ok(Math.abs(calcB.targetTime - 242.0) < 1e-6);
  assert.equal(computeSyncAdjustment(calcA.targetTime, calcB.targetTime, true).type, 'none');
});

test('RoomSocketClient clock calibration replaces startup RTT outlier and rejects high-jitter spikes', () => {
  const client = new RoomSocketClient('TESTRM');
  const sample = (serverTimestampMs: number, rttMs?: number) =>
    (client as any).updateClockOffsetSample(serverTimestampMs, rttMs);

  // True clock skew is +100ms (server is 100ms ahead of client)
  const now1 = Date.now();
  // Noisy startup sample: 2400ms RTT arrives delayed -> biased raw offset
  sample(now1 - 900, 2400);
  assert.equal(client.getRttMs(), 2400);

  // Clean 10ms RTT sample arrives next -> snaps directly instead of averaging against startup outlier
  const now2 = Date.now();
  sample(now2 + 100 - 5, 10);
  assert.equal(client.getRttMs(), 10);
  assert.ok(Math.abs(client.getClockOffsetMs() - 100) <= 20);

  // High-RTT spike (900ms > max(400, 10*3)) is rejected completely
  const offsetBeforeSpike = client.getClockOffsetMs();
  sample(Date.now() + 2500, 900);
  assert.equal(client.getRttMs(), 10);
  assert.equal(client.getClockOffsetMs(), offsetBeforeSpike);

  // Uncalibrated 1-way timestamp without RTT does not perturb RTT-calibrated clock offset
  sample(Date.now() + 1800);
  assert.equal(client.getClockOffsetMs(), offsetBeforeSpike);

  // Moderate startup congestion (180ms) is also snapped cleanly by a subsequent sub-100ms RTT sample
  const client2 = new RoomSocketClient('TESTRM2');
  (client2 as any).updateClockOffsetSample(Date.now() - 400, 180);
  (client2 as any).updateClockOffsetSample(Date.now() + 50 - 8, 16);
  assert.equal(client2.getRttMs(), 16);
  assert.ok(Math.abs(client2.getClockOffsetMs() - 50) <= 20);
});

test('GoogleDrivePlaybackProvider seedSession preserves seeded session when concurrent createSession is aborted', async () => {
  const origFetch = globalThis.fetch;
  const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Partial<Storage> }).localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
  let markFetchStarted!: () => void;
  const fetchStarted = new Promise<void>((resolve) => {
    markFetchStarted = resolve;
  });

  globalThis.fetch = ((_input: unknown, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      markFetchStarted();
      const rejectAbort = () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      };
      if (init?.signal?.aborted) {
        rejectAbort();
        return;
      }
      init?.signal?.addEventListener('abort', rejectAbort, { once: true });
    })) as typeof fetch;

  try {
    const provider = new GoogleDrivePlaybackProvider();
    const pendingCreate = provider.createSession({ fileId: 'FILE_RACE_01', roomCode: 'RACE1' });
    await fetchStarted;
    const seeded = provider.seedSession({
      sessionId: 'pb_host_race_win',
      provider: 'google_drive',
      fileId: 'FILE_RACE_01',
      fileName: 'Movie.mp4',
      mimeType: 'video/mp4',
      fileSize: 1024 * 1024 * 20,
      durationSeconds: 300,
      resolution: '1920x1080',
      playbackMethod: 'backend_range_stream',
      connectionMode: 'public_api',
      isPublicAccess: true,
      supportsRange: true,
      adaptiveSupported: false,
      adaptiveManifestType: null,
      qualities: [{ id: 'original', label: 'Original (1080p)', adaptive: false }],
      streamUrl: '/api/google-drive/playback/pb_host_race_win/stream',
      manifestUrl: null,
      directMediaUrl: null,
      previewUrl: 'https://drive.google.com/file/d/FILE_RACE_01/preview',
      compatibilityWarning: null,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    await assert.rejects(pendingCreate, (err: Error) => err.name === 'AbortError');
    assert.equal(provider.getActiveSessionId(), 'pb_host_race_win');
    assert.equal(seeded.mediaUrl, '/api/google-drive/playback/pb_host_race_win/stream');
  } finally {
    globalThis.fetch = origFetch;
    if (origLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = origLocalStorage;
    }
  }
});
