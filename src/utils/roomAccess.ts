export type RoomJoinErrorKind =
  | 'password_required'
  | 'incorrect_password'
  | 'not_found'
  | 'ended'
  | 'unauthorized'
  | 'error';

export interface ClassifiedRoomJoinError {
  kind: RoomJoinErrorKind;
  message: string;
}

export interface ShareCopyResult {
  ok: boolean;
  message: string;
}

const SAFE_ROOM_PATH_RE = /^\/room\/[A-Za-z0-9_-]{1,32}$/;
const SAFE_PUBLIC_COLLECTION_PATH_RE = /^\/public-library\/[A-Za-z0-9_-]{1,64}$/;
const SAFE_APP_ROUTES = new Set([
  '/dashboard',
  '/import-source',
  '/public-library',
  '/explore',
  '/recent',
  '/rooms',
  '/profile',
]);

export type RoomsIntent = 'create' | 'join' | 'browser';

/**
 * Resolve requested watchroom hub tab/action intent from query params.
 * Every authenticated user has standard access to create or join rooms.
 */
export function resolveRoomsIntent(
  searchParams: URLSearchParams,
  _allowCreate = true
): RoomsIntent {
  const tab = (searchParams.get('tab') || '').trim().toLowerCase();
  const action = (searchParams.get('action') || '').trim().toLowerCase();
  const candidate = tab || action;
  if (candidate === 'browser') return 'browser';
  if (candidate === 'join') return 'join';
  if (candidate === 'create') return 'create';
  return 'create';
}
const justJoinedTimestamps = new Map<string, number>();

/**
 * Normalize user-entered room codes consistently.
 */
export function normalizeRoomCode(code: string | null | undefined): string {
  return (code || '').trim().toUpperCase();
}

/**
 * In-memory-only flag indicating the user just passed POST /api/rooms/join/{code}
 * in the current SPA navigation (e.g. Dashboard Join form). Never persisted to storage or URL.
 */
export function markRoomJustJoined(code: string): void {
  const norm = normalizeRoomCode(code);
  if (norm) {
    justJoinedTimestamps.set(norm, Date.now());
  }
}

export function isRoomJustJoined(code: string, maxAgeMs = 5000): boolean {
  const norm = normalizeRoomCode(code);
  const ts = justJoinedTimestamps.get(norm);
  if (!ts) return false;
  if (Date.now() - ts > maxAgeMs) {
    justJoinedTimestamps.delete(norm);
    return false;
  }
  return true;
}

export function clearRoomJustJoined(code: string): void {
  justJoinedTimestamps.delete(normalizeRoomCode(code));
}

/**
 * Validate redirect targets strictly as internal relative routes (/room/:code or /dashboard).
 * Strips query/hash parameters and rejects protocol-relative, backslash, scheme, or auth-loop targets.
 */
