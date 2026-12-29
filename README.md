# Movbee Frontend — Social Video-Sharing & Watch-Together App

This is the client-side Single Page Application (SPA) for Movbee (*Watch. Share. Connect.*) built with React, TypeScript, Vite, Tailwind CSS, Framer Motion, and Leaflet Maps.

---

## 1. Development Setup

### Prerequisites
Ensure you have Node.js (version 20+ recommended) installed.

### Environment Configuration
Create a `.env` file in this directory (a default `.env` is already configured for localhost development):
```env
VITE_API_URL=http://localhost:8080
```

### Installation & Run
1. Install project dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
The client app will open locally at [http://localhost:5173](http://localhost:5173).

---

## 2. Deployment on Vercel or Netlify

The frontend is fully static and can be deployed directly from GitHub to static hosting platforms like Vercel or Netlify.

### Configuration Steps
1. Create a new project on Vercel or Netlify and connect your frontend repository.
2. Select **Vite** as the framework preset (or choose "Other").
3. Set the following build settings:
   - **Build Command**: `npm run build` (or `tsc -b && vite build`)
   - **Output Directory**: `dist`
4. Add the following **Environment Variable**:
   - `VITE_API_URL`: The URL of your deployed backend service (e.g. `https://movbee-backend.onrender.com`).
   - `VITE_GOOGLE_CLIENT_ID`: Your Google Identity Services Web Client ID.
5. Trigger a deployment.


---

## VidSrc Streaming Catalog & Custom Domain Setup

Movbee includes direct VidSrc integration (`https://vidsrc.sh`) across dedicated browsing and playback routes:

- `/movies` — Home rails (Latest Movies, Latest TV Shows, Latest Episodes — page 1 feeds with lazy poster hydration)
- `/movie/:id` — Movie detail page (renders localized `"Not available"` when VidSrc returns `404` without rendering an `<iframe>`)
- `/tv/:id` — TV show detail page with season selector, per-season quality badges, and episode grid
- `/watch/movie/:id` & `/watch/tv/:id/:season/:episode` — Direct `<iframe>` player with `autoplay`, `autonext`, `startAt` resume (`localStorage['player_progress']`), `PLAYER_EVENT` telemetry, custom `postMessage` playback buttons, and previous/next episode controls
- `/search` — Catalog ID list search (`/ids/*.txt`) and optional TMDB search (when signed in and TMDB is configured)
- `/settings` — Interface language (`EN`, `AR` with automatic `<html dir="rtl">`, `FR`, `ES`, `HI`, `DE`, `PT`, `TR`), ordered subtitle preferences (`ds_lang`, up to 3 ISO 639-1 codes or `off`), and optional external `.srt`/`.vtt` `sub_url` + `sub_label` persisted in `localStorage['settings']`

### Base Domain Configuration

All VidSrc info, feed, ID-list, and embed URLs are constructed exclusively from `VIDSRC_BASE` in [`src/config/vidsrc.ts`](src/config/vidsrc.ts) (default: `https://vidsrc.sh`).

- Override at build/dev time via `VITE_VIDSRC_BASE` (for example `VITE_VIDSRC_BASE=https://stream.example.com`).
- **TMDB Image Host (`image.tmdb.org`)**: Poster images returned by `/info/...` come from `https://image.tmdb.org/t/p/...` (no Next.js `images.remotePatterns` whitelist needed under Vite + React, rendered with explicit sanitization and lazy loading).
- **Custom Domain (Cloudflare CNAME)**: To point `VIDSRC_BASE` at your own domain later:
  1. Create a proxied DNS `CNAME` record in Cloudflare pointing to **`vidsrc-ip.com`**.
  2. Set Cloudflare **SSL/TLS** mode to **Flexible**.
  3. Set `VITE_VIDSRC_BASE=https://your-custom-domain.com` (or update `VIDSRC_BASE` in `src/config/vidsrc.ts`).


### Server 2: NetMirror Multi-Audio HLS

On `/watch/movie/:id`, `/watch/tv/:id/:season/:episode`, and Watch Rooms (`OnlineMoviesPanel`), VidSrc remains **Server 1** (with `ds_lang` subtitles), alongside **Server 2 (Multi-Audio HLS)** powered by `hls.js`:

- Configure at build time via `VITE_NETMIRROR_API_BASE` (`src/config/netmirror.ts`) or at runtime in `/settings` (stored in `localStorage['settings']`), and optionally on the backend via `NETMIRROR_API_BASE`.
- Queries `GET {BASE}/variants?tmdbId=...&type=movie|tv` to populate title-specific case-sensitive dub languages (`Tamil`, `Hindi`, `Telugu`, etc. — never hardcoded).
- Resolves `GET {BASE}/stream?...&lang=...&quality=1080` uncached (`cache: 'no-store'`) on every play and episode switch, falling back cleanly on HTTP `404` `availableLanguages`.
- Fails over in order (`selected.url` -> `proxyUrl` -> `upstreamProxyUrl`) and exposes live `hls.audioTracks` switching.

### Server 2: NetMirror Metadata Search

- Backend route: `GET /api/netmirror/search?q=<query>&mediaType=all|movie|tv&limit=12` ([app/routes/netmirror.py](../Video_sharing_backend_git/app/routes/netmirror.py)) calling `NETMIRROR_API_BASE/suggest.php` asynchronously (`httpx.AsyncClient`) with query normalization, 5-minute TTL caching, per-client rate limiting, and sanitized error handling.
- Backend env: `NETMIRROR_API_BASE=https://api2.imdb4.shop` (`NETMIRROR_STREAM_API_BASE=` remains separate for optional self-hosted `/variants` + `/stream` HLS testing).
- Frontend integration: Available as **Server 2: NetMirror** on `/search` ([VidSrcSearchPage.tsx](src/views/vidsrc/VidSrcSearchPage.tsx)) and inside Watch Room Online Movies Search ([OnlineMoviesPanel.tsx](src/components/room/OnlineMoviesPanel.tsx)) via the reusable [metadata.ts](src/lib/providers/metadata.ts) provider abstraction.
