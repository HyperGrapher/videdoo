# Progress

What has been built, per milestone, and what is left. The plan is in [docs/plan](../plan/00-overview.md); this folder records what actually happened, including where the code differs from the plan and what could not be checked in the build container.

| Milestone | Status | Notes |
| --- | --- | --- |
| [M0. Monorepo skeleton](M0.md) | Done | Merged into `dev`; PR to `master` open |
| [M1. Auth, users, roles, i18n](M1.md) | Done in the container; needs a manual look in a real browser | |
| [M2. Ledger and wallet](M2.md) | Done in the container | Merged into `master` (PR #3) |
| [M3. Teacher application, approval, profiles, search](M3.md) | Done in the container; needs the R2 CORS rule for real uploads | Merged into `master` (PR #4) |
| [M4. Availability and booking](M4.md) | Done in the container | Merged into `master` (PR #5) |
| [M5. Messaging and notifications](M5.md) | Done in the container | Merged into `master` (PR #7) |
| [M6. Call core (browser only)](M6.md) | Done in the container | Merged into `master` (PR #8) |
| [M7. Program feed and studio UI](M7.md) | Done in the container | Merged into `master` (PR #10) |
| [M8. Shared notes and the notebook](M8.md) | Done in the container | Merged into `master` (PR #11) |
| [M9. Electron shell](M9.md) | Done in the container; the Windows checks in M9.md are for you | Pull request open |
| [M10. Recording](M10.md) | Done in the container; the Windows checks in M10.md are for you | Pull request open |
| [M11. Upload and deadline](M11.md) | Done in the container; the Windows checks in M11.md are for you | Merged |
| [M12. Playback, download, retention](M12.md) | Done in the container; deploying the media Worker and the checks in M12.md are for you | Pull request open (#16) |
| [M13. Completion, issues, reviews, reliability](M13.md) | Done in the container; real-mailbox and real-lesson checks are for you | Merged into `master` (PR #16, with M12) |
| [M14. Payouts and admin completion](M14.md) | Done in the container; Turkish text and real-mailbox checks are for you | Merged into `master` (PR #17) |
| [M15. Hardening before real users](M15.md) | Hardening items done in the container; legal pages, account deletion/export, load run and a signed installer are open | Pull request into `master` open |

## Design overhaul (D1 to D10)

Spec: [design/overhaul-spec.md](../design/overhaul-spec.md). One phase per session, prompts in [design/prompts/](../design/prompts/), run in order on `dev` (D1 first, D3 before the page phases).

| Phase | Status | Notes |
| --- | --- | --- |
| [D1. Foundation and top navbar](D1.md) | Done in the container | Tokens, Motion, primitives, top navbar shell, account menu, phone Menu sheet, page layouts, decision U3 |
| [D2. Role modes](D2.md) | Done in the container | Mode switch pill and menu rows, /home and last mode, /teach/settings, mode toasts, messages chips, toast primitive |
| [D3. Shared patterns](D3.md) | Done in the container | Primitives, motion wrappers, pattern components, skeletons and the loading rule, error and not-found pages |
| [D4. Student home and lessons](D4.md) | Done in the container; merged (PR #21) | Student dashboard, Lessons tabs and rows, finished lesson page, attention list, recording marks, health check moved to Settings |
| [D5. Discovery and booking](D5.md) | Done in the container; merged (PR #22) | Find teachers, profile, booking route, `reviews.distribution` |
| [D6. Student pages](D6.md) | Done, merged | My teachers grid, two-pane Notebooks and Messages, wallet dashboard and top-up card, Settings sections, Welcome steps, `wallet.overview`, `buttonVariants` merge fix |
| [D7. Teacher dashboard, requests, lessons](D7.md) | Done in the container; PR open (merge once CI passes) | Dashboard with KPIs, setup checklist and rail, RequestCard and Requests filters, teacher Lessons tabs, `teacher.dashboard`, `teacher.lessonDetails`, decline reason |
| [D8. Teacher pages](D8.md) | Done in the container; PR open (merge once CI passes) | Calendar with week grid and preview, Pricing with live booking card and you-earn, Students list and detail, Earnings with payout confirmation, Reviews with star filter, Apply stepper and status screens, `UnsavedBar`, `notes.myStudents` next and last lesson |
| [D9. Public, room, admin](D9.md) | Done in the container; PR open (merge once CI passes) | Public top bar and footer, landing with hero lesson card, Become a teacher, room strip, banners, dock and side panel with unread badge, admin overview tiles and tables with density, `admin.overview` |
| D10. Polish pass | Next: start from [NEXT-SESSION.md](NEXT-SESSION.md) | [prompt](../design/prompts/10-polish-pass.md) |

To continue in a new session: read `CLAUDE.md`, the spec, the latest `D*.md` here ("Differences from the spec" and "Not verified"), then paste the next phase's prompt.

## Working agreement

- All work happens on `dev`. A pull request goes from `dev` to `master` at the end of each milestone (a pull request may hold the commits of a whole milestone).
- One milestone at a time. After each one: update this folder, say what could not be checked, name the next milestone, stop.
- Before every commit: `pnpm lint && pnpm typecheck && pnpm test`. Before finishing a milestone: `pnpm e2e`.

## Tooling notes

- **e2e against a local Convex backend (branch `convex`):** the e2e suite and CI no longer use the cloud dev deployment. `node packages/backend/scripts/local-backend.mjs start|stop|run` starts an anonymous local backend (no account), sets `CLERK_JWT_ISSUER_DOMAIN` (taken from the publishable key), `DEV_TOOLS=on`, `APP_URL` and R2 values, pushes the functions and prints the URL and admin key. `pnpm e2e:local` wraps `pnpm e2e` with it. Not checked: the CI job itself (it needs a pull request), Windows, and the R2 round-trip test against a real bucket on the local backend.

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

## Demo data

`pnpm seed` fills the Convex deployment named in the root `.env.local` with 24 demo teachers (all ten languages, community and professional, prices, packages, weekly hours, avatars and a placeholder intro video uploaded to R2 under `seed/`), 8 demo students with learning profiles and credits, and one commission campaign. `pnpm seed:clear` removes it. It is safe to run again (nothing is duplicated). It needs `DEV_TOOLS=on` on the deployment, like the other dev tools, and uses `@faker-js/faker` in `packages/backend/scripts/seed.mjs` (the Convex side is `convex/seed.ts`). Demo accounts have a `seed_` Clerk id, so nobody can sign in as them; they only fill search, profiles and booking slots.

**The e2e tests and the demo data do not share a deployment.** The web e2e tests expect an empty marketplace (for example "1 teacher" in search and no campaigns), so run `pnpm seed:clear` before `pnpm e2e` and before opening a PR whose CI uses the same deployment, or point the e2e tests (and CI) at a second deployment.

