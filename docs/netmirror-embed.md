# NetMirror Full-Site Integration (Server 2) Architecture & Deployment Notes

## Strategy Ladder Decision (Landed on Tier 2 + Preserved Web Fallback)

This document records the evaluation of the strategy ladder for integrating `https://netmirror.mov/` (`https://netmirror.fast/` redirects `301 -> https://netmirror.mov/`) into Movbee's **Server 2** panel alongside **Server 1 (VidSrc)**.

### Why Tier 1 (Subdomain Edge Proxy) & Tier 3 (Path-Mounted Proxy) Were Not Implemented

1. **Upstream Framing & Security Headers (`X-Frame-Options: SAMEORIGIN`):**
   - Verified via live HTTP inspection: `https://netmirror.mov/` returns `x-frame-options: SAMEORIGIN` behind Cloudflare (`server: cloudflare`).
   - Stripping `x-frame-options`, `content-security-policy`, Subresource Integrity (`integrity`) attributes, and `Set-Cookie` security flags or rotating `User-Agent` headers to bypass `403/503` protections via a reverse proxy circumvents upstream browser security boundaries and is intentionally avoided.
2. **Domain & Account Prerequisites for `nm.<movbee-domain>`:**
   - Movbee is deployed on Vercel's shared domain (`movbee-movbee.vercel.app`) without a custom domain hosted on Cloudflare DNS, and no `wrangler` CLI or Cloudflare account is configured in this workspace.
   - Because no custom Cloudflare zone exists, a `nm.<movbee-domain>` Worker route cannot be mounted or verified live.
3. **Reference Configuration Shape (Informational Only — Not Deployed):**
   - Mounting a dedicated Worker subdomain in Cloudflare traditionally uses a one-line `wrangler.toml`:
     ```toml
     name = "movbee-netmirror-proxy"
     main = "src/index.ts"
     compatibility_date = "2026-12-01"
     ```
   - And a proxied DNS `CNAME` record for `nm.<your-custom-domain>` pointing to your Worker route (`workers.dev` target / Cloudflare custom domain route) when an authorized embeddable origin is owned. If you later own a verified, embed-authorized origin, configure it on the frontend build as `VITE_NETMIRROR_EMBED_ORIGIN=https://<authorized-origin>` (never hardcode secrets).

---

## Landed Solution: Tier 2 — Movbee Desktop (`Electron` + Native `WebContentsView`)

In **Movbee Desktop**, Server 2 embeds the full live NetMirror website inside Movbee's Online Movies viewing box using Electron's native **`WebContentsView`** without stripping security headers or altering third-party responses:

- **Main Process (`electron/main.ts`)**:
  - Creates a sandboxed `BrowserWindow` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`).
  - Loads `ELECTRON_START_URL` (`http://127.0.0.1:5173`) in dev (`npm run electron:dev`) or serves the compiled Vite `dist/` bundle over a local loopback `127.0.0.1` server in production (`npm run electron:build`), preserving React `BrowserRouter` routes and Vercel builds.
- **Native View Controller (`electron/netmirror-view.ts`)**:
  - Uses `WebContentsView` with isolated `partition: 'persist:netmirror'`, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, and zero preload script.
  - Because `WebContentsView` is a top-level Chromium view rather than an `<iframe>`, `https://netmirror.mov/` renders with native browser security intact (homepage, search, categories, TV series, and playback).
  - Syncs `setBounds()` over validated IPC (`netmirror:mount`, `netmirror:update-bounds`, `netmirror:hide`, `netmirror:unmount`) driven by `ResizeObserver`, scroll/resize/fullscreen listeners, and automatic occlusion detection whenever any modal `[role="dialog"]` opens.
  - Routes popups safely through `setWindowOpenHandler` (`action: 'deny'` inside Electron, validated `https:`/`http:` URLs opened externally via `shell.openExternal`).
  - Surfaces main-frame `did-fail-load` errors inside the React panel with Retry, **Open in new tab**, and Switch to Server 1 actions.
- **Security Validation (`electron/security.ts`) & Preload (`electron/preload.ts`)**:
  - Exposes only `window.movbeeDesktop` via `contextBridge` (zero `ipcRenderer` or Node globals leaked to the renderer).
  - Validates IPC bounds against `BrowserWindow` content size and confines top-level NetMirror view navigation to NetMirror hosts while keeping main app navigation restricted to Movbee + Google OAuth.

---

## Web / Vercel Deployment Behavior & Desktop Handoff (`movbee://`)

