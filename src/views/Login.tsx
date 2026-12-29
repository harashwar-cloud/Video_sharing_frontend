import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronDown, HelpCircle, Key, User } from 'lucide-react';
import { api, ApiError, setAuthData } from '../services/api';
import { isMovbeeDesktopApp } from '../lib/desktopBridge';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AlertBanner, BrandLogo, Button, InputField, ThemeToggleButton } from '../components/ui';
import {
  buildVerifyEmailRoute,
  isGoogleLinkChallenge,
  type GoogleAccountLinkChallenge,
} from '../utils/authValidation.ts';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const locationState =
    (location.state as {
      from?: string;
      prefillIdentifier?: string;
      notice?: string;
    } | null) || null;
  const isDesktop = isMovbeeDesktopApp();
  const defaultDestination = isDesktop ? '/movies?server=2' : '/dashboard';
  const rawRedirect = searchParams.get('redirect') || locationState?.from;
  const redirectTarget = sanitizeRedirectPath(rawRedirect, defaultDestination);
  const hasExplicitRedirect = Boolean(rawRedirect && redirectTarget !== defaultDestination);
  const authRedirectQuery =
    redirectTarget !== defaultDestination ? `?redirect=${encodeURIComponent(redirectTarget)}` : '';

  usePageMetadata({
    title: 'Sign In | Movbee',
    description: 'Sign in to Movbee with your email or username, or continue with Google.',
  });

  const [identifier, setIdentifier] = useState(locationState?.prefillIdentifier || '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverWaking, setServerWaking] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState(locationState?.notice || '');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [showRecoveryHelp, setShowRecoveryHelp] = useState(false);
  const [emailRegistrationEnabled, setEmailRegistrationEnabled] = useState(false);
  const [googleRegistrationEnabled, setGoogleRegistrationEnabled] = useState(true);
  const anyRegistrationEnabled = emailRegistrationEnabled || googleRegistrationEnabled;

  useEffect(() => {
    if (locationState?.prefillIdentifier) {
      setIdentifier(locationState.prefillIdentifier);
    }
    if (locationState?.notice) {
      setInfoNotice(locationState.notice);
    }
  }, [locationState?.prefillIdentifier, locationState?.notice]);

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

  const completeAuthenticatedLogin = (res: {
    token: string;
    username: string;
    role: string;
    isTeamMember?: boolean;
  }) => {
    setAuthData(res.token, res.username, res.role, res.isTeamMember);
    const destination = hasExplicitRedirect ? redirectTarget : defaultDestination;
    navigate(destination, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Please enter your email or username and your password.');
      return;
    }

    setLoading(true);
    setError('');
    setInfoNotice('');
    setPendingVerifyEmail(null);

    try {
      const res = await api.login({
        identifier: identifier.trim(),
        username: identifier.trim(),
        password,
      });
      completeAuthenticatedLogin(res);
    } catch (err: any) {
      if (err instanceof ApiError && err.requiresVerification) {
        setPendingVerifyEmail(
          err.email || (identifier.includes('@') ? identifier.trim().toLowerCase() : '')
        );
      }
      setError(err?.message || 'Incorrect email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setLoading(true);
    setError('');
    setInfoNotice('');
    setPendingVerifyEmail(null);
    try {
      const res = await api.googleAuth(credential);
      if (isGoogleLinkChallenge(res)) {
        setLinkChallenge(res);
        setLinkPassword('');
        return;
      }
      completeAuthenticatedLogin(res);
    } catch (err: any) {
      if (err instanceof ApiError && err.requiresVerification) {
        setPendingVerifyEmail(
          err.email || (identifier.includes('@') ? identifier.trim().toLowerCase() : '')
        );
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
      const res = await api.linkGoogleAccount(linkChallenge.linkToken, linkPassword);
      completeAuthenticatedLogin(res);
    } catch (err: any) {
      setError(err?.message || 'Incorrect password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col">
      {/* Top Quiet Auth Header */}
      <header className="h-14 px-4 sm:px-8 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-nav)] flex items-center justify-between">
        <Link to="/" aria-label="Movbee Home" className="rounded-lg py-1">
          <BrandLogo size="sm" />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggleButton />
          <Link
            to={`/register${authRedirectQuery}`}
            className="text-xs font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] transition-colors"
          >
            {anyRegistrationEnabled ? 'Create Account' : 'Registration status'}
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
              Sign in to Movbee
            </h1>
            <p className="text-sm text-[var(--mb-text-muted)]">
              Access your watch rooms, media library, and shared browsing workspace.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-5">
            {infoNotice && !error && (
              <AlertBanner
                tone="info"
                message={infoNotice}
                onDismiss={() => setInfoNotice('')}
              />
            )}
            {error && (
              <AlertBanner
                tone="error"
                message={error}
                onDismiss={() => setError('')}
                action={
                  pendingVerifyEmail !== null ? (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(buildVerifyEmailRoute(pendingVerifyEmail, redirectTarget), {
                          state: { email: pendingVerifyEmail, from: redirectTarget },
                        })
                      }
                      className="text-xs font-semibold text-[var(--mb-accent-control)] underline underline-offset-4"
                    >
                      Verify email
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
                <form onSubmit={handleSubmit} className="space-y-4">
                  <InputField
                    label="Username or Email"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or username"
                    leadingIcon={<User className="w-4 h-4" strokeWidth={1.75} />}
                    disabled={loading}
                    autoComplete="username"
                    required
                  />

                  <InputField
                    label="Password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    leadingIcon={<Key className="w-4 h-4" strokeWidth={1.75} />}
                    disabled={loading}
                    autoComplete="current-password"
                    required
                  />

                  <div>
                    <button
                      type="button"
                      aria-expanded={showRecoveryHelp}
                      onClick={() => setShowRecoveryHelp((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] transition-colors"
                    >
                      <HelpCircle className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Need verification or password assistance?</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${showRecoveryHelp ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>

                    {showRecoveryHelp && (
                      <div className="mt-2.5 rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] p-3 text-xs text-[var(--mb-text-secondary)] space-y-2">
                        <p>
                          Haven&apos;t entered your 6-digit signup PIN yet?{' '}
                          <Link
                            to={buildVerifyEmailRoute(
                              identifier.includes('@') ? identifier : '',
                              redirectTarget
                            )}
                            className="font-medium text-[var(--mb-accent-control)] hover:underline"
                          >
                            Resend verification PIN
                          </Link>
                        </p>
                        <p>
                          For locked or forgotten passwords, sign in with Google if your account is linked or request a reset via{' '}
                          <Link to="/contact" className="font-medium text-[var(--mb-accent-control)] hover:underline">
                            Support
                          </Link>.
                        </p>
                      </div>
                    )}
                  </div>

                  <Button type="submit" variant="brand" fullWidth loading={loading}>
                    {loading
                      ? serverWaking
                        ? 'Waking Movbee server...'
                        : 'Signing in...'
                      : 'Sign In'}
                    {!loading && <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
                  </Button>
                </form>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[var(--mb-border-subtle)]" />
                  <span className="shrink mx-3 text-[11px] font-medium text-[var(--mb-text-muted)]">or</span>
                  <div className="flex-grow border-t border-[var(--mb-border-subtle)]" />
                </div>

                <GoogleSignInButton
                  onCredential={handleGoogleCredential}
                  onError={(msg) => setError(msg)}
                  disabled={loading}
                />
              </>
            )}
          </div>

          <p className="text-center text-xs text-[var(--mb-text-muted)]">
            {emailRegistrationEnabled ? (
              <>
                Don&apos;t have an account?{' '}
                <Link
                  to={`/register${authRedirectQuery}`}
                  className="text-[var(--mb-accent-control)] hover:underline font-medium"
                >
                  Create account
                </Link>
              </>
            ) : googleRegistrationEnabled ? (
              <>
                Don&apos;t have an account?{' '}
                <Link
                  to={`/register${authRedirectQuery}`}
                  className="text-[var(--mb-accent-control)] hover:underline font-medium"
                >
                  Create with Google
                </Link>
              </>
            ) : (
              <>
                New account registration is temporarily unavailable.{' '}
                <Link
                  to={`/register${authRedirectQuery}`}
                  className="text-[var(--mb-accent-control)] hover:underline font-medium"
                >
                  Details
                </Link>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
};
