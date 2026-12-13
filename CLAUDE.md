# videdoo

1-on-1 live language lesson marketplace. Students use the web app; teachers teach from a Windows Electron app. Peer-to-peer WebRTC, Convex backend, Cloudflare R2 storage, simulated credits.

The plan lives in docs/plan/. Read docs/plan/00-overview.md first, then the doc for the area you're changing. Decisions: docs/decisions.md. If code and plan disagree, ask before changing behaviour, and update the plan in the same PR when a change is agreed.

Progress per milestone, with differences from the plan and what is unverified: docs/progress/.

## Layout

- apps/web: TanStack Start (students, teachers, admin, student lesson room)
- apps/desktop: Electron (main = Node: tray, uploader, files; renderer = React studio; preload = desktopBridge)
- packages/backend: Convex (schema, functions, crons)
- packages/shared: pure TS types and business rules (money, policy, currency, time zones). No DOM or Node imports.
- packages/call: the lesson room and teacher studio (React), shared by apps/web and apps/desktop; the host injects the back link and the screen picker
- packages/media: browser media (WebRTC, signaling client, compositor, recorder, data channel protocol)
- packages/ui: shadcn/ui (Base UI primitives) + shared React components
- packages/i18n: i18next, locales tr and en

## Commands

- pnpm install
- pnpm dev (web + Convex), pnpm dev:desktop
- pnpm seed (demo marketplace, accounts that cannot sign in), pnpm seed:accounts (a student, a teacher and an admin you can sign in with; see docs/progress/M8.md), `:clear` variants remove them
- pnpm lint && pnpm typecheck && pnpm test ← run before every commit
- pnpm e2e (Playwright, Chromium with fake media devices; builds first, then runs the web tests and the Electron `_electron` tests, which use xvfb-run on Linux)
- In Claude Code Web, run `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e` (the pre-installed Chromium; don't run `playwright install`). The web build needs `VITE_CONVEX_URL` and `VITE_CLERK_PUBLISHABLE_KEY` from the environment; the signed-in tests also need `CLERK_SECRET_KEY` and `CONVEX_DEPLOY_KEY` (without them they are skipped).
- `pnpm e2e:local` runs the same suite against a throwaway, empty Convex backend on this machine (`packages/backend/scripts/local-backend.mjs`, no account or deploy key; Clerk stays the shared dev instance). CI does the same, so seed data in the cloud dev deployment never breaks the tests. The first start downloads the backend binary. It sets aside a `packages/backend/.env.local` while it runs and puts it back. Without the four `R2_*` variables the R2 round-trip test skips itself.
- `pnpm --filter @videdoo/backend codegen` runs `convex dev --once` with `CONVEX_DEPLOY_KEY` and refreshes `convex/_generated`, which is committed.

## Environment files

- One `.env.local` at the monorepo root (copy `.env.example`). Vite (web and desktop renderer) reads it through `envDir`, and `pnpm dev` / `pnpm --filter @videdoo/backend codegen` pass it to the Convex CLI with `--env-file`, so run both from anywhere and they use the same deployment.
- Only `VITE_` variables reach the browser or the renderer. `apps/web/vite.config.ts` also copies `CLERK_SECRET_KEY` and `VITE_CLERK_PUBLISHABLE_KEY` from the root file into `process.env` for the web server (Clerk's server code reads them there); add any new server-side variable the web server needs to `SERVER_ENV` in that file. Without the file (Claude Code Web, CI), the Convex CLI uses `CONVEX_DEPLOY_KEY` from the environment.

## Rules

- Money is integer credit cents. Only packages/shared/money.ts splits amounts. Every money change is a zero-sum ledger transaction with an idempotency key, written in the same Convex mutation as the lesson status change.
- Lesson status changes only through mutations in packages/backend/convex/lessons.ts, using policy functions from packages/shared/policy.ts. Policy numbers come from the settings document with defaults in shared.
- Store times as UTC ms; show them in the user's time zone with Intl.
- Colors come from the shadcn theme tokens (bg-background, text-foreground, bg-card, border, primary, muted, --brand); no hard-coded colors. The web app has light and dark themes; the desktop app is dark only (decision U1).
- All UI strings through i18next; add keys to both tr and en.
- Accessibility (WCAG 2.2 AA): keyboard use with visible focus, accessible names, enough contrast, Base UI primitives for dialogs/menus/tabs; the axe Playwright check must pass. See docs/plan/08-web-app.md#accessibility.
- The renderer never imports Node or Electron; it uses window.desktopBridge (mock bridge in browser and tests).
- Don't use requestAnimationFrame for the compositor or recorder; frames come from video tracks/Worker timers (the window is often hidden).
- Server data comes from Convex useQuery; never copy it into a store. zustand is for client-only state (call, devices, studio layout, upload progress), one store per feature.
- Forms: React Hook Form + zodResolver + the shadcn form components from packages/ui. Zod schemas shared across apps live in packages/shared/schemas. Convex function args use Convex v validators.
- Use Effect only in the desktop main process (uploader, recording files) and in Convex actions that call outside APIs. Everything else is plain TypeScript.
- apps/desktop uses electron-vite + electron-builder; don't switch to a template repo or Electron Forge.
- `nitro` (Vercel build output for apps/web) is pinned to `3.0.261211-rc`. As of 2026-12-13 that is the only 3.x release on npm (every other 3.x is an older beta or rc), so there is no newer stable one to move to; move when a stable 3.x is published and the web build and e2e pass with it.
- Don't add PeerJS or tRPC: signaling and the API both run through Convex.
- No secrets in code; env var names are listed in docs/plan/01-monorepo-and-stack.md.
- This container can't run the Windows app or real devices. For Windows-only behaviour, write unit tests with mocked Electron APIs and list manual checks in the PR description.
