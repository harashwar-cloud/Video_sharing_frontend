import { getToken } from './api.ts';
import type { BrowserSessionMode } from './browserSocket.ts';

export interface BrowserAudioPacket {
  seq: number;
  tsMs: number;
  opusData: Uint8Array;
}

export type AudioPlaybackStatus = 'connecting' | 'connected' | 'blocked' | 'muted' | 'unsupported' | 'disconnected';

export interface AudioPlayerStats {
  bufferedMs: number;
  targetMs: number;
  jitterMs: number;
  underrunBlocks: number;
  stallEvents: number;
  trimmedSamples: number;
  droppedSeqPackets: number;
  decodedPackets: number;
  playing: boolean;
}

const WORKLET_PROCESSOR_CODE = `
class SyncStreamAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = 240000; // 5.0s stereo @ 48kHz (supports up to ~3.2s smooth video buffer)
    this.leftBuf = new Float32Array(this.capacity);
    this.rightBuf = new Float32Array(this.capacity);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.count = 0;
    this.targetSamples = 2160; // 45ms initial low-latency adaptive target
    this.maxBufferedSamples = 24000; // 500ms ceiling permits intentional A/V sync delay without false trims
    this.underrunBlocks = 0;
    this.totalUnderrunBlocks = 0;
    this.stallEvents = 0;
    this.trimmedSamples = 0;
    this.excessStreak = 0;
    this.blocksSinceReport = 0;
    this.trimCooldownPkts = 0;
    this.playing = false;
    this.lastL = 0;
    this.lastR = 0;
    this.fadeInTotal = 96; // 2ms click-free fade-in on start/resume
    this.fadeInRemain = 0;

    this.port.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'reset') {
        this.readIdx = 0;
        this.writeIdx = 0;
        this.count = 0;
        this.underrunBlocks = 0;
        this.excessStreak = 0;
        this.trimCooldownPkts = 0;
        this.playing = false;
        this.lastL = 0;
        this.lastR = 0;
        this.fadeInRemain = this.fadeInTotal;
        return;
      }
      if (msg.type === 'config') {
        const t = Number(msg.targetSamples);
        if (Number.isFinite(t)) {
          this.targetSamples = Math.max(2160, Math.min(192000, Math.round(t)));
          this.maxBufferedSamples = Math.min(228000, Math.max(this.targetSamples + 9600, 28800));
          if (msg.allowHold && this.playing && this.count + 1440 < this.targetSamples) {
            this.playing = false;
            this.fadeInRemain = this.fadeInTotal;
          }
        }
        return;
      }
      if (msg.type === 'trim_to_target') {
        const explicitKeep = Number(msg.keepSamples);
        const keep = Number.isFinite(explicitKeep) && explicitKeep >= 2160
          ? Math.round(explicitKeep)
          : this.targetSamples + 960;
        if (this.count > keep) {
          const excess = this.count - keep;
          const maxStep = excess > 24000 ? excess : Math.min(excess, 960);
          this._trimOldest(maxStep);
        }
        return;
      }
      if (msg.type === 'stats') {
        this.port.postMessage({
          type: 'stats_reply',
          count: this.count,
          bufferedMs: +(this.count / 48).toFixed(2),
          targetMs: +(this.targetSamples / 48).toFixed(2),
          underrunBlocks: this.totalUnderrunBlocks,
          stallEvents: this.stallEvents,
          trimmedSamples: this.trimmedSamples,
          playing: this.playing,
        });
        return;
      }
      if (msg.type === 'pcm') {
        const l = msg.left;
        const r = msg.right;
        const n = l.length;
        if (!n) return;

        // Soft catch-up trim down to (target + 50ms cushion) if hard ceiling exceeded
        if (this.count + n > this.maxBufferedSamples) {
          const keep = Math.min(this.maxBufferedSamples, this.targetSamples + 2400);
          const drop = Math.max(0, this.count + n - keep);
          if (drop > 0 && this.count > 0) {
            this._trimOldest(drop);
            this._crossfadeBoundary(l, r, n);
          }
          this.excessStreak = 0;
        } else if (this.playing && this.count > this.targetSamples + 1920) {
          // Smooth micro-convergence: shave 3ms (144 samples) every 3 packets once excess > 40ms persists
          this.excessStreak++;
          if (this.excessStreak >= 15) {
            if (this.trimCooldownPkts <= 0) {
              const drop = Math.min(144, this.count - (this.targetSamples + 960));
              if (drop > 0) {
                this._trimOldest(drop);
                this._crossfadeBoundary(l, r, n);
              }
              this.trimCooldownPkts = 3;
            } else {
              this.trimCooldownPkts--;
            }
          }
        } else {
          this.excessStreak = 0;
          this.trimCooldownPkts = 0;
        }

        if (n >= this.capacity) {
          const start = n - this.capacity;
          this.leftBuf.set(l.subarray(start));
          this.rightBuf.set(r.subarray(start));
          this.readIdx = 0;
          this.writeIdx = 0;
          this.count = this.capacity;
        } else {
          if (this.count + n > this.capacity) {
            this._trimOldest(this.count + n - this.capacity);
          }
          const first = Math.min(n, this.capacity - this.writeIdx);
          this.leftBuf.set(l.subarray(0, first), this.writeIdx);
          this.rightBuf.set(r.subarray(0, first), this.writeIdx);
          if (n > first) {
            const rem = n - first;
            this.leftBuf.set(l.subarray(first), 0);
            this.rightBuf.set(r.subarray(first), 0);
            this.writeIdx = rem;
          } else {
            this.writeIdx = (this.writeIdx + first) % this.capacity;
          }
          this.count += n;
        }

        if (!this.playing && this.count >= this.targetSamples) {
          this.playing = true;
          this.underrunBlocks = 0;
          this.fadeInRemain = this.fadeInTotal;
        }
      }
    };
  }

  _trimOldest(dropCount) {
    const actualDrop = Math.min(dropCount, this.count);
    if (actualDrop <= 0) return;
    this.readIdx = (this.readIdx + actualDrop) % this.capacity;
    this.count -= actualDrop;
    this.trimmedSamples += actualDrop;
  }

  _crossfadeBoundary(l, r, n) {
    if (this.count <= 0 || n <= 0) return;
    const boundaryIdx = (this.writeIdx - 1 + this.capacity) % this.capacity;
    const prevL = this.leftBuf[boundaryIdx];
    const prevR = this.rightBuf[boundaryIdx];
    const xfade = Math.min(32, n);
    for (let i = 0; i < xfade; i++) {
      const alpha = (i + 1) / (xfade + 1);
      l[i] = prevL * (1 - alpha) + l[i] * alpha;
      r[i] = prevR * (1 - alpha) + r[i] * alpha;
    }
  }

  _readSamples(outL, outR, offset, take) {
    const first = Math.min(take, this.capacity - this.readIdx);
    outL.set(this.leftBuf.subarray(this.readIdx, this.readIdx + first), offset);
    if (outR) {
      outR.set(this.rightBuf.subarray(this.readIdx, this.readIdx + first), offset);
    }
    if (take > first) {
      const rem = take - first;
      outL.set(this.leftBuf.subarray(0, rem), offset + first);
      if (outR) {
        outR.set(this.rightBuf.subarray(0, rem), offset + first);
      }
      this.readIdx = rem;
    } else {
      this.readIdx = (this.readIdx + first) % this.capacity;
    }
    this.count -= take;
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const outR = out.length > 1 ? out[1] : null;
    const frames = outL.length;

    if (!this.playing) {
      outL.fill(0);
      if (outR) outR.fill(0);
      return true;
    }

    if (this.count < frames) {
      this.underrunBlocks++;
      this.totalUnderrunBlocks++;
      const avail = this.count;
      if (avail > 0) {
        this._readSamples(outL, outR, 0, avail);
        this.lastL = outL[avail - 1];
        this.lastR = outR ? outR[avail - 1] : this.lastL;
      }
      // Smoothly decay last sample to 0 instead of hard zero step click
      for (let i = avail; i < frames; i++) {
        this.lastL *= 0.86;
        this.lastR *= 0.86;
        outL[i] = this.lastL;
        if (outR) outR[i] = this.lastR;
      }
      if (this.underrunBlocks >= 6 && this.count === 0) {
        this.playing = false;
        this.stallEvents++;
        this.fadeInRemain = this.fadeInTotal;
      }
      return true;
    }

    this.underrunBlocks = 0;
    this._readSamples(outL, outR, 0, frames);
    if (this.fadeInRemain > 0) {
      const total = this.fadeInTotal;
      for (let i = 0; i < frames && this.fadeInRemain > 0; i++) {
        const gain = (total - this.fadeInRemain + 1) / total;
        outL[i] *= gain;
        if (outR) outR[i] *= gain;
        this.fadeInRemain--;
      }
    }
    this.lastL = outL[frames - 1];
    this.lastR = outR ? outR[frames - 1] : this.lastL;
    this.blocksSinceReport++;
    if (this.blocksSinceReport >= 75) {
      this.blocksSinceReport = 0;
      this.port.postMessage({
        type: 'buffer_level',
        bufferedMs: +(this.count / 48).toFixed(2),
      });
    }
    return true;
  }
}
registerProcessor('syncstream-audio-processor', SyncStreamAudioProcessor);
`;

