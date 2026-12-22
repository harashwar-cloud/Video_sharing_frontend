import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, Mail, PencilLine, RefreshCw } from 'lucide-react';
import { api, ApiError, syncPendingVerificationOnChangeEmailError } from '../services/api';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { sanitizeRedirectPath } from '../utils/roomAccess.ts';
import {
  classifyOtpError,
  formatOtpCountdown,
  maskEmailAddress,
  normalizeEmailInput,
  validateEmailInput,
  validatePinInput,
} from '../utils/authValidation.ts';
import { OtpCodeInput } from '../components/auth/OtpCodeInput';
import { AlertBanner, BrandLogo, Button, InputField, ThemeToggleButton } from '../components/ui';

interface VerifyLocationState {
  email?: string;
  maskedEmail?: string;
  pendingToken?: string;
  from?: string;
  expiresInSeconds?: number;
  cooldownSeconds?: number;
  deliveryFailed?: boolean;
  infoNotice?: string;
}

export const VerifyEmail: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const stateObj = (location.state as VerifyLocationState | null) || {};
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

  const initialEmail = normalizeEmailInput(stateObj.email || searchParams.get('email') || '');
  const hasInitialOtpDispatch = Boolean(
    initialEmail && !stateObj.deliveryFailed && (typeof stateObj.expiresInSeconds === 'number' || typeof stateObj.cooldownSeconds === 'number')
  );

  const [email, setEmail] = useState<string>(initialEmail);
  const [maskedEmail, setMaskedEmail] = useState<string>(
    stateObj.maskedEmail || maskEmailAddress(initialEmail)
  );
  const [pendingToken, setPendingToken] = useState<string | null>(
    typeof stateObj.pendingToken === 'string' && stateObj.pendingToken ? stateObj.pendingToken : null
  );
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [changingEmail, setChangingEmail] = useState(false);
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState(initialEmail);

  const [cooldown, setCooldown] = useState<number>(
    typeof stateObj.cooldownSeconds === 'number' ? Math.max(0, stateObj.cooldownSeconds) : 0
  );
  const [expirySeconds, setExpirySeconds] = useState<number | null>(
    hasInitialOtpDispatch ? Math.max(0, stateObj.expiresInSeconds ?? 600) : null
  );

  const [error, setError] = useState('');
  const [isOtpExpiredError, setIsOtpExpiredError] = useState(false);
  const [isMaxAttemptsLocked, setIsMaxAttemptsLocked] = useState(false);
  const [isDeliveryFailed, setIsDeliveryFailed] = useState(Boolean(stateObj.deliveryFailed));
  const [infoMessage, setInfoMessage] = useState(stateObj.infoNotice || '');
  const [verified, setVerified] = useState(false);
  const [verifiedRole, setVerifiedRole] = useState<string>('ROLE_USER');
  const [verifiedMessage, setVerifiedMessage] = useState<string>('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (expirySeconds === null || expirySeconds <= 0 || verified) return;
    const timer = window.setInterval(() => {
      setExpirySeconds((prev) => {
        if (prev === null || prev <= 1) return 0;
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expirySeconds, verified]);

  const codeExpired = expirySeconds === 0 || isOtpExpiredError;
  const displayMaskedEmail = maskedEmail || maskEmailAddress(email);

  const clearErrorStates = () => {
    setError('');
    setIsOtpExpiredError(false);
    setIsMaxAttemptsLocked(false);
    setIsDeliveryFailed(false);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || verified || codeExpired) return;

    const emailErr = validateEmailInput(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    const pinErr = validatePinInput(otp);
    if (pinErr) {
      setError(pinErr);
      return;
    }

    setLoading(true);
    clearErrorStates();
    setInfoMessage('');

    try {
      const normalized = normalizeEmailInput(email);
      const res = await api.otpVerify({
        email: normalized,
        otp,
        purpose: 'email_verification',
      });
      setVerifiedRole(res.role || 'ROLE_USER');
      setVerifiedMessage(res.message || '');
      setVerified(true);
      setOtp('');
      setPendingToken(null);
      window.setTimeout(() => {
        navigate(`/login${authRedirectQuery}`, {
          state: { from: redirectTarget, prefillIdentifier: normalized },
          replace: true,
        });
      }, 1600);
    } catch (err: any) {
      const parsed = classifyOtpError(err instanceof ApiError ? err : { message: err?.message });
      if (parsed.isExpired) {
        setIsOtpExpiredError(true);
        setExpirySeconds(0);
      }
      if (parsed.isMaxAttempts) {
        setIsMaxAttemptsLocked(true);
      }
      if (parsed.retryAfter) {
        setCooldown(parsed.retryAfter);
      }
      setError(parsed.message);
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
    clearErrorStates();
    setInfoMessage('');

    try {
      const normalized = normalizeEmailInput(email);
      const res = await api.otpResend({
        email: normalized,
        purpose: 'email_verification',
      });
      if (res.maskedEmail) {
        setMaskedEmail(res.maskedEmail);
      }
      setOtp('');
      setExpirySeconds(res.expiresInSeconds || 600);
      setCooldown(res.resendCooldownSeconds || 60);
      setInfoMessage(res.message || 'A new 6-digit verification code has been sent.');
    } catch (err: any) {
      const parsed = classifyOtpError(err instanceof ApiError ? err : { message: err?.message });
      if (parsed.retryAfter) {
        setCooldown(parsed.retryAfter);
      }
      if (parsed.isDeliveryError) {
        setIsDeliveryFailed(true);
      }
      setError(parsed.message);
    } finally {
      setResending(false);
    }
  };

  const handleChangeEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changingEmail || verified) return;

    const normalizedNew = normalizeEmailInput(newEmailInput);
    const emailErr = validateEmailInput(normalizedNew);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    // Without a pendingToken (e.g. opened from Sign In or footer), update target email cleanly for resend/verify
    if (!pendingToken) {
      setEmail(normalizedNew);
      setMaskedEmail(maskEmailAddress(normalizedNew));
      setOtp('');
      setIsEditingEmail(false);
      clearErrorStates();
      setInfoMessage(`Updated verification email to ${maskEmailAddress(normalizedNew)}. Click Resend code if needed.`);
      return;
    }

    setChangingEmail(true);
    clearErrorStates();
    setInfoMessage('');

    try {
      const res = await api.otpChangeEmail({
        pendingToken,
        newEmail: normalizedNew,
        currentEmail: normalizeEmailInput(email),
      });
      setEmail(res.email);
      setMaskedEmail(res.maskedEmail || maskEmailAddress(res.email));
      setPendingToken(res.pendingToken);
      setNewEmailInput(res.email);
      setOtp('');
      setIsEditingEmail(false);
      setExpirySeconds(res.expiresInSeconds || 600);
      setCooldown(res.resendCooldownSeconds || 60);
      setInfoMessage(res.message || 'Updated your email and sent a new 6-digit verification code.');
    } catch (err: any) {
      const parsed = classifyOtpError(err instanceof ApiError ? err : { message: err?.message });
      const synced = syncPendingVerificationOnChangeEmailError(
        {
          email,
          maskedEmail,
          pendingToken,
          newEmailInput,
          expirySeconds,
          cooldown,
        },
        err,
        maskEmailAddress
      );
      setPendingToken(synced.state.pendingToken);
      if (synced.updatedEmail) {
        setEmail(synced.state.email);
        setMaskedEmail(synced.state.maskedEmail);
        setNewEmailInput(synced.state.newEmailInput);
        setExpirySeconds(synced.state.expirySeconds);
        setOtp('');
        setIsEditingEmail(false);
        setIsDeliveryFailed(true);
      } else if (parsed.isDeliveryError) {
        setIsDeliveryFailed(true);
      }
      if (synced.state.cooldown > cooldown || typeof parsed.retryAfter === 'number') {
        setCooldown(synced.state.cooldown);
      }
      setError(synced.updatedEmail ? synced.errorMessage : parsed.message);
    } finally {
      setChangingEmail(false);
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
        <div className="w-full max-w-[440px] space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
              Verify your email
            </h1>
            <p className="text-sm text-[var(--mb-text-muted)]">
              Enter the 6-digit OTP code sent to your inbox to activate your account.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 sm:p-6 space-y-4">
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
                {verifiedMessage && (
                  <p className="text-xs text-[var(--mb-text-secondary)]">{verifiedMessage}</p>
                )}
                <p className="text-xs text-[var(--mb-text-muted)]">
                  Redirecting to Sign In...
                </p>
                <Link
                  to={`/login${authRedirectQuery}`}
                  state={{ from: redirectTarget, prefillIdentifier: email }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mb-accent-control)] hover:underline"
                >
                  Continue to Sign In
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <>
                {error && (
                  <AlertBanner
                    tone="error"
                    message={error}
                    onDismiss={() => setError('')}
                    action={
                      (codeExpired || isMaxAttemptsLocked || isDeliveryFailed) && cooldown === 0 ? (
                        <button
                          type="button"
                          onClick={handleResend}
                          disabled={resending}
                          className="text-xs font-semibold text-[var(--mb-accent-control)] underline underline-offset-4 whitespace-nowrap"
                        >
                          {resending ? 'Sending...' : isDeliveryFailed ? 'Retry email' : 'Resend code'}
                        </button>
                      ) : undefined
                    }
                  />
                )}
                {infoMessage && <AlertBanner tone="info" message={infoMessage} />}

                {isEditingEmail ? (
                  <form onSubmit={handleChangeEmailSubmit} className="space-y-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-3.5">
                    <InputField
                      label={pendingToken ? 'New email address' : 'Email address'}
                      type="email"
                      value={newEmailInput}
                      onChange={(e) => setNewEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      leadingIcon={<Mail className="w-4 h-4" strokeWidth={1.75} />}
                      disabled={changingEmail}
                      autoComplete="email"
                      autoFocus
                      required
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        onClick={() => {
                          setIsEditingEmail(false);
                          setNewEmailInput(email);
                        }}
                        disabled={changingEmail}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        loading={changingEmail}
                      >
                        {pendingToken ? 'Update & Send Code' : 'Use Email'}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleVerify} className="space-y-4">
                    {displayMaskedEmail ? (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] px-3.5 py-2.5">
                        <div className="min-w-0 flex items-center gap-2.5">
                          <Mail className="w-4 h-4 text-[var(--mb-accent-control)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-[11px] text-[var(--mb-text-muted)] leading-none">
                              Verification email
                            </p>
                            <p className="text-sm font-medium text-[var(--mb-text-primary)] truncate mt-1">
                              {displayMaskedEmail}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setNewEmailInput(email);
                            setIsEditingEmail(true);
                          }}
                          disabled={loading || resending}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mb-accent-control)] hover:underline shrink-0 py-1 px-1.5 rounded-md disabled:opacity-50"
                        >
                          <PencilLine className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Change email</span>
                        </button>
                      </div>
                    ) : (
                      <InputField
                        label="Email Address"
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setMaskedEmail('');
                        }}
                        placeholder="you@example.com"
                        leadingIcon={<Mail className="w-4 h-4" strokeWidth={1.75} />}
                        disabled={loading}
                        autoComplete="email"
                        required
                      />
                    )}

                    <OtpCodeInput
                      value={otp}
                      onChange={(nextVal) => {
                        setOtp(nextVal);
                        if (error && !isOtpExpiredError && !isMaxAttemptsLocked) {
                          setError('');
                        }
                      }}
                      disabled={loading || codeExpired}
                      hasError={Boolean(error)}
                      autoFocus={Boolean(displayMaskedEmail)}
                      helperText="Type, paste, or use arrow/backspace keys across digits."
                    />

                    {expirySeconds !== null && (
                      <div className="flex items-center justify-between text-xs px-0.5">
                        <span className="inline-flex items-center gap-1.5 text-[var(--mb-text-muted)]">
                          <Clock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{expirySeconds > 0 ? 'Code expires in' : 'Code status'}</span>
                        </span>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            expirySeconds === 0
                              ? 'text-[var(--mb-status-error)]'
                              : expirySeconds <= 60
                              ? 'text-[var(--mb-status-warning)]'
                              : 'text-[var(--mb-text-secondary)]'
                          }`}
                        >
                          {expirySeconds > 0 ? formatOtpCountdown(expirySeconds) : 'Expired — resend required'}
                        </span>
                      </div>
                    )}

                    <Button
                      type="submit"
                      variant="brand"
                      fullWidth
                      loading={loading}
                      disabled={loading || codeExpired || isMaxAttemptsLocked || otp.length < 6}
                    >
                      {loading ? 'Verifying...' : 'Verify & Activate'}
                      {!loading && <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
                    </Button>

                    <div className="pt-3 flex items-center justify-between gap-2 text-xs text-[var(--mb-text-muted)] border-t border-[var(--mb-border-subtle)]">
                      <span>Didn&apos;t receive a code?</span>
                      <button
                        type="button"
                        onClick={handleResend}
                        disabled={resending || cooldown > 0 || !email.trim()}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-2 tabular-nums text-[var(--mb-accent-control)] hover:underline disabled:text-[var(--mb-text-placeholder)] font-medium transition-colors disabled:cursor-not-allowed"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>
                          {resending
                            ? 'Sending...'
                            : cooldown > 0
                            ? `Resend in ${cooldown}s`
                            : 'Resend code'}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {isDeliveryFailed && (
                  <p className="text-[11px] text-center text-[var(--mb-text-muted)] pt-1">
                    Having trouble receiving email?{' '}
                    <Link
                      to={`/login${authRedirectQuery}`}
                      className="text-[var(--mb-accent-control)] hover:underline font-medium"
                    >
                      Try Continue with Google
                    </Link>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
