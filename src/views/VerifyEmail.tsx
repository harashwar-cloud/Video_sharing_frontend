import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '../services/api';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import {
  normalizeEmailInput,
  sanitizePinInput,
  validateEmailInput,
  validatePinInput,
} from '../utils/authValidation.ts';
import { AlertBanner, BrandLogo, Button, InputField } from '../components/ui';

export const VerifyEmail: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const stateObj = (location.state as {
    email?: string;
    from?: string;
    cooldownSeconds?: number;
  } | null) || {};
  const redirectTarget = sanitizeRedirectPath(
    searchParams.get('redirect') || stateObj.from,
    '/dashboard'
  );
  const authRedirectQuery =
    redirectTarget !== '/dashboard' ? `?redirect=${encodeURIComponent(redirectTarget)}` : '';

  usePageMetadata({
    title: 'Verify Your Email | Movbee',
    description: 'Enter the 6-digit code sent to your email to finish creating your Movbee account.',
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
  const [infoMessage, setInfoMessage] = useState('');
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
      setTimeout(() => {
        navigate(`/login${authRedirectQuery}`, {
          state: { from: redirectTarget },
          replace: true,
        });
      }, 1800);
    } catch (err: any) {
      setError(err?.message || 'That code did not match. Please try again.');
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
            <h1 className="text-2xl font-bold text-[var(--mb-text-primary)] tracking-tight">Verify your email</h1>
            <p className="text-sm text-[var(--mb-text-muted)] mt-1">
              Enter the verification code sent to your email.
            </p>
          </div>
        </div>

        <div className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-3xl p-6 sm:p-8 shadow-2xl">
          {verified ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 bg-emerald-500/12 border border-emerald-500/30 text-emerald-500 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-semibold text-[var(--mb-text-primary)]">
                {verifiedRole === 'ROLE_ADMIN'
                  ? 'Your Admin account has been created successfully.'
                  : 'Your account has been created successfully.'}
              </h2>
              <p className="text-sm text-[var(--mb-text-muted)]">
                Taking you to log in...
              </p>
              <Link
                to={`/login${authRedirectQuery}`}
                state={{ from: redirectTarget }}
                className="inline-flex items-center gap-2 text-sm text-[var(--mb-accent-control)] hover:underline font-semibold"
              >
                Go to Log In <ArrowRight className="w-4 h-4" aria-hidden="true" />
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
                leadingIcon={<Mail className="w-4 h-4" />}
                disabled={loading}
                autoComplete="email"
                required
              />

              <InputField
                label="Verification code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                minLength={6}
                maxLength={6}
                pattern="[0-9]{6}"
                value={pin}
                onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                placeholder="000000"
                helperText="Enter the verification code sent to your email."
                className="text-center text-2xl font-mono tabular-nums tracking-[0.35em]"
                disabled={loading}
                required
              />

              <Button type="submit" variant="brand" fullWidth loading={loading}>
                {loading ? 'Verifying...' : 'Verify & Complete'}
                {!loading && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
              </Button>

              <div className="pt-3 flex items-center justify-between text-xs text-[var(--mb-text-muted)] border-t border-[var(--mb-border-subtle)]">
                <span>Didn&apos;t get the email?</span>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resending || cooldown > 0}
                  className="min-h-[36px] px-2 tabular-nums text-[var(--mb-accent-control)] hover:underline disabled:text-[var(--mb-text-placeholder)] font-semibold transition-colors disabled:cursor-not-allowed"
                >
                  {resending
                    ? 'Sending...'
                    : cooldown > 0
                    ? `Resend Code (${cooldown}s)`
                    : 'Resend Code'}
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="text-center text-sm text-[var(--mb-text-muted)]">
          Return to{' '}
          <Link
            to={`/login${authRedirectQuery}`}
            state={{ from: redirectTarget }}
            className="text-[var(--mb-accent-control)] hover:underline font-semibold transition-colors"
          >
            Log in
          </Link>
        </p>
      </motion.div>
    </div>
  );
};