export class BrowserAudioSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string;
  private mode: BrowserSessionMode = 'shared';
  private clientId: string | null = null;
  private closedByUser = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private hasConnectedBefore = false;
  private callbacks: {
    onConnectionChange?: (connected: boolean) => void;
    onAudioPacket?: (packet: BrowserAudioPacket) => void;
    onReset?: () => void;
    onError?: (message: string) => void;
  } = {};

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  connect(mode: BrowserSessionMode, callbacks: typeof this.callbacks, clientId?: string) {
    this.mode = mode;
    this.callbacks = callbacks;
    if (clientId) {
      this.clientId = clientId;
    }
    this.closedByUser = false;
    this.reconnectAttempt = 0;
    this._open();
  }

  private _open() {
    if (this.closedByUser) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error on superseded socket
      }
      this.ws = null;
    }
    const token = getToken();
    if (!token) return;

    const apiUrl = import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8080';
    const wsBase = apiUrl.startsWith('https')
      ? apiUrl.replace(/^https/, 'wss')
      : apiUrl.replace(/^http/, 'ws');

    const ws = new WebSocket(`${wsBase}/ws-browser/${this.roomCode}/audio`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      ws.send(
        JSON.stringify({
          type: 'AUTH',
          token,
          mode: this.mode,
          ...(this.clientId ? { clientId: this.clientId } : {}),
        })
      );
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'AUDIO_AUTH_OK') {
            this.reconnectAttempt = 0;
            if (this.hasConnectedBefore) {
              this.callbacks.onReset?.();
            }
            this.hasConnectedBefore = true;
            this.callbacks.onConnectionChange?.(true);
          } else if (msg.type === 'ERROR') {
            this.callbacks.onError?.(msg.message || 'Audio stream error');
          }
        } catch {
          // Ignore malformed control payload
        }
        return;
      }

      if (ev.data instanceof ArrayBuffer && ev.data.byteLength >= 13) {
        const view = new DataView(ev.data);
        const msgType = view.getUint8(0);
        if (msgType === 2) {
          this.callbacks.onReset?.();
          return;
        }
        if (msgType === 1 && ev.data.byteLength > 13) {
          const seq = view.getUint32(1, false);
          const tsMs = view.getFloat64(5, false);
          const opusData = new Uint8Array(ev.data, 13);
          this.callbacks.onAudioPacket?.({ seq, tsMs, opusData });
        }
      }
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.callbacks.onConnectionChange?.(false);
      if (ev.code === 1008) {
        this.closedByUser = true;
        return;
      }
      if (!this.closedByUser && !this.reconnectTimer) {
        const delayMs = Math.min(2500, 400 * Math.pow(2, Math.min(3, this.reconnectAttempt)));
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this._open();
        }, delayMs);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.callbacks.onConnectionChange?.(false);
    };
  }

  setMode(mode: BrowserSessionMode) {
    this.mode = mode;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'SET_MODE', mode }));
    }
  }

  disconnect() {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export class RemoteBrowserAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletUrl: string | null = null;
  private decoder: AudioDecoder | null = null;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private destroyed = false;
  private muted = false;
  private volume = 1.0;
  private decoderTsUs = 0;

  // Adaptive jitter, sequence tracking, and A/V sync state
  private lastSeq: number | null = null;
  private lastPktTsMs: number | null = null;
  private lastRecvPerfMs = 0;
  private jitterMs = 2.0;
  private targetSamples = 2160; // 45ms initial low-latency target
  private lastTargetUpdatePerfMs = 0;
  private droppedSeqPackets = 0;
  private decodedPackets = 0;
  private lastVideoTsMs = 0;
  private lastVideoUpdatePerfMs = 0;
  private lastTrimPerfMs = 0;
  private workletBufferedMs = 0;
  private smoothedAvOffsetMs = 0;
  private hasAvOffsetSample = false;
  private tabHidden = false;
  private extraVideoDelayMs = 0;
  private statsResolvers: Array<(stats: AudioPlayerStats) => void> = [];

  private onAutoplayBlocked?: (blocked: boolean) => void;
  private onUnsupported?: () => void;

  constructor(opts?: {
    onAutoplayBlocked?: (blocked: boolean) => void;
    onUnsupported?: () => void;
  }) {
    this.onAutoplayBlocked = opts?.onAutoplayBlocked;
    this.onUnsupported = opts?.onUnsupported;
  }

  async init(): Promise<void> {
    if (this.destroyed || this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (
        typeof AudioContext === 'undefined' ||
        typeof AudioDecoder === 'undefined' ||
        typeof EncodedAudioChunk === 'undefined'
      ) {
        this.onUnsupported?.();
        return;
      }

      let ctx: AudioContext;
      try {
        ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
      } catch {
        ctx = new AudioContext({ latencyHint: 'interactive' });
      }
      this.ctx = ctx;

      ctx.onstatechange = () => {
        if (!this.destroyed) {
          this.onAutoplayBlocked?.(ctx.state !== 'running');
        }
      };

      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : this.volume;
      gain.connect(ctx.destination);
      this.gainNode = gain;

      const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      this.workletUrl = url;

      try {
        await ctx.audioWorklet.addModule(url);
      } catch {
        URL.revokeObjectURL(url);
        if (this.workletUrl === url) {
          this.workletUrl = null;
        }
        if (!this.destroyed) {
          this.onUnsupported?.();
        }
        return;
      }

      if (this.destroyed) {
        URL.revokeObjectURL(url);
        if (this.workletUrl === url) {
          this.workletUrl = null;
        }
        return;
      }

      const node = new AudioWorkletNode(ctx, 'syncstream-audio-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      node.port.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'buffer_level') {
          this.workletBufferedMs = Number(msg.bufferedMs || 0);
          return;
        }
        if (msg?.type === 'stats_reply') {
          this.workletBufferedMs = Number(msg.bufferedMs || 0);
          const snapshot: AudioPlayerStats = {
            bufferedMs: Number(msg.bufferedMs || 0),
            targetMs: Number(msg.targetMs || 40),
            jitterMs: +this.jitterMs.toFixed(2),
            underrunBlocks: Number(msg.underrunBlocks || 0),
            stallEvents: Number(msg.stallEvents || 0),
            trimmedSamples: Number(msg.trimmedSamples || 0),
            droppedSeqPackets: this.droppedSeqPackets,
            decodedPackets: this.decodedPackets,
            playing: Boolean(msg.playing),
          };
          const waiters = this.statsResolvers.splice(0, this.statsResolvers.length);
          for (const resolve of waiters) {
            resolve(snapshot);
          }
        }
      };
      node.connect(gain);
      this.workletNode = node;

      this.configureDecoder();
      this.initialized = true;
      this.onAutoplayBlocked?.(ctx.state !== 'running');

      // Attempt automatic resume with a short timeout so init() never hangs waiting for a user gesture
      if (ctx.state === 'suspended') {
        try {
          await Promise.race([
            ctx.resume(),
            new Promise<void>((resolve) => window.setTimeout(resolve, 150)),
          ]);
        } catch {
          // Blocked until user gesture
        }
      }
      if (!this.destroyed) {
        this.onAutoplayBlocked?.(ctx.state !== 'running');
      }
    })();

    return this.initPromise;
  }

  private configureDecoder() {
    if (this.destroyed || typeof AudioDecoder === 'undefined') return;
    if (this.decoder && this.decoder.state !== 'closed') {
      try {
        this.decoder.close();
      } catch {
        // ignore
      }
    }
    this.decoderTsUs = 0;

    const decoder = new AudioDecoder({
      output: (audioData) => {
        try {
          if (this.destroyed || !this.workletNode) return;
          const frames = audioData.numberOfFrames;
          const channels = audioData.numberOfChannels;
          const left = new Float32Array(frames);
          const right = new Float32Array(frames);

          const fmt = audioData.format || 'f32-planar';
          if (fmt.endsWith('-planar')) {
            audioData.copyTo(left, { planeIndex: 0, format: 'f32-planar' });
            if (channels > 1) {
              audioData.copyTo(right, { planeIndex: 1, format: 'f32-planar' });
            } else {
              right.set(left);
            }
          } else {
            const interleaved = new Float32Array(frames * channels);
            audioData.copyTo(interleaved, { planeIndex: 0, format: 'f32' });
            for (let i = 0; i < frames; i++) {
              left[i] = interleaved[i * channels];
              right[i] = channels > 1 ? interleaved[i * channels + 1] : left[i];
            }
          }

          this.decodedPackets++;
          this.workletNode.port.postMessage(
            { type: 'pcm', left, right },
            [left.buffer, right.buffer]
          );
        } finally {
          audioData.close();
        }
      },
      error: () => {
        if (!this.destroyed) {
          this.configureDecoder();
        }
      },
    });

    decoder.configure({
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels: 2,
    });
    this.decoder = decoder;
  }

  isBlocked(): boolean {
    if (this.destroyed) return false;
    if (!this.ctx) return true;
    return this.ctx.state !== 'running';
  }

  async unlock(): Promise<boolean> {
    if (this.destroyed) return false;
    if (!this.initialized) {
      await this.init();
    }
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      try {
        await Promise.race([
          this.ctx.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 250)),
        ]);
      } catch {
        // ignore
      }
    }
    const running = this.ctx.state === 'running';
    this.onAutoplayBlocked?.(!running);
    return running;
  }

  setTabHidden(hidden: boolean) {
    this.tabHidden = hidden;
    if (hidden) {
      this.reset();
    }
  }

  notifyVideoPainted(videoTsMs: number, paintPerfMs?: number) {
    if (typeof videoTsMs === 'number' && videoTsMs > 0 && videoTsMs !== this.lastVideoTsMs) {
      this.lastVideoTsMs = videoTsMs;
      this.lastVideoUpdatePerfMs = typeof paintPerfMs === 'number' && paintPerfMs > 0 ? paintPerfMs : performance.now();
    }
  }

  setExtraVideoDelayMs(delayMs: number) {
    const clamped = Number.isFinite(delayMs) ? Math.max(0, Math.min(3200, delayMs)) : 0;
    const prev = this.extraVideoDelayMs;
    this.extraVideoDelayMs = clamped;
    if (Math.abs(clamped - prev) >= 150) {
      const desiredSamples = Math.max(2160, Math.round((45 + clamped) * 48));
      this.targetSamples = desiredSamples;
      this.lastTargetUpdatePerfMs = performance.now();
      this.workletNode?.port.postMessage({
        type: 'config',
        targetSamples: desiredSamples,
        allowHold: clamped > prev && clamped >= 400,
      });
      if (clamped < prev - 400) {
        this.workletNode?.port.postMessage({
          type: 'trim_to_target',
          keepSamples: desiredSamples + 960,
        });
      }
    }
  }

  feedPacket(packet: BrowserAudioPacket, latestVideoTsMs?: number) {
    if (this.destroyed || !this.initialized || !this.decoder || this.tabHidden) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      // Do not queue stale packets while AudioContext is suspended by autoplay policy
      return;
    }

    const nowPerf = performance.now();

    if (typeof latestVideoTsMs === 'number' && latestVideoTsMs > 0) {
      if (latestVideoTsMs !== this.lastVideoTsMs && this.lastVideoUpdatePerfMs === 0) {
        this.lastVideoTsMs = latestVideoTsMs;
        this.lastVideoUpdatePerfMs = nowPerf;
      }
    }

    // Order & duplicate guard using uint32 sequence
    let seqGap = 0;
    if (this.lastSeq !== null) {
      if (packet.seq === this.lastSeq || (packet.seq < this.lastSeq && this.lastSeq - packet.seq < 10000)) {
        return;
      }
      if (packet.seq > this.lastSeq) {
        seqGap = packet.seq - this.lastSeq - 1;
        if (seqGap > 0) {
          this.droppedSeqPackets += seqGap;
        }
      }
    }
    this.lastSeq = packet.seq;

    // Asymmetric fast-attack / slow-decay arrival jitter estimator (skip DTX silence jumps > 150ms)
    let isDtxGap = false;
    if (this.lastPktTsMs !== null && this.lastRecvPerfMs > 0) {
      const deltaMedia = packet.tsMs - this.lastPktTsMs;
      if (deltaMedia > 150) {
        isDtxGap = true;
      } else if (seqGap === 0 && deltaMedia >= 5 && deltaMedia <= 60) {
        const deltaArrival = nowPerf - this.lastRecvPerfMs;
        const instantDiff = Math.abs(deltaArrival - deltaMedia);
        if (instantDiff > 25) {
          this.jitterMs = Math.min(110, Math.max(this.jitterMs + (instantDiff - this.jitterMs) * 0.4, instantDiff * 0.6));
        } else {
          this.jitterMs = this.jitterMs * 0.992 + instantDiff * 0.008;
        }
      } else if (seqGap > 0 && seqGap <= 5) {
        this.jitterMs = Math.min(110, Math.max(this.jitterMs, 28));
      }
    }
    this.lastPktTsMs = packet.tsMs;
    this.lastRecvPerfMs = nowPerf;

    // Bidirectional A/V sync controller:
    // avOffsetMs > 0 => video is delayed behind audio (buffer/delay audio smoothly to align)
    // avOffsetMs < 0 => audio is lagging behind video (trim excess audio buffer smoothly)
    const hwLatencyMs = this.ctx ? ((this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0)) * 1000.0 : 0.0;
    const estBufMs = this.workletBufferedMs > 0 ? this.workletBufferedMs : this.targetSamples / 48.0;
    if (this.lastVideoTsMs > 0 && (nowPerf - this.lastVideoUpdatePerfMs) < 700 && !isDtxGap) {
      const videoDelayPlusClockMs = this.lastVideoUpdatePerfMs - this.lastVideoTsMs;
      const audioPlayoutPlusClockMs = (nowPerf - packet.tsMs) + estBufMs + hwLatencyMs;
      const rawAvOffsetMs = videoDelayPlusClockMs - audioPlayoutPlusClockMs;
      if (Math.abs(rawAvOffsetMs) < 4800) {
        const alpha = this.hasAvOffsetSample ? 0.12 : 0.35;
        this.smoothedAvOffsetMs = this.hasAvOffsetSample
          ? this.smoothedAvOffsetMs * (1 - alpha) + rawAvOffsetMs * alpha
          : rawAvOffsetMs;
        this.hasAvOffsetSample = true;
      }
    }

    const baseJitterMs = Math.max(22, Math.min(125, Math.round(20 + this.jitterMs * 1.1)));
    const extraMs = Math.max(0, Math.min(3200, this.extraVideoDelayMs));
    const minTargetMs = baseJitterMs + Math.round(extraMs * 0.9);
    const maxTargetMs = Math.max(280, Math.min(3600, Math.round(extraMs + 280)));
    const syncedIdealMs = this.hasAvOffsetSample
      ? Math.round(estBufMs + this.smoothedAvOffsetMs * 0.85)
      : baseJitterMs + Math.round(extraMs);
    const desiredMs = Math.max(minTargetMs, Math.min(maxTargetMs, syncedIdealMs));
    const desiredSamples = desiredMs * 48;
    const increasing = desiredSamples > this.targetSamples;
    const allowHold = increasing && (desiredSamples - Math.round(estBufMs * 48)) >= 1920 && (nowPerf - this.lastTargetUpdatePerfMs >= 1200);
    if (
      Math.abs(desiredSamples - this.targetSamples) >= 480 &&
      (increasing || nowPerf - this.lastTargetUpdatePerfMs >= 600)
    ) {
      this.targetSamples = desiredSamples;
      this.lastTargetUpdatePerfMs = nowPerf;
      this.workletNode?.port.postMessage({ type: 'config', targetSamples: desiredSamples, allowHold });
    }

    if (
      this.hasAvOffsetSample &&
      this.smoothedAvOffsetMs < -65 &&
      estBufMs > desiredMs + 20 &&
      nowPerf - this.lastTrimPerfMs > 350
    ) {
      this.lastTrimPerfMs = nowPerf;
      const keepSamples = Math.max(1056, Math.round(desiredMs * 48));
      this.workletNode?.port.postMessage({ type: 'trim_to_target', keepSamples });
    }

    (window as unknown as { __ssAudioTelemetry?: Record<string, number> }).__ssAudioTelemetry = {
      bufferedMs: +estBufMs.toFixed(2),
      targetMs: +(this.targetSamples / 48).toFixed(2),
      jitterMs: +this.jitterMs.toFixed(2),
      hwLatencyMs: +hwLatencyMs.toFixed(2),
      avOffsetMs: +(this.hasAvOffsetSample ? this.smoothedAvOffsetMs : 0).toFixed(2),
    };

    if (this.decoder.state === 'closed') {
      this.configureDecoder();
    }
    if (seqGap > 0) {
      this.decoderTsUs += Math.min(seqGap, 5) * 20000;
    }

    try {
      const chunk = new EncodedAudioChunk({
        type: 'key',
        timestamp: this.decoderTsUs,
        duration: 20000,
        data: packet.opusData,
      });
      this.decoderTsUs += 20000;
      this.decoder.decode(chunk);
    } catch {
      this.configureDecoder();
    }
  }

  async getStats(): Promise<AudioPlayerStats | null> {
    if (this.destroyed || !this.workletNode) return null;
    return await new Promise<AudioPlayerStats>((resolve) => {
      const timer = window.setTimeout(() => {
        const idx = this.statsResolvers.indexOf(onDone);
        if (idx >= 0) this.statsResolvers.splice(idx, 1);
        resolve({
          bufferedMs: 0,
          targetMs: +(this.targetSamples / 48).toFixed(2),
          jitterMs: +this.jitterMs.toFixed(2),
          underrunBlocks: 0,
          stallEvents: 0,
          trimmedSamples: 0,
          droppedSeqPackets: this.droppedSeqPackets,
          decodedPackets: this.decodedPackets,
          playing: false,
        });
      }, 200);
      const onDone = (s: AudioPlayerStats) => {
        window.clearTimeout(timer);
        resolve(s);
      };
      this.statsResolvers.push(onDone);
      this.workletNode!.port.postMessage({ type: 'stats' });
    });
  }

  reset() {
    this.lastSeq = null;
    this.lastPktTsMs = null;
    this.lastRecvPerfMs = 0;
    this.jitterMs = 2.0;
    this.targetSamples = 2160;
    this.workletBufferedMs = 0;
    this.smoothedAvOffsetMs = 0;
    this.hasAvOffsetSample = false;
    this.workletNode?.port.postMessage({ type: 'reset' });
    if (this.initialized && !this.destroyed) {
      this.configureDecoder();
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
    if (!muted) {
      void this.unlock();
    }
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.ctx && !this.muted) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  destroy() {
    this.destroyed = true;
    const waiters = this.statsResolvers.splice(0, this.statsResolvers.length);
    for (const resolve of waiters) {
      resolve({
        bufferedMs: 0,
        targetMs: 40,
        jitterMs: 0,
        underrunBlocks: 0,
        stallEvents: 0,
        trimmedSamples: 0,
        droppedSeqPackets: this.droppedSeqPackets,
        decodedPackets: this.decodedPackets,
        playing: false,
      });
    }
    if (this.decoder && this.decoder.state !== 'closed') {
      try {
        this.decoder.close();
      } catch {
        // ignore
      }
    }
    this.decoder = null;
    try {
      this.workletNode?.port.postMessage({ type: 'reset' });
      this.workletNode?.disconnect();
    } catch {
      // ignore
    }
    this.workletNode = null;
    try {
      this.gainNode?.disconnect();
    } catch {
      // ignore
    }
    this.gainNode = null;
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    if (this.workletUrl && this.initialized) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
  }
}
