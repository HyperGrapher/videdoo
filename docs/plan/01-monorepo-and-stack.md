# 01. Monorepo and stack

## Layout

One repository, **pnpm workspaces + Turborepo**.

```
videdoo/
├─ apps/
│  ├─ web/                 TanStack Start app (students, teachers, admin, student lesson room)
│  └─ desktop/             Electron app (teacher studio, tray, recorder, uploader)
│     ├─ src/main/         Electron main process (Node): windows, tray, uploader, file system, updates
│     ├─ src/preload/      contextBridge: exposes `desktopBridge` to the renderer
│     └─ src/renderer/     React app: studio UI, uses packages/media + packages/ui
├─ packages/
│  ├─ backend/             Convex functions, schema, crons, components (convex/ folder lives here)
│  ├─ shared/              Types, zod schemas, constants, pure business rules (ledger math, policies, time zones)
│  ├─ media/               Browser media code: WebRTC session, signaling client, compositor, recorder, data channel protocol, pdf slides
│  ├─ ui/                  shadcn/ui components (Base UI primitives), Tailwind preset, shared React components (shared notes editor, lesson cards)
│  ├─ i18n/                i18next setup and message files (tr, en)
│  └─ config/              tsconfig and prettier presets (linting is Oxlint, root .oxlintrc.json)
├─ docs/                   Copy or link of this plan
├─ CLAUDE.md               See plan/10
├─ turbo.json
└─ pnpm-workspace.yaml
```

Rules:

- `packages/shared` has **no** browser or Node dependencies. Business rules (commission, cancellation windows, auto-confirm times, currency conversion) live here as pure functions with unit tests, and are used by both Convex and the UIs.
- `packages/media` runs in any Chromium page. The teacher studio is developed and tested in a normal browser tab first; Electron only wraps it.
- `apps/desktop/src/renderer` talks to Node **only** through `window.desktopBridge` (typed interface in `packages/shared`). In a plain browser, a mock bridge is used, so the studio runs in Chrome for development and tests.
- Convex functions import from `packages/shared`, never from apps.

## Stack

| Concern | Choice |
|---|---|
| Language | TypeScript everywhere, `strict` |
| Package manager / build | pnpm, Turborepo, Vite |
| Web | TanStack Start + React + Tailwind + shadcn/ui on Base UI |
| Desktop | Electron (latest stable), electron-vite for dev/build, electron-builder for the Windows NSIS installer and auto-update |
| Backend | Convex (DB, queries/mutations/actions, scheduled functions, crons, HTTP actions) |
| Auth | Clerk (web) + Clerk Electron deep-link OAuth flow (desktop) |
| Storage | Cloudflare R2 (recordings, PDFs, avatars, intro videos) via Convex R2 component / S3 SDK |
| TURN | Cloudflare Realtime TURN (credentials minted by a Convex action) |
| Email | Resend |
| Shared notes editor | Tiptap + `@convex-dev/prosemirror-sync` |
| Recording | WebCodecs + Mediabunny (fragmented MP4) |
| PDF | pdf.js |
| Annotation | perfect-freehand on a canvas layer |
| i18n | i18next + react-i18next (same message files in web, desktop and Convex emails) |
| Client state | zustand (UI and device state only; server data comes from Convex queries) |
| Forms | React Hook Form + `@hookform/resolvers/zod`, through shadcn's form components |
| Validation | Zod (forms, shared schemas, data channel messages); Convex `v` validators for function arguments |
| Effects and retries | Effect (`effect`), only in the desktop main process and in Convex actions that call outside APIs |
| Tests | Vitest (unit), convex-test (backend), Playwright (web e2e, Chromium with fake media devices; built Electron app via `_electron`) |
| CI | GitHub Actions on pull requests: lint, typecheck, test on Linux; e2e on Linux against an empty local Convex backend started by `packages/backend/scripts/local-backend.mjs` (Clerk dev instance stays shared; optional `R2_*` secrets enable the R2 round-trip test); Windows runner builds the desktop installer |

## Libraries and where they go

