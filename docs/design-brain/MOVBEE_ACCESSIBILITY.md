# Movbee Accessibility Guidelines (WCAG 2.1 AA Floor)

Grounded in UI/UX Pro Max Priority #1 Accessibility rules and React 19 best practices.

## 1. Landmarks & Document Structure
- Every page contains **one** `<h1 />` with hierarchical headings (`h1 -> h2 -> h3`, never skipping levels for visual size).
- Public pages wrap content in semantic landmarks (`<header>`, `<nav aria-label="...">`, `<main id="main-content">`, `<footer>`) with a keyboard-reachable **Skip to main content** link.
- Interactive elements use native `<button type="button">` or `<a href>`; avoid clickable `<div onClick>` without `role`, `tabIndex`, and keyboard `Enter`/`Space` support.

## 2. Color Contrast & Non-Color Cues
- **Text Contrast:** `>= 4.5:1` for normal text (`< 18px` / `< 14px bold`) and `>= 3:1` for large headings, icons, and active focus rings.
- **Never color alone:** Status indicators (`Protected Room`, `Live`, `Host`, `Offline`, `Verification Required`) must always include explicit text and/or a distinct icon (`Lock`, `CheckCircle2`, `AlertCircle`).

## 3. Keyboard Navigation & Focus Management
- **Visible Focus Rings:** Never apply `outline: none` without a high-contrast `:focus-visible` ring (`2px solid #60A5FA` with `2px` offset).
- **Modals / Dialogs:**
  - Set `role="dialog"` and `aria-modal="true"` with `aria-labelledby`.
  - Move initial keyboard focus into the dialog (`autoFocus` on primary input or close control), trap `Tab` inside the modal while open, close on `Escape`, and restore focus to the opener button on close.
- **Icon-Only Buttons:** Must carry a descriptive `aria-label` (e.g., `aria-label="Share room link"`, `aria-label="Log out"`), with inner Lucide SVG marked `aria-hidden="true"`.

## 4. Forms, Validation & Live Regions
- Every form control must pair `<label htmlFor="field-id">` with `<input id="field-id" ...>`. Placeholders never replace visible labels.
- Bind inline validation errors with `aria-invalid="true"` and `aria-describedby="field-id-error"`.
- Announce dynamic async status (`"Verification PIN sent"`, `"Room link copied"`, `"Host paused playback"`) via `role="status" aria-live="polite"` and blocking errors via `role="alert"`.
- Ensure IME composition safety (`!e.nativeEvent.isComposing`) on `Enter`-to-submit chat composers and forms.

## 5. Media, Motion & Browser Accessibility
- Wrap Framer Motion trees cleanly respecting `prefers-reduced-motion`.
- Maintain full keyboard access over `<VideoPlayer>` controls (Play/Pause, Seek, Volume/Mute, Fullscreen) and `<SharedBrowser>` control lock indicators.
- Ensure `<img />` assets provide meaningful `alt` text (empty `alt=""` for purely decorative visuals).
