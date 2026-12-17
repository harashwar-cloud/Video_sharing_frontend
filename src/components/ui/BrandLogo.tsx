import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  showText?: boolean;
}

export const BrandMark: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const boxClass =
    size === 'lg' ? 'w-12 h-12 rounded-2xl' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl';
  const iconClass = size === 'lg' ? 'w-6 h-6' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';

  return (
    <span
      className={`${boxClass} bg-[#e11d48] text-white inline-flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(225,29,72,0.3)]`}
      aria-hidden="true"
    >
      <svg className={iconClass} viewBox="0 0 24 24" fill="none">
        <path
          d="M6.5 4.8c0-.95 1.04-1.53 1.85-1.03l11.2 6.85a1.2 1.2 0 0 1 0 2.06l-11.2 6.85A1.2 1.2 0 0 1 6.5 18.5V4.8Z"
          fill="currentColor"
        />
        <circle cx="5" cy="19" r="1.75" fill="currentColor" opacity="0.85" />
      </svg>
    </span>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTagline = false,
  showText = true,
}) => {
  const textSize = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-xl';

  return (
    <span className="inline-flex items-center gap-3 shrink-0">
      <BrandMark size={size} />
      {showText && (
        <span className="flex flex-col text-left leading-none">
          <span className={`${textSize} font-bold tracking-tight text-[var(--mb-text-primary)]`}>Movbee</span>
          {showTagline && (
            <span className="text-xs text-[var(--mb-text-muted)] font-medium mt-1">Watch. Share. Connect.</span>
          )}
        </span>
      )}
    </span>
  );
};