Burak's picks ([decisions.md](../decisions.md#libraries)). The rule of thumb: each library has one job, so two libraries never do the same thing.

**shadcn/ui on Base UI.** Base UI has been shadcn's default primitive library since July 2026, so `pnpm dlx shadcn init` in `packages/ui` picks it (Radix would need `-b radix`; don't pass it). All shadcn components live in `packages/ui` and both apps import from there. Docs: [Base UI default](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default).

**zustand: client state only.** Server data (lessons, wallet, messages, profiles) always comes from Convex `useQuery`, which is already realtime and cached; never copy it into a store. Stores hold what lives only in the browser:

- `packages/media`: call state (connection status, reconnecting, remote tracks), device list and picks, studio layout preset, active sources, slide page, annotation tool, student pen on/off. Media objects (`MediaStream`, `RTCPeerConnection`) stay outside the store; the store holds ids and status.
- `apps/desktop` renderer: upload list and progress pushed from the main process, tray-driven state.
- `apps/web`: small UI state (e.g. booking flow steps). URL state (filters, tabs) goes in TanStack Router search params, not a store.

One store per feature, created with `create` and typed; no single global store.

**Effect: only where retries, timeouts and resources pile up.**

- Desktop main process: the uploader (queue, 3 parallel parts, retry with exponential backoff, refreshing expired URLs, pausing during a live lesson, cancelling cleanly on quit) and recording file handling (open, write, finalize, always close). This is where Effect's `Schedule`, `Fiber` interruption and `Scope` save real code.
- Convex actions that call outside APIs (R2 multipart calls, Cloudflare TURN credentials, Resend): wrap with Effect for timeouts and retries, then `Effect.runPromise` at the action boundary.
- **Not** in React components, zustand stores, Convex queries/mutations or `packages/shared` rules: those stay plain TypeScript so anyone (and any agent) can read them, and so `packages/shared` stays free of runtime dependencies.
- Validation uses Zod, not Effect Schema, so there's one schema library.

