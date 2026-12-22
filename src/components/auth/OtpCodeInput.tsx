import React, { useId, useRef } from 'react';
import {
  applyOtpBackspace,
  applyOtpDigitChange,
  extractPasteDigits,
  otpValueToDigits,
} from '../../utils/authValidation.ts';

interface OtpCodeInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  length?: number;
  disabled?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
  label?: string;
  helperText?: string;
  onComplete?: (completedCode: string) => void;
}

export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChange,
  length = 6,
  disabled = false,
  hasError = false,
  autoFocus = true,
  label = '6-digit verification code',
  helperText,
  onComplete,
}) => {
  const groupId = useId();
  const labelId = `${groupId}-label`;
  const helperId = `${groupId}-helper`;
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = otpValueToDigits(value, length);

  const focusBox = (idx: number) => {
    const clamped = Math.max(0, Math.min(length - 1, idx));
    const el = inputRefs.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const emitChange = (nextValue: string, nextFocusIdx: number) => {
    onChange(nextValue);
    focusBox(nextFocusIdx);
    if (nextValue.length === length && /^\d+$/.test(nextValue)) {
      onComplete?.(nextValue);
    }
  };

  const handleDigitInput = (index: number, raw: string) => {
    if (disabled) return;
    const { nextValue, focusIndex } = applyOtpDigitChange(value, index, raw, length);
    emitChange(nextValue, focusIndex);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      const { nextValue, focusIndex } = applyOtpBackspace(value, index, length);
      onChange(nextValue);
      focusBox(focusIndex);
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      const nextDigits = otpValueToDigits(value, length);
      nextDigits[index] = '';
      onChange(nextDigits.join(''));
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(index - 1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(index + 1);
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      focusBox(0);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      focusBox(length - 1);
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    const pasted = extractPasteDigits(e.clipboardData.getData('text'), length);
    if (!pasted) return;
    e.preventDefault();
    const { nextValue, focusIndex } = applyOtpDigitChange(value, index, pasted, length);
    emitChange(nextValue, focusIndex);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span
          id={labelId}
          className="text-xs font-medium text-[var(--mb-text-secondary)]"
        >
          {label}
        </span>
      </div>

      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={helperText ? helperId : undefined}
        className="grid grid-cols-6 gap-1.5 sm:gap-2.5 w-full"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            autoFocus={autoFocus && index === 0}
            aria-label={`Digit ${index + 1} of ${length}`}
            aria-invalid={hasError ? 'true' : undefined}
            value={digit}
            disabled={disabled}
            onChange={(e) => handleDigitInput(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={(e) => handlePaste(index, e)}
            onFocus={(e) => e.currentTarget.select()}
            className={`w-full min-w-0 h-12 sm:h-14 rounded-xl border text-center text-xl sm:text-2xl font-mono font-semibold tabular-nums transition-colors focus:outline-none focus:ring-2 ${
              hasError
                ? 'border-[var(--mb-status-error-border)] bg-[var(--mb-status-error-bg)] text-[var(--mb-text-primary)] focus:ring-[var(--mb-status-error)]/40'
                : digit
                ? 'border-[var(--mb-accent-control)] bg-[var(--mb-bg-surface)] text-[var(--mb-text-primary)] focus:ring-[var(--mb-accent-control)]/40'
                : 'border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] focus:border-[var(--mb-accent-control)] focus:ring-[var(--mb-accent-control)]/40'
            } disabled:opacity-55 disabled:cursor-not-allowed`}
          />
        ))}
      </div>

      {helperText && (
        <p id={helperId} className="text-[11px] text-[var(--mb-text-muted)]">
          {helperText}
        </p>
      )}
    </div>
  );
};
