import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

/**
 * Movbee custom Astryx theme extending Meta's official Neutral theme.
 * Supports full light and dark modes via CSS light-dark() tokens while
 * preserving Movbee's crimson brand accent (#E11D48) and slate surfaces.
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
    medium: 220,
    ratio: 0.75,
  },
  tokens: {
    /* Core Brand & Interactive Accents (WCAG AA >= 4.5:1 on both modes) */
    '--color-accent': ['#be123c', '#e11d48'],
    '--color-on-accent': ['#ffffff', '#ffffff'],
    '--color-accent-muted': ['rgba(225, 29, 72, 0.14)', 'rgba(225, 29, 72, 0.22)'],
    '--color-text-accent': ['#be123c', '#fda4af'],
    '--color-icon-accent': ['#be123c', '#fb7185'],

    /* Light Studio & Dark OLED Cinema Surfaces */
    '--color-background-body': ['#f4f6fa', '#090b10'],
    '--color-background-surface': ['#ffffff', '#181b24'],
    '--color-background-card': ['#ffffff', '#181b24'],
    '--color-background-popover': ['#ffffff', '#20232d'],
    '--color-background-muted': ['#eef2f7', '#11141b'],
    '--color-neutral': ['rgba(15, 23, 42, 0.06)', 'rgba(255, 255, 255, 0.08)'],
    '--color-overlay': ['rgba(15, 23, 42, 0.45)', 'rgba(5, 7, 11, 0.78)'],
    '--color-overlay-hover': ['rgba(15, 23, 42, 0.05)', 'rgba(255, 255, 255, 0.07)'],
    '--color-overlay-pressed': ['rgba(15, 23, 42, 0.10)', 'rgba(255, 255, 255, 0.14)'],

    /* Text & Icons */
    '--color-text-primary': ['#0f172a', '#ffffff'],
    '--color-text-secondary': ['#475569', '#a1a1aa'],
    '--color-text-disabled': ['#94a3b8', '#71717a'],
    '--color-icon-primary': ['#0f172a', '#ffffff'],
    '--color-icon-secondary': ['#475569', '#a1a1aa'],
    '--color-icon-disabled': ['#94a3b8', '#71717a'],

    /* Borders & Skeleton */
    '--color-border': ['rgba(15, 23, 42, 0.10)', 'rgba(255, 255, 255, 0.08)'],
    '--color-border-emphasized': ['#cbd5e1', 'rgba(255, 255, 255, 0.18)'],
    '--color-border-control': ['#94a3b8', '#3b4963'],
    '--color-skeleton': ['#e2e8f0', '#20232d'],
    '--color-track': ['#cbd5e1', '#263044'],

    /* Semantic Status Colors */
    '--color-info': ['#1d4ed8', '#3b82f6'],
    '--color-on-info': ['#ffffff', '#ffffff'],
    '--color-info-muted': ['rgba(37, 99, 235, 0.14)', 'rgba(59, 130, 246, 0.22)'],
    '--color-on-info-muted': ['#1e40af', '#93c5fd'],
    '--color-success': ['#047857', '#10b981'],
    '--color-on-success': ['#ffffff', '#052e16'],
    '--color-success-muted': ['rgba(16, 185, 129, 0.14)', 'rgba(16, 185, 129, 0.22)'],
    '--color-on-success-muted': ['#065f46', '#6ee7b7'],
    '--color-warning': ['#d97706', '#f59e0b'],
    '--color-on-warning': ['#ffffff', '#111827'],
    '--color-warning-muted': ['rgba(245, 158, 11, 0.15)', 'rgba(245, 158, 11, 0.22)'],
    '--color-on-warning-muted': ['#92400e', '#fcd34d'],
    '--color-error': ['#dc2626', '#ef4444'],
    '--color-on-error': ['#ffffff', '#ffffff'],
    '--color-error-muted': ['rgba(239, 68, 68, 0.14)', 'rgba(239, 68, 68, 0.22)'],
    '--color-on-error-muted': ['#991b1b', '#fca5a5'],

    /* Shape & Interactive Focus */
    '--radius-inner': '0.375rem',
    '--radius-element': '0.625rem',
    '--radius-container': '0.875rem',
    '--radius-page': '1.5rem',
    '--focus-outline-color': ['#2563eb', '#60a5fa'],
    '--focus-outline-width': '2px',
    '--focus-outline-offset': '2px',
  },
});
