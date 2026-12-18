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
  private onConnectCallback?: () => void;
  private onDisconnectCallback?: () => void;
  private onClockOffsetChange?: (offsetMs: number) => void;

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  private updateClockOffsetSample(serverTimestampMs: number) {
    if (!Number.isFinite(serverTimestampMs) || serverTimestampMs <= 0) return;
    const rawOffset = serverTimestampMs - Date.now();
    if (this.clockSampleCount === 0) {
      this.clockOffsetMs = Math.round(rawOffset);
    } else {
      this.clockOffsetMs = Math.round(this.clockOffsetMs * 0.8 + rawOffset * 0.2);
    }
    this.clockSampleCount += 1;
    this.onClockOffsetChange?.(this.clockOffsetMs);
  }

  connect(
    callbacks: {
      onConnect?: () => void;
      onDisconnect?: () => void;
      onClockOffsetChange?: (offsetMs: number) => void;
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

    const apiUrl = import.meta.env?.VITE_API_URL || 'http://localhost:8080';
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
      const serverTimeHdr = Number(frame.headers?.['server-time'] || frame.headers?.['server-timestamp']);
      if (Number.isFinite(serverTimeHdr) && serverTimeHdr > 0) {
        this.updateClockOffsetSample(serverTimeHdr);
      }

      // Subscribe to all room topics BEFORE emitting SYNC_REQUEST or JOIN
      // so the joining participant never misses the backend SYNC_STATE reply.
      if (callbacks.onSync) {
        this.client?.subscribe(`/topic/room/${this.roomCode}/sync`, (message: IMessage) => {
          const parsed = JSON.parse(message.body);
          if (typeof parsed?.serverTimestamp === 'number') {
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

      if (this.onConnectCallback) this.onConnectCallback();

      // Send initial JOIN notice to trigger participants list update & JOIN announcement
      this.client?.publish({
        destination: `/app/room/${this.roomCode}/join`,
      });
    };

    this.client.onDisconnect = () => {
      console.log('Disconnected from Stomp broker');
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
