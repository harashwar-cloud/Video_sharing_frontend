import { normalizeRoomCode, sanitizeRedirectPath } from '../utils/roomAccess.ts';
import { normalizeMediaApiOrigin } from '../utils/mediaStreamHelpers.ts';
import type {
  AccountTypeOption,
  AdminAuthorizationItem,
  AdminRequestStatus,
  AuthTokenResponse,
  GoogleAuthResponse,
  LoginRoleOption,
  PermissionAuditEvent,
  RoomMemberItem,
  RoomParticipantLocation,
  RoomSnapshotPayload,
  RoomStatusCounts,
  UserProfileResponse,
} from '../utils/authValidation.ts';
import type {
  DriveFolderResolveResponse,
  DriveOAuthStatus,
  DrivePlaybackSession,
  DriveVideoItem,
} from '../utils/googleDriveHelpers.ts';
import type {
  ExternalWebsiteAllowlistResponse,
  ExternalWebsiteState,
} from '../utils/externalWebsiteHelpers.ts';
import type { YouTubeSyncState } from '../utils/youtubeSyncHelpers.ts';
import type {
  OnlineMovieMediaType,
  OnlineMoviesConfig,
  OnlineMovieSyncState,
  ResolvedMovieSourcesBundle,
  TmdbGenre,
  TmdbHomeFeed,
  TmdbMovieDetails,
  TmdbPaginatedCards,
  TmdbSeasonDetails,
  TmdbTvDetails,
} from '../utils/onlineMoviesHelpers.ts';
import type {
  DesktopHandoffCreateResponse,
  DesktopHandoffExchangeResponse,
  NetMirrorRoomSyncState,
} from '../lib/desktopBridge.ts';

export type {
  ExternalWebsiteAllowlistResponse,
  ExternalWebsiteState,
  OnlineMoviesConfig,
  OnlineMovieSyncState,
  YouTubeSyncState,
};

export const API_ORIGIN = normalizeMediaApiOrigin(import.meta.env?.VITE_API_URL);
const API_BASE_URL = `${API_ORIGIN}/api`;

/** Route a provider embed URL through the backend ad-stripping proxy.
 *  The proxy is served at the real /embed/{provider}/{type}/{id} path so
 *  the player JS sees the correct window.location.pathname. Iframes
 *  cannot set an Authorization header, so the JWT travels as ?token=. */
export const embedProxyUrl = (rawUrl: string): string => {
  const parsed = new URL(rawUrl);
  const provider = parsed.hostname.includes('codespecters') ? 'nexstream' : 'vidsrc';
  const token = getToken();
  const qs = new URLSearchParams(parsed.search);
  if (token) qs.set('token', token);
  return `${API_ORIGIN}/embed/${provider}${parsed.pathname}?${qs.toString()}`;
};
const DEFAULT_REQUEST_TIMEOUT_MS = 45000;
const UPLOAD_REQUEST_TIMEOUT_MS = 120000;

export interface RoomCreatorSummary {
  id: string | number;
  username: string;
  role: string;
}

export type NetMirrorStatus = 'available_embeddable' | 'blocked_by_headers' | 'unavailable';

export interface NetMirrorState {
  url: string;
  domain: string;
  status: NetMirrorStatus;
  reachable: boolean;
  embeddable: boolean;
  dnsResolved: boolean;
  httpsReachable: boolean;
  httpStatus: number | null;
  officialEmbeddingPermitted: boolean;
  reason: string;
  blockReason?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
  checkedAtMs: number;
  revision: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  code: string;
  currentVideo: any | null;
  externalWebsite?: ExternalWebsiteState | null;
  netmirror?: NetMirrorState | null;
  netmirrorSync?: NetMirrorRoomSyncState | null;
  youtubeSync?: YouTubeSyncState | null;
  onlineMovieSync?: OnlineMovieSyncState | null;
  creator: RoomCreatorSummary | null;
  isPasswordProtected?: boolean;
  chatLocked?: boolean;
  active: boolean;
  createdAt: string;
  myRoomRole?: 'ROOM_ADMIN' | 'ROOM_VIEWER' | null;
  isCreator?: boolean;
  myRoomPermission?: 'OWNER' | 'FULL_ACCESS' | 'STANDARD';
  canControlPlayback?: boolean;
  canManageParticipants?: boolean;
  canManageSettings?: boolean;
  canModerateChat?: boolean;
  myChatMuted?: boolean;
  fullAccessCapabilities?: string[];
  generatedPassword?: string;
}

export type AuthRecoveryAction = 'SIGN_IN' | 'VERIFY_EMAIL' | 'GOOGLE_SIGN_IN' | 'CONTACT_SUPPORT';

export class ApiError extends Error {
  status: number;
  requiresPassword?: boolean;
  requiresVerification?: boolean;
  email?: string;
  maskedEmail?: string;
  pendingToken?: string;
  retryAfter?: number;
  attemptsRemaining?: number;
  detail?: string;
  code?: string;
  action?: AuthRecoveryAction | string;
  authProvider?: string;

