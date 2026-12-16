# Movbee Design System Architecture

## 1. Technical Foundation
Movbee's frontend runs on **React 19 + TypeScript + Vite + Tailwind CSS v4** (`@import "tailwindcss";` in [src/index.css](file:///c:/Users/haras/Downloads/Video_sharing/Video_sharing_frontend_git/src/index.css)), with **Lucide React** icons, **Framer Motion** micro-interactions, and **Leaflet** viewer maps. Do **not** introduce heavyweight third-party UI component frameworks; implement tokens natively via CSS custom properties and Tailwind v4 utilities.

## 2. Three-Layer Token Architecture
Following `.agents/skills/design-system/references/token-architecture.md`:
```text
Layer 1: Primitive Tokens   (--mb-raw-*)     Raw color, spacing, radius, timing values
          ↓
Layer 2: Semantic Tokens    (--mb-bg-*, --mb-text-*, --mb-accent-*)  Purpose & contrast-verified aliases
          ↓
Layer 3: Component Tokens   (--mb-btn-*, --mb-input-*, --mb-room-*) Component-scoped bindings
```

### Core Layout & Spacing Tokens (4px Base Grid)
| Token | Value | Rem | Primary Usage |
| :--- | :--- | :--- | :--- |
| `--mb-space-1` | `4px` | `0.25rem` | Icon-to-badge gaps, compact pill padding |
| `--mb-space-2` | `8px` | `0.5rem` | Button icon gaps, minimum touch target separation |
| `--mb-space-3` | `12px` | `0.75rem` | Input internal padding, compact list gaps |
| `--mb-space-4` | `16px` | `1rem` | Standard card/panel internal padding, form field stack |
| `--mb-space-6` | `24px` | `1.5rem` | Section gutters, modal padding, card grids |
| `--mb-space-8` | `32px` | `2rem` | Auth container padding, major dashboard column separation |
| `--mb-space-12` | `48px` | `3rem` | Public page section spacing |
| `--mb-space-16` | `64px` | `4rem` | Hero vertical rhythm |

### Border Radius Hierarchy
Keep radii proportional to container scale rather than using one uniform radius everywhere:
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--mb-radius-xs` | `4px` | Room code chips, inline code tags, scrollbars |
| `--mb-radius-sm` | `8px` | Small icon buttons, dropdown menu items, badges |
| `--mb-radius-md` | `12px` | Buttons, inputs, chat bubbles, toasts |
| `--mb-radius-lg` | `16px` | Room cards, sidebar panels, media player containers |
| `--mb-radius-xl` | `24px` | Primary auth forms & hero feature surfaces |
| `--mb-radius-full` | `9999px` | Avatars, status dots, pill toggles |

### Elevation, Surfaces & Shadows
Dark interfaces express depth primarily via **surface luminance steps and subtle 1px hairline borders**, rather than heavy drop shadows:
| Level | Token | Treatment | Usage |
| :--- | :--- | :--- | :--- |
| `0` Canvas | `--mb-elevation-0` | Solid `#090B10`, no shadow | Root page background |
| `1` Card / Panel | `--mb-elevation-1` | `#111520` + `1px solid rgba(255,255,255,0.08)` | Dashboard cards, chat sidebar, auth panels |
| `2` Raised / Sticky | `--mb-elevation-2` | `#161B29` + `backdrop-blur(12px)` + `0 8px 24px rgba(0,0,0,0.35)` | Top navigation bar, sticky controls, popovers |
| `3` Modal / Toast | `--mb-elevation-3` | `#1A2030` + `1px solid rgba(255,255,255,0.12)` + `0 20px 48px rgba(0,0,0,0.55)` | Dialogs, link prompts, critical alerts |

### Z-Index Scale
| Layer | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Base Content | `--mb-z-base` | `0` | Page grids, video stage |
| Sticky Header | `--mb-z-sticky` | `40` | PublicHeader, Dashboard navbar, Room header |
| Dropdown / Tooltip | `--mb-z-popover` | `50` | Menus, video quality/rate popovers, tooltips |
| Modal Backdrop | `--mb-z-modal-backdrop` | `60` | Fullscreen dimmed backdrop |
| Modal Dialog | `--mb-z-modal` | `70` | Password prompts, media library picker, link modal |
| Toast Notification | `--mb-z-toast` | `80` | Live room notifications, clipboard feedback |

## 3. References & Tooling
- Search UI styles, palettes, and React patterns locally via:
  ```powershell
  python .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain <domain>
  ```
- Generate/validate CSS token definitions via `.agents/skills/design-system/scripts/generate-tokens.cjs` and `validate-tokens.cjs`.
