import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { api, ApiError } from '../services/api';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import {
  normalizeEmailInput,
  sanitizePinInput,
  validateEmailInput,
  validatePinInput,
} from '../utils/authValidation.ts';
import { AlertBanner, BrandLogo, Button, InputField, ThemeToggleButton } from '../components/ui';

export const VerifyEmail: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const stateObj = (location.state as {
    email?: string;
    from?: string;
    cooldownSeconds?: number;
    infoNotice?: string;
  } | null) || {};
  const redirectTarget = sanitizeRedirectPath(
    searchParams.get('redirect') || stateObj.from,
    '/dashboard'
  );
  const authRedirectQuery =
    redirectTarget !== '/dashboard' ? `?redirect=${encodeURIComponent(redirectTarget)}` : '';

  usePageMetadata({
    title: 'Verify Your Email | Movbee',
    description: 'Enter the 6-digit OTP code sent to your email to activate your Movbee account.',
  });

  const [email, setEmail] = useState<string>(
    normalizeEmailInput(stateObj.email || searchParams.get('email') || '')
  );
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState<number>(
    typeof stateObj.cooldownSeconds === 'number' ? stateObj.cooldownSeconds : 0
  );
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState(stateObj.infoNotice || '');
  const [verified, setVerified] = useState(false);
  const [verifiedRole, setVerifiedRole] = useState<string>('ROLE_USER');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || verified) return;

    const emailErr = validateEmailInput(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    const pinErr = validatePinInput(pin);
    if (pinErr) {
      setError(pinErr);
      return;
    }

    setLoading(true);
    setError('');
    setInfoMessage('');

    try {
      const res = await api.verifyEmail({ email: normalizeEmailInput(email), pin });
      setVerifiedRole(res.role || 'ROLE_USER');
      setVerified(true);
      window.setTimeout(() => {
        navigate(`/login${authRedirectQuery}`, {
          state: { from: redirectTarget },
          replace: true,
        });
      }, 1600);
    } catch (err: any) {
      setError(err?.message || 'Verification code did not match. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resending || cooldown > 0 || verified) return;

    const emailErr = validateEmailInput(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    setResending(true);
    setError('');
    setInfoMessage('');

    try {
      const res = await api.resendVerification({ email: normalizeEmailInput(email) });
      setInfoMessage(res.message || 'A new 6-digit verification code has been sent.');
      setCooldown(res.resendCooldownSeconds || 60);
    } catch (err: any) {
      if (err instanceof ApiError && err.retryAfter) {
        setCooldown(err.retryAfter);
      }
      setError(err?.message || 'Could not send a new code right now. Please wait and try again.');
    } finally {
      setResending(false);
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
            className="text-xs font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]"
          >
            Back to Sign In
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
              Verify your email
            </h1>
            <p className="text-sm text-[var(--mb-text-muted)]">
              Enter the 6-digit OTP code sent to your inbox to activate your account.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6">
            {verified ? (
              <div className="text-center py-6 space-y-4">
                <div className="w-11 h-11 bg-[var(--mb-status-success-bg)] border border-[var(--mb-status-success-border)] text-[var(--mb-status-success)] rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <h2 className="text-base font-semibold text-[var(--mb-text-primary)]">
                  {verifiedRole === 'ROLE_ADMIN'
                    ? 'Admin account verified and ready'
                    : 'Account verified and ready'}
                </h2>
                <p className="text-xs text-[var(--mb-text-muted)]">
                  Redirecting to Sign In...
                </p>
                <Link
                  to={`/login${authRedirectQuery}`}
                  state={{ from: redirectTarget }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mb-accent-control)] hover:underline"
                >
                  Continue to Sign In
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <form onSubmit={handleVerify} className="space-y-4">
                {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}
                {infoMessage && <AlertBanner tone="info" message={infoMessage} />}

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

                <InputField
                  label="6-digit OTP code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  minLength={6}
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={pin}
                  onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                  placeholder="000000"
                  className="text-center text-2xl font-mono tabular-nums tracking-[0.35em]"
                  disabled={loading}
                  required
                />

                <Button type="submit" variant="brand" fullWidth loading={loading}>
                  {loading ? 'Verifying...' : 'Verify & Activate'}
                  {!loading && <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
                </Button>

                <div className="pt-3 flex items-center justify-between text-xs text-[var(--mb-text-muted)] border-t border-[var(--mb-border-subtle)]">
                  <span>Didn&apos;t receive a code?</span>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resending || cooldown > 0}
                    className="min-h-[34px] px-2 tabular-nums text-[var(--mb-accent-control)] hover:underline disabled:text-[var(--mb-text-placeholder)] font-medium transition-colors disabled:cursor-not-allowed"
                  >
                    {resending
                      ? 'Sending...'
                      : cooldown > 0
                      ? `Resend in ${cooldown}s`
                      : 'Resend code'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
