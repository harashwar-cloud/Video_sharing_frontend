import test from 'node:test';
import assert from 'node:assert/strict';

import { BrowserAudioSocketClient } from '../src/services/browserAudioSocket.ts';
import { BrowserSocketClient, BrowserVideoSocketClient } from '../src/services/browserSocket.ts';
import {
  estimateCalibratedTargetTime,
  shouldAcceptSyncSequence,
  shouldPreserveSelectedLocalVideo,
  resolveAuthoritativeDuration,
} from '../src/utils/playbackSyncHelpers.ts';

test('estimateCalibratedTargetTime cancels client-server clock skew accurately', () => {
  const serverUpdateAt = 1_700_000_000_000;
  // Local clock is 500ms BEHIND server clock -> clockOffsetMs = +500
  const skewedBehind = estimateCalibratedTargetTime({
    currentTime: 30,
    playing: true,
    updatedAtMs: serverUpdateAt,
    clockOffsetMs: 500,
    playbackRate: 1.0,
    nowMs: serverUpdateAt - 200, // 300ms real elapsed time
  });
  assert.equal(skewedBehind.latencyMs, 300);
  assert.ok(Math.abs(skewedBehind.targetTime - 30.3) < 1e-6);

  // Local clock is 60s AHEAD of server clock -> clockOffsetMs = -60_000
  const skewedAhead = estimateCalibratedTargetTime({
    currentTime: 30,
    playing: true,
    updatedAtMs: serverUpdateAt,
    clockOffsetMs: -60_000,
    playbackRate: 1.5,
    nowMs: serverUpdateAt + 62_000, // 2s real elapsed time
  });
  assert.equal(skewedAhead.latencyMs, 2000);
  assert.ok(Math.abs(skewedAhead.targetTime - 33.0) < 1e-6);

  // Paused state stays pinned without advancing
  const paused = estimateCalibratedTargetTime({
    currentTime: 42.5,
    playing: false,
    updatedAtMs: serverUpdateAt,
    clockOffsetMs: 500,
    nowMs: serverUpdateAt + 5000,
  });
  assert.equal(paused.targetTime, 42.5);
  assert.equal(paused.latencyMs, 0);
  assert.equal(paused.waitingForScheduledStart, false);

  // Coordinated scheduledStartAt future timestamp holds position until scheduled epoch arrives
  const pendingStart = estimateCalibratedTargetTime({
    currentTime: 120.0,
    playing: true,
    updatedAtMs: serverUpdateAt,
    scheduledStartAt: serverUpdateAt + 300,
    clockOffsetMs: 0,
    nowMs: serverUpdateAt + 100,
  });
  assert.equal(pendingStart.waitingForScheduledStart, true);
  assert.equal(pendingStart.scheduledDelayMs, 200);
  assert.equal(pendingStart.targetTime, 120.0);

  // Once scheduledStartAt passes, elapsed advances strictly from scheduledStartAt
  const afterStart = estimateCalibratedTargetTime({
    currentTime: 120.0,
    playing: true,
    updatedAtMs: serverUpdateAt,
    scheduledStartAt: serverUpdateAt + 300,
    clockOffsetMs: 0,
    nowMs: serverUpdateAt + 1300,
  });
  assert.equal(afterStart.waitingForScheduledStart, false);
  assert.ok(Math.abs(afterStart.targetTime - 121.0) < 1e-6);
});

test('shouldAcceptSyncSequence and shouldPreserveSelectedLocalVideo prevent regressions and self-wipe', () => {
  assert.equal(shouldAcceptSyncSequence(5, 6, 'PLAY'), true);
  assert.equal(shouldAcceptSyncSequence(5, 4, 'PAUSE'), false);
  assert.equal(shouldAcceptSyncSequence(5, 5, 'SEEK', 'op-a', 'op-a', 'SEEK'), false);
  assert.equal(shouldAcceptSyncSequence(5, 5, 'PLAY', 'op-a', 'op-a', 'SEEK'), true);
  // Explicit SYNC_STATE always allowed to re-baseline state
  assert.equal(shouldAcceptSyncSequence(5, 2, 'SYNC_STATE'), true);

  assert.equal(shouldPreserveSelectedLocalVideo('vid-99', 'vid-99', true), true);
  assert.equal(shouldPreserveSelectedLocalVideo('vid-99', 'vid-100', true), false);
  assert.equal(shouldPreserveSelectedLocalVideo('vid-99', 'vid-99', false), false);
  assert.equal(shouldPreserveSelectedLocalVideo(null, 'vid-99', true), false);
});

