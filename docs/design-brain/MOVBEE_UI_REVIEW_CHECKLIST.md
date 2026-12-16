# Movbee UI Review & Redesign Checklist

**Every future UI task on Movbee MUST follow this 10-step process in order.**

---

## Mandatory 10-Step Workflow
1. **Inspect the Existing Page:** Read the target React view/component files, CSS utilities, and existing tests before proposing changes.
2. **Understand Purpose & Preserve Behavior:** Document every functional flow, API call, WebSocket subscription, auth guard, and permission rule that must remain untouched.
3. **Read Relevant Design Skills & Docs:**
   - Read `.agents/skills/frontend-design/SKILL.md`
   - Read `.agents/skills/ui-ux-pro-max/SKILL.md` & query `scripts/search.py` when establishing layouts, UX patterns, or React guidelines
   - Read `.agents/skills/design-system/SKILL.md` & relevant `docs/design-brain/MOVBEE_*.md` docs
4. **Establish a Visual Direction:** Summarize the palette tokens, typography hierarchy, spatial composition (ASCII or prose wireframe), and single focal emphasis specific to that screen.
5. **Prepare a Design Plan:** Verify the plan is NOT generic AI SaaS boilerplate (no random card grids, purple glow blobs, or ALL-CAPS eyebrow clutter); refine before writing JSX/CSS.
6. **Implement Using Reusable Components & Tokens:** Apply Movbee semantic tokens, native semantic HTML, Lucide icons (never emojis), and strict TypeScript types. Keep edits scoped safely without altering backend/API contracts.
7. **Run the Application & Checks:** Execute `npx tsc --noEmit`, `npm run lint`, `node --experimental-strip-types --test ...`, and `npm run build`, then launch the dev server outside the sandbox for live visual testing.
8. **Inspect Screenshots at Desktop & Mobile Widths:** Capture and review actual rendered UI at desktop (`1440px` / `1024px`) and mobile (`375px` / `390px`) viewports (plus light/dark contrast checks where applicable).
9. **Fix Visual & Interaction Defects:** Resolve alignment drift, spacing rhythm, text wrapping/truncation, horizontal overflow (`scrollWidth > innerWidth`), missing `44x44px` touch targets, and focus-ring visibility.
10. **Report Changed & Verified Work:** List exact files modified, screenshots/viewports inspected, and exact command outputs observed.

---

## Pre-Delivery Verification Gate
- [ ] **Brand Accuracy:** Displays **Movbee** (`Watch. Share. Connect.`), zero leftover `SyncStream`/`StreamNest` UI strings.
- [ ] **No AI Slop:** Restraint practiced; no decorative rainbow gradients, excessive nested rounded cards, or emoji UI icons.
- [ ] **Contrast & Accessibility:** Body contrast `>= 4.5:1`, visible `:focus-visible` rings, associated `<label htmlFor>`, `aria-label` on icon buttons, modal focus trap + `Escape` support.
- [ ] **Responsive Parity:** Clean layout at `375px`, `768px`, `1024px`, and `1440px` with zero horizontal overflow.
- [ ] **Touch & Motion:** `>= 44x44px` hit areas with `>= 8px` gap; GPU-only transforms; `prefers-reduced-motion` respected.
- [ ] **Safety Preserved:** Auth, room password protection, WebSocket/STOMP order, chat, audio/video playback, and browser sharing unaffected.
