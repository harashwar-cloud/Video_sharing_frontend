import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface CategoryCardProps {
  title: string;
  description: string;
  countLabel?: string;
  icon: LucideIcon;
  accent?: 'crimson' | 'purple' | 'blue' | 'emerald';
  selected?: boolean;
  onClick: () => void;
}

export const CategoryCard: React.FC<CategoryCardProps> = ({
  title,
  description,
  countLabel,
  icon: Icon,
  selected = false,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-xl border p-4 transition-colors ${
        selected
          ? 'border-[var(--mb-accent-primary)] bg-[var(--mb-brand-soft)]'
          : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-default)] hover:bg-[var(--mb-bg-elevated)]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 ${
            selected
              ? 'border-[var(--mb-accent-primary)]/30 bg-[var(--mb-accent-primary)] text-white'
              : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] text-[var(--mb-text-secondary)]'
          }`}
        >
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </div>
        {countLabel && (
          <span className="text-xs font-mono text-[var(--mb-text-muted)] tabular-nums">
            {countLabel}
          </span>
        )}
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[var(--mb-text-primary)]">{title}</h3>
      <p className="mt-1 text-xs text-[var(--mb-text-muted)] line-clamp-2">{description}</p>
    </button>
  );
};