**Zod.** Form schemas, the `lesson` data channel messages (parse every incoming message), the desktop bridge's IPC payloads, and env var checks. Shared schemas live in `packages/shared/schemas/`. Convex function arguments keep Convex's own `v` validators (they also drive Convex's generated types); `convex-helpers`' Zod helpers can be added later if a schema needs to be shared with a Convex function.

**React Hook Form.** Every form with more than one field: teacher application wizard, pricing, availability exceptions, profile, settings, payout request, admin campaign editor. Use `zodResolver(schema)` and the shadcn form/field components in `packages/ui`. Submit calls a Convex mutation; show server errors on the form.

**Not used:**

- **PeerJS.** It's built around its own PeerServer signaling, but our signaling already runs through Convex (`signals` table). It also hides what the call needs: fixed transceivers with `replaceTrack` for switching cameras and screen share, perfect negotiation, ICE restart on reconnect, and our own data channel. For one 1-on-1 connection, the native `RTCPeerConnection` code is a few hundred lines in `packages/media`, and we control all of it.
- **tRPC.** Convex functions are already typed end to end and realtime (`useQuery` updates live). The few server-only things outside Convex (e.g. a webhook later) fit Convex HTTP actions or TanStack Start server functions. tRPC would add a second API layer and a second place for auth checks with nothing gained.

## Environments

| Env | Convex | Clerk | R2 bucket |
|---|---|---|---|
| dev | dev deployment per developer / per Claude Code Web session | dev instance | `videdoo-dev` |
| prod | prod deployment | prod instance | `videdoo-prod` |

Environment variables (names only; never commit values). Each Convex deployment (dev, prod) and each Clerk instance has its own values, so set every variable once per environment.

**Rule:** only variables that start with `VITE_` reach the browser and the Electron renderer, and Vite builds them into the bundle where anyone can read them. Only public values get the `VITE_` prefix. A secret never does.

**1. Convex dashboard** (Settings → Environment Variables of each deployment, or `npx convex env set`). Convex functions can read only these; a value in `.env` or in Claude Code Web is not visible to them.

| Name | What it is | Needed from |
|---|---|---|
| `CLERK_JWT_ISSUER_DOMAIN` | Issuer of the Clerk JWT template named `convex` (the Clerk Frontend API URL) | M1 |
| `APP_URL` | Base URL of the web app, used in email links. Dev: `http://localhost:3000`; prod: the Vercel URL or custom domain | M5 |
| `RESEND_API_KEY` | Resend key for sending emails from Convex actions. Without it (or `EMAIL_FROM`) nothing is sent | M5 |
| `EMAIL_FROM` | Sender, e.g. `videdoo <no-reply@your-domain>`; the domain must be verified in Resend | M5 |
| `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` | Cloudflare Realtime TURN key; a Convex action turns them into short-lived ICE credentials | M6 |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | R2 S3 API token scoped to the bucket of this environment, used to presign uploads and multipart parts | M3 (teacher photo, intro video, credentials), M10 |
| `R2_PUBLIC_MEDIA_BASE` | Base URL of the playback Worker (see below), no trailing slash | M12 |
| `TEST_UI` | `true` shows the testing buttons ("Start now" on a lesson card: confirms the lesson and moves it to start in 1 minute, and lets the browser studio open for teachers). Set it in the web host (read at build time by `apps/web/vite.config.ts`, always on in `vite dev`) and on the Convex deployment (`lessons.startNowForTesting` refuses without it, or without `DEV_TOOLS=on`). Never on production | M7+ |
| `DEV_TOOLS` | `on` enables the functions in `convex/devTools.ts` (grant roles, delete users and their ledger rows, R2 probe). Set it on the **dev** deployment only, and never on production; without it every handler throws `DISABLED`. The e2e tests and CI need it on the deployment they use | M1 |
| `MEDIA_TOKEN_SECRET` | Random secret (32+ bytes) that Convex uses to sign playback tokens and the Worker uses to check them. Same value in both places | M12 |

**2. Claude Code Web environment settings and the local `.env.local`** (web and desktop dev, tests). Not committed; `.env.example` lists the names.

| Name | What it is | Needed from |
|---|---|---|
| `VITE_CONVEX_URL` | Public URL of the Convex dev deployment | M0 |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key (public by design) | M1 |
| `CLERK_SECRET_KEY` | Clerk secret key, server side only: Clerk's TanStack Start middleware and Playwright test sign-in with `@clerk/testing`. Never `VITE_` | M1 |
| `CONVEX_DEPLOY_KEY` | Claude Code Web only: dev deploy key so the agent can run `npx convex dev --once` and backend tests. On your own PC, `npx convex dev` signs in through the browser and writes `CONVEX_DEPLOYMENT` to `.env.local` instead | M0 |

**3. Vercel** (Project → Settings → Environment Variables, Production and Preview).

| Name | What it is |
|---|---|
| `VITE_CONVEX_URL`, `VITE_CLERK_PUBLISHABLE_KEY` | Prod values, read at build time |
| `CLERK_SECRET_KEY` | Prod Clerk secret, for the server side of TanStack Start |
| `CONVEX_DEPLOY_KEY` | Prod deploy key, only if the Vercel build runs `npx convex deploy` (the usual Convex + Vercel setup) |

**4. Cloudflare playback Worker** (M12; `wrangler secret put` and `wrangler.toml`). `MEDIA_TOKEN_SECRET` as a Worker secret; the bucket as an R2 binding in `wrangler.toml`, not an env var.

**5. Electron app.** Main, preload and renderer get only `VITE_CONVEX_URL` and `VITE_WEB_URL` (the web app whose `/desktop/sign-in` page signs the teacher in), built in at package time. There is no Clerk in the desktop app (see [06](06-desktop-app.md)). The installer is public, so nothing secret is ever built into it.

**What `R2_PUBLIC_MEDIA_BASE` is.** The bucket stays private (no r2.dev public access and no public custom domain on the bucket). Playback goes through a small Cloudflare Worker (see [07](07-recording-upload-playback.md)) that checks a signed token and streams the file from an R2 binding. `R2_PUBLIC_MEDIA_BASE` is that Worker's address: the custom domain you attach to it (for example `https://media.your-domain`, Worker → Settings → Domains & Routes) or, until you have a domain, its `https://<worker-name>.<your-subdomain>.workers.dev` URL shown on the Worker's page after `wrangler deploy`. The Worker is `apps/media-worker` (M12); steps to deploy it are in [progress/M12.md](../progress/M12.md). Until both values are set on Convex, playback falls back to presigned R2 read URLs.

**R2 bucket CORS (needed from M3).** Browsers upload to R2 with a presigned `PUT` (teacher photo, intro video and credentials), which is a cross-origin request, so the bucket needs a CORS rule or the browser blocks it. In the Cloudflare dashboard: R2 → the bucket → Settings → CORS policy:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "http://localhost:4173", "https://<your web app origin>"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

`ExposeHeaders: ["ETag"]` is for teaching from the browser: the page uploads a lesson recording in parts and needs each part's `ETag` (without it the upload stops with `etag-hidden`).

The Electron app's page is loaded from a file and sends the origin `null`; add `"null"` to `AllowedOrigins` if the desktop studio uploads slides from the page (the upload speed probe and, later, recording uploads run in the main process and need no CORS). Add an R2 lifecycle rule that expires the prefix `techcheck/` after one day (the desktop tech check uploads a 2 MB throwaway object). Use one bucket per environment and list only that environment's origins. The signature fixes the content type and the exact size of each upload, so R2 itself refuses a different file. Reads (photo, intro video, credentials) also use presigned URLs, signed locally in Convex queries with `aws4fetch`: public media URLs are the same for a whole day so browsers can cache them, credentials are valid for about 20 minutes.

**Kept out of the plan for now:** a Clerk webhook secret (not needed, users are synced by `users.syncMe`), and an auth token for Sentry source maps (not used yet). The Sentry DSN is `VITE_SENTRY_DSN` (added in M15; a browser DSN is public) with an optional `VITE_APP_ENV`; empty means error tracking is off.

## Working in Claude Code Web

Claude Code Web runs in a Linux cloud container. Plan for that:

- **Can do:** install with pnpm, run unit and Convex tests, run the web app and Playwright e2e in headless Chromium, build the Electron app for Linux to check it compiles, and run the studio in Chromium with fake camera/mic (`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`) to test the compositor, WebRTC between two browser contexts, and the recorder.
- **Can't do:** run the Windows Electron app, real cameras, real screen share of other Windows apps, the tray, or the Windows installer. Those are checked by Burak on a Windows PC; the Windows installer is built by a GitHub Actions `windows-latest` job.
- Each milestone in [09](09-milestones.md) is sized to be one Claude Code Web session / one PR, with acceptance criteria that can be checked in the container, plus a short **manual Windows check list** for Burak.
- Keep `pnpm test` fast and green; agents should run `pnpm lint && pnpm typecheck && pnpm test` before every commit.

## Cost check at launch scale

Launch: ~50 teachers, ~200 lessons/week (mix of 25 and 50 min, say ~150 lesson-hours/week).

| Service | Estimate | Expected cost |
|---|---|---|
| R2 storage | 720p at ~1.5–2 Mbps ≈ 0.7–0.9 GB/hour; 1-week retention → ~100–140 GB stored at any time | ~$2/month at $0.015/GB-month (10 GB free); no egress fees |
| Cloudflare TURN | ~20% of calls relayed ≈ 130 hours/month × ~1.5 GB/hour ≈ 200 GB/month | Free: first 1,000 GB/month free, then $0.05/GB ([source](https://developers.cloudflare.com/realtime/turn/faq/)) |
| Convex | Free plan: 1M function calls, 0.5 GB DB, 1 GB DB I/O per month ([source](https://www.convex.dev/pricing)). Signaling and shared-notes sync are chatty and may pass 1M calls/month | Free, or small pay-as-you-go on Starter; Professional is $25/dev/month |
| Clerk, Resend | Free tiers cover this scale (check current limits) | $0 |

Recording bitrate is a config value; 720p is enough for slides and handwriting.
