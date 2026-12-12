# Progress

What has been built, per milestone, and what is left. The plan is in [docs/plan](../plan/00-overview.md); this folder records what actually happened, including where the code differs from the plan and what could not be checked in the build container.

| Milestone | Status | Notes |
| --- | --- | --- |
| [M0. Monorepo skeleton](M0.md) | Done | Merged into `dev`; PR to `master` open |
| [M1. Auth, users, roles, i18n](M1.md) | Done in the container; needs a manual look in a real browser | |
| [M2. Ledger and wallet](M2.md) | Done in the container | Merged into `master` (PR #3) |
| [M3. Teacher application, approval, profiles, search](M3.md) | Done in the container; needs the R2 CORS rule for real uploads | Merged into `master` (PR #4) |
| [M4. Availability and booking](M4.md) | Done in the container | Pull request open |
| M5. Messaging and notifications | Next | |

## Working agreement

- All work happens on `dev`. A pull request goes from `dev` to `master` at the end of each milestone (a pull request may hold the commits of a whole milestone).
- One milestone at a time. After each one: update this folder, say what could not be checked, name the next milestone, stop.
- Before every commit: `pnpm lint && pnpm typecheck && pnpm test`. Before finishing a milestone: `pnpm e2e`.

## How to start a new session

1. Read `CLAUDE.md`, then [docs/plan/00-overview.md](../plan/00-overview.md), then the plan document for the area.
2. Read the latest file in this folder, especially "Differences from the plan" and "Not verified".
3. `git checkout dev && git pull`.

## Running the checks in Claude Code Web

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e
```

The container needs `VITE_CONVEX_URL`, `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and `CONVEX_DEPLOY_KEY` in its environment. Without the last two the signed-in e2e tests are skipped (not failed). Locally, the same names go in the root `.env.local`.
