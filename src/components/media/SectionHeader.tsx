import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
  rightSlot?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  actionLabel,
  actionTo,
  onAction,
  rightSlot,
}) => {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--mb-text-primary)] truncate">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-xs sm:text-sm text-[var(--mb-text-muted)] truncate">
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {rightSlot}
        {actionLabel && actionTo && (
          <Link
            to={actionTo}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:border-[var(--mb-border-strong)] hover:bg-[var(--mb-bg-elevated)] transition-colors"
          >
            {actionLabel}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
        {actionLabel && onAction && !actionTo && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:border-[var(--mb-border-strong)] hover:bg-[var(--mb-bg-elevated)] transition-colors"
          >
            {actionLabel}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
