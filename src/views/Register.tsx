import React, { useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Key, User, Mail, ArrowRight, ShieldCheck, Users } from 'lucide-react';
import { SelectableCard } from '@astryxdesign/core/SelectableCard';
import { SelectableCardGroup } from '@astryxdesign/core/SelectableCardGroup';
import { api, setAuthData } from '../services/api';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AlertBanner, BrandLogo, Button, InputField } from '../components/ui';
import {
  buildVerifyEmailRoute,
  isAdminRole,
  isGoogleLinkChallenge,
  normalizeEmailInput,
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

  usePageMetadata({
    title: 'Create Account | Movbee',
    description: 'Create your Movbee account to watch together in sync.',
  });

  const [accountType, setAccountType] = useState<AccountTypeOption>('VIEWER');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [linkChallenge, setLinkChallenge] = useState<GoogleAccountLinkChallenge | null>(null);
  const [linkPassword, setLinkPassword] = useState('');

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
          from: redirectTarget,
          accountType: resolvedType,
          cooldownSeconds: res.resendCooldownSeconds || 60,
        },
      });
    } catch (err: any) {
      setError(err?.message || 'Could not create your account. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  const finishGoogleAuth = (res: AuthTokenResponse) => {
    setAuthData(res.token, res.username, res.role);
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
    try {
      const res = await api.googleAuth(credential, { accountType });
      if (isGoogleLinkChallenge(res)) {
        setLinkChallenge(res);
        setLinkPassword('');
        return;
      }
      finishGoogleAuth(res);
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
    <div className="min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-lg space-y-6"
      >
        <div className="flex flex-col items-center text-center space-y-3">
          <Link to="/" className="rounded-xl p-1" aria-label="Movbee Home">
            <BrandLogo size="lg" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-[var(--mb-text-primary)] tracking-tight">Create your account</h1>
            <p className="text-sm text-[var(--mb-text-muted)] mt-1">Watch. Share. Connect.</p>
          </div>
        </div>

        <div className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
          {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}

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
              {/* Selectable Account Type Cards powered by Astryx SelectableCardGroup */}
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
                  <div className="flex flex-col gap-1.5">
                    <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--mb-text-primary)]">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                          accountType === 'VIEWER'
                            ? 'bg-[var(--mb-accent-control)] text-white'
                            : 'bg-[var(--mb-bg-elevated)] text-[var(--mb-text-muted)]'
                        }`}
                      >
                        <Users className="w-4 h-4" aria-hidden="true" />
                      </span>
                      Viewer
                    </span>
                    <p className="text-xs text-[var(--mb-text-muted)] leading-relaxed">
                      Standard account. Join rooms and watch videos.
                    </p>
                  </div>
                </SelectableCard>

                <SelectableCard value="ADMIN" label="Admin" padding={3} className="w-full">
                  <div className="flex flex-col gap-1.5">
                    <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--mb-text-primary)]">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                          accountType === 'ADMIN'
                            ? 'bg-[var(--mb-accent-primary)] text-white'
                            : 'bg-[var(--mb-bg-elevated)] text-[var(--mb-text-muted)]'
                        }`}
                      >
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      </span>
                      Admin
                    </span>
                    <p className="text-xs text-[var(--mb-text-muted)] leading-relaxed">
                      Administrator account. Manage users, rooms, and application settings.
                    </p>
                  </div>
                </SelectableCard>
              </SelectableCardGroup>

              <form onSubmit={handleSubmit} className="space-y-4">
                <InputField
                  label="Full Name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  leadingIcon={<User className="w-4 h-4" />}
                  disabled={loading}
                  autoComplete="name"
                  required
                />

                <InputField
                  label="Username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Choose a username"
                  leadingIcon={<User className="w-4 h-4" />}
                  disabled={loading}
                  autoComplete="username"
                  required
                />

                <InputField
                  label="Email Address"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  leadingIcon={<Mail className="w-4 h-4" />}
                  disabled={loading}
                  autoComplete="email"
                  required
                />

                <InputField
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a password"
                  helperText="At least 8 characters with uppercase, lowercase, and a number."
                  leadingIcon={<Key className="w-4 h-4" />}
                  disabled={loading}
                  autoComplete="new-password"
                  required
                />

                <InputField
                  label="Confirm Password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  leadingIcon={<Key className="w-4 h-4" />}
                  disabled={loading}
                  autoComplete="new-password"
                  required
                />

                <Button type="submit" variant="brand" fullWidth loading={loading}>
                  {loading ? 'Creating Account...' : 'Create Account'}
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
          Already have an account?{' '}
          <Link
            to={`/login${authRedirectQuery}`}
            className="text-[var(--mb-accent-control)] hover:underline font-semibold transition-colors"
          >
            Log in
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
