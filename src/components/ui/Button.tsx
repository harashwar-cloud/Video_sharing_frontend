import React, { useEffect, useRef } from 'react';
import { Button as AstryxButton, type ButtonVariant as AstryxButtonVariant } from '@astryxdesign/core/Button';

export type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  label?: string;
  icon?: React.ReactNode;
  endContent?: React.ReactNode;
  tooltip?: string;
}

const VARIANT_MAP: Record<ButtonVariant, AstryxButtonVariant> = {
  brand: 'primary',
  primary: 'primary',
  secondary: 'secondary',
  ghost: 'ghost',
  danger: 'destructive',
};

const VARIANT_UTILITIES: Record<ButtonVariant, string> = {
  brand:
    'font-medium rounded-[10px] bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-[var(--mb-text-on-accent)] border border-transparent transition-colors',
  primary:
    'font-medium rounded-[10px] bg-[var(--mb-accent-control)] hover:bg-[var(--mb-accent-control-hover)] text-[var(--mb-text-on-accent)] border border-transparent transition-colors',
  secondary:
    'font-medium rounded-[10px] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] border border-[var(--mb-border-default)] transition-colors',
  ghost:
    'font-medium rounded-[10px] hover:bg-[var(--mb-bg-elevated)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] transition-colors',
  danger: 'font-medium rounded-[10px] transition-colors',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[34px] px-3 py-1.5 text-xs',
  md: 'min-h-[40px] px-4 py-2 text-sm',
  lg: 'min-h-[44px] px-5 py-2.5 text-sm',
};

function extractTextContent(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextContent).join(' ').replace(/\s+/g, ' ').trim();
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node) && node.props.children) {
    return extractTextContent(node.props.children);
  }
  return '';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled = false,
  label,
  icon,
  endContent,
  tooltip,
  title,
  autoFocus,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (autoFocus && buttonRef.current) {
      buttonRef.current.focus();
    }
  }, [autoFocus]);

  const resolvedLabel =
    label || rest['aria-label'] || extractTextContent(children) || title || 'Action';

  const renderedContent =
    children == null ? undefined : (
      <span className="inline-flex items-center justify-center gap-2 min-w-0 max-w-full [&>svg]:inline-block [&>svg]:shrink-0">
        {children}
      </span>
    );

  return (
    <AstryxButton
      ref={buttonRef}
      type={type}
      variant={VARIANT_MAP[variant]}
      size={size}
      isDisabled={disabled}
      isLoading={loading}
      width={fullWidth ? '100%' : undefined}
      label={resolvedLabel}
      icon={icon}
      endContent={endContent}
      tooltip={tooltip ?? title}
      className={`gap-2 ${VARIANT_UTILITIES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {renderedContent}
    </AstryxButton>
  );
};