  constructor(
    message: string,
    status: number,
    requiresPassword?: boolean,
    detail?: string,
    extra?: {
      requiresVerification?: boolean;
      email?: string;
      maskedEmail?: string;
      pendingToken?: string;
      retryAfter?: number;
      attemptsRemaining?: number;
      code?: string;
      action?: AuthRecoveryAction | string;
      authProvider?: string;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.requiresPassword = requiresPassword;
    this.detail = detail;
    this.requiresVerification = extra?.requiresVerification;
    this.email = extra?.email;
    this.maskedEmail = extra?.maskedEmail;
    this.pendingToken = extra?.pendingToken;
    this.retryAfter = extra?.retryAfter;
    this.attemptsRemaining = extra?.attemptsRemaining;
    this.code = extra?.code;
    this.action = extra?.action;
    this.authProvider = extra?.authProvider;
  }
}

export interface PendingVerificationState {
  email: string;
  maskedEmail: string;
  pendingToken: string | null;
  newEmailInput: string;
  expirySeconds: number | null;
  cooldown: number;
}

export interface FailedEmailChangeSyncResult {
  updatedEmail: boolean;
  state: PendingVerificationState;
  errorMessage: string;
}

/**
 * Synchronize client pending-verification state when /api/auth/otp/change-email
 * returns a delivery error (e.g. HTTP 503) after already updating the pending user's
 * email on the backend and rotating pendingToken.
 */
export function syncPendingVerificationOnChangeEmailError(
  current: PendingVerificationState,
  err: unknown,
  fallbackMaskFn: (email: string) => string
): FailedEmailChangeSyncResult {
  const apiErr = err instanceof ApiError ? err : (err as Partial<ApiError> | null);
  const rawMessage =
    (typeof apiErr?.message === 'string' && apiErr.message.trim()) ||
    'Unable to deliver verification email right now.';
  const rawToken =
    typeof apiErr?.pendingToken === 'string' && apiErr.pendingToken.trim()
      ? apiErr.pendingToken.trim()
      : null;
  const rawEmail =
    typeof apiErr?.email === 'string' && apiErr.email.trim()
      ? apiErr.email.trim().toLowerCase()
      : '';
  const hasCommittedEmailUpdate = Boolean(
    rawEmail && rawToken && apiErr?.requiresVerification === true
  );

  if (!hasCommittedEmailUpdate) {
    return {
      updatedEmail: false,
      state: {
        ...current,
        pendingToken: rawToken ?? current.pendingToken,
        cooldown: typeof apiErr?.retryAfter === 'number' ? apiErr.retryAfter : current.cooldown,
      },
      errorMessage: rawMessage,
    };
  }

  const nextMasked =
    (typeof apiErr?.maskedEmail === 'string' && apiErr.maskedEmail.trim()) ||
    fallbackMaskFn(rawEmail);
  return {
    updatedEmail: true,
    state: {
      email: rawEmail,
      maskedEmail: nextMasked,
      pendingToken: rawToken,
      newEmailInput: rawEmail,
      expirySeconds: null,
      cooldown: typeof apiErr?.retryAfter === 'number' ? apiErr.retryAfter : current.cooldown,
    },
    errorMessage: `Your email was updated to ${nextMasked}, but we could not send the verification code (${rawMessage}). Click Resend code or Retry email to send a new PIN.`,
  };
}

// Retrieve token helper
export const getToken = () => localStorage.getItem('token');
export const getUsername = () => localStorage.getItem('username');
export const getRole = () => localStorage.getItem('role');
export const getIsTeamMember = () => localStorage.getItem('isTeamMember') === '1';

// Set auth helper
export const setAuthData = (
  token: string,
  username: string,
  role: string,
  isTeamMember?: boolean
) => {
  localStorage.setItem('token', token);
  localStorage.setItem('username', username);
  localStorage.setItem('role', role);
  if (typeof isTeamMember === 'boolean') {
    localStorage.setItem('isTeamMember', isTeamMember ? '1' : '0');
  }
};

// Clear auth helper
export const clearAuthData = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('username');
  localStorage.removeItem('role');
  localStorage.removeItem('isTeamMember');
};

function classifyNetworkFailure(err: unknown, didTimeout: boolean): string {
  if (didTimeout || (err instanceof Error && err.name === 'AbortError')) {
    return 'The Movbee server took too long to respond. Check your connection and retry.';
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Check your internet connection and try again.';
  }
  return 'Unable to reach the Movbee server. Verify the backend is running and try again.';
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  if (options.signal) {
    return fetch(url, options);
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

// Custom fetch client with JWT inclusion, bounded timeout, and idempotent GET retry
const request = async (endpoint: string, options: RequestInit = {}) => {
  const token = getToken();
  const headers = new Headers(options.headers || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // Set Content-Type only if it's not FormData (which sets its own boundary)
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const method = (options.method || 'GET').toUpperCase();
  const isFormUpload = options.body instanceof FormData;
  const timeoutMs = isFormUpload ? UPLOAD_REQUEST_TIMEOUT_MS : DEFAULT_REQUEST_TIMEOUT_MS;
  const maxAttempts = method === 'GET' && !options.signal ? 2 : 1;
  const targetUrl = `${API_BASE_URL}${endpoint}`;
  const isDev = Boolean((import.meta.env as { DEV?: boolean } | undefined)?.DEV);

  let response: Response | null = null;
  let lastErrorMsg = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startMs = Date.now();
    try {
      response = await fetchWithTimeout(
        targetUrl,
        {
          credentials: options.credentials ?? 'include',
          ...options,
          headers,
        },
        timeoutMs
      );
      if (
        attempt < maxAttempts &&
        (response.status === 502 || response.status === 503 || response.status === 504)
      ) {
        await new Promise((r) => globalThis.setTimeout(r, 250));
        continue;
      }
      break;
    } catch (networkErr) {
      if (options.signal?.aborted) {
        throw networkErr instanceof Error
          ? networkErr
          : new DOMException('The operation was aborted.', 'AbortError');
      }
      const elapsed = Date.now() - startMs;
      const didTimeout = elapsed >= timeoutMs - 50;
      lastErrorMsg = classifyNetworkFailure(networkErr, didTimeout);
      if (isDev) {
        console.warn(
          `[Movbee API] ${method} ${targetUrl} attempt ${attempt}/${maxAttempts} failed:`,
          networkErr instanceof Error ? networkErr.message : 'fetch failed'
        );
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => globalThis.setTimeout(r, 250));
        continue;
      }
      throw new ApiError(lastErrorMsg, didTimeout ? 408 : 0);
    }
  }

  if (!response) {
    throw new ApiError(lastErrorMsg || 'Unable to reach the Movbee server.', 0);
  }

  if (!response.ok) {
    const isDev = Boolean((import.meta.env as { DEV?: boolean } | undefined)?.DEV);
    let errorMsg = '';
    let requiresPassword = false;
    let requiresVerification = false;
    let email: string | undefined;
    let maskedEmail: string | undefined;
    let pendingToken: string | undefined;
    let retryAfter: number | undefined;
    let attemptsRemaining: number | undefined;
    let detail: string | undefined;
    let code: string | undefined;
    let action: string | undefined;
    let authProvider: string | undefined;

    const rawText = await response.text().catch(() => '');
    const trimmedText = rawText.trim();
    if (trimmedText) {
      try {
        const err = JSON.parse(trimmedText);
        if (err && typeof err === 'object') {
          errorMsg =
            (typeof err.message === 'string' && err.message) ||
            (typeof err.detail === 'string' && err.detail) ||
            '';
          requiresPassword = Boolean(err.requiresPassword);
          requiresVerification = Boolean(err.requiresVerification);
          email = typeof err.email === 'string' ? err.email : undefined;
          maskedEmail = typeof err.maskedEmail === 'string' ? err.maskedEmail : undefined;
          pendingToken = typeof err.pendingToken === 'string' ? err.pendingToken : undefined;
          retryAfter = typeof err.retryAfter === 'number' ? err.retryAfter : undefined;
          attemptsRemaining =
            typeof err.attemptsRemaining === 'number' ? err.attemptsRemaining : undefined;
          detail = typeof err.detail === 'string' ? err.detail : undefined;
          code = typeof err.code === 'string' ? err.code : undefined;
          action = typeof err.action === 'string' ? err.action : undefined;
          authProvider = typeof err.authProvider === 'string' ? err.authProvider : undefined;
        }
      } catch {
        // Avoid displaying raw HTML proxy/server error documents in UI alerts
        if (!trimmedText.startsWith('<')) {
          errorMsg = trimmedText;
        }
      }
    }

    if (!errorMsg) {
      if (response.status === 404) {
        errorMsg = 'We could not find what you requested (HTTP 404).';
      } else if (response.status === 502 || response.status === 503 || response.status === 504) {
        errorMsg = `Movbee is currently unavailable (HTTP ${response.status}). Please try again in a moment.`;
      } else if (response.status >= 500) {
        errorMsg = `Movbee encountered an error (HTTP ${response.status}). Please try again.`;
      } else {
        errorMsg = `Request could not be completed (HTTP ${response.status}). Please try again.`;
      }
    }

    if (isDev) {
      console.warn(
        `[Movbee API] ${options.method || 'GET'} ${API_BASE_URL}${endpoint} -> HTTP ${response.status}: ${errorMsg}`
      );
    }

    const isDriveEndpoint = /^\/(?:google-drive|integrations\/google-drive|drive)(?:\/|$)/.test(endpoint);
    const isDriveAuthRequired = response.headers.get('X-Drive-Auth-Required') === 'true';
    const lowerErrMsg = errorMsg.toLowerCase();
    const isMovbeeSessionUnauthorized =
      !isDriveAuthRequired &&
      (!isDriveEndpoint ||
        lowerErrMsg.includes('validate credentials') ||
        lowerErrMsg.includes('not authenticated') ||
        lowerErrMsg.includes('authentication token') ||
        lowerErrMsg.includes('account is inactive') ||
        lowerErrMsg.includes('session revoked'));

    if (response.status === 401 && !endpoint.startsWith('/auth/') && isMovbeeSessionUnauthorized) {
      clearAuthData();
      if (typeof window !== 'undefined' && window.location) {
        const safeTarget = sanitizeRedirectPath(window.location.pathname, '');
        window.location.href = safeTarget
          ? `/login?redirect=${encodeURIComponent(safeTarget)}`
          : '/login';
      }
    }

    throw new ApiError(errorMsg, response.status, requiresPassword, detail, {
      requiresVerification,
      email,
      maskedEmail,
      pendingToken,
      retryAfter,
      attemptsRemaining,
      code,
      action,
      authProvider,
    });
  }

  // Return text if body is empty, otherwise JSON
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return response.json();
  }
  return response.text();
};

