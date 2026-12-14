# Prompt for the next session (D10: polish pass)

Paste the block below into a new coding-agent session on this repository.

```text
We're continuing the design and layout overhaul of videdoo, phase by phase. D1 to D9 are done (merge D9's PR first).
Your phase is D10: the polish pass. It changes no layouts; it makes the whole app consistent.

Read these first, in this order:
1. CLAUDE.md (rules: tokens only, i18n in tr and en, WCAG 2.2 AA with axe, money in credit cents, lesson status only
   via lessons.ts, no requestAnimationFrame in the compositor or recorder).
2. docs/design/README.md and docs/design/overhaul-spec.md (§3 tokens, §4 motion, §11 states, §12 accessibility).
3. docs/progress/README.md (phase table), then docs/progress/D1.md to D9.md: what the shared patterns give you, the
   conventions used so far and the differences from the spec already accepted. D9 adds: `room-chrome.tsx` in
   packages/call (strip, banners, dock; the room is wrapped in a `dark` scope), `HeroLessonCard`, the public top bar
   links and footer in `PublicShell`, `AdminTable` and `DensityToggle`, `admin.overview`. Brand text uses
   `--brand-emphasis` (`text-brand-emphasis`), not `--brand` (the landing failed axe in dark until it did).
4. docs/design/prompts/10-polish-pass.md: this is your task.

How to work:
- Branch `dev` only. Commit after each meaningful step (one per item of the prompt); run
  `pnpm lint && pnpm typecheck && pnpm test` before each commit.
- When you change or remove a test id or a piece of text, grep `apps/web/e2e` (and `apps/desktop/e2e`) for it and
  update every spec that uses it.
- Prettier only the files you changed.
- Don't run the full e2e suite here, and never run local e2e while a CI e2e job is running: both delete and recreate the
  same Clerk dev users and fail each other. Check first with
  `gh api "repos/hypergrapher/videdoo/actions/runs?per_page=3&status=in_progress" --jq .total_count`.
  The specs a change touches are fine. To look at pages with data, a temporary spec under apps/web/e2e (never commit it;
  add it to .git/info/exclude) run on the local backend works well (devTools:makeTeacher, createTestLesson,
  seedPaidLesson, creditWallet):
  PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium node packages/backend/scripts/local-backend.mjs run -- sh -c "pnpm --filter @videdoo/web build >/dev/null 2>&1; pnpm --filter @videdoo/web exec playwright test --trace off <spec> --reporter=line"
  ("[Clerk Testing] FAPI request failed … Test ended" lines are harmless; kill a stale `vite preview --port 4173` if
  Clerk does not load.) Run long e2e in the background and watch the log; a foreground command stops at 10 minutes.
- Nobody has looked at the D9 pages in a browser yet (no screenshots were taken): the screenshot script of item 8 is the
  first chance. Start with it, look at the landing, Become a teacher, the room (joined, with a banner) and the admin
  pages in light and dark, desktop and phone, and fix what is wrong before the other audits.
- At the end: write docs/progress/D10.md (what was built, differences, checks run, what is not verified, and what the
  user should look at by hand), update the phase table in docs/progress/README.md (D10 done) and docs/plan where
  behaviour changed, rewrite docs/progress/NEXT-SESSION.md as "the overhaul is finished" with the open items, push `dev`
  and open a PR `dev` → `master` so CI runs. Then report back and stop; I merge after CI passes.
```