export function sanitizeRedirectPath(
  target: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!target || typeof target !== 'string') {
    return fallback;
  }
  const trimmed = target.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return fallback;
    }
  }
  try {
    const parsed = new URL(trimmed, 'https://syncstream.invalid');
    if (parsed.origin !== 'https://syncstream.invalid') {
      return fallback;
    }
    const pathname = parsed.pathname;
    if (
      SAFE_APP_ROUTES.has(pathname) ||
      SAFE_ROOM_PATH_RE.test(pathname) ||
      SAFE_PUBLIC_COLLECTION_PATH_RE.test(pathname)
    ) {
      return pathname;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

/**
 * Build canonical share URL containing only origin + room code path (never credentials or passwords).
 */
export function buildShareRoomUrl(origin: string, roomCode: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const normalizedCode = normalizeRoomCode(roomCode);
  return `${cleanOrigin}/room/${encodeURIComponent(normalizedCode)}`;
}

/**
 * Copy a shareable room link using Clipboard API cleanly with failure feedback.
 */
export async function copyShareRoomLink(
  shareUrl: string,
  clipboard: { writeText: (text: string) => Promise<void> } | undefined = typeof navigator !== 'undefined'
    ? navigator.clipboard
    : undefined
): Promise<ShareCopyResult> {
  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return {
      ok: false,
      message: 'Clipboard access unavailable. Copy the room link from your address bar.',
    };
  }
  try {
    await clipboard.writeText(shareUrl);
    return {
      ok: true,
      message: 'Room link copied to clipboard.',
    };
  } catch {
    return {
      ok: false,
      message: 'Failed to copy link. Copy the room URL from your address bar.',
    };
  }
}

/**
 * Classify HTTP / API join failures without leaking raw sensitive data.
 */
export function classifyRoomJoinError(err: unknown): ClassifiedRoomJoinError {
  const anyErr = err as { status?: number; requiresPassword?: boolean; message?: string; detail?: string } | null;
  const status = typeof anyErr?.status === 'number' ? anyErr.status : undefined;
  const rawMessage = String(anyErr?.message || anyErr?.detail || '');
  const requiresPw = Boolean(anyErr?.requiresPassword) || /password/i.test(rawMessage);

  if (status === 404 || /not found/i.test(rawMessage)) {
    return {
      kind: 'not_found',
      message: 'Room not found. Verify the room code or ask the host for a valid link.',
    };
  }
  if (status === 410 || /ended|inactive/i.test(rawMessage)) {
    return {
      kind: 'ended',
      message: 'This room session has ended.',
    };
  }
  if (status === 401) {
    return {
      kind: 'unauthorized',
      message: 'Please sign in to join this room.',
    };
  }
  if (status === 403 && requiresPw) {
    if (/incorrect/i.test(rawMessage)) {
      return {
        kind: 'incorrect_password',
        message: 'Incorrect room password. Please try again.',
      };
    }
    return {
      kind: 'password_required',
      message: 'This room is password-protected. Enter the room password to join.',
    };
  }
  return {
    kind: 'error',
    message: rawMessage || 'Failed to join room.',
  };
}

/**
 * Coordinates HTTP room-join requests and socket readiness across React re-renders / StrictMode.
 * Ensures only one in-flight join exists per (roomCode, passwordKey) and sockets never connect before join succeeds.
 */
export class RoomJoinCoordinator {
  private joinedCode: string | null = null;
  private joinedRoom: any = null;
  private inFlightKey: string | null = null;
  private inFlightPromise: Promise<any> | null = null;

  reset(): void {
    this.joinedCode = null;
    this.joinedRoom = null;
    this.inFlightKey = null;
    this.inFlightPromise = null;
  }

  canConnectSockets(roomCode: string): boolean {
    const norm = normalizeRoomCode(roomCode);
    return Boolean(norm && this.joinedCode === norm && this.joinedRoom !== null);
  }

  async join<T = any>(
    roomCode: string,
    password: string | undefined,
    joinFn: (code: string, pw?: string) => Promise<T>
  ): Promise<T> {
    const norm = normalizeRoomCode(roomCode);
    const hasPw = typeof password === 'string' && password.length > 0;
    const key = `${norm}:${hasPw ? 'with_pw' : 'no_pw'}`;

    if (this.inFlightPromise && this.inFlightKey === key) {
      return this.inFlightPromise as Promise<T>;
    }

    if (this.joinedCode !== norm) {
      this.joinedCode = null;
      this.joinedRoom = null;
    }

    const run = joinFn(norm, hasPw ? password : undefined)
      .then((room) => {
        this.joinedCode = norm;
        this.joinedRoom = room;
        return room;
      })
      .catch((err) => {
        this.joinedCode = null;
        this.joinedRoom = null;
        throw err;
      })
      .finally(() => {
        if (this.inFlightKey === key) {
          this.inFlightKey = null;
          this.inFlightPromise = null;
        }
      });

    this.inFlightKey = key;
    this.inFlightPromise = run;
    return run;
  }
}
