# Prompt for the next session (D8: teacher pages)

Paste the block below into a new coding-agent session on this repository.

```text
We're continuing the design and layout overhaul of videdoo, phase by phase. D1 to D7 are done (merge D7's PR first).
Your phase is D8: teacher pages (/teach/availability, /teach/pricing, /teach/students, /teach/earnings,
/teach/reviews, /teach/apply).

Read these first, in this order:
1. CLAUDE.md (rules: tokens only, i18n in tr and en, WCAG 2.2 AA with axe, money in credit cents, only
   packages/shared/money.ts splits amounts, lesson status only via lessons.ts).
2. docs/design/README.md and docs/design/overhaul-spec.md (sections 9.4 to 9.10).
3. docs/progress/README.md (phase table), then docs/progress/D3.md to D7.md: what the shared patterns
   (@videdoo/ui/patterns, /motion, /app-shell PageLayout) give you, the conventions used so far, and the differences
   from the spec already accepted. D7 adds: `teacher.dashboard` and `teacher.lessonDetails` queries,
   `apps/web/src/lib/teacher-lessons.ts`, the teacher rail cards in `components/teacher-dashboard.tsx`
   (TodayCard, RecordingsCard, EarningsCard, `useBytes`), `RequestCard`, `TeacherLessonRow`, `useShareProfile`,
   `CountdownRing showTime={false}`, and `RescheduleDialog` with teacher wording. The dashboard's Earnings card links
   to /teach/earnings for the payout form, so the Earnings page you build is where payouts are requested.
4. docs/design/prompts/08-teacher-pages.md: this is your task.

How to work:
- Branch `dev` only. Commit after each meaningful step; run `pnpm lint && pnpm typecheck && pnpm test` before each commit.
- You may add new Convex queries, mutations and functions when the current ones don't fit (add a test for each, and
  run `pnpm --filter @videdoo/backend codegen` if generated types change and a deploy key is available).
- Set the page width on the route: `staticData: { layout: 'dashboard' | 'wide' | 'feed' | 'two-pane' | 'filter' }`,
  and use `<PageLayout layout=... rail={...}>` for a rail. Base UI `Card` is `overflow-hidden` by default; use
  `overflow-visible` if a child must be `position: sticky`. Teacher pages without a rail get the upload banner from
  `routes/teach.tsx`; a page with a rail adds `<RecordingBanner />` to its main column and its path to `OWN_BANNER`.
- When you change or remove a test id or a piece of text, grep `apps/web/e2e` (and `apps/desktop/e2e`) for it and
  update every spec that uses it (admin.spec reads /teach/earnings, completion.spec reads /teach/reviews,
  notes.spec reads /teach/students, booking.spec reads /teach/availability, teachers.spec reads pricing).
- Prettier only the files you changed (running it over all of src touches unrelated files).
- Do not run the full e2e suite here: it is slow in this container. Push and open the PR; CI runs it (about 15 minutes)
  and I tell you if something fails. To look at pages with data, a temporary spec under apps/web/e2e (never commit
  it) run on the local backend works well. D7 booked requests through the UI after a top-up at
  /app/wallet/top-up?credits=100, and used devTools:makeTeacher, createTestLesson, seedPaidLesson and seedRecording:
  PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium node packages/backend/scripts/local-backend.mjs run -- sh -c "pnpm --filter @videdoo/web build >/dev/null 2>&1 && pnpm --filter @videdoo/web exec playwright test --trace off <spec> --reporter=line"
  (unset VITE_CONVEX_URL and CONVEX_DEPLOY_KEY first; "[Clerk Testing] FAPI request failed … Test ended" lines are harmless.)
- At the end: write docs/progress/D8.md (what was built, differences from the prompt and spec, checks run, what is not
  verified), update the phase table in docs/progress/README.md (D8 done, D9 next) and docs/plan/08-web-app.md where
  page behaviour changed, rewrite docs/progress/NEXT-SESSION.md for D9, push `dev` and open a PR `dev` → `master` so
  CI runs. Then report back and stop; I merge after CI passes.
```
