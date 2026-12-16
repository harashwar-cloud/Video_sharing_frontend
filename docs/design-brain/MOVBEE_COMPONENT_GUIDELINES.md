# Movbee Component Guidelines

All components build on Tailwind CSS v4 tokens and semantic HTML (`<button>`, `<a>`, `<dialog>`/`role="dialog"`, `<label>`). Every clickable surface must expose `cursor-pointer` (or `disabled:cursor-not-allowed`) and visible `:focus-visible` focus rings.

## 1. Buttons
- **Minimum Hit Target:** `min-h-[44px]` on touch/mobile actions (`px-4 py-2.5` standard; `min-w-[44px] min-h-[44px]` for icon-only controls with `aria-label`).
- **Variants:**
  - `Primary`: `--mb-accent-control` (`#2563EB`) / Cinema CTA (`#E11D48`), white text, `--mb-radius-md`, subtle hover darken + `150ms` transition.
  - `Secondary`: `#161B29` surface + `1px solid #263044`, `#F8FAFC` text.
  - `Ghost`: Transparent background, `#CBD5E1` text -> `#1C2233` hover surface.
  - `Destructive`: `#EF4444` solid only on confirmation action (`End Room`, `Delete Video`); soft tint `#111520` + `#FCA5A5` for cancel/kick options.
  - `Continue with Google`: Official Google Identity Services button (`text="continue_with"`) or matching disabled fallback when `VITE_GOOGLE_CLIENT_ID` is unset.
- **Loading Lock:** Disable button during async requests, keep label width stable, show spinning `Loader2` icon (`16px`) + active verb (`Signing in...`).

## 2. Inputs & Forms
- **Structure:** Visible `<label htmlFor="...">` above every field + associated helper/error `<p id="...">` linked via `aria-describedby` + `aria-invalid={Boolean(error)}`.
- **Styling:** `min-h-[44px]`, `#111520` / `rgba(15, 23, 42, 0.75)` background, `1px solid #263044`, `#F8FAFC` text, `#64748B` placeholder, focus ring `--mb-focus-ring`.
- **PIN Input:** Numeric `inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength={6}`, `tabular-nums`, centered monospace digits.

## 3. Navigation (Public Header, Dashboard Nav, Room Header)
- Single horizontal bar (`min-h-[64px]`, `--mb-z-sticky`), clear active route state (`aria-current="page"`), skip-to-content link at top.
- On mobile (`< 768px`), collapse multi-link menus into a dedicated `44x44px` Menu/Close toggle drawer (`aria-expanded`, `aria-controls`).

## 4. Dialogs / Modals
- Trap keyboard focus while open, close on `Escape` and backdrop click (unless mid-mutation), return focus to trigger element on close.
- Max width `max-w-lg` (`512px`) for prompts (Room Password, Link Google Account) and `max-w-2xl` for Media Picker. Constrain height (`max-h-[85dvh] overflow-y-auto`) with sticky header/footer.

## 5. Dropdowns
- Trigger exposes `aria-haspopup="menu"`, `aria-expanded`.
- Options support `ArrowUp` / `ArrowDown` / `Escape` and minimum `40px` vertical row height. Prevent clipping near viewport edges.

## 6. Tooltips
- Use sparingly only for terse icon-button labels (`Mute audio`, `Fullscreen`, `Copy room code`).
- Must appear on **both** hover and keyboard focus, never obscure adjacent controls, and never contain critical instructions (mobile touch users do not hover).

## 7. Notifications & Toasts
- Announce via `role="status"` (`aria-live="polite"`) or `role="alert"` for failures.
- Position clear of video controls (`top-4 right-4` desktop, `top-4 inset-x-4` mobile). Auto-dismiss informational feedback (`3s–4s`), require explicit close on persistent errors.

## 8. Loading States
- Reserve layout height cleanly (`aspect-video` for media stage, fixed-height card skeletons) to prevent Cumulative Layout Shift (`CLS < 0.1`).
- Prefer subtle pulse skeleton blocks (`bg-slate-800/70`) for list/room fetches and inline spinners inside triggered buttons.

## 9. Empty States
- Center concisely inside container with a single `Lucide` icon (`w-10 h-10 text-slate-400`), plain explanation, and 1 primary recovery CTA (`Upload a video`, `Create a room`).

## 10. Media Players (`VideoPlayer` & `SharedBrowser`)
- Strict `16:9` aspect frame (`aspect-video`) or responsive full-height workspace stage over `#000000` background.
- Clear visual separation between **Host active controls** and **Viewer synced state** (`Synced with Host` pill, non-interactive timeline disabled cleanly with `aria-disabled`).
- Viewer authentication / private tab banners never leak credentials or overlay player controls permanently.

## 11. Room Cards
- Maximum 4 data points per card: Room Name, Status + Lock badge (`Protected` lock icon if `isPasswordProtected`), Code + Host name, Primary `Join Room` action button.
- Do **not** wrap the entire card in `<button>` if inner action buttons exist (avoid nested interactive elements).

## 12. User Avatars
- Circular `--mb-radius-full` container (`32px` compact roster, `40px` header) with deterministic subtle tint + crisp initials (`text-xs font-semibold`).
- Host badge uses `Crown` or `Shield` `Lucide` icon + `Host` text tooltip/label; online status dot anchored cleanly without clipping.

## 13. Chat Components
- Chronological message stream (`overflow-y-auto overscroll-contain`), group consecutive messages from the same sender within 2 minutes, display `HH:MM` tabular timestamp.
- Clear sender distinction, non-intrusive typing indicator above composer, safe image preview lightbox, `Enter` to send with IME composition safety (`!e.nativeEvent.isComposing`).

## 14. Video Controls
- Anchored bottom overlay scrim (`linear-gradient(to top, rgba(0,0,0,0.85), transparent)`), auto-hides gently during inactivity while keeping keyboard focus visible when tabbed into.
- Minimum `44x44px` hit areas on Play/Pause, Mute/Volume, Seek scrub, Viewer Readiness, and Fullscreen buttons, spaced at least `8px` apart.
