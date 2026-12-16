# Movbee Color System

Grounded in the UI/UX Pro Max **OLED Dark Cinema** specification paired with Movbee's watch-room ergonomics.

## 1. Background & Surface Ramp (OLED Dark Hierarchy)
| Role | Token | Hex / Value | Usage |
| :--- | :--- | :--- | :--- |
| App Canvas | `--mb-bg-canvas` | `#090B10` | Root document background; low-glare cinema frame |
| Surface Default | `--mb-bg-surface` | `#111520` | Cards, form panels, sidebar drawers |
| Surface Elevated | `--mb-bg-elevated` | `#161B29` | Sticky header, hover surfaces, dropdown menus |
| Surface Subtle | `--mb-bg-muted` | `#1C2233` | Secondary badges, inactive pill tabs, input fills |
| Media Stage | `--mb-bg-stage` | `#000000` | VideoPlayer & SharedBrowser viewport letterbox background |
| Scrim Overlay | `--mb-bg-scrim` | `rgba(5, 7, 11, 0.78)` | Modal backdrop behind dialogs |

## 2. Brand & Action Colors
| Role | Token | Hex | Hover | Usage |
| :--- | :--- | :--- | :--- | :--- |
| Primary Brand / Action | `--mb-accent-primary` | `#E11D48` | `#BE123C` | Hero Watch CTA, Live indicator, active Cinema highlight |
| Interactive Control | `--mb-accent-control` | `#2563EB` | `#1D4ED8` | Form submit, Join Room, primary workspace actions |
| Interactive Tint | `--mb-accent-soft` | `rgba(37, 99, 235, 0.14)` | `rgba(37, 99, 235, 0.22)` | Active tab pill, selected role/option fill |
| Cinema Coral Tint | `--mb-brand-soft` | `rgba(225, 29, 72, 0.14)` | `rgba(225, 29, 72, 0.22)` | Live room status badge, host broadcast indicator |

> **Rule:** Use `#E11D48` sparingly for signature cinema/brand moments (`Watch Now`, `Live`, playhead active dot) and `#2563EB` cleanly for utility controls (`Log In`, `Join Room`, `Save`). Never mix three competing neon accents on one screen.

## 3. Text & Foreground Hierarchy
All foreground combinations over `#090B10` and `#111520` must pass **WCAG AA (`>= 4.5:1` for body text, `>= 3:1` for large text & icons)**.
| Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Text Primary | `--mb-text-primary` | `#F8FAFC` | Headings, active labels, message bodies |
| Text Secondary | `--mb-text-secondary` | `#CBD5E1` | Paragraphs, form labels, secondary button copy |
| Text Muted | `--mb-text-muted` | `#94A3B8` | Timestamps, helper hints, metadata |
| Text Placeholder | `--mb-text-placeholder` | `#64748B` | Input placeholders ONLY (never use for essential labels) |
| Text On Accent | `--mb-text-on-accent` | `#FFFFFF` | Labels on `#E11D48` and `#2563EB` fills |

## 4. Border & Focus Tokens
| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Border Subtle | `--mb-border-subtle` | `rgba(255, 255, 255, 0.08)` | Panel dividers, card frames |
| Border Default | `--mb-border-default` | `#263044` | Form input outlines, secondary buttons |
| Border Strong | `--mb-border-strong` | `#3B4963` | Hover border emphasis |
| Focus Ring | `--mb-focus-ring` | `#60A5FA` (outer `2px`, offset `2px`) | High-visibility keyboard `:focus-visible` ring |

## 5. Semantic Status Colors
Never rely on color alone — always pair status colors with an icon and clear text label.
| State | Token | Foreground | Fill Tint | Border |
| :--- | :--- | :--- | :--- | :--- |
| Success | `--mb-status-success` | `#34D399` | `rgba(16, 185, 129, 0.14)` | `rgba(16, 185, 129, 0.32)` |
| Warning | `--mb-status-warning` | `#FBBF24` | `rgba(245, 158, 11, 0.14)` | `rgba(245, 158, 11, 0.32)` |
| Error / Destructive | `--mb-status-error` | `#FCA5A5` (`#EF4444` fill CTA) | `rgba(239, 68, 68, 0.14)` | `rgba(239, 68, 68, 0.32)` |
| Info | `--mb-status-info` | `#93C5FD` | `rgba(59, 130, 246, 0.14)` | `rgba(59, 130, 246, 0.32)` |

## 6. Color Usage Rules
- **Do** keep dark watch rooms free of bright white cards or harsh blur glare.
- **Do not** wrap arbitrary body words or full headings in rainbow/purple-blue gradients.
- **Do not** place low-contrast gray text (`#475569` / `text-slate-600`) on `#090B10` backgrounds for readable content.
