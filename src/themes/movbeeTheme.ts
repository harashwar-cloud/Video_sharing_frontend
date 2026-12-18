import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

/**
 * Movbee 2.0 Astryx theme aligned with studio-grade Light & Dark surfaces,
 * hairline borders, crimson brand CTA (#E11D48/#BE123C), and high-contrast ink.
 */
export const movbeeTheme = defineTheme({
  name: 'movbee',
  extends: neutralTheme,
  typography: {
    scale: { base: 14, ratio: 1.2 },
    body: {
      family: 'Inter',
      fallbacks: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    },
    heading: {
      family: 'Inter',
      fallbacks: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    },
  },
  radius: {
    base: 4,
    multiplier: 1.25,
  },
  motion: {
    fast: 120,
    medium: 200,
    ratio: 0.75,
  },
  tokens: {
    /* Core Brand & Interactive Accents (WCAG AA >= 4.5:1 on both modes) */
    '--color-accent': ['#be123c', '#e11d48'],
    '--color-on-accent': ['#ffffff', '#ffffff'],
    '--color-accent-muted': ['rgba(190, 18, 60, 0.10)', 'rgba(225, 29, 72, 0.18)'],
    '--color-text-accent': ['#9f1239', '#fda4af'],
    '--color-icon-accent': ['#be123c', '#fb7185'],

    /* Neutral Studio Canvas & Surface Ramp */
    '--color-background-body': ['#f7f8fa', '#0a0b0e'],
    '--color-background-surface': ['#ffffff', '#14171e'],
    '--color-background-card': ['#ffffff', '#14171e'],
    '--color-background-popover': ['#ffffff', '#1c2029'],
    '--color-background-muted': ['#f0f2f6', '#101217'],
    '--color-neutral': ['rgba(15, 20, 30, 0.05)', 'rgba(255, 255, 255, 0.07)'],
    '--color-overlay': ['rgba(15, 20, 30, 0.42)', 'rgba(4, 5, 8, 0.76)'],
    '--color-overlay-hover': ['rgba(15, 20, 30, 0.04)', 'rgba(255, 255, 255, 0.06)'],
    '--color-overlay-pressed': ['rgba(15, 20, 30, 0.08)', 'rgba(255, 255, 255, 0.11)'],

    /* Text & Icons */
    '--color-text-primary': ['#0f141e', '#f4f5f7'],
    '--color-text-secondary': ['#475569', '#9ca3b4'],
    '--color-text-disabled': ['#94a3b8', '#687082'],
    '--color-icon-primary': ['#0f141e', '#f4f5f7'],
    '--color-icon-secondary': ['#475569', '#9ca3b4'],
    '--color-icon-disabled': ['#94a3b8', '#687082'],

    /* Hairline Borders & Skeleton */
    '--color-border': ['rgba(15, 20, 30, 0.09)', 'rgba(255, 255, 255, 0.09)'],
    '--color-border-emphasized': ['rgba(15, 20, 30, 0.18)', 'rgba(255, 255, 255, 0.18)'],
    '--color-border-control': ['#cbd5e1', '#2f3646'],
    '--color-skeleton': ['#e9edf3', '#1c2029'],
    '--color-track': ['#dbe2ec', '#282f3f'],

    /* Semantic Status Colors */
    '--color-info': ['#1d4ed8', '#3b82f6'],
    '--color-on-info': ['#ffffff', '#ffffff'],
    '--color-info-muted': ['rgba(29, 78, 216, 0.10)', 'rgba(59, 130, 246, 0.18)'],
    '--color-on-info-muted': ['#1e40af', '#93c5fd'],
    '--color-success': ['#047857', '#10b981'],
    '--color-on-success': ['#ffffff', '#052e16'],
    '--color-success-muted': ['rgba(4, 120, 87, 0.10)', 'rgba(16, 185, 129, 0.18)'],
    '--color-on-success-muted': ['#065f46', '#6ee7b7'],
    '--color-warning': ['#b45309', '#f59e0b'],
    '--color-on-warning': ['#ffffff', '#111827'],
    '--color-warning-muted': ['rgba(180, 83, 9, 0.10)', 'rgba(245, 158, 11, 0.18)'],
    '--color-on-warning-muted': ['#92400e', '#fcd34d'],
    '--color-error': ['#b91c1c', '#ef4444'],
    '--color-on-error': ['#ffffff', '#ffffff'],
    '--color-error-muted': ['rgba(185, 28, 28, 0.10)', 'rgba(239, 68, 68, 0.18)'],
    '--color-on-error-muted': ['#991b1b', '#fca5a5'],

    /* Refined Shape & Interactive Focus */
    '--radius-inner': '0.375rem',
    '--radius-element': '0.5rem',
    '--radius-container': '0.75rem',
    '--radius-page': '1rem',
    '--focus-outline-color': ['#2563eb', '#60a5fa'],
    '--focus-outline-width': '2px',
    '--focus-outline-offset': '2px',
  },
});
