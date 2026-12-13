# Phase D10: polish pass

```
Read CLAUDE.md, docs/progress/README.md, docs/progress/D1.md to D9.md and docs/design/overhaul-spec.md first. Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D10.md. Don't change behaviour beyond what is listed.

This phase changes no layouts. It makes the whole app consistent.

1. Token audit: search apps/web, packages/ui and packages/call for hard-coded colours, shadows, radii, font sizes and durations; replace them with the tokens. Check that nothing still uses the old indigo or the neutral scale, and that brand-coloured text, icons and lines use `--brand-emphasis` rather than `--brand`. List anything left on purpose in D10.md.
2. Motion audit against spec §4.3: every pattern used where the spec says, nothing longer than 400 ms (except skeleton and live dot), no animation on refetch, everything still correct with prefers-reduced-motion (check with Playwright's reducedMotion option).
3. Dark theme pass on every page: contrast of soft status colours, card edges, popovers, video and image placeholders.
4. Phone pass at 375 × 812 and 390 × 844: tab bar, Menu sheet, sticky action bars, sheets, two-pane pages, no horizontal scroll, 24 px targets.
5. Copy pass in tr and en: one name per thing (Lessons, Calendar, Find teachers…), sentence case, no missing keys.
6. Empty, loading and error states: open every page with no data, slow data (throttled) and a failing query in a test, and fix gaps.
7. Accessibility: run the axe checks and the keyboard walk-through for every page in both themes; fix what they find.
8. Screenshots: add a Playwright script that saves light and dark, desktop and phone screenshots of the main pages to apps/web/e2e/screenshots/ (git-ignored) so I can review them, and list in D10.md what I should look at by hand.
```
