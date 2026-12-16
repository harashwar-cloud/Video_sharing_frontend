# Movbee Typography Guidelines

## 1. Typeface Families
| Role | Stack | Usage |
| :--- | :--- | :--- |
| **Display & Body Sans** | `'Inter', system-ui, -apple-system, sans-serif` | All UI copy, headings, buttons, chat messages, and navigation |
| **Technical Monospace** | `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` | Strictly reserved for 6-char room codes (`AB3D8E`), video timestamps (`01:24:10`), latency telemetry (`42ms`), and SHA-256 checksums |

## 2. Type Scale & Hierarchy
| Token | Size (`rem` / `px`) | Line Height | Weight | Letter Spacing | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--mb-text-hero` | `clamp(2.25rem, 5vw, 4rem)` | `1.1` | `800` | `-0.03em` | Landing page main headline (`h1`) |
| `--mb-text-h1` | `1.875rem` (`30px`) | `1.2` | `700` | `-0.02em` | Page view titles (`About`, `Dashboard`, `Auth`) |
| `--mb-text-h2` | `1.5rem` (`24px`) | `1.25` | `700` | `-0.015em` | Major section headings |
| `--mb-text-h3` | `1.125rem` (`18px`) | `1.35` | `600` | `-0.01em` | Card titles, dialog headers |
| `--mb-text-body` | `1rem` (`16px`) | `1.55` | `400` | `0` | Primary prose & readable paragraphs |
| `--mb-text-sm` | `0.875rem` (`14px`) | `1.45` | `400–500` | `0` | Form labels, chat messages, compact cards |
| `--mb-text-xs` | `0.75rem` (`12px`) | `1.4` | `500–600` | `0.01em` | Badges, timestamps, helper captions |

> **Floor:** Avoid body/readable UI text smaller than `12px` (`0.75rem`). Replace tiny `8px`–`10px` labels with `12px` minimum so content stays legible on mobile and high-DPI monitors.

## 3. Measure, Wrapping & Numbers
- **Line Length:** Cap prose blocks (`Landing`, `About`, `Privacy`, `Terms`, modal instructions) at `65ch–75ch` (`max-w-prose` / `< 80ch`).
- **Tabular Numerals:** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on video seek timers, PIN countdowns (`Resend PIN (59s)`), participant counters, and network latency badges so digits never jitter while updating.
- **Natural Wrapping:** Never rely on manual `<br />` inside responsive headings; use `text-wrap: balance` on multi-line headings and `break-words` for shared URLs or long usernames.

## 4. Typographic Anti-Patterns to Avoid
- Adding an `ALL-CAPS` tracked eyebrow label (`font-mono uppercase tracking-widest`) above every card or section heading.
- Accenting single random words inside a headline with italics or gradient text fills as a default habit.
- Using placeholder text inside inputs instead of visible `<label htmlFor="...">` elements.
- Relying on monospace styling for non-technical prose or marketing subheads.
