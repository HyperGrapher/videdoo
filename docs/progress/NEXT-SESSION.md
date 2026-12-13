# Prompt for the next session (D5: discovery and booking)

Paste the block below into a new coding-agent session on this repository.

```text
We're continuing the design and layout overhaul of videdoo, phase by phase. D1 to D4 are done and merged.
Your phase is D5: discovery and booking.

Read these first, in this order:
1. CLAUDE.md (rules: tokens only, i18n in tr and en, WCAG 2.2 AA with axe, money in credit cents, lesson status only via lessons.ts).
2. docs/design/README.md and docs/design/overhaul-spec.md (the sections the D5 prompt names).
3. docs/progress/README.md (phase table), then docs/progress/D3.md and docs/progress/D4.md: what the shared patterns
   (@videdoo/ui/patterns, /motion, /app-shell PageLayout) give you, the conventions D4 used, and the differences
   from the spec already accepted.
4. docs/design/prompts/05-discovery-and-booking.md: this is your task.

How to work:
- Branch `dev` only. Commit after each meaningful step; run `pnpm lint && pnpm typecheck && pnpm test` before each commit.
- You may add new Convex queries, mutations and functions when the current ones don't fit (add a test for each, and
  run `pnpm --filter @videdoo/backend codegen` if generated types change and a deploy key is available).
- Dashboard-width pages: set `staticData: { layout: 'dashboard' }` on the route and use
  `<PageLayout layout="dashboard" rail={...}>`. Base UI `Card` is `overflow-hidden` by default; use `overflow-visible`
  if a child must be `position: sticky`.
- When you change or remove a test id or a piece of text, grep `apps/web/e2e` (and `apps/desktop/e2e`) for it and
  update every spec that uses it. D4's one CI failure was a spec on another page (`wallet.spec`) still looking for
  a card D4 had replaced.
- e2e in this container (local throwaway backend; "[Clerk Testing] FAPI request failed … Test ended" lines are harmless):
  PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium node packages/backend/scripts/local-backend.mjs run -- sh -c "pnpm --filter @videdoo/web build >/dev/null 2>&1 && pnpm --filter @videdoo/web exec playwright test --trace off <specs> --reporter=line"
  Run the specs your pages touch (discovery, teachers, booking, plus a grep for changed test ids). CI runs the full
  suite in about 14 minutes.
- At the end: write docs/progress/D5.md (what was built, differences from the prompt and spec, checks run, what is not
  verified), update the phase table in docs/progress/README.md (D5 done, D6 next) and docs/plan/08-web-app.md where
  page behaviour changed, rewrite docs/progress/NEXT-SESSION.md for D6, push `dev` and open a PR `dev` → `master` so
  CI runs. Then report back and stop; I merge after CI passes.
```
