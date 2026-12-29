import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  computeYouTubeDriftDecision,
  describeYouTubePlayerError,
  formatYouTubeClock,
  mergeYouTubeSyncSignal,
  parseYouTubeInputClient,
} from '../src/utils/youtubeSyncHelpers.ts';

test('parseYouTubeInputClient accepts official IDs/URLs and rejects unsafe schemes or hosts', () => {
  assert.deepEqual(parseYouTubeInputClient('aqz-KE-bpKQ'), {
    videoId: 'aqz-KE-bpKQ',
    playlistId: null,
    normalizedInput: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
  });
  assert.equal(
    parseYouTubeInputClient('https://youtu.be/dQw4w9WgXcQ?t=42')?.videoId,
    'dQw4w9WgXcQ'
  );
  assert.equal(
    parseYouTubeInputClient('https://www.youtube.com/shorts/dQw4w9WgXcQ')?.videoId,
    'dQw4w9WgXcQ'
  );
  assert.equal(
    parseYouTubeInputClient('https://www.youtube.com/playlist?list=PL1234567890ABCDEF')?.playlistId,
    'PL1234567890ABCDEF'
  );

  for (const bad of [
    '',
    'http://www.youtube.com/watch?v=aqz-KE-bpKQ',
    'https://youtube.com.evil.com/watch?v=aqz-KE-bpKQ',
    'https://user:pass@www.youtube.com/watch?v=aqz-KE-bpKQ',
    'https://www.youtube.com:8443/watch?v=aqz-KE-bpKQ',
    'javascript:alert(1)',
  ]) {
    assert.equal(parseYouTubeInputClient(bad), null, `Expected rejection for ${bad}`);
  }
});

test('formatYouTubeClock formats minutes and hours deterministically', () => {
  assert.equal(formatYouTubeClock(0), '0:00');
  assert.equal(formatYouTubeClock(65.9), '1:05');
  assert.equal(formatYouTubeClock(3723), '1:02:03');
  assert.equal(formatYouTubeClock(-5), '0:00');
});

test('computeYouTubeDriftDecision enforces tight sync, gentle rate nudge, and catch-up seek', () => {
  // Small drift (< 0.32s) -> no seek, normal rate
  const okDecision = computeYouTubeDriftDecision({
    localTime: 30.0,
    targetTime: 30.15,
    localPlaying: true,
    remotePlaying: true,
    localRate: 1,
    remoteRate: 1,
  });
  assert.equal(okDecision.shouldSeek, false);
  assert.equal(okDecision.playStateAction, null);
  assert.equal(okDecision.targetRate, 1);

  // Moderate lag (0.55s) -> gentle discrete rate step up without hard seek
  const nudgeDecision = computeYouTubeDriftDecision({
    localTime: 30.0,
    targetTime: 30.55,
    localPlaying: true,
    remotePlaying: true,
    localRate: 1,
    remoteRate: 1,
    availableRates: [0.5, 0.75, 1, 1.25, 1.5, 2],
  });
  assert.equal(nudgeDecision.shouldSeek, false);
  assert.equal(nudgeDecision.targetRate, 1.25);

  // Large drift (>= 0.85s) -> catch-up seek & state alignment
  const seekDecision = computeYouTubeDriftDecision({
    localTime: 10.0,
    targetTime: 14.2,
    localPlaying: false,
    remotePlaying: true,
    localRate: 1,
    remoteRate: 1,
  });
  assert.equal(seekDecision.shouldSeek, true);
  assert.equal(seekDecision.targetTime, 14.2);
  assert.equal(seekDecision.playStateAction, 'play');
});

test('mergeYouTubeSyncSignal prevents out-of-order regressions and handles YT_CLEAR / SYNC_STATE', () => {
  const initial = mergeYouTubeSyncSignal(null, {
    action: 'YT_LOAD',
    videoId: 'aqz-KE-bpKQ',
    canonicalUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    embedUrl: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
    title: 'Big Buck Bunny',
    playing: false,
    currentTime: 0,
    playbackRate: 1,
    revision: 1,
    syncSeq: 1,
    operationId: 'op_1',
  });
  assert.ok(initial);
  assert.equal(initial.syncSeq, 1);

  const played = mergeYouTubeSyncSignal(initial, {
    action: 'YT_PLAY',
    playing: true,
    currentTime: 18.5,
    revision: 1,
    syncSeq: 3,
    operationId: 'op_3',
    controllerUsername: 'host_user',
  });
  assert.ok(played);
  assert.equal(played.playing, true);
  assert.equal(played.syncSeq, 3);

  // Out-of-order sequence (2 < 3) is ignored
  const stale = mergeYouTubeSyncSignal(played, {
    action: 'YT_PAUSE',
    playing: false,
    currentTime: 2.0,
    revision: 1,
    syncSeq: 2,
    operationId: 'op_2',
  });
  assert.equal(stale?.playing, true);
  assert.equal(stale?.syncSeq, 3);

  // Duplicate seq+opId is ignored
  const dup = mergeYouTubeSyncSignal(played, {
    action: 'YT_PLAY',
    playing: true,
    currentTime: 99.0,
    revision: 1,
    syncSeq: 3,
    operationId: 'op_3',
  });
  assert.equal(dup?.currentTime, 18.5);

  // YT_CLEAR clears state cleanly
  assert.equal(mergeYouTubeSyncSignal(played, { action: 'YT_CLEAR' }), null);
});

test('YouTubeSyncPanel and youtubeSyncHelpers contain zero screen-capture APIs', () => {
  const forbidden = /(getDisplayMedia|getUserMedia|MediaRecorder|captureStream|desktopCapture|tabCapture)/;
  for (const rel of [
    'src/utils/youtubeSyncHelpers.ts',
    'src/components/room/YouTubeSyncPanel.tsx',
  ]) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(
      forbidden.test(content),
      false,
      `${rel} must not contain screen sharing or recording APIs`,
    );
  }
  assert.match(describeYouTubePlayerError(150), /disabled embedded playback/i);
});
