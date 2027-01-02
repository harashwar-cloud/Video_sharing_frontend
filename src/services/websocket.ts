import { Client, StompHeaders } from '@stomp/stompjs';
import type { IMessage } from '@stomp/stompjs';
import { getToken } from './api.ts';
import type {
  RoomMemberItem,
  RoomParticipantLocation,
  RoomSnapshotEvent,
  RoomStatusCounts,
} from '../utils/authValidation.ts';

export class RoomSocketClient {
  private client: Client | null = null;
  private roomCode: string;
  private clockOffsetMs = 0;
  private clockSampleCount = 0;
  private rttMs = 0;
  private bestRttMs = Number.POSITIVE_INFINITY;
  private pendingPings = new Map<number, { sentPerfMs: number }>();
  private clockPingInterval: ReturnType<typeof setInterval> | null = null;
  private initialPingTimers: ReturnType<typeof setTimeout>[] = [];
  private onConnectCallback?: () => void;
  private onDisconnectCallback?: () => void;
  private onClockOffsetChange?: (offsetMs: number, rttMs?: number) => void;
  private pendingMovieReadiness: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  } | null = null;
  private pendingNetMirrorReadiness: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  } | null = null;

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  getRttMs(): number {
    return this.rttMs;
  }

  private clearClockTimers(resetCalibration = false) {
    if (this.clockPingInterval !== null) {
      clearInterval(this.clockPingInterval);
      this.clockPingInterval = null;
    }
    for (const t of this.initialPingTimers) {
      clearTimeout(t);
    }
    this.initialPingTimers = [];
    this.pendingPings.clear();
    if (resetCalibration) {
      this.clockSampleCount = 0;
      this.bestRttMs = Number.POSITIVE_INFINITY;
    }
  }

  private updateClockOffsetSample(serverTimestampMs: number, rttMs?: number) {
    if (!Number.isFinite(serverTimestampMs) || serverTimestampMs <= 0) return;
    const hasRtt = typeof rttMs === 'number' && Number.isFinite(rttMs) && rttMs >= 0;
    // Once RTT-calibrated CLOCK_PONG samples are established, ignore coarse 1-way broadcast timestamps.
    if (!hasRtt && Number.isFinite(this.bestRttMs)) {
      return;
    }

    const oneWayEstimate = hasRtt ? rttMs / 2 : 0;
    const rawOffset = serverTimestampMs + oneWayEstimate - Date.now();
    const prevBestRtt = this.bestRttMs;

    if (hasRtt) {
      // Reject high-RTT outlier spikes once we have at least one sample
      if (this.clockSampleCount >= 1 && Number.isFinite(prevBestRtt) && rttMs > Math.max(400, prevBestRtt * 3)) {
        return;
      }
      this.rttMs = Math.round(rttMs);
      if (rttMs < this.bestRttMs) {
        this.bestRttMs = rttMs;
      }
    }

    const replaceStartupSpike =
      hasRtt &&
      Number.isFinite(prevBestRtt) &&
      ((prevBestRtt > 250 && rttMs <= prevBestRtt * 0.5) ||
        (prevBestRtt > 150 && rttMs < prevBestRtt && rttMs <= 100));
    const firstRttSample = hasRtt && !Number.isFinite(prevBestRtt);

    if (this.clockSampleCount === 0 || firstRttSample || replaceStartupSpike) {
      this.clockOffsetMs = Math.round(rawOffset);
    } else {
      const weight = hasRtt ? (rttMs < prevBestRtt ? 0.6 : 0.3) : 0.15;
      this.clockOffsetMs = Math.round(this.clockOffsetMs * (1 - weight) + rawOffset * weight);
    }
    this.clockSampleCount += 1;
    this.onClockOffsetChange?.(this.clockOffsetMs, this.rttMs);
  }

  sendClockPing() {
    if (!this.client?.connected) return;
    const clientSendMs = Date.now();
    const perfNow = typeof performance !== 'undefined' ? performance.now() : clientSendMs;
    this.pendingPings.set(clientSendMs, { sentPerfMs: perfNow });
    if (this.pendingPings.size > 12) {
      const oldest = this.pendingPings.keys().next().value;
      if (oldest !== undefined) this.pendingPings.delete(oldest);
    }
    this.client.publish({
      destination: `/app/room/${this.roomCode}/sync`,
      body: JSON.stringify({
        action: 'CLOCK_PING',
        clientSendMs,
      }),
    });
  }

  connect(
    callbacks: {
      onConnect?: () => void;
      onDisconnect?: () => void;
      onClockOffsetChange?: (offsetMs: number, rttMs?: number) => void;
      onSync?: (message: any) => void;
      onChat?: (message: any) => void;
      onParticipants?: (members: string[]) => void;
      onLocation?: (location: any) => void;
      onKicked?: () => void;
      onTyping?: (username: string, status: string) => void;
      onPermissions?: (event: any) => void;
      onMembers?: (
        members: RoomMemberItem[],
        meta?: {
          locations?: RoomParticipantLocation[];
          statusCounts?: RoomStatusCounts;
        }
      ) => void;
      onRoomEvent?: (event: RoomSnapshotEvent) => void;
    }
  ) {
    const token = getToken();
    const headers: StompHeaders = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    this.onConnectCallback = callbacks.onConnect;
    this.onDisconnectCallback = callbacks.onDisconnect;
    this.onClockOffsetChange = callbacks.onClockOffsetChange;

    const configuredApiUrl = (import.meta.env?.VITE_API_URL || '').trim();
    const apiUrl =
      configuredApiUrl ||
      (typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'http://localhost:8080');
    const wsBase = apiUrl.startsWith('https')
      ? apiUrl.replace(/^https/, 'wss')
      : apiUrl.replace(/^http/, 'ws');
    // Connect to Spring Boot WebSocket STOMP endpoint using native websockets
    this.client = new Client({
      brokerURL: `${wsBase}/ws-sync/websocket`,
      connectHeaders: headers,
      debug: (str) => {
        console.log('[STOMP]', str);
      },
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
    });

    this.client.onConnect = (frame) => {
      this.clearClockTimers(true);
      const serverTimeHdr = Number(frame.headers?.['server-time'] || frame.headers?.['server-timestamp']);
      if (Number.isFinite(serverTimeHdr) && serverTimeHdr > 0) {
        this.updateClockOffsetSample(serverTimeHdr);
      }

      // Subscribe to all room topics BEFORE emitting SYNC_REQUEST or JOIN
      // so the joining participant never misses the backend SYNC_STATE reply.
      if (callbacks.onSync) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/sync`, (message: IMessage) => {
          const parsed = JSON.parse(message.body);
          if (parsed?.action === 'CLOCK_PONG') {
            const sentMs = Number(parsed?.clientSendMs);
            const pingEntry = Number.isFinite(sentMs) ? this.pendingPings.get(sentMs) : undefined;
            if (pingEntry) {
              this.pendingPings.delete(sentMs);
              const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
              const measuredRtt = Math.max(0, nowPerf - pingEntry.sentPerfMs);
              const serverRecv = Number(parsed?.serverRecvMs || parsed?.serverTimestamp);
              const serverSend = Number(parsed?.serverSendMs);
              const serverMid =
                Number.isFinite(serverRecv) && Number.isFinite(serverSend) && serverSend >= serverRecv
                  ? (serverRecv + serverSend) / 2
                  : serverRecv;
              this.updateClockOffsetSample(serverMid, measuredRtt);
            }
            return;
          }
          if (typeof parsed?.serverTimestamp === 'number' && !parsed?.clientSendMs) {
            this.updateClockOffsetSample(parsed.serverTimestamp);
          }
          callbacks.onSync?.(parsed);
        });
      }

      // Subscribe to chat messages
      if (callbacks.onChat) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/chat`, (message: IMessage) => {
          callbacks.onChat?.(JSON.parse(message.body));
        });
      }

      // Subscribe to active participants list
      if (callbacks.onParticipants) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/participants`, (message: IMessage) => {
          callbacks.onParticipants?.(JSON.parse(message.body));
        });
      }

      // Subscribe to room-level Full Access permission updates
      if (callbacks.onPermissions) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/permissions`, (message: IMessage) => {
          callbacks.onPermissions?.(JSON.parse(message.body));
        });
      }

      // Subscribe to enriched room member roster, map locations, and status counts updates
      if (callbacks.onMembers) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/members`, (message: IMessage) => {
          const parsed = JSON.parse(message.body);
          if (Array.isArray(parsed?.members)) {
            callbacks.onMembers?.(parsed.members, {
              locations: Array.isArray(parsed?.locations) ? parsed.locations : undefined,
              statusCounts: parsed?.statusCounts,
            });
          }
        });
      }

      // Subscribe to unified room lifecycle/presence/permission events
      if (callbacks.onRoomEvent) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/events`, (message: IMessage) => {
          callbacks.onRoomEvent?.(JSON.parse(message.body));
        });
      }

      // Subscribe to live location updates
      if (callbacks.onLocation) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/location`, (message: IMessage) => {
          callbacks.onLocation?.(JSON.parse(message.body));
        });
      }

      // Subscribe to typing notifications
      if (callbacks.onTyping) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/typing/+*`, (message: IMessage) => {
          // Dynamic destination parsing: /topic/room/{code}/typing/{username}
          const destination = (message as any).destination;
          const parts = destination.split('/');
          const username = parts[parts.length - 1];
          callbacks.onTyping?.(username, message.body);
        });
        
        // Also subscribe with wildcards if broker allows, or listen to typing broker
        this.client?.subscribe(`/topic/room/${this.roomCode}/typing/**`, (message: IMessage) => {
          const destination = (message as any).destination;
          const parts = destination.split('/');
          const username = parts[parts.length - 1];
          callbacks.onTyping?.(username, message.body);
        });
      }

      // Subscribe to kick alerts specifically for the current logged-in user
      const currentUser = localStorage.getItem('username');
      if (currentUser && callbacks.onKicked) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/kick/${currentUser}`, () => {
          callbacks.onKicked?.();
        });
      }

      // Calibrate clock RTT BEFORE SYNC_REQUEST / JOIN so MongoDB roster queries during /join
      // do not inflate initial CLOCK_PING round-trip time, and re-sample after startup settles.
      this.sendClockPing();

      if (this.onConnectCallback) this.onConnectCallback();

      // Send initial JOIN notice to trigger participants list update & JOIN announcement
      this.client?.publish({
        destination: `/app/room/${this.roomCode}/join`,
      });

      if (this.pendingMovieReadiness) {
        const queued = this.pendingMovieReadiness;
        this.pendingMovieReadiness = null;
        this.sendOnlineMovieReadiness(queued);
      }

      if (this.pendingNetMirrorReadiness) {
        const queued = this.pendingNetMirrorReadiness;
        this.pendingNetMirrorReadiness = null;
        this.sendNetMirrorReadiness(queued);
      }

      this.initialPingTimers.push(
        setTimeout(() => this.sendClockPing(), 1500),
        setTimeout(() => this.sendClockPing(), 3500),
        setTimeout(() => this.sendClockPing(), 6000)
      );
      this.clockPingInterval = setInterval(() => this.sendClockPing(), 8000);
    };

    this.client.onDisconnect = () => {
      console.log('Disconnected from Stomp broker');
      this.clearClockTimers();
      if (this.onDisconnectCallback) this.onDisconnectCallback();
    };

    this.client.onStompError = (frame) => {
      console.error('Broker reported error: ' + frame.headers['message']);
      console.error('Additional details: ' + frame.body);
    };

    this.client.activate();
  }

  // Publish playback sync actions
  sendPlaybackSync(
    action:
      | 'PLAY'
      | 'PAUSE'
      | 'SEEK'
      | 'SEEK_ACK'
      | 'CHANGE_VIDEO'
      | 'VIDEO_SELECTED'
      | 'SYNC_REQUEST'
      | 'SYNC_STATE'
      | 'TIME_HEARTBEAT'
      | 'BUFFERING'
      | 'ERROR'
      | 'PLAYBACK_ERROR'
      | 'QUALITY_CHANGED'
      | 'VIDEO_ENDED',
    currentTime: number,
    videoId?: number | string,
    extra?: {
      playbackRate?: number;
      playing?: boolean;
      wasPlaying?: boolean;
      coordinatedSeek?: boolean;
      operationId?: string;
      playbackRevision?: number;
      scheduledStartAt?: number;
      mediaId?: string;
      seekDurationMs?: number;
      bufferedAhead?: number;
      ready?: boolean;
      provider?: string;
      fileId?: string;
      quality?: string;
      reason?: string;
      duration?: number;
    }
  ) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action,
          currentTime,
          videoId,
          clientTime: Date.now(),
          ...(extra || {}),
        }),
      });
    }
  }

  sendExternalWebsiteSync(params: {
    command: 'PLAY' | 'PAUSE' | 'SEEK' | 'STATE';
    playing: boolean;
    currentTime: number;
    revision?: number;
    url?: string;
    provider?: string;
    syncMode?: string;
  }) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: 'EXTERNAL_SITE_SYNC',
          command: params.command,
          playing: params.playing,
          currentTime: Math.max(0, Number(params.currentTime || 0)),
          revision: params.revision,
          url: params.url,
          provider: params.provider,
          syncMode: params.syncMode,
          clientTime: Date.now(),
        }),
      });
    }
  }

  sendYouTubeSync(params: {
    action: 'YT_PLAY' | 'YT_PAUSE' | 'YT_SEEK' | 'YT_RATE' | 'YT_HEARTBEAT';
    currentTime: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    revision?: number;
    operationId?: string;
  }) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: params.action,
          currentTime: Math.max(0, Number(params.currentTime || 0)),
          ...(params.playing !== undefined ? { playing: Boolean(params.playing) } : {}),
          ...(params.playbackRate !== undefined ? { playbackRate: Number(params.playbackRate) } : {}),
          ...(params.duration !== undefined && params.duration > 0
            ? { duration: Number(params.duration) }
            : {}),
          ...(params.revision !== undefined ? { revision: Number(params.revision) } : {}),
          ...(params.operationId ? { operationId: params.operationId } : {}),
          clientTime: Date.now(),
        }),
      });
    }
  }

  sendOnlineMovieSync(params: {
    action: 'MOVIE_PLAY' | 'MOVIE_PAUSE' | 'MOVIE_SEEK' | 'MOVIE_RATE' | 'MOVIE_HEARTBEAT';
    currentTime: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    revision?: number;
    operationId?: string;
    forcePlay?: boolean;
  }) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: params.action,
          currentTime: Math.max(0, Number(params.currentTime || 0)),
          ...(params.playing !== undefined ? { playing: Boolean(params.playing) } : {}),
          ...(params.playbackRate !== undefined ? { playbackRate: Number(params.playbackRate) } : {}),
          ...(params.duration !== undefined && params.duration > 0
            ? { duration: Number(params.duration) }
            : {}),
          ...(params.revision !== undefined ? { revision: Number(params.revision) } : {}),
          ...(params.operationId ? { operationId: params.operationId } : {}),
          ...(params.forcePlay ? { forcePlay: true } : {}),
          clientTime: Date.now(),
        }),
      });
    }
  }

  sendOnlineMovieReadiness(params: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  }) {
    if (this.client?.connected) {
      this.pendingMovieReadiness = null;
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: 'MOVIE_READINESS',
          ready: Boolean(params.ready),
          state: params.state,
          currentTime: Math.max(0, Number(params.currentTime || 0)),
          revision: Number(params.revision || 1),
          clientTime: Date.now(),
        }),
      });
    } else {
      this.pendingMovieReadiness = params;
    }
  }

  sendNetMirrorSync(params: {
    action:
      | 'NETMIRROR_NAVIGATE'
      | 'NETMIRROR_PLAY'
      | 'NETMIRROR_PAUSE'
      | 'NETMIRROR_SEEK'
      | 'NETMIRROR_RATE'
      | 'NETMIRROR_HEARTBEAT';
    url?: string;
    title?: string;
    currentTime?: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    hasVideoControl?: boolean;
    revision?: number;
    operationId?: string;
    forcePlay?: boolean;
  }): boolean {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: params.action,
          ...(params.url ? { url: params.url } : {}),
          ...(params.title ? { title: params.title } : {}),
          currentTime: Math.max(0, Number(params.currentTime || 0)),
          ...(params.playing !== undefined ? { playing: Boolean(params.playing) } : {}),
          ...(params.playbackRate !== undefined ? { playbackRate: Number(params.playbackRate) } : {}),
          ...(params.duration !== undefined && params.duration > 0
            ? { duration: Number(params.duration) }
            : {}),
          ...(params.hasVideoControl !== undefined
            ? { hasVideoControl: Boolean(params.hasVideoControl) }
            : {}),
          ...(params.revision !== undefined ? { revision: Number(params.revision) } : {}),
          ...(params.operationId ? { operationId: params.operationId } : {}),
          ...(params.forcePlay ? { forcePlay: true } : {}),
          clientTime: Date.now(),
        }),
      });
      return true;
    }
    return false;
  }

  sendNetMirrorReadiness(params: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  }) {
    if (this.client?.connected) {
      this.pendingNetMirrorReadiness = null;
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: 'NETMIRROR_READINESS',
          ready: Boolean(params.ready),
          state: params.state,
          currentTime: Math.max(0, Number(params.currentTime || 0)),
          revision: Number(params.revision || 1),
          clientTime: Date.now(),
        }),
      });
    } else {
      this.pendingNetMirrorReadiness = params;
    }
  }

  sendSeekAck(params: {
    operationId: string;
    playbackRevision: number;
    currentTime: number;
    seekDurationMs?: number;
    bufferedAhead?: number;
  }) {
    this.sendPlaybackSync('SEEK_ACK', params.currentTime, undefined, {
      operationId: params.operationId,
      playbackRevision: params.playbackRevision,
      seekDurationMs: params.seekDurationMs,
      bufferedAhead: params.bufferedAhead,
      ready: true,
    });
  }

  sendPlaybackMetrics(metrics: Record<string, number>) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/sync`,
        body: JSON.stringify({
          action: 'PLAYBACK_METRICS',
          clockOffsetMs: this.clockOffsetMs,
          rttMs: this.rttMs,
          ...metrics,
        }),
      });
    }
  }

  sendSyncRequest() {
    this.sendPlaybackSync('SYNC_REQUEST', 0);
  }

  // Publish chat message
  sendChatMessage(content: string, type: 'TEXT' | 'IMAGE' = 'TEXT') {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/chat`,
        body: JSON.stringify({
          content,
          type,
        }),
      });
    }
  }

  isConnected(): boolean {
    return Boolean(this.client?.connected);
  }

  // Publish location coordinate updates
  sendLocationUpdate(latitude: number, longitude: number): boolean {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/location`,
        body: JSON.stringify({
          latitude,
          longitude,
        }),
      });
      return true;
    }
    return false;
  }

  // Send typing notifications
  sendTypingStatus(status: 'typing' | 'stopped') {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/typing`,
        body: status,
      });
    }
  }

  // Publish kick user message (admin only)
  sendKickUser(targetUsername: string) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/kick/${targetUsername}`,
      });
    }
  }

  // Report that this viewer has buffered N seconds of video.
  // The backend collates reports from all viewers and broadcasts
  // VIEWER_READY_STATUS to the admin so Play can be unlocked when everyone is ready.
  sendViewerReady(bufferedSeconds: number) {
    if (this.client?.connected) {
      this.client.publish({
        destination: `/app/room/${this.roomCode}/viewer_ready`,
        body: JSON.stringify({ bufferedSeconds }),
      });
    }
  }

  disconnect() {
    this.clearClockTimers();
    this.pendingMovieReadiness = null;
    this.pendingNetMirrorReadiness = null;
    if (this.client) {
      // Notify other room members we are leaving
      if (this.client.connected) {
        this.client.publish({
          destination: `/app/room/${this.roomCode}/leave`,
        });
      }
      this.client.deactivate();
      this.client = null;
    }
  }
}
