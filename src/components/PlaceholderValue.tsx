import React from 'react';
import { isPlaceholderValue } from '../config/siteInfo';

interface PlaceholderValueProps {
  value: string;
  asEmail?: boolean;
  className?: string;
}

/**
 * Renders configured business info, highlighting unfilled `[...]` placeholders
 * so the site owner can spot and replace them before AdSense review.
 */
export const PlaceholderValue: React.FC<PlaceholderValueProps> = ({
  value,
  asEmail = false,
  className = '',
}) => {
  if (isPlaceholderValue(value)) {
    return (
      <span
        className={`inline-block rounded-md border border-[var(--mb-status-warning-border)] bg-[var(--mb-status-warning-bg)] px-2 py-0.5 font-mono text-xs text-[var(--mb-status-warning)] ${className}`}
        title="Placeholder — update in src/config/siteInfo.ts before deployment"
      >
        {value}
      </span>
    );
  }

  if (asEmail) {
    return (
      <a
        href={`mailto:${value}`}
        className={`text-[var(--mb-accent-control)] underline decoration-current/40 underline-offset-4 hover:opacity-80 transition-opacity ${className}`}
      >
        {value}
      </a>
    );
  }

  return <span className={className}>{value}</span>;
};
