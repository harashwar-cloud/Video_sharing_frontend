import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyOtpBackspace,
  applyOtpDigitChange,
  buildVerifyEmailRoute,
  classifyOtpError,
  extractPasteDigits,
  formatOtpCountdown,
  maskEmailAddress,
  otpValueToDigits,
} from '../src/utils/authValidation.ts';

function setupBrowserGlobals() {
  const storage = new Map<string, string>();
  const localStorageMock = {
    getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
    setItem: (k: string, v: string) => {
      storage.set(k, String(v));
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
    clear: () => storage.clear(),
  };
  const locationMock = {
    origin: 'https://movbee.example',
    pathname: '/verify-email',
    href: 'https://movbee.example/verify-email',
  };
  Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, configurable: true });
  Object.defineProperty(globalThis, 'window', {
    value: { location: locationMock },
    configurable: true,
  });
  return { storage, locationMock };
}

test('OtpCodeInput digit transitions: auto-advance, backspace, and leading-zero paste', () => {
  // Sequential entry advances focus across boxes 0..5 while preserving leading zero
  let code = '';
  for (let i = 0; i < 6; i++) {
    const ch = ['0', '0', '4', '2', '1', '9'][i];
    const step = applyOtpDigitChange(code, i, ch, 6);
    code = step.nextValue;
    assert.equal(step.focusIndex, i < 5 ? i + 1 : 5);
  }
  assert.equal(code, '004219');
  assert.deepEqual(otpValueToDigits(code, 6), ['0', '0', '4', '2', '1', '9']);

  // Backspace on filled last box clears digit in place
  const b1 = applyOtpBackspace('004219', 5, 6);
  assert.equal(b1.nextValue, '00421');
  assert.equal(b1.focusIndex, 5);

  // Backspace on empty box moves back and clears previous digit
  const b2 = applyOtpBackspace('00421', 5, 6);
  assert.equal(b2.nextValue, '0042');
  assert.equal(b2.focusIndex, 4);

  // Clipboard paste strips separators and preserves leading zeroes across all 6 slots
  assert.equal(extractPasteDigits('OTP: 00-73-12', 6), '007312');
  const pasted = applyOtpDigitChange('', 0, 'Code: 007312', 6);
  assert.equal(pasted.nextValue, '007312');
  assert.equal(pasted.focusIndex, 5);
});

test('OTP masking, countdown formatting, and URL hygiene never expose sensitive data', () => {
  assert.equal(maskEmailAddress('alex.mercer@example.com'), 'al****@example.com');
  assert.equal(maskEmailAddress('ab@gmail.com'), 'a*@gmail.com');
  assert.equal(maskEmailAddress('x@domain.org'), '*@domain.org');
  assert.equal(maskEmailAddress(''), '');

  assert.equal(formatOtpCountdown(600), '10:00');
  assert.equal(formatOtpCountdown(65), '01:05');
  assert.equal(formatOtpCountdown(9), '00:09');
  assert.equal(formatOtpCountdown(-5), '00:00');

  const verifyUrl = buildVerifyEmailRoute('User@Example.COM', '/room/ROOM12', 'ADMIN');
  assert.equal(verifyUrl.includes('pendingToken'), false);
  assert.equal(verifyUrl.includes('otp'), false);
});

test('classifyOtpError distinguishes invalid attempts, expired OTP, max attempts, cooldown, and delivery error', () => {
  const invalid = classifyOtpError({
    code: 'OTP_INVALID',
    status: 400,
    attemptsRemaining: 1,
    message: 'Invalid verification PIN.',
  });
  assert.equal(invalid.isExpired, false);
  assert.equal(invalid.isMaxAttempts, false);
  assert.match(invalid.message, /1 attempt remaining/i);

  const expired = classifyOtpError({
    code: 'OTP_EXPIRED',
    status: 400,
    message: 'Verification PIN has expired.',
  });
  assert.equal(expired.isExpired, true);

  const locked = classifyOtpError({
    code: 'OTP_MAX_ATTEMPTS',
    status: 400,
    attemptsRemaining: 0,
    message: 'Maximum verification attempts exceeded.',
  });
  assert.equal(locked.isMaxAttempts, true);

  const cooldown = classifyOtpError({
    code: 'OTP_COOLDOWN',
    status: 429,
    retryAfter: 38,
    message: 'Please wait 38 seconds.',
  });
  assert.equal(cooldown.isRateLimited, true);
  assert.equal(cooldown.retryAfter, 38);

  const deliveryErr = classifyOtpError({
    code: 'EMAIL_PROVIDER_TIMEOUT',
    status: 503,
    message: 'Verification email service timed out.',
  });
  assert.equal(deliveryErr.isDeliveryError, true);
});

