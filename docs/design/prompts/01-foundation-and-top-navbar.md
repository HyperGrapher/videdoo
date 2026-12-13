# Phase D1: foundation and top navbar

```
Read CLAUDE.md, docs/plan/00-overview.md, docs/plan/08-web-app.md, docs/plan/09-milestones.md, docs/progress/README.md and docs/design/overhaul-spec.md first (sections 1, 3, 4, 6 and 12 are this phase). Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D1.md for this phase (what was built, differences from the spec, what isn't verified). Don't change behaviour beyond what is listed.

If docs/design/overhaul-spec.md is missing on `dev`, stop and tell me.

We're starting a comprehensive design and layout overhaul. The current arrangement, layout and contents of the pages are not how they should be. This phase only builds the foundation and the new navigation; pages get their redesign in later phases.

## 1. Design tokens
Update packages/ui/src/styles/globals.css with the tokens in spec §3. The brand colour changes from indigo to Tailwind's blue-700, and all surfaces and text move from the neutral scale to shadcn's gray base (spec §3.1 has the exact OKLCH values for light and dark). Include: gray-100 canvas background with white cards (gray-950 canvas and gray-900 cards in dark), card/popover/muted/border/ring values, brand, brand-hover, the new brand-emphasis token (brand as text, icon or line: blue-700 in light, blue-400 in dark) and brand-soft, success/warning/info/destructive soft pairs, live, student-ink, elevation shadows (light and dark), typography utilities (text-display … text-overline, tabular), motion durations and easings (§4.2). Expose them through `@theme inline` so they're Tailwind classes. Set `"baseColor": "gray"` in packages/ui/components.json. Replace any use of `--brand` as text, icon or line colour with `--brand-emphasis` (spec §3.1 rule of thumb). Check contrast of every new text/background pair in both themes. The desktop renderer imports this file: check it still builds and stays dark only.

## 2. Motion
Add `motion` to packages/ui. Create packages/ui/src/motion/ (transitions.ts with the springs and durations from §4.2, a MotionProvider with `LazyMotion` + `domAnimation` and `MotionConfig reducedMotion="user"`) and wrap the web app's Providers and the desktop renderer with it. No page animations yet.

## 3. Primitive restyle
Restyle the existing shadcn components in packages/ui (button with `brand` and `soft` variants and `lg` size and press scale, card with rounded-2xl and an `interactive` variant, badge tones, tabs underline variant with a moving indicator, input/select/textarea, dropdown-menu, avatar sizes and initials tint) as in spec §5. Keep their APIs backwards compatible so pages don't break.

## 4. Top navbar instead of the sidebar
Remove the left sidebar (and its tablet drawer) from AppShell. Navigation moves to the top bar as Facebook-style icon tabs in the centre (spec §6.1): icon + label from 1280 px, icon only with a tooltip from 768 to 1279 px, hover pill, active tab in brand colour with a 3 px indicator that slides between tabs (Motion `layoutId`). Keep `<nav aria-label="Main navigation">` and `aria-current="page"`.

Tabs per role (update nav-items.ts):
- Student: Home, Find teachers, Lessons, My teachers, Notebooks.
- Teacher: Dashboard, Requests (count badge = requests to answer, from the existing lessons query), Lessons, Calendar (/teach/availability), Students; a **More** menu at the end with Pricing, Earnings, Reviews and My public profile.
- Admin: Overview, Applications, Issues, Payouts, Users; More with Lessons, Ledger, Reviews, Campaigns, Platform settings, Audit log.

These items are removed from the navigation and are not in the top tabs:
- Settings (in the account menu)
- Wallet (the balance pill stays in the top bar in student mode, and Wallet is also a link in the account menu)
- Messages (the top-bar icon with the unread badge stays; keep data-testid="messages-link")

Remove the search box from the top bar (SearchForm, onSearch). The teacher search page keeps its own `?q=` search; a search field on /teachers comes in phase D5, so for now make sure `/teachers?q=` still works.

Left zone: logo (links to the mode's home) and a "Teach" chip in teacher mode or an "Admin" chip in admin mode. Right zone: balance pill (student mode: the existing WalletBadge restyled; hidden below 1024 px), Messages icon, Notifications bell, account avatar. The top bar gets a shadow once the page scrolls.

## 5. Account menu
Rebuild AccountMenu as in spec §6.2: header with avatar, name and e-mail; Wallet row with the balance (student mode); Settings; Language submenu (TR/EN); Theme as an inline segmented control (Light/Dark/System, labelled for screen readers); Sign out. Leave a slot for the mode rows that phase D2 adds.

## 6. Phones
Keep the bottom tab bar (below 768 px) and change its items (spec §6.3): student Home, Find, Lessons, Messages, Menu; teacher Dashboard, Requests, Lessons, Messages, Menu; admin Overview, Applications, Issues, Users, Menu. Menu opens a full-height sheet with the profile row, a shortcut grid of every destination that isn't a tab (including Wallet and Settings), language, theme and sign out. Respect the safe-area inset. On phones the top bar shows logo, bell and avatar only.

## 7. Page frame
Replace the old content grid with the layouts in spec §3.3 (container 1200 px; `layout` prop: dashboard, filter, feed, two-pane, wide). Map today's `contentWidth="narrow"` to feed and `"wide"` to wide so every existing page keeps working.

## 8. Docs and tests
- docs/decisions.md: add decision U3 (top navbar with icon tabs and More, no sidebar, no top-bar search, phone tab bar with Menu; brand colour blue-700 on shadcn's gray base, gray canvas with white cards), saying it replaces the left nav part of U2. Update docs/plan/08-web-app.md#look-and-layout to match (it still names the indigo brand from the mockups and shadcn's neutral base).
- Update the e2e specs whose selectors change (app.spec.ts nav contents, wallet.spec.ts nav link, teachers.spec.ts top-bar search, keyboard.spec.ts if the tab order changes). Keep the axe checks passing in both themes. CI runs pnpm e2e on the pull request.
- Unit tests for nav-items (tabs and More per role) and for the account menu contents.
- Add all new strings to tr and en.
```
