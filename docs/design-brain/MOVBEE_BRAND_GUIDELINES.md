# Movbee Brand Guidelines

## 1. Brand Identity
- **Application Name:** Movbee
- **Tagline:** Watch. Share. Connect.
- **Category:** Social video-sharing and synchronized watch-together platform
- **Core Promise:** Enable friends, study groups, and communities to watch videos and browse together in real time without playback drift, cluttered chrome, or security compromises.

## 2. Visual Identity & Character
- **Cinematic First, Controls Second:** The video player or collaborative browser stage is the focal centerpiece. Interface chrome uses deep OLED dark surfaces that recede behind media content.
- **Deliberate Restraint:** Spend visual emphasis on one primary action per screen (e.g., *Create Room*, *Play*, *Register*, *Continue with Google*). Avoid multi-color glowing borders, floating decorative gradient blobs, or stacked competing cards.
- **Consistent Iconography:** Use crisp `lucide-react` outline SVG icons paired with explicit text labels (or `aria-label` on icon buttons). **Never** use emoji characters (`🎬`, `📚`, `💻`, `🔥`) as UI icons.
- **Clean Logo & Wordmark Usage:**
  - Icon mark: Clean vector emblem ([public/favicon.svg](file:///c:/Users/haras/Downloads/Video_sharing/Video_sharing_frontend_git/public/favicon.svg)) or uniform `Movbee` badge paired with the `Movbee` wordmark in `Inter` SemiBold/Bold (`tracking-tight`).
  - Maintain at least `8px` (`--space-2`) clearance around the logo mark and `12px` (`--space-3`) padding inside navbar/auth headers.
  - Never stretch, skew, or overlay gradients over multi-word headlines unnecessarily.

## 3. Product Voice & Microcopy Rules
Grounded in Movbee's identity and `.agents/skills/frontend-design/SKILL.md`:
1. **User-Centered Naming:** Describe outcomes users understand (`Room Access`, `Host Controls`, `Verify Email`) rather than implementation plumbing (`STOMP Broker`, `JWT Storage`, `WebRTC Bridge`).
2. **Active Voice CTAs:** Match the action label to the result (`Create Room` -> `Room created`; `Copy Invite Link` -> `Link copied`; `Verify Email` -> `Email verified`). Avoid generic `Submit`.
3. **Constructive Error & Empty States:**
   - Errors never blame or apologize vaguely. State what happened and what the user can do next (`"Incorrect room password. Re-enter the host password or return to Dashboard."`).
   - Empty states invite the next concrete action (`"No active rooms yet. Create a room or enter an invite code to join."`).
4. **Concise Sentence Case:** Avoid generic ALL-CAPS tracked eyebrows above every heading (`FEATURES · OVERVIEW`) and spaced em-dash filler (`WORD — fragment`). Reserve monospace for room codes, durations, latency counters, and cryptographic checksums.

## 4. Brand Anti-Patterns (Strictly Forbidden)
- Generic SaaS card grids wrapping every paragraph in identical rounded borders with heavy box shadows.
- Unmotivated purple/pink neon gradient washes or pulsing badges on static marketing headers.
- Emoji prefixes on headings, buttons, tabs, or toast messages.
- Unnecessary chrome obstructing the watch room video/browser canvas.