test('OTP API client uses /api/auth/otp/* endpoints, keeps legacy compat, and never stores OTP or pendingToken', async () => {
  const { storage } = setupBrowserGlobals();
  const { api, ApiError } = await import('../src/services/api.ts');

  const calls: Array<{ url: string; method?: string; body?: any }> = [];
  let nextStatus = 200;
  let nextJson: any = {
    success: true,
    code: 'OTP_SENT',
    requiresVerification: true,
    email: 'user@example.com',
    maskedEmail: 'us**@example.com',
    pendingToken: 'signed-pending-tok-xyz',
    expiresInSeconds: 600,
    resendCooldownSeconds: 60,
    message: 'Enter verification code.',
  };

  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string, init: RequestInit = {}) => {
      calls.push({
        url,
        method: init.method,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
      });
      return new Response(JSON.stringify(nextJson), {
        status: nextStatus,
        headers: { 'content-type': 'application/json' },
      });
    },
    configurable: true,
  });

  // 1. Send, change-email, resend, verify on canonical /api/auth/otp/*
  const sendRes = await api.otpSend({
    email: 'user@example.com',
    pendingToken: 'signed-pending-tok-xyz',
    purpose: 'email_verification',
  });
  assert.equal(calls.at(-1)?.url, '/api/auth/otp/send');
  assert.equal(sendRes.maskedEmail, 'us**@example.com');

  const changeRes = await api.otpChangeEmail({
    pendingToken: 'signed-pending-tok-xyz',
    newEmail: 'fixed@example.com',
    currentEmail: 'user@example.com',
  });
  assert.equal(calls.at(-1)?.url, '/api/auth/otp/change-email');
  assert.equal(changeRes.pendingToken, 'signed-pending-tok-xyz');

  await api.otpResend({ email: 'fixed@example.com', purpose: 'email_verification' });
  assert.equal(calls.at(-1)?.url, '/api/auth/otp/resend');

  nextJson = {
    success: true,
    verified: true,
    code: 'OTP_VERIFIED',
    role: 'ROLE_USER',
    message: 'Verified.',
  };
  const verifyRes = await api.otpVerify({
    email: 'fixed@example.com',
    otp: '004219',
    purpose: 'email_verification',
  });
  assert.equal(calls.at(-1)?.url, '/api/auth/otp/verify');
  assert.equal(calls.at(-1)?.body.otp, '004219');
  assert.equal(verifyRes.verified, true);

  // 2. Legacy compatibility helpers remain working on /api/auth/verify-email and /api/auth/resend-verification
  await api.verifyEmail({ email: 'fixed@example.com', pin: '004219' });
  assert.equal(calls.at(-1)?.url, '/api/auth/verify-email');
  await api.resendVerification({ email: 'fixed@example.com' });
  assert.equal(calls.at(-1)?.url, '/api/auth/resend-verification');

  // 3. Error payload preserves attemptsRemaining, code, retryAfter, and pendingToken
  nextStatus = 400;
  nextJson = {
    success: false,
    verified: false,
    code: 'OTP_INVALID',
    attemptsRemaining: 3,
    message: 'Invalid verification PIN.',
  };
  await assert.rejects(
    () => api.otpVerify({ email: 'fixed@example.com', otp: '111111' }),
    (err: unknown) =>
      err instanceof ApiError &&
      err.code === 'OTP_INVALID' &&
      err.attemptsRemaining === 3 &&
      err.status === 400
  );

  nextStatus = 503;
  nextJson = {
    success: false,
    code: 'EMAIL_PROVIDER_TIMEOUT',
    requiresVerification: true,
    email: 'fixed@example.com',
    maskedEmail: 'fi***@example.com',
    pendingToken: 'signed-pending-tok-xyz',
    message: 'Verification email service timed out.',
  };
  await assert.rejects(
    () => api.register({
      username: 'alice_01',
      email: 'fixed@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 503 &&
      err.pendingToken === 'signed-pending-tok-xyz' &&
      err.maskedEmail === 'fi***@example.com'
  );

  // 4. Security: OTPs and pendingTokens are never written to browser localStorage
  const storedValues = [...storage.values()].join(' ');
  assert.equal(storedValues.includes('004219'), false);
  assert.equal(storedValues.includes('111111'), false);
  assert.equal(storedValues.includes('signed-pending-tok-xyz'), false);
});

