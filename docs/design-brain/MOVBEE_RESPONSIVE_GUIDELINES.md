# Movbee Responsive Design Guidelines

## 1. Breakpoint System (Mobile-First Tailwind v4)
Verify layouts explicitly at **375px**, **768px**, **1024px**, and **1440px**:
| Name | Width | Target Device | Layout Focus |
| :--- | :--- | :--- | :--- |
| Base | `320px–639px` (`375px` baseline) | Mobile portrait | Single-column stack, sticky header with mobile drawer, full-width forms & video stage |
| `sm` | `>= 640px` | Large phone / compact landscape | Two-column form fields or room metadata row |
| `md` | `>= 768px` | Tablet portrait | Desktop nav links visible, balanced 2-column grids |
| `lg` | `>= 1024px` | Laptop / Tablet landscape | Watch Room split layout (Media Stage left + Chat/Roster sidebar right), Dashboard 3-col split |
| `xl` | `>= 1280px` | Desktop | Generous max-width (`max-w-7xl`), crisp cinema canvas proportion |
| `2xl` | `>= 1536px` | Wide monitors | Content stays centered (`max-w-7xl` / `max-w-[1440px]`), never ultra-wide stretched prose |

## 2. Screen-Specific Responsive Patterns
- **Landing, Auth (`Login`, `Register`, `VerifyEmail`), Legal Pages:**
  - Auth cards: `w-full max-w-md` (`448px`), `px-4 sm:px-6` outer screen padding so glass panels never touch phone screen edges.
  - Never fix heights on cards; use `min-h-dvh` (`dvh` accounts for mobile browser address bar expansion).
- **Dashboard (`Dashboard.tsx`):**
  - Mobile (`< 1024px`): Stack Create/Join Room actions -> Active Rooms -> Media Library cleanly.
  - Desktop (`>= 1024px`): 1/3 Create/Join + Library column alongside 2/3 Room Grid.
- **Watch Room (`Room.tsx`):**
  - Keep the Media Stage (`VideoPlayer` or `SharedBrowser`) visible above the fold on both mobile (`aspect-video` sticky/top block) and desktop (`lg:flex-1`).
  - Side panel (`Chat`, `Participants`, `Map`, `Analytics`) stacks below on `< 1024px` with bounded scrollable panes rather than double vertical page traps.
  - Prevent outer page scrollbars when interacting inside `SharedBrowser` without breaking overall page scroll when the pointer is outside the remote viewport.

## 3. Touch Targets & Viewport Hygiene
- Interactive buttons, tabs, and icon actions maintain **`>= 44x44px` hit area** and **`>= 8px` spacing** between adjacent touch controls.
- **Never** rely solely on fixed pixel widths (`w-[600px]`) on cards, tables, or modals — always pair `w-full` with `max-w-*`.
- **Zero horizontal scroll** (`document.documentElement.scrollWidth <= window.innerWidth`) at every breakpoint. Never disable pinch-to-zoom (`user-scalable=no` is forbidden).
- Wrap long URLs, shared room links, email addresses, and user names with `min-w-0` + `break-words` inside flex/grid items (`flex-1 min-w-0` prevents grid blowout).
