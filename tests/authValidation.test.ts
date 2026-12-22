import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EMAIL_REGISTRATION_LOCKED_MESSAGE,
  EMAIL_REGISTRATION_LOCKED_TITLE,
  REGISTRATION_LOCKED_MESSAGE,
  REGISTRATION_LOCKED_TITLE,
  buildGoogleOriginDiagnosticHint,
  buildVerifyEmailRoute,
  hasValidAdminLoginRole,
  isAdminRole,
  isGoogleLinkChallenge,
  isRegistrationDisabledError,
  isValidGoogleClientIdFormat,
  normalizeEmailInput,
  resolveRegistrationErrorRecovery,
  sanitizePinInput,
  validateEmailInput,
  validateAccountTypeInput,
  validatePinInput,
  validateRegistrationInput,
} from '../src/utils/authValidation.ts';

test('validateRegistrationInput validates username, email, password policy, and confirmation', () => {
  assert.equal(
    validateRegistrationInput({
      username: 'alice_01',
      email: ' Alice@Example.COM ',
      password: 'Password123',
      confirmPassword: 'Password123',
    }),
    null
  );

  assert.match(
    validateRegistrationInput({
      username: 'a',
      email: 'alice@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }) || '',
    /Username/
  );

  assert.match(
    validateRegistrationInput({
      username: 'alice_01',
      email: 'bad-email',
      password: 'Password123',
      confirmPassword: 'Password123',
    }) || '',
    /email/i
  );

  assert.match(
    validateRegistrationInput({
      username: 'alice_01',
      email: 'alice@example.com',
      password: 'lowercaseonly',
      confirmPassword: 'lowercaseonly',
    }) || '',
    /Password/
  );

  assert.match(
    validateRegistrationInput({
      fullName: 'Alice Example',
      username: 'alice_01',
      email: 'alice@example.com',
      password: 'Password123',
      confirmPassword: 'Password124',
    }) || '',
    /match/i
  );

  assert.match(
    validateRegistrationInput({
      fullName: ' ',
      username: 'alice_01',
      email: 'alice@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }) || '',
    /full name/i
  );
});

test('email, PIN sanitization/validation, and verify route preserve redirect safely', () => {
  assert.equal(normalizeEmailInput('  User@Gmail.COM '), 'user@gmail.com');
  assert.equal(validateEmailInput('user@workspace-org.edu'), null);
  assert.notEqual(validateEmailInput('user..bad@example.com'), null);

  assert.equal(sanitizePinInput('12a3-4b5678'), '123456');
  assert.equal(validatePinInput('123456'), null);
  assert.notEqual(validatePinInput('12345'), null);

  assert.equal(
    buildVerifyEmailRoute('User@Example.COM', '/room/AB12CD'),
    '/verify-email?email=user%40example.com&redirect=%2Froom%2FAB12CD'
  );
  assert.equal(
    buildVerifyEmailRoute('user@example.com', '/dashboard'),
    '/verify-email?email=user%40example.com'
  );
});

test('isGoogleLinkChallenge detects Case C linking prompt safely', () => {
  assert.equal(
    isGoogleLinkChallenge({
      requiresAccountLink: true,
      linkToken: 'signed-link-tok',
      email: 'user@example.com',
      username: 'user1',
      message: 'Confirm password',
    }),
    true
  );

  assert.equal(
    isGoogleLinkChallenge({
      token: 'jwt',
      tokenType: 'Bearer',
      username: 'user1',
      role: 'ROLE_USER',
    }),
    false
  );
});

test('role helpers validate Viewer and Admin login selections strictly against server roles', () => {
  assert.equal(isAdminRole('ROLE_ADMIN'), true);
  assert.equal(isAdminRole('ROLE_USER'), false);
  assert.equal(isAdminRole('ROLE_VIEWER'), false);
  assert.equal(isAdminRole(null), false);

  // Admin option requires server ROLE_ADMIN
  assert.equal(hasValidAdminLoginRole('ROLE_ADMIN', 'ROLE_ADMIN'), true);
  assert.equal(hasValidAdminLoginRole('ROLE_ADMIN', 'ROLE_USER'), false);
  assert.equal(hasValidAdminLoginRole('ROLE_ADMIN', 'ROLE_VIEWER'), false);
  assert.equal(hasValidAdminLoginRole('ROLE_ADMIN', ''), false);

  // Viewer option works with Viewer / User (and authenticated DB roles)
  assert.equal(hasValidAdminLoginRole('ROLE_VIEWER', 'ROLE_USER'), true);
  assert.equal(hasValidAdminLoginRole('ROLE_VIEWER', 'ROLE_VIEWER'), true);
  assert.equal(hasValidAdminLoginRole('ROLE_VIEWER', 'ROLE_ADMIN'), true);
  assert.equal(hasValidAdminLoginRole('ROLE_VIEWER', ''), false);
});

test('Google OAuth client ID validation and origin diagnostic helpers behave safely', () => {
  assert.equal(isValidGoogleClientIdFormat('51114692097-exampleclientid.apps.googleusercontent.com'), true);
  assert.equal(isValidGoogleClientIdFormat(''), false);
  assert.equal(isValidGoogleClientIdFormat('your-google-client-id.apps.googleusercontent.com'), false);
  assert.equal(isValidGoogleClientIdFormat('not-a-google-id'), false);

  const hint = buildGoogleOriginDiagnosticHint('http://127.0.0.1:5173');
  assert.match(hint, /http:\/\/127\.0\.0\.1:5173/);
  assert.match(hint, /Authorized JavaScript origins/);
});

test('account type validation and verify route preserve accountType safely', () => {
  assert.equal(validateAccountTypeInput('VIEWER'), null);
  assert.equal(validateAccountTypeInput('ADMIN'), null);
  assert.notEqual(validateAccountTypeInput('SUPERADMIN'), null);

  assert.equal(
    validateRegistrationInput({
      username: 'alice_01',
      email: 'alice@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      accountType: 'ADMIN',
    }),
    null
  );

  assert.equal(
    buildVerifyEmailRoute('admin.req@example.com', '/dashboard', 'ADMIN'),
    '/verify-email?email=admin.req%40example.com&accountType=ADMIN'
  );
  assert.equal(
    buildVerifyEmailRoute('viewer@example.com', '/room/AB12CD', 'VIEWER'),
    '/verify-email?email=viewer%40example.com&redirect=%2Froom%2FAB12CD'
  );
});

test('resolveRegistrationErrorRecovery routes existing verified, unverified, and Google accounts cleanly', () => {
  assert.deepEqual(
    resolveRegistrationErrorRecovery(
      {
        code: 'EMAIL_ALREADY_REGISTERED',
        action: 'SIGN_IN',
        email: 'User@Example.com',
        message: 'An account with this email is already registered. Please sign in.',
      },
      'fallback@example.com'
    ),
    {
      kind: 'redirect_login',
      email: 'user@example.com',
      message: 'An account with this email is already registered. Please sign in.',
    }
  );

  assert.deepEqual(
    resolveRegistrationErrorRecovery(
      {
        code: 'EMAIL_PENDING_VERIFICATION',
        action: 'VERIFY_EMAIL',
        requiresVerification: true,
        email: 'Pending@Example.com',
        retryAfter: 45,
        message: 'Verify your email PIN.',
      },
      'pending@example.com'
    ),
    {
      kind: 'verify_email',
      email: 'pending@example.com',
      message: 'Verify your email PIN.',
      retryAfter: 45,
    }
  );

  assert.deepEqual(
    resolveRegistrationErrorRecovery(
      {
        code: 'EMAIL_EXISTS_GOOGLE',
        action: 'GOOGLE_SIGN_IN',
        email: 'google@gmail.com',
        message: 'Continue with Google to sign in.',
      },
      'google@gmail.com'
    ),
    {
      kind: 'prompt_google',
      email: 'google@gmail.com',
      message: 'Continue with Google to sign in.',
    }
  );

  assert.deepEqual(
    resolveRegistrationErrorRecovery({ message: 'Username is already taken!' }, 'x@example.com'),
    {
      kind: 'error',
      message: 'Username is already taken!',
    }
  );
});

test('temporary registration lock copy and error classification work cleanly', () => {
  assert.equal(REGISTRATION_LOCKED_TITLE, 'Account Registration Temporarily Unavailable');
  assert.equal(
    REGISTRATION_LOCKED_MESSAGE,
    "We're preparing our account verification system. New account registration will be available soon."
  );
  assert.equal(EMAIL_REGISTRATION_LOCKED_TITLE, 'Google Account Creation Only');
  assert.equal(
    EMAIL_REGISTRATION_LOCKED_MESSAGE,
    'Email and password signup is temporarily unavailable. Continue with Google below to create your Movbee account.'
  );

  assert.equal(isRegistrationDisabledError({ status: 503, code: 'REGISTRATION_DISABLED' }), true);
  assert.equal(
    isRegistrationDisabledError({
      status: 503,
      message: 'New account registration is temporarily unavailable. Please try again later.',
    }),
    true
  );
  assert.equal(
    isRegistrationDisabledError({
      status: 503,
      code: 'OTP_DELIVERY_FAILED',
      message: 'Verification email service timed out.',
    }),
    false
  );
  assert.equal(isRegistrationDisabledError(null), false);
});

