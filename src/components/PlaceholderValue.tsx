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
        className={`inline-block rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-xs text-amber-300 ${className}`}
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
        className={`text-blue-400 underline decoration-blue-400/40 underline-offset-4 hover:text-blue-300 transition-colors ${className}`}
      >
        {value}
      </a>
    );
  }

  return <span className={className}>{value}</span>;
};
