import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Key, Lock, Mail, ShieldCheck, User, Users } from 'lucide-react';
import { SelectableCard } from '@astryxdesign/core/SelectableCard';
import { SelectableCardGroup } from '@astryxdesign/core/SelectableCardGroup';
import { api, ApiError, setAuthData } from '../services/api';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AlertBanner, BrandLogo, Button, InputField, ThemeToggleButton } from '../components/ui';
import {
  EMAIL_REGISTRATION_LOCKED_MESSAGE,
  EMAIL_REGISTRATION_LOCKED_TITLE,
  REGISTRATION_LOCKED_MESSAGE,
  REGISTRATION_LOCKED_TITLE,
  buildVerifyEmailRoute,
  isAdminRole,
  isGoogleLinkChallenge,
  isRegistrationDisabledError,
  normalizeEmailInput,
  resolveRegistrationErrorRecovery,
  validateRegistrationInput,
  type AccountTypeOption,
  type AuthTokenResponse,
  type GoogleAccountLinkChallenge,
} from '../utils/authValidation.ts';

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const rawRedirect =
    searchParams.get('redirect') || (location.state as { from?: string } | null)?.from;
  const redirectTarget = sanitizeRedirectPath(rawRedirect, '/dashboard');
  const hasExplicitRedirect = Boolean(rawRedirect && redirectTarget !== '/dashboard');
  const authRedirectQuery =
    redirectTarget !== '/dashboard' ? `?redirect=${encodeURIComponent(redirectTarget)}` : '';

  const [emailRegistrationEnabled, setEmailRegistrationEnabled] = useState(false);
  const [googleRegistrationEnabled, setGoogleRegistrationEnabled] = useState(true);
  const anyRegistrationEnabled = emailRegistrationEnabled || googleRegistrationEnabled;

  usePageMetadata({
    title: anyRegistrationEnabled ? 'Create Account | Movbee' : 'Registration Unavailable | Movbee',
    description: emailRegistrationEnabled
      ? 'Create your Movbee account as a Viewer or Admin Host.'
      : googleRegistrationEnabled
      ? 'Create your Movbee account using Google Sign-In as a Viewer or Admin Host.'
      : REGISTRATION_LOCKED_MESSAGE,
  });

  const [accountType, setAccountType] = useState<AccountTypeOption>('VIEWER');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverWaking, setServerWaking] = useState(false);
  const [error, setError] = useState('');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [pendingToken, setPendingToken] = useState<string | undefined>(undefined);
  const [pendingMaskedEmail, setPendingMaskedEmail] = useState<string | undefined>(undefined);
  const [pendingDeliveryFailed, setPendingDeliveryFailed] = useState<boolean>(false);
  const [verifyCooldown, setVerifyCooldown] = useState<number>(0);
  const [googlePromptEmail, setGooglePromptEmail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.getRegistrationStatus(15000).then((status) => {
      if (!cancelled) {
        setEmailRegistrationEnabled(status.emailRegistrationEnabled);
        setGoogleRegistrationEnabled(status.googleRegistrationEnabled);
      }
    });
    void api.checkServerHealth(45000);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      setServerWaking(false);
      return;
    }
    const timer = window.setTimeout(() => setServerWaking(true), 4000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const [linkChallenge, setLinkChallenge] = useState<GoogleAccountLinkChallenge | null>(null);
  const [linkPassword, setLinkPassword] = useState('');

  const passwordRules = [
    { label: '8+ characters', met: password.length >= 8 },
    { label: 'Uppercase', met: /[A-Z]/.test(password) },
    { label: 'Lowercase', met: /[a-z]/.test(password) },
    { label: 'Number', met: /\d/.test(password) },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const validationError = validateRegistrationInput({
      fullName,
      username,
      email,
      password,
      confirmPassword,
      accountType,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    setError('');
    setPendingVerifyEmail(null);
    setPendingToken(undefined);
    setPendingMaskedEmail(undefined);
    setPendingDeliveryFailed(false);
    setVerifyCooldown(0);
    setGooglePromptEmail(null);

    try {
      const normalizedEmail = normalizeEmailInput(email);
      const res = await api.register({
        fullName: fullName.trim(),
        username: username.trim(),
        email: normalizedEmail,
        password,
        confirmPassword,
        accountType,
      });
      const resolvedType = res.accountType || accountType;
      navigate(buildVerifyEmailRoute(res.email || normalizedEmail, redirectTarget, resolvedType), {
        state: {
          email: res.email || normalizedEmail,
          maskedEmail: res.maskedEmail,
          pendingToken: res.pendingToken,
          from: redirectTarget,
          accountType: resolvedType,
          expiresInSeconds: res.expiresInSeconds || 600,
          cooldownSeconds: res.resendCooldownSeconds || 60,
        },
      });
    } catch (err: any) {
      if (isRegistrationDisabledError(err)) {
        setEmailRegistrationEnabled(false);
        return;
      }
      const recovery = resolveRegistrationErrorRecovery(
        err instanceof ApiError ? err : { message: err?.message },
        normalizeEmailInput(email)
      );
      if (recovery.kind === 'redirect_login') {
        navigate(`/login${authRedirectQuery}`, {
          replace: true,
          state: {
            from: redirectTarget,
            prefillIdentifier: recovery.email,
            notice: recovery.message,
          },
        });
        return;
      }
      if (recovery.kind === 'verify_email') {
        setPendingVerifyEmail(recovery.email);
        if (err instanceof ApiError) {
          setPendingToken(err.pendingToken);
          setPendingMaskedEmail(err.maskedEmail);
          setPendingDeliveryFailed(err.status === 503);
        }
        setVerifyCooldown(recovery.retryAfter || 0);
        setError(recovery.message);
        return;
      }
      if (recovery.kind === 'prompt_google') {
        setGooglePromptEmail(recovery.email);
        setError(recovery.message);
        return;
      }
      setError(recovery.message);
    } finally {
      setLoading(false);
    }
  };

  const finishGoogleAuth = (res: AuthTokenResponse) => {
    setAuthData(res.token, res.username, res.role, res.isTeamMember);
    const destination = hasExplicitRedirect
      ? redirectTarget
      : isAdminRole(res.role)
      ? '/import-source'
      : '/dashboard';
    navigate(destination, { replace: true });
  };

  const handleGoogleCredential = async (credential: string) => {
    setLoading(true);
    setError('');
    setPendingVerifyEmail(null);
    setVerifyCooldown(0);
    setGooglePromptEmail(null);
    try {
      const res = await api.googleAuth(credential, { accountType });
      if (isGoogleLinkChallenge(res)) {
        setLinkChallenge(res);
        setLinkPassword('');
        return;
      }
      finishGoogleAuth(res);
    } catch (err: any) {
      if (isRegistrationDisabledError(err)) {
        setGoogleRegistrationEnabled(false);
        return;
      }
      if (err instanceof ApiError && err.requiresVerification) {
        setPendingVerifyEmail(err.email || normalizeEmailInput(email));
        setVerifyCooldown(err.retryAfter || 0);
      }
      setError(err?.message || 'Google Sign-In failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkChallenge || !linkPassword) {
      setError('Please enter your Movbee password to connect Google Sign-In.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const effectiveType = linkChallenge.requestedAccountType || accountType;
      const res = await api.linkGoogleAccount(linkChallenge.linkToken, linkPassword, {
        accountType: effectiveType,
      });
      finishGoogleAuth(res);
    } catch (err: any) {
      setError(err?.message || 'Incorrect password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col">
      <header className="h-14 px-4 sm:px-8 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-nav)] flex items-center justify-between">
        <Link to="/" aria-label="Movbee Home" className="rounded-lg py-1">
          <BrandLogo size="sm" />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggleButton />
          <Link
            to={`/login${authRedirectQuery}`}
            className="text-xs font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] transition-colors"
          >
            Sign In
          </Link>
        </div>
      </header>

      <main id="main-content" className="flex-1 flex items-center justify-center px-4 py-10">
        {!anyRegistrationEnabled ? (
          <div className="w-full max-w-[460px] space-y-6">
            <section
              aria-labelledby="registration-locked-heading"
              className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 text-center space-y-5"
            >
              <div className="w-12 h-12 rounded-xl bg-[var(--mb-status-warning-bg)] border border-[var(--mb-status-warning-border)] text-[var(--mb-status-warning)] flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </div>

              <div className="space-y-2">
                <h1
                  id="registration-locked-heading"
                  className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]"
                >
                  {REGISTRATION_LOCKED_TITLE}
                </h1>
                <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
                  {REGISTRATION_LOCKED_MESSAGE}
                </p>
              </div>

              <div
                role="status"
                aria-live="polite"
                className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] px-4 py-3 text-xs text-[var(--mb-text-muted)] leading-relaxed"
              >
                Existing Viewer and Admin accounts remain active and can continue signing in normally.
              </div>

              <div className="pt-1">
                <Button
                  variant="brand"
                  size="lg"
                  fullWidth
                  onClick={() => navigate(`/login${authRedirectQuery}`)}
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Return to Sign In
                </Button>
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[var(--mb-text-muted)]">
              <Link to="/" className="hover:text-[var(--mb-text-primary)] transition-colors">
                Back to Home
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/contact" className="hover:text-[var(--mb-text-primary)] transition-colors">
                Contact Support
              </Link>
            </div>
          </div>
        ) : (
        <div className="w-full max-w-[480px] space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
              Create your Movbee account
            </h1>
            <p className="text-sm text-[var(--mb-text-muted)]">
              {emailRegistrationEnabled
                ? 'Choose Viewer to join watch rooms or Admin to host rooms and import media.'
                : 'Choose Viewer to join watch rooms or Admin to host rooms and import media, then continue with Google.'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-5">
            {error && (
              <AlertBanner
                tone={googlePromptEmail !== null ? 'info' : 'error'}
                message={error}
                onDismiss={() => {
                  setError('');
                  setPendingVerifyEmail(null);
                  setGooglePromptEmail(null);
                }}
                action={
                  pendingVerifyEmail !== null ? (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(buildVerifyEmailRoute(pendingVerifyEmail, redirectTarget, accountType), {
                          state: {
                            email: pendingVerifyEmail,
                            maskedEmail: pendingMaskedEmail,
                            pendingToken,
                            deliveryFailed: pendingDeliveryFailed,
                            from: redirectTarget,
                            accountType,
                            cooldownSeconds: verifyCooldown,
                            infoNotice: pendingDeliveryFailed
                              ? 'Email delivery encountered an issue. Retry sending a code or update your email below.'
                              : 'Enter your 6-digit verification PIN or click Resend code below.',
                          },
                        })
                      }
                      className="text-xs font-semibold text-[var(--mb-accent-control)] underline underline-offset-4 whitespace-nowrap"
                    >
                      Verify Email / Resend PIN
                    </button>
                  ) : googlePromptEmail !== null ? (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/login${authRedirectQuery}`, {
                          state: {
                            from: redirectTarget,
                            prefillIdentifier: googlePromptEmail,
                            notice: error,
                          },
                        })
                      }
                      className="text-xs font-semibold text-[var(--mb-accent-control)] underline underline-offset-4 whitespace-nowrap"
                    >
                      Go to Sign In
                    </button>
                  ) : undefined
                }
              />
            )}

            {linkChallenge ? (
              <form onSubmit={handleCompleteLink} className="space-y-4">
                <AlertBanner
                  tone="info"
                  message={`An account for ${linkChallenge.email} (${linkChallenge.username}) already exists. Enter your Movbee password to connect Google Sign-In.`}
                />

                <InputField
                  label="Movbee password"
                  type="password"
                  value={linkPassword}
                  onChange={(e) => setLinkPassword(e.target.value)}
                  placeholder="Enter your password"
                  leadingIcon={<Key className="w-4 h-4" strokeWidth={1.75} />}
                  disabled={loading}
                  autoComplete="current-password"
                  autoFocus
                  required
                />

                <div className="flex gap-2.5 pt-1">
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => {
                      setLinkChallenge(null);
                      setLinkPassword('');
                      setError('');
                    }}
                    disabled={loading}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" className="flex-1" loading={loading}>
                    Connect Account
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <SelectableCardGroup
                  label="Choose account type"
                  type="single"
                  orientation="horizontal"
                  value={accountType}
                  isDisabled={loading}
                  onChange={(next: string) => {
                    if (next === 'VIEWER' || next === 'ADMIN') {
                      setAccountType(next);
                      setError('');
                    }
                  }}
                  controlClassName="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full"
                >
                  <SelectableCard value="VIEWER" label="Viewer" padding={3} className="w-full">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
                        <Users className="w-4 h-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
                        Viewer
                      </span>
                      <p className="text-xs text-[var(--mb-text-muted)] leading-relaxed">
                        Join rooms, chat, and watch in sync.
                      </p>
                    </div>
                  </SelectableCard>

                  <SelectableCard value="ADMIN" label="Admin" padding={3} className="w-full">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
                        <ShieldCheck className="w-4 h-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                        Admin
                      </span>
                      <p className="text-xs text-[var(--mb-text-muted)] leading-relaxed">
                        Upload/import media, create rooms, and manage access.
                      </p>
                    </div>
                  </SelectableCard>
                </SelectableCardGroup>

                {!emailRegistrationEnabled && (
                  <AlertBanner
                    tone="info"
                    title={EMAIL_REGISTRATION_LOCKED_TITLE}
                    message={EMAIL_REGISTRATION_LOCKED_MESSAGE}
                  />
                )}

                {emailRegistrationEnabled && (
                  <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <InputField
                      label="Full Name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Mercer"
                      leadingIcon={<User className="w-4 h-4" strokeWidth={1.75} />}
                      disabled={loading}
                      autoComplete="name"
                      required
                    />

                    <InputField
                      label="Username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alex_mercer"
                      leadingIcon={<User className="w-4 h-4" strokeWidth={1.75} />}
                      disabled={loading}
                      autoComplete="username"
                      required
                    />
                  </div>

                  <InputField
                    label="Email Address"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    leadingIcon={<Mail className="w-4 h-4" strokeWidth={1.75} />}
                    disabled={loading}
                    autoComplete="email"
                    required
                  />

                  <div className="space-y-2">
                    <InputField
                      label="Password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      leadingIcon={<Key className="w-4 h-4" strokeWidth={1.75} />}
                      disabled={loading}
                      autoComplete="new-password"
                      required
                    />
                    <div className="flex flex-wrap gap-2 px-0.5">
                      {passwordRules.map((rule) => (
                        <span
                          key={rule.label}
                          className={`inline-flex items-center gap-1 text-[11px] ${
                            rule.met ? 'text-[var(--mb-status-success)]' : 'text-[var(--mb-text-muted)]'
                          }`}
                        >
                          <Check className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                          {rule.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <InputField
                    label="Confirm Password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    leadingIcon={<Key className="w-4 h-4" strokeWidth={1.75} />}
                    disabled={loading}
                    autoComplete="new-password"
                    required
                  />

                  <Button type="submit" variant="brand" fullWidth loading={loading}>
                    {loading
                      ? serverWaking
                        ? 'Waking Movbee server...'
                        : 'Creating Account...'
                      : 'Create Account'}
                    {!loading && <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
                  </Button>
                </form>
                )}

                {emailRegistrationEnabled && googleRegistrationEnabled && (
                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-[var(--mb-border-subtle)]" />
                    <span className="shrink mx-3 text-[11px] font-medium text-[var(--mb-text-muted)]">or</span>
                    <div className="flex-grow border-t border-[var(--mb-border-subtle)]" />
                  </div>
                )}

                {googleRegistrationEnabled && (
                  <div className="space-y-2.5">
                    <GoogleSignInButton
                      onCredential={handleGoogleCredential}
                      onError={(msg) => setError(msg)}
                      disabled={loading}
                    />
                    {loading && !emailRegistrationEnabled && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="text-center text-xs text-[var(--mb-text-muted)]"
                      >
                        {serverWaking
                          ? 'Waking Movbee server and preparing your account...'
                          : 'Connecting your Google account...'}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <p className="text-center text-xs text-[var(--mb-text-muted)]">
            Already have an account?{' '}
            <Link
              to={`/login${authRedirectQuery}`}
              className="text-[var(--mb-accent-control)] hover:underline font-medium"
            >
              Sign in
            </Link>
          </p>
        </div>
        )}
      </main>
    </div>
  );
};
