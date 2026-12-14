# Prompt for the next session (D7: teacher dashboard, requests, lessons)

Paste the block below into a new coding-agent session on this repository.

```text
We're continuing the design and layout overhaul of videdoo, phase by phase. D1 to D6 are done and merged.
Your phase is D7: teacher dashboard, requests and lessons (/teach, /teach/requests, /teach/lessons).

Read these first, in this order:
1. CLAUDE.md (rules: tokens only, i18n in tr and en, WCAG 2.2 AA with axe, money in credit cents, lesson status only via lessons.ts).
2. docs/design/README.md and docs/design/overhaul-spec.md (sections 9.1 to 9.3), and mockups/teacher-dashboard.html.
3. docs/progress/README.md (phase table), then docs/progress/D3.md to D6.md: what the shared patterns
   (@videdoo/ui/patterns, /motion, /app-shell PageLayout) give you, the conventions used so far, and the differences
   from the spec already accepted. D6 adds: `SaveBar` (apps/web), `lib/message-time.ts`, `wallet.overview`,
   `themeOptions` from app-shell, and `buttonVariants()` now merges its classes (links styled as outline buttons
   keep their border; use `variant: 'brand'` for primary actions).
4. docs/design/prompts/07-teacher-dashboard-requests-lessons.md: this is your task.

How to work:
- Branch `dev` only. Commit after each meaningful step; run `pnpm lint && pnpm typecheck && pnpm test` before each commit.
- You may add new Convex queries, mutations and functions when the current ones don't fit (add a test for each, and
  run `pnpm --filter @videdoo/backend codegen` if generated types change and a deploy key is available).
- Set the page width on the route: `staticData: { layout: 'dashboard' | 'wide' | 'feed' | 'two-pane' | 'filter' }`,
  and use `<PageLayout layout=... rail={...}>` for a rail. Base UI `Card` is `overflow-hidden` by default; use
  `overflow-visible` if a child must be `position: sticky`.
- When you change or remove a test id or a piece of text, grep `apps/web/e2e` (and `apps/desktop/e2e`) for it and
  update every spec that uses it.
- Do not run the full e2e suite here: it is slow in this container. Push and open the PR; CI runs it (about 15 minutes)
  and I tell you if something fails. To look at pages with data, a temporary spec under apps/web/e2e (never commit
  it) run on the local backend works well; D6 used devTools:makeTeacher, creditWallet and seedPaidLesson:
  PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium node packages/backend/scripts/local-backend.mjs run -- sh -c "pnpm --filter @videdoo/web build >/dev/null 2>&1 && pnpm --filter @videdoo/web exec playwright test --trace off <spec> --reporter=line"
  ("[Clerk Testing] FAPI request failed … Test ended" lines are harmless.)
- At the end: write docs/progress/D7.md (what was built, differences from the prompt and spec, checks run, what is not
  verified), update the phase table in docs/progress/README.md (D7 done, D8 next) and docs/plan/08-web-app.md where
  page behaviour changed, rewrite docs/progress/NEXT-SESSION.md for D8, push `dev` and open a PR `dev` → `master` so
  CI runs. Then report back and stop; I merge after CI passes.
```
