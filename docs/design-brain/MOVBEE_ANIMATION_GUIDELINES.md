# Movbee Animation & Motion Guidelines

Grounded in `.agents/skills/frontend-design/SKILL.md` and UI/UX Pro Max animation rules.

## 1. Core Motion Philosophy
- **Motion Explains State Changes, Never Decorates:** Animate only in response to direct user actions (opening a dialog, switching room workspace tabs, revealing inline alerts, copying a share link) or a single restrained initial hero entrance.
- **No Generic Scattered Card Animations:** Do **not** apply staggered `whileInView` fade-and-slide-up entrances to every card grid or permanent hover scale bounce (`hover:-translate-y-1`) on static containers.
- **Keep Media Controls Responsive:** Video playback, chat scrolling, and SharedBrowser interaction (`mousemove`, `wheel`, `keydown`) must feel instantaneous (`0ms` artificial lag on canvas/cursor synchronization).

## 2. Duration & Easing Tokens
| Token | Duration | Easing | Usage |
| :--- | :--- | :--- | :--- |
| `--mb-motion-instant` | `120ms` | `ease-out` | Button press, color/border hover, focus transitions |
| `--mb-motion-ui` | `180ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | Dropdowns, tooltips, tab indicator switches |
| `--mb-motion-panel` | `240ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | Modals, mobile navigation drawer, inline link prompt |
| `--mb-motion-exit` | `150ms` | `ease-in` | Closing dialogs, dismissing toasts |

## 3. Performance & Compositor Safety
- Animate **only GPU-composited properties**: `transform` and `opacity`.
- **Never** animate `width`, `height`, `top`, `left`, `margin`, or `padding` on layout containers (causes layout thrashing and frame drops during live video playback).
- Use `overflow-hidden` or conditional rendering paired with clean opacity/transform transitions (`scale(0.98)` -> `scale(1)`).
- Transitions must be **cancellable**: rapid repeated clicks on modals, tabs, or drawers must cleanly interrupt prior animation state without leaving stale aria attributes or focus traps.

## 4. Mandatory `prefers-reduced-motion` Support
When `@media (prefers-reduced-motion: reduce)` is active (or via Framer Motion `<MotionConfig reducedMotion="user">`):
- Disable looping pulse dots (`animate-ping`, `.map-marker-pulse::after`), decorative background motion, and vertical slide transforms.
- Fall back to crisp instant/short opacity dissolves (`<= 120ms`) or `0ms` state updates while preserving semantic state indicators.