test('Failed change-email synchronizes email, maskedEmail, pendingToken, and input state cleanly', async () => {
  const { storage } = setupBrowserGlobals();
  const { api, ApiError, syncPendingVerificationOnChangeEmailError } = await import('../src/services/api.ts');

  const calls: Array<{ url: string; body?: any }> = [];
  let mode: 'change_fail_503' | 'resend_ok' | 'change_ok' | 'collision_400' = 'change_fail_503';

  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string, init: RequestInit = {}) => {
      const parsedBody = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      calls.push({ url, body: parsedBody });

      if (mode === 'change_fail_503') {
        return new Response(
          JSON.stringify({
            success: false,
            code: 'EMAIL_PROVIDER_TIMEOUT',
            requiresVerification: true,
            email: 'updated.address@example.com',
            maskedEmail: 'up****@example.com',
            pendingToken: 'pending-tok-updated-2',
            message: 'Verification email service timed out.',
          }),
          { status: 503, headers: { 'content-type': 'application/json' } }
        );
      }

      if (mode === 'collision_400') {
        return new Response(
          JSON.stringify({
            code: 'EMAIL_ALREADY_REGISTERED',
            action: 'SIGN_IN',
            email: 'taken@example.com',
            message: 'An account with this email is already registered. Please sign in.',
          }),
          { status: 400, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          code: 'OTP_SENT',
          requiresVerification: true,
          email: parsedBody?.newEmail || parsedBody?.email || 'updated.address@example.com',
          maskedEmail: 'up****@example.com',
          pendingToken: 'pending-tok-updated-3',
          expiresInSeconds: 600,
          resendCooldownSeconds: 60,
          message: 'Verification code sent.',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
    configurable: true,
  });

  const initialState = {
    email: 'old.typo@gmial.com',
    maskedEmail: 'ol****@gmial.com',
    pendingToken: 'pending-tok-initial-1',
    newEmailInput: 'updated.address@example.com',
    expirySeconds: 540,
    cooldown: 0,
  };

  let caughtErr: unknown = null;
  try {
    await api.otpChangeEmail({
      pendingToken: initialState.pendingToken!,
      newEmail: 'updated.address@example.com',
      currentEmail: initialState.email,
    });
  } catch (err) {
    caughtErr = err;
  }

  assert.equal(caughtErr instanceof ApiError, true);
  const synced = syncPendingVerificationOnChangeEmailError(initialState, caughtErr, maskEmailAddress);
  assert.equal(synced.updatedEmail, true);
  assert.equal(synced.state.email, 'updated.address@example.com');
  assert.equal(synced.state.maskedEmail, 'up****@example.com');
  assert.equal(synced.state.pendingToken, 'pending-tok-updated-2');
  assert.equal(synced.state.newEmailInput, 'updated.address@example.com');
  assert.equal(synced.state.expirySeconds, null);
  assert.match(synced.errorMessage, /updated to up\*\*\*\*@example\.com/i);
  assert.match(synced.errorMessage, /could not send/i);

  // Retry / resend uses the backend's updated current email and refreshed pendingToken
  mode = 'resend_ok';
  await api.otpResend({ email: synced.state.email, purpose: 'email_verification' });
  assert.equal(calls.at(-1)?.url, '/api/auth/otp/resend');
  assert.equal(calls.at(-1)?.body.email, 'updated.address@example.com');

  mode = 'change_ok';
  await api.otpChangeEmail({
    pendingToken: synced.state.pendingToken!,
    newEmail: 'third.address@example.com',
    currentEmail: synced.state.email,
  });
  assert.equal(calls.at(-1)?.url, '/api/auth/otp/change-email');
  assert.equal(calls.at(-1)?.body.currentEmail, 'updated.address@example.com');
  assert.equal(calls.at(-1)?.body.pendingToken, 'pending-tok-updated-2');

  // Duplicate-email collision (no pendingToken / no requiresVerification) must NOT overwrite pending email state
  mode = 'collision_400';
  let collisionErr: unknown = null;
  try {
    await api.otpChangeEmail({
      pendingToken: synced.state.pendingToken!,
      newEmail: 'taken@example.com',
      currentEmail: synced.state.email,
    });
  } catch (err) {
    collisionErr = err;
  }
  const notSynced = syncPendingVerificationOnChangeEmailError(synced.state, collisionErr, maskEmailAddress);
  assert.equal(notSynced.updatedEmail, false);
  assert.equal(notSynced.state.email, 'updated.address@example.com');
  assert.equal(notSynced.state.pendingToken, 'pending-tok-updated-2');

  // Pending tokens are never persisted to browser storage during recovery
  const storedValues = [...storage.values()].join(' ');
  assert.equal(storedValues.includes('pending-tok-updated-2'), false);
  assert.equal(storedValues.includes('pending-tok-initial-1'), false);
});

test('api.getRegistrationStatus supports Google-only mode, full lock, enabled mode, and 503 responses', async () => {
  setupBrowserGlobals();
  const { api, ApiError } = await import('../src/services/api.ts');

  let scenario: 'google_only' | 'locked' | 'enabled' | 'offline' | 'register_503' = 'google_only';
  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string) => {
      if (scenario === 'offline') {
        throw new Error('Failed to fetch');
      }
      if (url === '/api/auth/registration-status') {
        return new Response(
          JSON.stringify({
            registrationEnabled: scenario === 'enabled',
            emailRegistrationEnabled: scenario === 'enabled',
            googleRegistrationEnabled: scenario !== 'locked',
            message:
              scenario === 'enabled'
                ? null
                : scenario === 'google_only'
                ? 'Email and password registration is temporarily unavailable. Please continue with Google.'
                : 'New account registration is temporarily unavailable. Please try again later.',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === '/health') {
        return new Response(
          JSON.stringify({
            status: 'ok',
            registrationEnabled: scenario === 'enabled',
            emailRegistrationEnabled: scenario === 'enabled',
            googleRegistrationEnabled: scenario !== 'locked',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: false,
          code: 'REGISTRATION_DISABLED',
          registrationEnabled: false,
          emailRegistrationEnabled: false,
          googleRegistrationEnabled: true,
          detail: 'Email and password registration is temporarily unavailable. Please continue with Google.',
          message: 'Email and password registration is temporarily unavailable. Please continue with Google.',
        }),
        { status: 503, headers: { 'content-type': 'application/json' } }
      );
    },
    configurable: true,
  });

  const googleOnlyStatus = await api.getRegistrationStatus();
  assert.equal(googleOnlyStatus.registrationEnabled, false);
  assert.equal(googleOnlyStatus.emailRegistrationEnabled, false);
  assert.equal(googleOnlyStatus.googleRegistrationEnabled, true);
  assert.equal(googleOnlyStatus.reachable, true);
  assert.equal((await api.checkServerHealth()).googleRegistrationEnabled, true);

  scenario = 'locked';
  const lockedStatus = await api.getRegistrationStatus();
  assert.equal(lockedStatus.registrationEnabled, false);
  assert.equal(lockedStatus.emailRegistrationEnabled, false);
  assert.equal(lockedStatus.googleRegistrationEnabled, false);
  assert.equal(lockedStatus.reachable, true);
  assert.equal((await api.checkServerHealth()).registrationEnabled, false);

  scenario = 'enabled';
  const enabledStatus = await api.getRegistrationStatus();
  assert.equal(enabledStatus.registrationEnabled, true);
  assert.equal(enabledStatus.emailRegistrationEnabled, true);
  assert.equal(enabledStatus.googleRegistrationEnabled, true);
  assert.equal((await api.checkServerHealth()).registrationEnabled, true);

  scenario = 'offline';
  const offlineStatus = await api.getRegistrationStatus();
  assert.equal(offlineStatus.registrationEnabled, false);
  assert.equal(offlineStatus.emailRegistrationEnabled, false);
  assert.equal(offlineStatus.googleRegistrationEnabled, true);
  assert.equal(offlineStatus.reachable, false);

  scenario = 'register_503';
  let caught: unknown = null;
  try {
    await api.register({
      fullName: 'Test User',
      username: 'test_user',
      email: 'test@example.com',
      password: 'Password!123',
      confirmPassword: 'Password!123',
      accountType: 'VIEWER',
    });
  } catch (err) {
    caught = err;
  }
  assert.equal(caught instanceof ApiError, true);
  assert.equal((caught as InstanceType<typeof ApiError>).status, 503);
  assert.equal((caught as InstanceType<typeof ApiError>).code, 'REGISTRATION_DISABLED');
});
