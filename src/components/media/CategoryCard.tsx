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

const ACCENT_CLASSES: Record<NonNullable<CategoryCardProps['accent']>, string> = {
  crimson: 'from-[#E11D48]/25 to-[#E11D48]/5 border-[#E11D48]/30 text-[#E11D48]',
  purple: 'from-[#8B5CF6]/25 to-[#8B5CF6]/5 border-[#8B5CF6]/30 text-[#8B5CF6]',
  blue: 'from-[#2563EB]/25 to-[#2563EB]/5 border-[#2563EB]/30 text-[#2563EB]',
  emerald: 'from-emerald-500/20 to-emerald-500/5 border-emerald-500/30 text-emerald-500',
};

export const CategoryCard: React.FC<CategoryCardProps> = ({
  title,
  description,
  countLabel,
  icon: Icon,
  accent = 'crimson',
  selected = false,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-2xl border p-4 transition-all duration-200 ${
        selected
          ? 'border-[var(--mb-accent-primary)] bg-[var(--mb-bg-elevated)] shadow-lg shadow-[#E11D48]/10'
          : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={`h-10 w-10 rounded-xl border bg-gradient-to-br flex items-center justify-center shrink-0 ${ACCENT_CLASSES[accent]}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        {countLabel && (
          <span className="rounded-full border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--mb-text-muted)]">
            {countLabel}
          </span>
        )}
      </div>
      <h3 className="mt-3 text-sm font-bold text-[var(--mb-text-primary)]">{title}</h3>
      <p className="mt-1 text-xs text-[var(--mb-text-muted)] line-clamp-2">{description}</p>
    </button>
  );
};
