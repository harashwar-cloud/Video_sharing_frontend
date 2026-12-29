export type RoomRole = 'ROOM_ADMIN' | 'ROOM_VIEWER';
export type AccountTypeOption = 'VIEWER' | 'ADMIN';
export type AdminRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface RegistrationFormInput {
  fullName?: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  accountType?: AccountTypeOption;
}

export interface AuthTokenResponse {
  token: string;
  tokenType: string;
  username: string;
  fullName?: string;
  role: string;
  isTeamMember?: boolean;
  requestedAccountType?: AccountTypeOption;
  adminRequestStatus?: AdminRequestStatus | null;
  isNewUser?: boolean;
}

export interface GoogleAccountLinkChallenge {
  requiresAccountLink: true;
  linkToken: string;
  email: string;
  username: string;
  requestedAccountType?: AccountTypeOption;
  message: string;
}

export type GoogleAuthResponse = AuthTokenResponse | GoogleAccountLinkChallenge;

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PIN_RE = /^\d{6}$/;

export function normalizeEmailInput(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function validateRegistrationInput(input: RegistrationFormInput): string | null {
  if (input.fullName !== undefined) {
    const cleanName = (input.fullName || '').trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      return 'Please enter your full name (2 to 80 characters).';
    }
  }
  const username = (input.username || '').trim();
  const email = normalizeEmailInput(input.email);
  const password = input.password || '';
  const confirmPassword = input.confirmPassword || '';

  if (!USERNAME_RE.test(username)) {
    return "Username must be 3-32 characters using letters, numbers, '_', '.', or '-'.";
  }
  if (!email || email.length > 254 || !EMAIL_RE.test(email) || email.includes('..')) {
    return 'Please enter a valid email address.';
  }
  if (password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  if (input.accountType !== undefined) {
    const accountTypeErr = validateAccountTypeInput(input.accountType);
    if (accountTypeErr) {
      return accountTypeErr;
    }
  }
  return null;
}

export function validateAccountTypeInput(accountType: string): string | null {
  const norm = (accountType || '').trim().toUpperCase();
  if (norm !== 'VIEWER' && norm !== 'ADMIN') {
    return 'Please choose a valid account type (Viewer or Admin).';
  }
  return null;
}

export function sanitizePinInput(raw: string): string {
  return (raw || '').replace(/\D+/g, '').slice(0, 6);
}

export function validatePinInput(pin: string): string | null {
  if (!PIN_RE.test((pin || '').trim())) {
    return 'Please enter the 6-digit verification PIN.';
  }
  return null;
}

export function validateEmailInput(email: string): string | null {
  const norm = normalizeEmailInput(email);
  if (!norm || norm.length > 254 || !EMAIL_RE.test(norm) || norm.includes('..')) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function isGoogleLinkChallenge(res: GoogleAuthResponse): res is GoogleAccountLinkChallenge {
  return Boolean((res as GoogleAccountLinkChallenge).requiresAccountLink && (res as GoogleAccountLinkChallenge).linkToken);
}

export type LoginRoleOption = 'ROLE_VIEWER' | 'ROLE_ADMIN';

export const ROOM_FULL_ACCESS_CAPABILITIES_COPY: readonly string[] = [
  'Update room settings and manage room passwords',
  'Control video playback, queue, and media selection',
  'Remove room participants and manage Room Admin roles',
  'Moderate room chat and shared browser controls',
];

export interface UserProfileResponse {
  id: string;
  username: string;
  fullName?: string;
  role: string;
  isTeamMember?: boolean;
  active: boolean;
  email?: string;
  displayName?: string;
  emailVerified?: boolean;
  authProvider?: string;
  googleLinked?: boolean;
  authorizedBy?: string;
  createdAt?: string;
  requestedAccountType?: AccountTypeOption;
  adminRequestStatus?: AdminRequestStatus | null;
  adminRequestedAt?: string | null;
  adminRequestReviewedAt?: string | null;
  adminRequestReviewedBy?: string | null;
}

export interface AdminAuthorizationItem {
  id: string;
  email: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  invitedById?: string | null;
  invitedByUsername: string;
  createdAt?: string | null;
  expiresAt?: string | null;
  acceptedAt?: string | null;
  acceptedUsername?: string | null;
  revokedAt?: string | null;
  revokedByUsername?: string | null;
}

export interface ApproximateLocation {
  latitude: number;
  longitude: number;
  approximateRegion?: string | null;
  lastUpdated?: string | null;
}

export interface RoomParticipantLocation {
  username: string;
  userId?: string;
  fullName?: string | null;
  roomCode: string;
  accountTypeLabel?: 'Admin' | 'Viewer' | string;
  isCreator?: boolean;
  permissionLevel?: 'OWNER' | 'FULL_ACCESS' | 'STANDARD';
  online: boolean;
  connectionStatus?: 'ACTIVE' | 'OFFLINE';
  latitude: number;
  longitude: number;
  approximateRegion?: string | null;
  lastUpdated?: string | null;
  enabled: boolean;
  removed?: boolean;
}

export interface RoomStatusCounts {
  activeUsers: number;
  presentInRoom: number;
  sharingLocation: number;
}

export interface RoomSnapshotPayload {
  roomCode: string;
  roomName?: string | null;
  fullAccessCapabilities: string[];
  members: RoomMemberItem[];
  locations: RoomParticipantLocation[];
  statusCounts: RoomStatusCounts;
}

export interface RoomSnapshotEvent {
  type:
    | 'ROOM_MEMBER_JOINED'
    | 'ROOM_MEMBER_LEFT'
    | 'ROOM_MEMBER_CONNECTED'
    | 'ROOM_MEMBER_DISCONNECTED'
    | 'ROOM_MEMBER_REMOVED'
    | 'ROOM_PERMISSION_UPDATED'
    | 'ROOM_SETTINGS_UPDATED'
    | 'ROOM_CHAT_MODERATED'
    | 'ROOM_LOCATION_SHARING_ENABLED'
    | 'ROOM_LOCATION_SHARING_DISABLED'
    | 'ROOM_LOCATION_UPDATED'
    | 'ROOM_EXTERNAL_WEBSITE_UPDATED'
    | 'ROOM_NETMIRROR_UPDATED'
    | 'ROOM_NETMIRROR_SYNC_UPDATED'
    | 'ROOM_YOUTUBE_UPDATED'
    | 'ROOM_ONLINE_MOVIE_UPDATED'
    | 'ROOM_ENDED'
    | string;
  roomCode: string;
  actorUsername?: string | null;
  targetUsername?: string | null;
  message?: string | null;
  statusCounts?: RoomStatusCounts;
  location?: RoomParticipantLocation | null;
  roomRole?: RoomRole;
  isRoomAdmin?: boolean;
  permissionLevel?: string;
  hasFullAccess?: boolean;
  name?: string | null;
  chatLocked?: boolean;
  timestamp?: string | null;
}

export interface RoomMemberItem {
  username: string;
  userId?: string;
  fullName?: string | null;
  roomRole?: RoomRole;
  isRoomAdmin?: boolean;
  roomRoleLabel?: 'Room Admin' | 'Room Viewer' | string;
  accountRole?: string;
  accountTypeLabel?: string;
  isCreator: boolean;
  online: boolean;
  connectionStatus?: 'ACTIVE' | 'OFFLINE';
  locationSharingEnabled?: boolean;
  approximateLocation?: ApproximateLocation | null;
  lastActivityAt?: string | null;
  permissionLevel: 'OWNER' | 'FULL_ACCESS' | 'STANDARD';
  permissionLabel: string;
  hasFullAccess: boolean;
  canManageParticipants: boolean;
  canManageSettings?: boolean;
  canModerateChat?: boolean;
  chatMuted?: boolean;
  grantedBy?: string | null;
  grantedAt?: string | null;
}

export interface PermissionAuditEvent {
  id: string;
  eventType: string;
  actorUsername: string;
  targetUsername?: string | null;
  targetEmail?: string | null;
  roomCode?: string | null;
  permissionLevel?: string | null;
  summary: string;
  createdAt?: string | null;
}

export function isAdminRole(role?: string | null): boolean {
  return (role || '').trim() === 'ROLE_ADMIN';
}

export function isTeamMemberUser(
  user?: { role?: string | null; isTeamMember?: boolean | null } | null
): boolean {
  return Boolean(user && isAdminRole(user.role) && user.isTeamMember);
}

export function hasValidAdminLoginRole(selectedRole: LoginRoleOption, serverRole?: string | null): boolean {
  if (selectedRole === 'ROLE_ADMIN') {
    return isAdminRole(serverRole);
  }
  return Boolean((serverRole || '').trim());
}

const GOOGLE_CLIENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{5,}\.apps\.googleusercontent\.com$/i;

export function isValidGoogleClientIdFormat(clientId?: string | null): boolean {
  const clean = (clientId || '').trim();
  if (!clean || /your[-_]?google[-_]?client[-_]?id|placeholder/i.test(clean)) {
    return false;
  }
  return GOOGLE_CLIENT_ID_RE.test(clean);
}

export function getCurrentBrowserOrigin(): string {
  if (typeof window === 'undefined' || !window.location) {
    return '';
  }
  return window.location.origin || '';
}

export function buildGoogleOriginDiagnosticHint(origin: string): string {
  const safeOrigin = origin || 'the current browser origin';
  return `Ensure ${safeOrigin} is listed under Authorized JavaScript origins in Google Cloud Console for this OAuth 2.0 Web Client.`;
}

export const REGISTRATION_LOCKED_TITLE = 'Account Registration Temporarily Unavailable';
export const REGISTRATION_LOCKED_MESSAGE =
  "We're preparing our account verification system. New account registration will be available soon.";
export const EMAIL_REGISTRATION_LOCKED_TITLE = 'Google Account Creation Only';
export const EMAIL_REGISTRATION_LOCKED_MESSAGE =
  'Email and password signup is temporarily unavailable. Continue with Google below to create your Movbee account.';

export function isRegistrationDisabledError(
  err: { status?: number; code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  if (err.code === 'REGISTRATION_DISABLED') return true;
  return err.status === 503 && /registration/i.test(err.message || '');
}

export type AuthFailureRecovery =
  | { kind: 'redirect_login'; email: string; message: string }
  | { kind: 'verify_email'; email: string; message: string; retryAfter?: number }
  | { kind: 'prompt_google'; email: string; message: string }
  | { kind: 'error'; message: string };

export function resolveRegistrationErrorRecovery(
  err: {
    code?: string;
    action?: string;
    authProvider?: string;
    requiresVerification?: boolean;
    email?: string;
    retryAfter?: number;
    message?: string;
  } | null | undefined,
  fallbackEmail: string
): AuthFailureRecovery {
  const email = normalizeEmailInput(err?.email || fallbackEmail);
  const message = (err?.message || '').trim() || 'Could not create your account. Please check your details.';
  if (err?.code === 'EMAIL_ALREADY_REGISTERED' || err?.action === 'SIGN_IN') {
    return {
      kind: 'redirect_login',
      email,
      message: err?.message || 'An account with this email is already registered. Please sign in.',
    };
  }
  if (
    err?.code === 'EMAIL_PENDING_VERIFICATION' ||
    err?.action === 'VERIFY_EMAIL' ||
    err?.requiresVerification
  ) {
    return {
      kind: 'verify_email',
      email,
      message,
      retryAfter: err?.retryAfter,
    };
  }
  if (err?.code === 'EMAIL_EXISTS_GOOGLE' || err?.action === 'GOOGLE_SIGN_IN') {
    return {
      kind: 'prompt_google',
      email,
      message,
    };
  }
  return { kind: 'error', message };
}

export function buildVerifyEmailRoute(
  email: string,
  redirectTarget: string,
  accountType?: AccountTypeOption
): string {
  const params = new URLSearchParams();
  const norm = normalizeEmailInput(email);
  if (norm) {
    params.set('email', norm);
  }
  if (accountType === 'ADMIN') {
    params.set('accountType', 'ADMIN');
  }
  if (redirectTarget && redirectTarget !== '/dashboard') {
    params.set('redirect', redirectTarget);
  }
  const qs = params.toString();
  return qs ? `/verify-email?${qs}` : '/verify-email';
}

export function maskEmailAddress(email?: string | null): string {
  const norm = normalizeEmailInput(email || '');
  if (!norm || !norm.includes('@')) {
    return '';
  }
  const [local, domain] = norm.split('@', 2);
  let maskedLocal = '*';
  if (local.length === 2) {
    maskedLocal = `${local[0]}*`;
  } else if (local.length > 2) {
    maskedLocal = `${local.slice(0, 2)}${'*'.repeat(Math.min(4, local.length - 2))}`;
  }
  return `${maskedLocal}@${domain}`;
}

export function formatOtpCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function extractPasteDigits(raw: string, length = 6): string {
  return (raw || '').replace(/\D+/g, '').slice(0, length);
}

export function otpValueToDigits(value: string, length = 6): string[] {
  const clean = extractPasteDigits(value, length);
  return Array.from({ length }, (_, idx) => clean[idx] || '');
}

export function applyOtpDigitChange(
  currentValue: string,
  index: number,
  rawInput: string,
  length = 6
): { nextValue: string; focusIndex: number } {
  const digits = otpValueToDigits(currentValue, length);
  const clean = extractPasteDigits(rawInput, length);

  if (!clean) {
    digits[index] = '';
    return { nextValue: digits.join(''), focusIndex: index };
  }

  if (clean.length > 1) {
    const startIdx = clean.length >= length ? 0 : index;
    for (let offset = 0; offset < clean.length && startIdx + offset < length; offset++) {
      digits[startIdx + offset] = clean[offset];
    }
    const nextFocus = Math.min(length - 1, startIdx + clean.length);
    return { nextValue: digits.join(''), focusIndex: nextFocus };
  }

  digits[index] = clean;
  const nextFocus = index < length - 1 ? index + 1 : index;
  return { nextValue: digits.join(''), focusIndex: nextFocus };
}

export function applyOtpBackspace(
  currentValue: string,
  index: number,
  length = 6
): { nextValue: string; focusIndex: number } {
  const digits = otpValueToDigits(currentValue, length);
  if (digits[index]) {
    digits[index] = '';
    return { nextValue: digits.join(''), focusIndex: index };
  }
  if (index > 0) {
    digits[index - 1] = '';
    return { nextValue: digits.join(''), focusIndex: index - 1 };
  }
  return { nextValue: digits.join(''), focusIndex: 0 };
}

export interface OtpErrorState {
  message: string;
  code?: string;
  isExpired: boolean;
  isMaxAttempts: boolean;
  isRateLimited: boolean;
  isDeliveryError: boolean;
  retryAfter?: number;
  attemptsRemaining?: number;
}

export function classifyOtpError(err: {
  code?: string;
  status?: number;
  message?: string;
  retryAfter?: number;
  attemptsRemaining?: number;
}): OtpErrorState {
  const code = err?.code || '';
  const status = err?.status || 0;
  const isExpired = code === 'OTP_EXPIRED';
  const isMaxAttempts = code === 'OTP_MAX_ATTEMPTS';
  const isRateLimited =
    status === 429 ||
    code === 'OTP_COOLDOWN' ||
    code === 'OTP_RATE_LIMIT' ||
    code === 'OTP_IP_RATE_LIMIT' ||
    code === 'OTP_VERIFY_RATE_LIMIT' ||
    code === 'EMAIL_PROVIDER_RATE_LIMITED';
  const isDeliveryError =
    status === 503 ||
    code === 'OTP_DELIVERY_FAILED' ||
    code === 'EMAIL_PROVIDER_TIMEOUT' ||
    code === 'EMAIL_PROVIDER_NOT_CONFIGURED' ||
    code === 'EMAIL_PROVIDER_AUTH_ERROR' ||
    code === 'EMAIL_SENDER_INVALID' ||
    code === 'EMAIL_SENDER_DOMAIN_UNVERIFIED';

  let message = (err?.message || '').trim() || 'Verification failed. Please check your code and try again.';
  if (code === 'OTP_INVALID' && typeof err?.attemptsRemaining === 'number') {
    const noun = err.attemptsRemaining === 1 ? 'attempt' : 'attempts';
    message = `Incorrect code. ${err.attemptsRemaining} ${noun} remaining before a new code is required.`;
  }

  return {
    message,
    code,
    isExpired,
    isMaxAttempts,
    isRateLimited,
    isDeliveryError,
    retryAfter: err?.retryAfter,
    attemptsRemaining: err?.attemptsRemaining,
  };
}