test('authoritative duration wins over local metadata and rejects invalid values', () => {
  assert.equal(resolveAuthoritativeDuration(120, 119.7), 120);
  assert.equal(resolveAuthoritativeDuration(0, 119.7), 119.7);
  assert.equal(resolveAuthoritativeDuration(Number.NaN, 0), 0);
});

test('BrowserAudioSocketClient ignores stale socket lifecycle callbacks and sends clientId', () => {
  const storage = new Map<string, string>([['token', 'jwt-test-token']]);
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, String(v)),
      removeItem: (k: string) => storage.delete(k),
      clear: () => storage.clear(),
    },
    configurable: true,
  });

  const createdSockets: any[] = [];
  class FakeWebSocket {
    static OPEN = 1;
    url: string;
    binaryType = 'blob';
    readyState = FakeWebSocket.OPEN;
    sent: string[] = [];
    closed = false;
    onopen: (() => void) | null = null;
    onmessage: ((ev: { data: any }) => void) | null = null;
    onclose: ((ev?: { code?: number }) => void) | null = null;
    onerror: (() => void) | null = null;

    constructor(url: string) {
      this.url = url;
      createdSockets.push(this);
    }

    send(data: string) {
      this.sent.push(data);
    }

    close() {
      this.closed = true;
      this.readyState = 3;
    }
  }

  Object.defineProperty(globalThis, 'WebSocket', { value: FakeWebSocket, configurable: true });

  const client = new BrowserAudioSocketClient('ROOMAB');
  let connEvents = 0;
  let disconnectEvents = 0;
  let errorEvents = 0;

  client.connect(
    'shared',
    {
      onConnectionChange: (c) => {
        if (c) connEvents += 1;
        else disconnectEvents += 1;
      },
      onError: () => {
        errorEvents += 1;
      },
    },
    'tab-client-1'
  );
  assert.equal(createdSockets.length, 1);
  const firstWs = createdSockets[0];

  // Trigger second connect while first socket is still open/pending -> supersedes first socket
  client.connect(
    'youtube',
    {
      onConnectionChange: (c) => {
        if (c) connEvents += 1;
        else disconnectEvents += 1;
      },
      onError: () => {
        errorEvents += 1;
      },
    },
    'tab-client-1'
  );
  assert.equal(createdSockets.length, 2);
  assert.equal(firstWs.closed, true);

  // Stale socket events MUST be ignored completely (no duplicate reconnect timers or error banners)
  firstWs.onopen?.();
  firstWs.onmessage?.({ data: JSON.stringify({ type: 'ERROR', message: 'stale' }) });
  firstWs.onerror?.();
  firstWs.onclose?.();
  assert.equal(firstWs.sent.length, 0);
  assert.equal(connEvents, 0);
  assert.equal(disconnectEvents, 0);
  assert.equal(errorEvents, 0);

  // Active second socket authenticates with clientId cleanly
  const secondWs = createdSockets[1];
  secondWs.onopen?.();
  assert.equal(secondWs.sent.length, 1);
  const auth = JSON.parse(secondWs.sent[0]);
  assert.equal(auth.type, 'AUTH');
  assert.equal(auth.clientId, 'tab-client-1');
  assert.equal(auth.mode, 'youtube');
  secondWs.onmessage?.({ data: JSON.stringify({ type: 'AUDIO_AUTH_OK', clientId: 'tab-client-1' }) });
  assert.equal(connEvents, 1);

  client.disconnect();
  assert.equal(secondWs.closed, true);

  // Transient close (1006) schedules reconnect, while terminal policy close (1008) stops permanently
  const transientIdx = createdSockets.length;
  const transientClient = new BrowserAudioSocketClient('ROOMAB');
  transientClient.connect('shared', {});
  createdSockets[transientIdx].onclose?.({ code: 1006 });
  assert.ok((transientClient as any).reconnectTimer !== null);
  transientClient.disconnect();
  assert.equal((transientClient as any).reconnectTimer, null);

  // Check policy close 1008 across audio, control, and video browser sockets
  const makeClient = (ctor: any, args: any[]) => {
    const before = createdSockets.length;
    const inst = new ctor(...args);
    inst.connect('shared', {});
    const sock = createdSockets[before];
    sock.onclose?.({ code: 1008 });
    assert.equal((inst as any).closedByUser, true);
    assert.equal((inst as any).reconnectTimer, null);
    inst.disconnect();
  };
  makeClient(BrowserAudioSocketClient, ['ROOMAB']);
  makeClient(BrowserSocketClient, ['ROOMAB']);
  makeClient(BrowserVideoSocketClient, ['ROOMAB']);
});
