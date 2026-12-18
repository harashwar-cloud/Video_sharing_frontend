import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  showText?: boolean;
}

export const BrandMark: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const boxClass =
    size === 'lg' ? 'w-10 h-10 rounded-xl' : size === 'sm' ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-[9px]';
  const iconClass = size === 'lg' ? 'w-5 h-5' : size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span
      className={`${boxClass} bg-[var(--mb-accent-primary)] text-white inline-flex items-center justify-center shrink-0 border border-black/10`}
      aria-hidden="true"
    >
      <svg className={iconClass} viewBox="0 0 24 24" fill="none">
        <path
          d="M7 5.4c0-.88.96-1.42 1.72-.96l9.95 6.08a1.12 1.12 0 0 1 0 1.92L8.72 18.52A1.12 1.12 0 0 1 7 17.56V5.4Z"
          fill="currentColor"
        />
        <rect x="4" y="5.5" width="1.75" height="13" rx="0.875" fill="currentColor" opacity="0.8" />
      </svg>
    </span>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTagline = false,
  showText = true,
}) => {
  const textSize = size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-sm' : 'text-base';

  return (
    <span className="inline-flex items-center gap-2.5 shrink-0">
      <BrandMark size={size} />
      {showText && (
        <span className="flex flex-col text-left leading-none">
          <span className={`${textSize} font-semibold tracking-tight text-[var(--mb-text-primary)]`}>
            Movbee
          </span>
          {showTagline && (
            <span className="text-[11px] text-[var(--mb-text-muted)] font-normal mt-1">
              Watch. Share. Connect.
            </span>
          )}
        </span>
      )}
    </span>
  );
};
