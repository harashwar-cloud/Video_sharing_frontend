import { getToken } from './api';

export interface BrowserAudioPacket {
  seq: number;
  tsMs: number;
  opusData: Uint8Array;
}

export type AudioPlaybackStatus = 'connecting' | 'connected' | 'blocked' | 'muted' | 'unsupported' | 'disconnected';

const WORKLET_PROCESSOR_CODE = `
class SyncStreamAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = 48000; // 1.0s stereo @ 48kHz
    this.leftBuf = new Float32Array(this.capacity);
    this.rightBuf = new Float32Array(this.capacity);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.count = 0;
    this.prefillSamples = 4800; // 100ms jitter prefill
    this.maxBufferedSamples = 14400; // 300ms max before trimming drift
    this.underrunBlocks = 0;
    this.playing = false;

    this.port.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'reset') {
        this.readIdx = 0;
        this.writeIdx = 0;
        this.count = 0;
        this.underrunBlocks = 0;
        this.playing = false;
        return;
      }
      if (msg.type === 'pcm') {
        const l = msg.left;
        const r = msg.right;
        const n = l.length;
        // Trim oldest samples if buffer exceeds maxBufferedSamples to prevent A/V drift
        if (this.count + n > this.maxBufferedSamples) {
          const target = this.prefillSamples;
          const drop = Math.max(0, this.count + n - target);
          const actualDrop = Math.min(drop, this.count);
          this.readIdx = (this.readIdx + actualDrop) % this.capacity;
          this.count -= actualDrop;
        }
        for (let i = 0; i < n; i++) {
          if (this.count >= this.capacity) {
            this.readIdx = (this.readIdx + 1) % this.capacity;
            this.count--;
          }
          this.leftBuf[this.writeIdx] = l[i];
          this.rightBuf[this.writeIdx] = r[i];
          this.writeIdx = (this.writeIdx + 1) % this.capacity;
          this.count++;
        }
        if (!this.playing && this.count >= this.prefillSamples) {
          this.playing = true;
        }
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const outR = out.length > 1 ? out[1] : null;
    const frames = outL.length;

    if (!this.playing || this.count < frames) {
      if (this.playing && this.count < frames) {
        this.underrunBlocks++;
        if (this.underrunBlocks >= 4 && this.count === 0) {
          this.playing = false;
        }
      }
      outL.fill(0);
      if (outR) outR.fill(0);
      return true;
    }
    this.underrunBlocks = 0;

    for (let i = 0; i < frames; i++) {
      outL[i] = this.leftBuf[this.readIdx];
      if (outR) outR[i] = this.rightBuf[this.readIdx];
      this.readIdx = (this.readIdx + 1) % this.capacity;
    }
    this.count -= frames;
    return true;
  }
}
registerProcessor('syncstream-audio-processor', SyncStreamAudioProcessor);
`;

export class BrowserAudioSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string;
  private mode: 'shared' | 'private' = 'shared';
  private closedByUser = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: {
    onConnectionChange?: (connected: boolean) => void;
    onAudioPacket?: (packet: BrowserAudioPacket) => void;
    onReset?: () => void;
    onError?: (message: string) => void;
  } = {};

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  connect(mode: 'shared' | 'private', callbacks: typeof this.callbacks) {
    this.mode = mode;
    this.callbacks = callbacks;
    this.closedByUser = false;
    this._open();
  }

  private _open() {
    if (this.closedByUser) return;
    const token = getToken();
    if (!token) return;

    const apiUrl = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';
    const wsBase = apiUrl.startsWith('https')
      ? apiUrl.replace(/^https/, 'wss')
      : apiUrl.replace(/^http/, 'ws');

    const ws = new WebSocket(`${wsBase}/ws-browser/${this.roomCode}/audio`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'AUTH',
          token,
          mode: this.mode,
        })
      );
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'AUDIO_AUTH_OK') {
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

    ws.onclose = () => {
      this.callbacks.onConnectionChange?.(false);
      if (!this.closedByUser) {
        this.reconnectTimer = setTimeout(() => this._open(), 2500);
      }
    };

    ws.onerror = () => {
      this.callbacks.onConnectionChange?.(false);
    };
  }

  setMode(mode: 'shared' | 'private') {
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
            if (fmt.startsWith('f32')) {
              audioData.copyTo(left, { planeIndex: 0, format: 'f32-planar' });
              if (channels > 1) {
                audioData.copyTo(right, { planeIndex: 1, format: 'f32-planar' });
              } else {
                right.set(left);
              }
            } else {
              const tmp = new Float32Array(frames);
              audioData.copyTo(tmp, { planeIndex: 0, format: 'f32-planar' });
              left.set(tmp);
              if (channels > 1) {
                audioData.copyTo(right, { planeIndex: 1, format: 'f32-planar' });
              } else {
                right.set(left);
              }
            }
          } else {
            const interleaved = new Float32Array(frames * channels);
            audioData.copyTo(interleaved, { planeIndex: 0, format: 'f32' });
            for (let i = 0; i < frames; i++) {
              left[i] = interleaved[i * channels];
              right[i] = channels > 1 ? interleaved[i * channels + 1] : left[i];
            }
          }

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

  feedPacket(packet: BrowserAudioPacket, _latestVideoTsMs?: number) {
    if (this.destroyed || !this.initialized || !this.decoder) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      // Do not queue stale packets while AudioContext is suspended by autoplay policy
      return;
    }

    if (this.decoder.state === 'closed') {
      this.configureDecoder();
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

  reset() {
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
