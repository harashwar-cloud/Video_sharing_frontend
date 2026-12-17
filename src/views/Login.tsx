import React, { useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Key, User, ArrowRight } from 'lucide-react';
import { api, ApiError, setAuthData } from '../services/api';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AlertBanner, BrandLogo, Button, InputField } from '../components/ui';
import {
  buildVerifyEmailRoute,
  isAdminRole,
  isGoogleLinkChallenge,
  type GoogleAccountLinkChallenge,
} from '../utils/authValidation.ts';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const rawRedirect =
    searchParams.get('redirect') || (location.state as { from?: string } | null)?.from;
  const redirectTarget = sanitizeRedirectPath(rawRedirect, '/dashboard');
  const hasExplicitRedirect = Boolean(rawRedirect && redirectTarget !== '/dashboard');
  const authRedirectQuery =
    redirectTarget !== '/dashboard' ? `?redirect=${encodeURIComponent(redirectTarget)}` : '';

  usePageMetadata({
    title: 'Log In | Movbee',
    description: 'Log in to Movbee with your email or username, or continue with Google.',
  });

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);

  const [linkChallenge, setLinkChallenge] = useState<GoogleAccountLinkChallenge | null>(null);
  const [linkPassword, setLinkPassword] = useState('');

  const completeAuthenticatedLogin = (res: { token: string; username: string; role: string }) => {
    setAuthData(res.token, res.username, res.role);
    const destination = hasExplicitRedirect
      ? redirectTarget
      : isAdminRole(res.role)
      ? '/import-source'
      : '/dashboard';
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
    <div className="min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md space-y-6"
      >
        <div className="flex flex-col items-center text-center space-y-3">
          <Link to="/" className="rounded-xl p-1" aria-label="Movbee Home">
            <BrandLogo size="lg" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-[var(--mb-text-primary)] tracking-tight">Welcome back to Movbee</h1>
            <p className="text-sm text-[var(--mb-text-muted)] mt-1">Watch. Share. Connect.</p>
          </div>
        </div>

        <div className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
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
                    className="text-xs font-semibold text-blue-300 hover:text-blue-200 underline underline-offset-4"
                  >
                    Verify your email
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
                leadingIcon={<Key className="w-4 h-4" />}
                disabled={loading}
                autoComplete="current-password"
                autoFocus
                required
              />

              <div className="flex gap-3 pt-1">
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
                  leadingIcon={<User className="w-4 h-4" />}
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
                  leadingIcon={<Key className="w-4 h-4" />}
                  disabled={loading}
                  autoComplete="current-password"
                  required
                />

                <Button type="submit" variant="brand" fullWidth loading={loading}>
                  {loading ? 'Logging in...' : 'Log In'}
                  {!loading && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                </Button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[var(--mb-border-subtle)]" />
                <span className="shrink mx-3 text-xs font-semibold text-[var(--mb-text-muted)]">OR</span>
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

        <p className="text-center text-sm text-[var(--mb-text-muted)]">
          New to Movbee?{' '}
          <Link
            to={`/register${authRedirectQuery}`}
            className="text-[var(--mb-accent-control)] hover:underline font-semibold transition-colors"
          >
            Create an Account
          </Link>
        </p>

        <nav aria-label="Legal and Info" className="flex flex-wrap items-center justify-center gap-4 text-xs text-[var(--mb-text-muted)]">
          <Link to="/about" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">About Us</Link>
          <Link to="/contact" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">Contact Us</Link>
          <Link to="/privacy-policy" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">Privacy Policy</Link>
          <Link to="/terms" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">Terms</Link>
        </nav>
      </motion.div>
    </div>
  );
};
