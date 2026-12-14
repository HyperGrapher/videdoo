# Prompt for the next session (D9: public pages, lesson room, admin)

Paste the block below into a new coding-agent session on this repository.

```text
We're continuing the design and layout overhaul of videdoo, phase by phase. D1 to D8 are done (merge D8's PR first).
Your phase is D9: the public shell and landing, Become a teacher, the lesson room restyle, and the admin restyle.

Read these first, in this order:
1. CLAUDE.md (rules: tokens only, i18n in tr and en, WCAG 2.2 AA with axe, money in credit cents, only
   packages/shared/money.ts splits amounts, lesson status only via lessons.ts, no requestAnimationFrame in the
   compositor or recorder).
2. docs/design/README.md and docs/design/overhaul-spec.md (section 10, and §3 to §5 for the layouts and patterns).
3. docs/progress/README.md (phase table), then docs/progress/D3.md to D8.md: what the shared patterns
   (@videdoo/ui/patterns, /motion, /app-shell PageLayout) give you, the conventions used so far, and the differences
   from the spec already accepted. D8 adds: `components/unsaved-bar.tsx` (the save bar of a one-form page),
   `BookingRail` with a read-only `preview` mode, `RatingSummary` in `components/teacher-reviews.tsx`, the Stepper +
   ProgressBar + draft indicator in `components/apply-wizard.tsx`, the status-screen shape in `routes/teach_.apply.tsx`
   (centred card, icon, one paragraph, next action), and `StudentDetail`. Tables are plain `<table>` with tokens (see
   the movements table in `routes/teach.earnings.tsx`); there is no shadcn table component yet.
4. docs/plan/05-call-and-studio.md and docs/plan/08-web-app.md, and docs/design/prompts/09-public-room-admin.md: this is
   your task. In packages/call the lesson-room work is a visual restyle only.

How to work:
- Branch `dev` only. Commit after each meaningful step; run `pnpm lint && pnpm typecheck && pnpm test` before each commit.
- You may add new Convex queries, mutations and functions when the current ones don't fit (add a test for each, and
  run `pnpm --filter @videdoo/backend codegen` if generated types change and a deploy key is available).
- Set the page width on the route: `staticData: { layout: 'dashboard' | 'wide' | 'feed' | 'two-pane' | 'filter' }`,
  and use `<PageLayout layout=... rail={...}>` for a rail. Base UI `Card` is `overflow-hidden` by default; use
  `overflow-visible` if a child must be `position: sticky`. The lesson room is outside the shell and keeps its
  dark-first look in both themes.
- When you change or remove a test id or a piece of text, grep `apps/web/e2e` (and `apps/desktop/e2e`) for it and
  update every spec that uses it (public.spec, call.spec, studio.spec, admin.spec, keyboard.spec reads the admin pages
  and the room). Keep every test id and accessible name the call and keyboard tests use.
- Prettier only the files you changed (running it over all of src touches unrelated files).
- Don't run the full e2e suite here, and never run local e2e while a CI e2e job is running: both delete and recreate the
  same Clerk dev users and fail each other. Check first with
  `gh api "repos/hypergrapher/videdoo/actions/runs?per_page=3&status=in_progress" --jq .total_count`.
  The specs a change touches are fine (about 3 minutes for booking.spec). To look at pages with data, a temporary spec
  under apps/web/e2e (never commit it; add it to .git/info/exclude) run on the local backend works well. D8 used
  devTools:makeTeacher, createTestLesson, seedPaidLesson and creditWallet (credits the teacher wallet):
  PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium node packages/backend/scripts/local-backend.mjs run -- sh -c "pnpm --filter @videdoo/web build >/dev/null 2>&1; pnpm --filter @videdoo/web exec playwright test --trace off <spec> --reporter=line"
  ("[Clerk Testing] FAPI request failed … Test ended" lines are harmless; kill a stale `vite preview --port 4173` if
  Clerk does not load.)
- At the end: write docs/progress/D9.md (what was built, differences from the prompt and spec, checks run, what is not
  verified), update the phase table in docs/progress/README.md (D9 done, D10 next) and docs/plan/08-web-app.md and
  docs/plan/05-call-and-studio.md where page behaviour changed, rewrite docs/progress/NEXT-SESSION.md for D10 (polish
  pass: docs/design/prompts/10-polish-pass.md), push `dev` and open a PR `dev` → `master` so CI runs. Then report back
  and stop; I merge after CI passes.
```
