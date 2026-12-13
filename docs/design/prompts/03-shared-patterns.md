# Phase D3: shared patterns and states

```
Read CLAUDE.md, docs/plan/08-web-app.md, docs/progress/README.md, docs/progress/D2.md and docs/design/overhaul-spec.md first (sections 4.3, 5 and 11 are this phase). Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D3.md. Don't change behaviour beyond what is listed.

Build the components every page phase will use, in packages/ui. No page redesigns yet, except where an item says so.

1. Add the shadcn Base UI primitives: skeleton, popover, dialog, progress, scroll-area, toggle-group, radio-group, switch, collapsible, preview-card, meter. Toasts with Base UI Toast, wrapped as a `toast()` helper and a `<Toaster />` mounted in the web app's Providers (position and limits from spec §11).
2. Motion wrappers in packages/ui/src/motion: AnimatedNumber, FadeIn, Stagger (first 8 items, 30 ms, first load only), Presence (height + opacity collapse). All use the presets and respect reduced motion.
3. Pattern components in packages/ui/src/patterns (spec §5 table): PageHeader, SectionCard, StatTile, EmptyState, ErrorState, StatusBadge with lib/status-tone.ts, PersonRow, AvatarStack, CountdownChip and CountdownRing, MoneyText, TimeInZones, AttentionItem, SegmentedControl, FilterChips, RatingStars, ProgressBar, Stepper, ConfirmDialog, StickyActionBar. MoneyText and TimeInZones use the existing helpers in packages/shared (money, currency, time zones); don't duplicate their logic.
4. Skeleton rules: a `useDelayedLoading` hook (show after 150 ms) and skeleton shapes for card, row, stat tile and person row.
5. Restyle the route error page (route-error.tsx) and not-found page with the page-size ErrorState / EmptyState. Keep the Sentry reporting.
6. Unit tests for each pattern: accessible names and roles, tones per status, countdown thresholds, RatingStars keyboard input, ConfirmDialog focus handling. Strings in tr and en.
```