export interface RegistrationStatusResponse {
  registrationEnabled: boolean;
  emailRegistrationEnabled: boolean;
  googleRegistrationEnabled: boolean;
  message?: string | null;
  reachable?: boolean;
}

export const api = {
  checkServerHealth: async (
    timeoutMs = 35000
  ): Promise<{
    ok: boolean;
    status: number;
    message?: string;
    registrationEnabled?: boolean;
    emailRegistrationEnabled?: boolean;
    googleRegistrationEnabled?: boolean;
  }> => {
    try {
      const res = await fetchWithTimeout(
        `${API_ORIGIN}/health`,
        { method: 'GET', credentials: 'include' },
        timeoutMs
      );
      let registrationEnabled: boolean | undefined;
      let emailRegistrationEnabled: boolean | undefined;
      let googleRegistrationEnabled: boolean | undefined;
      if (res.ok) {
        const body = await res.json().catch(() => null);
        if (typeof body?.registrationEnabled === 'boolean') {
          registrationEnabled = body.registrationEnabled;
        }
        if (typeof body?.emailRegistrationEnabled === 'boolean') {
          emailRegistrationEnabled = body.emailRegistrationEnabled;
        } else if (typeof registrationEnabled === 'boolean') {
          emailRegistrationEnabled = registrationEnabled;
        }
        if (typeof body?.googleRegistrationEnabled === 'boolean') {
          googleRegistrationEnabled = body.googleRegistrationEnabled;
        }
      }
      return {
        ok: res.ok,
        status: res.status,
        registrationEnabled,
        emailRegistrationEnabled,
        googleRegistrationEnabled,
        message: res.ok ? 'Movbee server is online.' : `Server responded with HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        message: classifyNetworkFailure(err, false),
      };
    }
  },
  getRegistrationStatus: async (timeoutMs = 15000): Promise<RegistrationStatusResponse> => {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/auth/registration-status`,
        { method: 'GET', credentials: 'include' },
        timeoutMs
      );
      if (res.ok) {
        const body = await res.json().catch(() => null);
        const emailEnabled =
          typeof body?.emailRegistrationEnabled === 'boolean'
            ? body.emailRegistrationEnabled
            : body?.registrationEnabled === true;
        const googleEnabled =
          typeof body?.googleRegistrationEnabled === 'boolean'
            ? body.googleRegistrationEnabled
            : true;
        return {
          registrationEnabled: emailEnabled,
          emailRegistrationEnabled: emailEnabled,
          googleRegistrationEnabled: googleEnabled,
          message: typeof body?.message === 'string' ? body.message : null,
          reachable: true,
        };
      }
      return {
        registrationEnabled: false,
        emailRegistrationEnabled: false,
        googleRegistrationEnabled: true,
        message: null,
        reachable: true,
      };
    } catch {
      return {
        registrationEnabled: false,
        emailRegistrationEnabled: false,
        googleRegistrationEnabled: true,
        message: null,
        reachable: false,
      };
    }
  },
  fetchAuthorizedBlobUrl: async (endpointPath: string): Promise<string> => {
    const token = getToken();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}${endpointPath}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
      DEFAULT_REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
  // Auth
  login: (body: {
    identifier?: string;
    username?: string;
    password: string;
    expectedRole?: LoginRoleOption;
  }): Promise<AuthTokenResponse> =>
    request('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  getCurrentUser: (): Promise<UserProfileResponse> =>
    request('/auth/me'),
  createDesktopHandoff: (nextPath: string): Promise<DesktopHandoffCreateResponse> =>
    request('/auth/desktop-handoff', {
      method: 'POST',
      body: JSON.stringify({ nextPath }),
    }),
  exchangeDesktopHandoff: (code: string): Promise<DesktopHandoffExchangeResponse> =>
    request('/auth/desktop-handoff/exchange', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  register: (body: {
    fullName?: string;
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
    accountType?: AccountTypeOption;
  }): Promise<{
    success?: boolean;
    code?: string;
    requiresVerification: boolean;
    email: string;
    maskedEmail?: string;
    username: string;
    fullName?: string;
    accountType?: AccountTypeOption;
    adminRequestStatus?: AdminRequestStatus | null;
    pendingToken?: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
    message: string;
  }> => request('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  otpSend: (body: {
    email: string;
    purpose?: 'email_verification';
    pendingToken?: string;
    fullName?: string;
    username?: string;
    password?: string;
    confirmPassword?: string;
    accountType?: AccountTypeOption;
  }): Promise<{
    success: boolean;
    code: string;
    requiresVerification: boolean;
    email: string;
    maskedEmail?: string;
    pendingToken?: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
    message: string;
  }> => request('/auth/otp/send', { method: 'POST', body: JSON.stringify(body) }),
  otpVerify: (body: {
    email: string;
    otp: string;
    purpose?: 'email_verification';
  }): Promise<{
    success: boolean;
    verified: boolean;
    code: string;
    message: string;
    username?: string;
    fullName?: string;
    email?: string;
    maskedEmail?: string;
    role?: string;
    isTeamMember?: boolean;
    accountType?: AccountTypeOption;
    adminRequestStatus?: AdminRequestStatus | null;
  }> => request('/auth/otp/verify', { method: 'POST', body: JSON.stringify(body) }),
  otpResend: (body: {
    email: string;
    purpose?: 'email_verification';
  }): Promise<{
    success: boolean;
    code: string;
    message: string;
    maskedEmail?: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
  }> => request('/auth/otp/resend', { method: 'POST', body: JSON.stringify(body) }),
  otpChangeEmail: (body: {
    pendingToken: string;
    newEmail: string;
    currentEmail?: string;
  }): Promise<{
    success: boolean;
    code: string;
    requiresVerification: boolean;
    email: string;
    maskedEmail?: string;
    pendingToken: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
    message: string;
  }> => request('/auth/otp/change-email', { method: 'POST', body: JSON.stringify(body) }),
  verifyEmail: (body: { email: string; pin: string }): Promise<{
    verified: boolean;
    message: string;
    username?: string;
    fullName?: string;
    email?: string;
    role?: string;
    accountType?: AccountTypeOption;
    adminRequestStatus?: AdminRequestStatus | null;
  }> => request('/auth/verify-email', { method: 'POST', body: JSON.stringify(body) }),
  resendVerification: (body: { email: string }): Promise<{
    message: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
  }> => request('/auth/resend-verification', { method: 'POST', body: JSON.stringify(body) }),
  googleAuth: (
    credential: string,
    roleOrOptions?: LoginRoleOption | { expectedRole?: LoginRoleOption; accountType?: AccountTypeOption }
  ): Promise<GoogleAuthResponse> => {
    const opts =
      typeof roleOrOptions === 'string' ? { expectedRole: roleOrOptions } : roleOrOptions || {};
    return request('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential, ...opts }),
    });
  },
  linkGoogleAccount: (
    linkToken: string,
    password: string,
    roleOrOptions?: LoginRoleOption | { expectedRole?: LoginRoleOption; accountType?: AccountTypeOption }
  ): Promise<AuthTokenResponse> => {
    const opts =
      typeof roleOrOptions === 'string' ? { expectedRole: roleOrOptions } : roleOrOptions || {};
    return request('/auth/google/link', {
      method: 'POST',
      body: JSON.stringify({ linkToken, password, ...opts }),
    });
  },
  getAdminRequests: (status = 'PENDING'): Promise<{ requests: UserProfileResponse[] }> =>
    request(`/admin/requests${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  getAdminUsers: (search?: string): Promise<{ users: UserProfileResponse[] }> =>
    request(`/admin/users${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  authorizeAdminUser: (userId: string): Promise<{ user: UserProfileResponse }> =>
    request(`/admin/users/${encodeURIComponent(userId)}/authorize-admin`, { method: 'POST' }),
  getAdminAuthorizations: (): Promise<{ authorizations: AdminAuthorizationItem[] }> =>
    request('/admin/authorizations'),
  createAdminAuthorization: (
    email: string,
    expiresInHours = 168
  ): Promise<{ authorization: AdminAuthorizationItem }> =>
    request('/admin/authorizations', {
      method: 'POST',
      body: JSON.stringify({ email, expiresInHours }),
    }),
  revokeAdminAuthorization: (authId: string): Promise<{ authorization: AdminAuthorizationItem }> =>
    request(`/admin/authorizations/${encodeURIComponent(authId)}`, { method: 'DELETE' }),
  getPermissionHistory: (roomCode?: string): Promise<{ events: PermissionAuditEvent[] }> =>
    request(
      `/admin/permission-history${roomCode ? `?roomCode=${encodeURIComponent(roomCode)}` : ''}`
    ),

  // Videos
  getVideos: (search?: string) => request(`/videos${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getVideo: (id: number | string) => request(`/videos/${encodeURIComponent(String(id))}`),
  deleteVideo: (id: number | string) => request(`/videos/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
  uploadVideo: (formData: FormData) => request('/videos/upload', {
    method: 'POST',
    body: formData,
  }),
  uploadVideoWithProgress: (
    formData: FormData,
    onProgress?: (percent: number) => void
  ): Promise<any> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/videos/upload`);
      xhr.withCredentials = true;
      xhr.timeout = UPLOAD_REQUEST_TIMEOUT_MS;
      const token = getToken();
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          const pct = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
          onProgress(pct);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null);
          } catch {
            resolve(xhr.responseText);
          }
          return;
        }
        let message = `Upload failed (HTTP ${xhr.status}).`;
        try {
          const err = JSON.parse(xhr.responseText || '{}');
          if (typeof err.message === 'string' && err.message) message = err.message;
          else if (typeof err.detail === 'string' && err.detail) message = err.detail;
        } catch {
          // Keep status message
        }
        reject(new ApiError(message, xhr.status));
      };
      xhr.onerror = () => {
        reject(new ApiError('Unable to upload video due to a network error. Please try again.', 0));
      };
      xhr.ontimeout = () => {
        reject(new ApiError('Video upload timed out. Try a smaller file or verify your connection.', 408));
      };
      xhr.send(formData);
    }),

  // Rooms
  createRoom: (name: string, password?: string): Promise<RoomSummary> =>
    request('/rooms', {
      method: 'POST',
      body: JSON.stringify(password ? { name, password } : { name }),
    }),
  getRooms: (): Promise<RoomSummary[]> => request('/rooms'),
  joinRoom: (code: string, password?: string, handoffGrant?: string): Promise<RoomSummary> => {
    const normalizedCode = normalizeRoomCode(code);
    const hasPw = typeof password === 'string' && password.length > 0;
    const hasGrant = typeof handoffGrant === 'string' && handoffGrant.length > 0;
    const payload: Record<string, string> = {};
    if (hasPw) payload.password = password;
    if (hasGrant) payload.handoffGrant = handoffGrant;
    return request(`/rooms/join/${encodeURIComponent(normalizedCode)}`, {
      method: 'POST',
      ...(hasPw || hasGrant ? { body: JSON.stringify(payload) } : {}),
    });
  },
  getRoomDetails: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}`),
  getParticipants: (code: string) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/participants`),
  getRoomMembers: (code: string): Promise<RoomSnapshotPayload> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/members`),
  getRoomMap: (code: string): Promise<RoomSnapshotPayload> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/map`),
  setLocationSharing: (
    code: string,
    enabled: boolean,
    coords?: { latitude: number; longitude: number } | null
  ): Promise<{
    roomCode: string;
    locationSharingEnabled: boolean;
    members: RoomMemberItem[];
    locations: RoomParticipantLocation[];
    statusCounts: RoomStatusCounts;
  }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/location-sharing`, {
      method: 'POST',
      body: JSON.stringify(
        coords ? { enabled, latitude: coords.latitude, longitude: coords.longitude } : { enabled }
      ),
    }),
  sendRoomLocation: (
    code: string,
    latitude: number,
    longitude: number
  ): Promise<{ location: RoomParticipantLocation }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/location`, {
      method: 'POST',
      body: JSON.stringify({ latitude, longitude }),
    }),
  leaveRoom: (
    code: string
  ): Promise<{ roomCode: string; left: boolean; statusCounts: RoomStatusCounts }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/leave`, {
      method: 'POST',
    }),
  removeRoomMember: (
    code: string,
    targetUsername: string
  ): Promise<{
    removedUsername: string;
    members: RoomMemberItem[];
    locations: RoomParticipantLocation[];
    statusCounts: RoomStatusCounts;
    message: string;
  }> =>
    request(
      `/rooms/${encodeURIComponent(normalizeRoomCode(code))}/members/${encodeURIComponent(
        targetUsername
      )}`,
      { method: 'DELETE' }
    ),
  updateRoomMemberRole: (
    code: string,
    targetUsername: string,
    roomRole: 'ROOM_ADMIN' | 'ROOM_VIEWER'
  ): Promise<{
    member: any;
    members: RoomMemberItem[];
    statusCounts?: RoomStatusCounts;
    message: string;
  }> =>
    request(
      `/rooms/${encodeURIComponent(normalizeRoomCode(code))}/members/${encodeURIComponent(
        targetUsername
      )}/role`,
      {
        method: 'POST',
        body: JSON.stringify({ roomRole }),
      }
    ),
  updateRoomMemberPermission: (
    code: string,
    targetUsername: string,
    permissionLevel: 'STANDARD' | 'FULL_ACCESS',
    canManageParticipants = false
  ): Promise<{
    member: any;
    members: RoomMemberItem[];
    statusCounts?: RoomStatusCounts;
    message: string;
  }> =>
    request(
      `/rooms/${encodeURIComponent(normalizeRoomCode(code))}/members/${encodeURIComponent(
        targetUsername
      )}/permissions`,
      {
        method: 'POST',
        body: JSON.stringify({
          roomRole: permissionLevel === 'FULL_ACCESS' ? 'ROOM_ADMIN' : 'ROOM_VIEWER',
          permissionLevel,
          canManageParticipants,
        }),
      }
    ),
  updateRoomSettings: (
    code: string,
    body: { name?: string; chatLocked?: boolean }
  ): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getExternalWebsiteAllowlist: (): Promise<ExternalWebsiteAllowlistResponse> =>
    request('/external-websites/allowlist'),

  setRoomExternalWebsite: (
    code: string,
    body: { url: string; title?: string }
  ): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/external-website`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  clearRoomExternalWebsite: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/external-website`, {
      method: 'DELETE',
    }),

  getRoomNetMirror: (code: string): Promise<{ roomCode: string; netmirror: NetMirrorState | null }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror`),

  setRoomNetMirror: (code: string, url: string = 'https://netmirror.gold/'): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror`, {
      method: 'PUT',
      body: JSON.stringify({ url }),
    }),

  recheckRoomNetMirror: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror/recheck`, {
      method: 'POST',
    }),

  clearRoomNetMirror: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror`, {
      method: 'DELETE',
    }),

  getRoomYouTube: (code: string): Promise<{ roomCode: string; youtubeSync: YouTubeSyncState | null }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/youtube`),

  setRoomYouTube: (
    code: string,
    body: { url: string; title?: string }
  ): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/youtube`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  clearRoomYouTube: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/youtube`, {
      method: 'DELETE',
    }),

  // Native Online Movies (TMDB Catalog Proxy + Authorized Playback Providers)
  getOnlineMoviesConfig: (): Promise<OnlineMoviesConfig> => request('/movies/config'),

  getOnlineMoviesHome: (params?: { language?: string; region?: string }): Promise<TmdbHomeFeed> => {
    const qs = new URLSearchParams();
    if (params?.language) qs.set('language', params.language);
    if (params?.region) qs.set('region', params.region);
    const tail = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/movies/home${tail}`);
  },

  getOnlineMoviesGenres: (
    language?: string
  ): Promise<{ movie: TmdbGenre[]; tv: TmdbGenre[]; all: TmdbGenre[] }> => {
    const tail = language ? `?language=${encodeURIComponent(language)}` : '';
    return request(`/movies/genres${tail}`);
  },

  discoverOnlineMovies: (params: {
    category: string;
    genreId?: number | null;
    sortBy?: string;
    page?: number;
    language?: string;
    region?: string;
  }): Promise<TmdbPaginatedCards> => {
    const qs = new URLSearchParams();
    qs.set('category', params.category);
    if (params.genreId) qs.set('genreId', String(params.genreId));
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.page) qs.set('page', String(params.page));
    if (params.language) qs.set('language', params.language);
    if (params.region) qs.set('region', params.region);
    return request(`/movies/discover?${qs.toString()}`);
  },

  searchOnlineMovies: (params: {
    q: string;
    mediaType?: 'all' | 'movie' | 'tv';
    page?: number;
    language?: string;
  }): Promise<TmdbPaginatedCards> => {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.mediaType) qs.set('mediaType', params.mediaType);
    if (params.page) qs.set('page', String(params.page));
    if (params.language) qs.set('language', params.language);
    return request(`/movies/search?${qs.toString()}`);
  },

  searchNetMirror: (params: {
    q: string;
    mediaType?: 'all' | 'movie' | 'tv';
    limit?: number;
    signal?: AbortSignal;
  }): Promise<{
    provider: string;
    query: string;
    mediaType: 'all' | 'movie' | 'tv';
    count: number;
    cached: boolean;
    results: Array<{
      id: number | null;
      imdb_id: string | null;
      title: string;
      media_type: 'movie' | 'tv';
      type: string;
      release_date: number | null;
      vote_average: number | null;
      backdrop_path: string | null;
    }>;
  }> => {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.mediaType) qs.set('mediaType', params.mediaType);
    if (params.limit) qs.set('limit', String(params.limit));
    return request(`/netmirror/search?${qs.toString()}`, { signal: params.signal });
  },

  getOnlineMovieDetails: (tmdbId: number): Promise<TmdbMovieDetails> =>
    request(`/movies/movie/${encodeURIComponent(String(tmdbId))}`),

  getOnlineTvDetails: (tmdbId: number): Promise<TmdbTvDetails> =>
    request(`/movies/tv/${encodeURIComponent(String(tmdbId))}`),

  getOnlineTvSeason: (tmdbId: number, seasonNumber: number): Promise<TmdbSeasonDetails> =>
    request(
      `/movies/tv/${encodeURIComponent(String(tmdbId))}/season/${encodeURIComponent(String(seasonNumber))}`
    ),

  getOnlineMovieVariants: (
    mediaType: OnlineMovieMediaType,
    tmdbId: number
  ): Promise<{
    configured: boolean;
    defaultSubjectId: string | null;
    defaultLanguage: string | null;
    variants: Array<{ language: string; subjectId?: string; detailPath?: string }>;
    languages: string[];
    error: string | null;
  }> =>
    request(`/movies/${encodeURIComponent(mediaType)}/${encodeURIComponent(String(tmdbId))}/variants`),

  getOnlineMovieSources: (
    mediaType: OnlineMovieMediaType,
    tmdbId: number,
    params?: { season?: number; episode?: number; progress?: number; includeNetmirror?: boolean }
  ): Promise<ResolvedMovieSourcesBundle> => {
    const qs = new URLSearchParams();
    if (params?.season !== undefined) qs.set('season', String(params.season));
    if (params?.episode !== undefined) qs.set('episode', String(params.episode));
    if (params?.progress !== undefined) qs.set('progress', String(params.progress));
    if (params?.includeNetmirror) qs.set('includeNetmirror', 'true');
    const tail = qs.toString() ? `?${qs.toString()}` : '';
    return request(
      `/movies/${encodeURIComponent(mediaType)}/${encodeURIComponent(String(tmdbId))}/sources${tail}`
    );
  },

  getRoomOnlineMovie: (
    code: string
  ): Promise<{ roomCode: string; onlineMovieSync: OnlineMovieSyncState | null }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/online-movies`),

  selectRoomOnlineMovie: (
    code: string,
    payload: {
      mediaType: OnlineMovieMediaType;
      tmdbId: number;
      seasonNumber?: number | null;
      episodeNumber?: number | null;
      providerId?: string | null;
      progressSeconds?: number;
      language?: string;
    }
  ): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/online-movies/select`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  clearRoomOnlineMovie: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/online-movies`, {
      method: 'DELETE',
    }),
  getRoomNetMirrorSync: (
    code: string
  ): Promise<{ roomCode: string; netmirrorSync: NetMirrorRoomSyncState | null }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror-sync`),
  setRoomNetMirrorSync: (
    code: string,
    payload: { url: string; title?: string; hasVideoControl?: boolean }
  ): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror-sync`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  clearRoomNetMirrorSync: (code: string): Promise<RoomSummary> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/netmirror-sync`, {
      method: 'DELETE',
    }),
  deleteRoomChatMessage: (
    code: string,
    messageId: string
  ): Promise<{ deleted: boolean; messageId: string }> =>
    request(
      `/rooms/${encodeURIComponent(normalizeRoomCode(code))}/chat/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    ),
  moderateRoomMemberChat: (
    code: string,
    targetUsername: string,
    muted: boolean
  ): Promise<{ member: any; members: RoomMemberItem[]; message: string }> =>
    request(
      `/rooms/${encodeURIComponent(normalizeRoomCode(code))}/members/${encodeURIComponent(
        targetUsername
      )}/chat-moderation`,
      {
        method: 'POST',
        body: JSON.stringify({ muted }),
      }
    ),
  getRoomPermissionHistory: (code: string): Promise<{ events: PermissionAuditEvent[] }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/permission-history`),
  getAnalytics: (code: string) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/analytics`),
  getRoomPlaybackMetrics: (code: string) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/playback-metrics`),
  changeVideo: (code: string, videoId: string | number) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/change-video/${encodeURIComponent(String(videoId))}`, {
      method: 'POST',
    }),
  endSession: (code: string) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}`, { method: 'DELETE' }),
  updateRoomPassword: (code: string, password?: string | null): Promise<RoomSummary> => {
    const encodedCode = encodeURIComponent(normalizeRoomCode(code));
    if (password === null || password === undefined || password === '') {
      return request(`/rooms/${encodedCode}/password`, { method: 'DELETE' });
    }
    return request(`/rooms/${encodedCode}/password`, {
      method: 'PUT',
      body: JSON.stringify({ password }),
    });
  },
  getChatHistory: (code: string) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/chat-history`),

  // Google Drive (Official OAuth 2.0, API v3 Folder Browser & Range Playback Sessions)
  getGoogleDriveStatus: (): Promise<DriveOAuthStatus> =>
    request('/integrations/google-drive/status'),
  connectGoogleDrive: (redirectPath = '/profile'): Promise<{ authorizationUrl: string; state: string }> =>
    request('/integrations/google-drive/connect', {
      method: 'POST',
      body: JSON.stringify({ redirectPath }),
    }),
  completeGoogleDriveGisConnect: (
    accessToken: string,
    expiresIn?: number
  ): Promise<{ connected: boolean; connection: any }> =>
    request('/integrations/google-drive/gis-token', {
      method: 'POST',
      body: JSON.stringify({ accessToken, expiresIn }),
    }),
  disconnectGoogleDrive: (): Promise<{ disconnected: boolean; connection: any }> =>
    request('/integrations/google-drive/disconnect', {
      method: 'POST',
    }),
  resolveGoogleDriveFolder: (
    folderUrl: string,
    preferPublic = false
  ): Promise<DriveFolderResolveResponse> =>
    request('/google-drive/folders/resolve', {
      method: 'POST',
      body: JSON.stringify({ folderUrl, preferPublic }),
    }),
  listGoogleDriveFolderFiles: (
    folderId: string,
    params?: {
      search?: string;
      sortBy?: 'name' | 'size' | 'modifiedTime';
      sortDir?: 'asc' | 'desc';
      pageToken?: string;
      pageSize?: number;
      resourceKey?: string | null;
      preferPublic?: boolean;
    }
  ): Promise<DriveFolderResolveResponse> => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.sortBy) qs.set('sortBy', params.sortBy);
    if (params?.sortDir) qs.set('sortDir', params.sortDir);
    if (params?.pageToken) qs.set('pageToken', params.pageToken);
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.resourceKey) qs.set('resourceKey', params.resourceKey);
    if (params?.preferPublic) qs.set('preferPublic', 'true');
    const queryStr = qs.toString();
    return request(
      `/google-drive/folders/${encodeURIComponent(folderId)}/files${queryStr ? `?${queryStr}` : ''}`
    );
  },
  getGoogleDriveFileMetadata: (
    fileId: string,
    opts?: { refresh?: boolean; preferPublic?: boolean }
  ): Promise<DriveVideoItem> => {
    const qs = new URLSearchParams();
    if (opts?.refresh) qs.set('refresh', 'true');
    if (opts?.preferPublic) qs.set('preferPublic', 'true');
    const queryStr = qs.toString();
    return request(
      `/google-drive/files/${encodeURIComponent(fileId)}${queryStr ? `?${queryStr}` : ''}`
    );
  },
  createDrivePlaybackSession: (
    payload: {
      fileId?: string;
      roomCode?: string;
      sourceUrl?: string;
      fileName?: string;
      preferPublic?: boolean;
    },
    opts?: { signal?: AbortSignal }
  ): Promise<DrivePlaybackSession> =>
    request('/google-drive/playback/create', {
      method: 'POST',
      signal: opts?.signal,
      body: JSON.stringify({
        ...payload,
        ...(payload.roomCode ? { roomCode: normalizeRoomCode(payload.roomCode) } : {}),
      }),
    }),
  releaseDrivePlaybackSession: (sessionId: string) =>
    request(`/google-drive/playback/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),
  selectRoomDriveVideo: (
    code: string,
    fileId: string,
    preferPublic = false
  ): Promise<{
    room: RoomSummary;
    driveFile: DriveVideoItem;
    hostPlayback?: DrivePlaybackSession;
    sharingNotice?: string | null;
  }> =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/drive-video`, {
      method: 'POST',
      body: JSON.stringify({ fileId, preferPublic }),
    }),

  // Legacy Admin Library Drive Import (now backed by official Drive API v3)
  loadDriveFolder: (folderUrl: string) => request('/drive/folder', {
    method: 'POST',
    body: JSON.stringify({ folderUrl }),
  }),

  // Drive Cache
  getCacheStatus:     (fileId: string) => request(`/drive/cache/${fileId}`),
  listCache:          ()               => request('/drive/cache'),
  evictCache:         (fileId: string) => request(`/drive/cache/${fileId}`, { method: 'DELETE' }),

  // Viewer readiness
  getViewerReadiness: (code: string)   => request(`/rooms/${code}/viewer-readiness`),

  // Local Video Metadata
  createLocalVideoMetadata: (body: any) => request('/videos/local-metadata', {
    method: 'POST',
    body: JSON.stringify(body),
  }),

  // Shared Browser
  ensureBrowserSession: (code: string, isPrivate = false, isYouTube = false) =>
    request(
      `/rooms/${code}/browser/session?isPrivate=${isPrivate ? 'true' : 'false'}&isYouTube=${isYouTube && !isPrivate ? 'true' : 'false'}`,
      {
        method: 'POST',
      }
    ),
  closeBrowserSession: (code: string, isPrivate = false, isYouTube = false) =>
    request(
      `/rooms/${code}/browser/session?isPrivate=${isPrivate ? 'true' : 'false'}&isYouTube=${isYouTube && !isPrivate ? 'true' : 'false'}`,
      {
        method: 'DELETE',
      }
    ),
  getBrowserPermissions: (code: string) =>
    request(`/rooms/${code}/browser/permissions`),
  grantBrowserControl: (code: string, targetUsername: string) =>
    request(`/rooms/${code}/browser/control/grant`, {
      method: 'POST',
      body: JSON.stringify({ targetUsername }),
    }),
  revokeBrowserControl: (code: string) =>
    request(`/rooms/${code}/browser/control/revoke`, {
      method: 'POST',
    }),
  setBrowserDownloadPermission: (code: string, targetUsername: string, allowed: boolean) =>
    request(`/rooms/${code}/browser/downloads/permission`, {
      method: 'POST',
      body: JSON.stringify({ targetUsername, allowed }),
    }),
  updateBrowserPolicy: (
    code: string,
    policy: {
      isPrivate?: boolean;
      isYouTube?: boolean;
      adBlockingEnabled?: boolean;
      trackerProtectionEnabled?: boolean;
      popupBlockingEnabled?: boolean;
      compatibilityMode?: 'standard' | 'relaxed';
      sharedLoginEnabled?: boolean;
    }
  ) =>
    request(`/rooms/${code}/browser/policy`, {
      method: 'POST',
      body: JSON.stringify(policy),
    }),
  clearBrowserHistory: (code: string, isYouTube = false) =>
    request(`/rooms/${code}/browser/history/clear?isYouTube=${isYouTube ? 'true' : 'false'}`, {
      method: 'POST',
    }),
  performBrowserAction: (code: string, body: Record<string, any>) =>
    request(`/rooms/${code}/browser/action`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  downloadAuthorizedBrowserFile: async (code: string, downloadId: string, filename: string) => {
    const token = getToken();
    const res = await fetch(`${API_BASE_URL}/rooms/${code}/browser/downloads/${downloadId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = 'Download failed or unauthorized';
      try {
        const err = await res.json();
        msg = err.message || msg;
      } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Public Google Drive Library (opaque internal IDs only — never exposes Drive URLs)
  getPublicLibraryCollections: (params?: {
    search?: string;
    mineOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<{
    collections: PublicLibraryCollection[];
    total: number;
    page: number;
    pageSize: number;
    hasMore: boolean;
  }> => {
    const qs = new URLSearchParams();
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.mineOnly) qs.set('mineOnly', 'true');
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/public-library/collections${suffix}`);
  },
  createPublicLibraryCollection: (body: {
    folderUrl: string;
    name?: string;
  }): Promise<{ collection: PublicLibraryCollection; truncated: boolean }> =>
    request('/public-library/collections', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getPublicLibraryCollectionDetails: (
    collectionId: string,
    params?: {
      category?: PublicLibraryCategory | 'all';
      search?: string;
      page?: number;
      pageSize?: number;
    }
  ): Promise<{
    collection: PublicLibraryCollection;
    items: PublicLibraryItem[];
    total: number;
    page: number;
    pageSize: number;
    hasMore: boolean;
  }> => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/public-library/collections/${encodeURIComponent(collectionId)}${suffix}`);
  },
  syncPublicLibraryCollection: (
    collectionId: string
  ): Promise<{ collection: PublicLibraryCollection; synced: boolean; message: string }> =>
    request(`/public-library/collections/${encodeURIComponent(collectionId)}/sync`, {
      method: 'POST',
    }),
  renamePublicLibraryCollection: (
    collectionId: string,
    name: string
  ): Promise<{ collection: PublicLibraryCollection }> =>
    request(`/public-library/collections/${encodeURIComponent(collectionId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deletePublicLibraryCollection: (
    collectionId: string
  ): Promise<{ deleted: boolean; collectionId: string; removedItems: number; message: string }> =>
    request(`/public-library/collections/${encodeURIComponent(collectionId)}`, {
      method: 'DELETE',
    }),
  reportPublicLibraryCollection: (
    collectionId: string,
    body: { reason: string; details?: string }
  ): Promise<{ submitted: boolean; report: PublicLibraryReport }> =>
    request(`/public-library/collections/${encodeURIComponent(collectionId)}/report`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createPublicLibraryPlaybackSession: (
    itemId: string
  ): Promise<PublicLibraryPlaybackResponse> =>
    request(`/public-library/items/${encodeURIComponent(itemId)}/playback`, {
      method: 'POST',
    }),
  selectRoomPublicLibraryVideo: (code: string, itemId: string) =>
    request(`/rooms/${encodeURIComponent(normalizeRoomCode(code))}/public-library-video`, {
      method: 'POST',
      body: JSON.stringify({ itemId }),
    }),
  getPublicLibraryReports: (status?: string): Promise<{ reports: PublicLibraryReport[] }> =>
    request(`/admin/public-library/reports${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  resolvePublicLibraryReport: (
    reportId: string,
    body: { status: 'RESOLVED' | 'DISMISSED'; removeCollection?: boolean }
  ): Promise<{ report: PublicLibraryReport; removedCollection: boolean }> =>
    request(`/admin/public-library/reports/${encodeURIComponent(reportId)}/resolve`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export type PublicLibraryCategory = 'video' | 'image' | 'document' | 'other';

export interface PublicLibraryCollection {
  id: string;
  name: string;
  ownerDisplayName: string;
  ownerUsername: string;
  isOwner: boolean;
  status: 'PUBLIC' | 'INACCESSIBLE' | 'SYNC_ERROR' | string;
  statusMessage?: string | null;
  videoCount: number;
  imageCount: number;
  documentCount: number;
  otherCount: number;
  otherFilesCount: number;
  totalItems: number;
  subfolderCount: number;
  coverThumbnailUrl?: string | null;
  lastSyncedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface PublicLibraryItem {
  id: string;
  collectionId: string;
  name: string;
  title: string;
  format: string;
  extension: string;
  mimeType: string;
  category: PublicLibraryCategory;
  folderPath?: string;
  size: number;
  durationSeconds?: number | null;
  resolution?: string | null;
  playableInHtml5: boolean;
  available: boolean;
  source: 'public_library';
  mediaCategory: PublicLibraryCategory;
  isPlayableVideo: boolean;
  thumbnailUrl?: string | null;
  streamUrl?: string | null;
  downloadUrl?: string | null;
  updatedAt?: string | null;
}

export interface PublicLibraryPlaybackResponse {
  item: PublicLibraryItem;
  streamUrl: string;
  thumbnailUrl?: string | null;
  supportsRange: boolean;
  playableInHtml5: boolean;
  playbackNote?: string | null;
}

export interface PublicLibraryReport {
  id: string;
  collectionId: string;
  collectionName: string;
  reporterUsername: string;
  reason: string;
  details: string;
  status: string;
  resolvedByUsername?: string | null;
  createdAt?: string | null;
  resolvedAt?: string | null;
}

