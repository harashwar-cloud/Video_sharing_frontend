import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { useMovbeeTheme, type MovbeeColorMode } from '../../context/ThemeContext';

/**
 * Compact header button toggling Light and Dark appearance cleanly.
 */
export const ThemeToggleButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { resolvedMode, toggleMode } = useMovbeeTheme();
  const isDark = resolvedMode === 'dark';

  return (
    <IconButton
      icon={
        isDark ? (
          <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        )
      }
      label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      tooltip={isDark ? 'Light theme' : 'Dark theme'}
      variant="secondary"
      size="sm"
      onClick={toggleMode}
      className={`rounded-lg border border-[var(--mb-border-subtle)] ${className}`}
    />
  );
};

/**
 * Full 3-state theme selector (Light, Dark, System) for Settings and Sidebar Popovers.
 */
export const ThemeModeSelector: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { mode, resolvedMode, setMode } = useMovbeeTheme();

  const options: Array<{ id: MovbeeColorMode; label: string; icon: React.ReactNode }> = [
    { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" /> },
    { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" /> },
    {
      id: 'system',
      label: compact ? 'Auto' : `System (${resolvedMode})`,
      icon: <Monitor className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      className="inline-grid grid-cols-3 p-1 rounded-lg bg-[var(--mb-bg-muted)] border border-[var(--mb-border-subtle)] gap-1 w-full"
    >
      {options.map((opt) => {
        const selected = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setMode(opt.id)}
            className={`min-h-[34px] px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              selected
                ? 'bg-[var(--mb-bg-surface)] text-[var(--mb-text-primary)] border border-[var(--mb-border-default)] shadow-xs'
                : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] border border-transparent'
            }`}
          >
            {opt.icon}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