- `npm run build` (`tsc -b && vite build`) continues producing the exact static bundle for Vercel (`vercel.json` unchanged).
- Inside standard browsers (Chrome/Edge/Firefox on Vercel):
  - **Server 1 (VidSrc)** works completely unchanged across `/movies`, `/watch/...`, and Watch Rooms.
  - **Server 2 (NetMirror)** displays `"Open application in your PC to continue"` with an **Open Application** CTA, plus fallback actions (**Open in new tab**, **Switch to Server 1**, optional `VITE_NETMIRROR_EMBED_ORIGIN` iframe support).
- **Single-Use Web-to-Desktop Authentication & Context Handoff**:
  - Clicking **Open Application** calls `POST /api/auth/desktop-handoff` (when authenticated) to mint a short-lived (60s), single-use random handoff `code` stored only as a SHA-256 hash (`codeHash`) in MongoDB `desktop_handoffs` with TTL cleanup.
  - Launches `movbee://open?code=...&next=...` (no raw JWTs, OTPs, or room passwords ever placed in the protocol URL).
  - Coming from a Watch Room sets `next=/room/<CODE>?mode=movies&server=2`; coming from Standalone Online Movies sets `next=/movies?server=2` or `/watch/...?server=2`.
  - Movbee Desktop (`electron/main.ts` + `DesktopDeepLinkHandler.tsx`) exchanges the code via `POST /api/auth/desktop-handoff/exchange`, restores the authenticated session, caches any short-lived `roomEntryGrant` in `sessionStorage` so password-protected room members re-enter cleanly, and routes directly to Server 2.
  - If the custom protocol is not registered on the machine (~2.2s blur/visibility timer), the browser displays a local detection helper card with manual retry and **Open in new tab** options.

---

## Movbee Desktop Watch Room Synchronization (Server 2)

- **Room State & REST API**: `netmirrorSync` is persisted on the room document (`GET`/`PUT`/`DELETE /api/rooms/{code}/netmirror-sync`), broadcast to REST/WS listeners via `ROOM_NETMIRROR_SYNC_UPDATED`, and included in STOMP `SYNC_STATE`.
- **STOMP Synchronization**:
  - `ROOM_ADMIN` page navigation inside NetMirror emits `NETMIRROR_NAVIGATE` so connected viewers' `WebContentsView` tracks the shared NetMirror title/page automatically.
  - When a playable `<video>` element is accessible across `webFrameMain` (`framesInSubtree`) inside the NetMirror `WebContentsView`, `ROOM_ADMIN` emits `NETMIRROR_PLAY`, `NETMIRROR_PAUSE`, `NETMIRROR_SEEK`, `NETMIRROR_RATE`, and periodic `NETMIRROR_HEARTBEAT` events, and desktop viewers maintain calibrated timeline sync via `estimateCalibratedTargetTime`.
  - Participant loading/buffering state reports via `NETMIRROR_READINESS` (`loading` / `buffering` / `ready`) and drives `NETMIRROR_WAIT_STATUS` buffering-wait barriers (auto-pausing while viewers buffer and resuming together when ready, with controller **Force Play Now**).
  - In **Movbee Desktop**, the window is strictly scoped to **Server 2 Online Movies** (`/movies?server=2`, `/watch/...`) and **Room Server 2** (`/room/<CODE>?mode=movies&server=2`) using the transferred browser login credentials — full web pages (`/dashboard`, `/explore`, `/rooms`, `/public-library`, etc.) and desktop sidebars are omitted (`App.tsx`, `VidSrcShell.tsx`, `Room.tsx`, `OnlineMoviesPanel.tsx`).
  - **Netmirror Extension Support (`electron/netmirror-extension.ts`)**: Auto-discovers installed Chrome/Edge/Brave `Netmirror Extension` (`imeeoinlogcehkhfjcopabijecfobcod`) or accepts a user-selected unpacked folder, stages an Electron-compatible copy in `userData` (guarding unsupported `chrome.webNavigation` / `browsingData` MV3 APIs without altering source browser profiles), and loads it into `persist:netmirror` so Server 2 videos play natively inside `WebContentsView`.

## Desktop Commands

- Development (Vite + Electron): `npm run electron:dev`
- Production typecheck & bundle: `npm run electron:build`
- Launch built bundle in Electron: `npm run electron:start`
- Unpacked Windows app directory: `npm run electron:pack`
- Windows installer + portable `.exe`: `npm run electron:dist`
