# First prompt for Claude Code Web (milestone M0)

Use this when the new app repository is ready: a root `README.md` plus the `docs/` folder copied from `videdoo-research-docs` (copy `mockups/` too if you want the page mockups available). Before you start the session, set the variables from [01, Environments](01-monorepo-and-stack.md#environments) section 2 in the Claude Code Web environment settings. For M0 only `VITE_CONVEX_URL` and `CONVEX_DEPLOY_KEY` are needed; the Convex dashboard variables matter from M1 on.

If the environment's network access is limited, allow the Convex cloud domain and the npm and Playwright download hosts, or the agent can't run Convex or the browser tests.

Paste everything inside the block below as the first message.

```text
You're building videdoo, a 1-on-1 live language lesson marketplace. Students use a web app; teachers teach from a Windows Electron app. The whole plan is in docs/. Today's job is milestone M0 only: the monorepo skeleton. Don't build anything from M1 or later.

1. Read first, in this order
- docs/plan/00-overview.md
- docs/decisions.md (decisions are final; U1 and U2 cover the look)
- docs/plan/01-monorepo-and-stack.md (stack, libraries, where each package goes, environment variables, working in Claude Code Web)
- docs/plan/09-milestones.md, section M0, including its container check
- docs/plan/06-desktop-app.md (electron-vite setup, security defaults, the Playwright _electron test)
- docs/plan/08-web-app.md, sections "Look and layout" and "Accessibility"
- docs/plan/10-claude-md-template.md (copy its block into CLAUDE.md at the root)
If mockups/ exists, look at mockups/index.html and mockups/assets/styles.css for page content and the color tokens. The page frame comes from "Look and layout", not from the mockups.

2. What M0 delivers
- pnpm + Turborepo monorepo: apps/web, apps/desktop, packages/backend, packages/shared, packages/media, packages/ui, packages/i18n, packages/config, laid out and named as in plan/01.
- apps/web: TanStack Start with Tailwind and shadcn/ui on Base UI (run shadcn init in packages/ui; components live there and are imported by both apps). Install zustand, Zod, React Hook Form and @hookform/resolvers where plan/01 says.
- apps/desktop: Electron with electron-vite and electron-builder as in plan/06, with the security defaults listed there (contextIsolation, sandbox, no nodeIntegration, contextBridge only, blocked navigation, strict CSP). The window renders a React page from apps/desktop/src/renderer and exposes window.desktopBridge with a version() call.
- packages/backend: a Convex project with one query (for example health.ping) that the web hello page calls and shows. Use CONVEX_DEPLOY_KEY from the environment with npx convex dev --once.
- Tests: Vitest, convex-test and Playwright set up, with at least one real test each.
- GitHub Actions: lint, typecheck and test on ubuntu-latest; a windows-latest job that builds an unsigned installer and uploads it as an artifact.
- CLAUDE.md at the root from plan/10, and a .env.example that lists the variable names from plan/01 with empty values.

3. Look (decisions U1 and U2, details in plan/08 "Look and layout")
- Web: light and dark themes from shadcn's CSS variables, switched with a dark class on <html>. A toggle with Light, Dark and System, System by default, saved in localStorage for now (saving it on the user comes with M1). An inline script in the document head sets the class before first paint, so there's no flash.
- Desktop: dark only. The renderer always sets the dark class and has no toggle.
- Web layout: an AppShell component in packages/ui in the style of a social app like Facebook, but with our own look:
  - a fixed top bar with the videdoo logo at the left, a search field in the middle, and Messages, Notifications and an account menu (language TR/EN placeholder, theme toggle) at the right;
  - a left nav of about 280 px with icon plus label items (use the student sections from plan/08 as placeholders: Home, Find teachers, My lessons, My teachers, Notebook, Messages, Wallet, Settings); icons only below 1280 px and a drawer below 1024 px;
  - a center column of about 680 px max, centered, showing content as a stack of cards like a feed;
  - a right rail of about 320 px for side panels, hidden below 1280 px;
  - on phones a bottom tab bar instead of the left nav.
  The web hello page sits inside this shell, with a card that shows the Convex health.ping result and a few placeholder cards.
- Our own brand, never Facebook's: the videdoo name and a simple "V" logo mark, shadcn's neutral base with the indigo --brand accent from the mockups, rounded cards. No Facebook blue top bar, logo, icons or wording.
- Use only theme tokens (bg-background, text-foreground, bg-card, border, primary, muted, the brand token) and no hard-coded colors, so both themes work. Icons from lucide-react.
- Accessibility from day one (decision G6): semantic landmarks (header, nav, main, aside), keyboard-reachable controls with visible focus, aria labels on icon-only buttons, a skip-to-content link, contrast of at least 4.5:1 in both themes.

4. Container check (must pass before you call M0 done)
- pnpm install, pnpm lint, pnpm typecheck and pnpm test are green.
- Playwright opens the web hello page, sees the Convex result, switches the theme and finds the dark class on <html>, reloads and keeps the choice, and checks that the right rail is hidden at a 1024 px wide viewport.
- Playwright _electron launches the Linux build of the desktop app under xvfb-run, finds the window, finds window.desktopBridge, and confirms Node isn't exposed in the renderer.
- The Windows job in the workflow file is valid (it runs on GitHub, not here).
- If the container can't reach Convex or download Playwright's Chromium because of network limits, tell me exactly which host was blocked; test the page with the Convex query mocked meanwhile, and don't report that check as passed.

5. How to work
- Follow plan/01 and decisions.md exactly. If something in the plan is unclear or seems wrong, stop and ask me instead of choosing a different design. If the plan and a library's current docs disagree on how to set something up, follow the current docs and tell me what you changed.
- Use current stable versions and the official setup commands of each tool (shadcn, TanStack Start, electron-vite, Convex), checked against their docs, not from memory.
- Never put secret values in code or commits. Read variables from the environment; their names are in plan/01, Environments. Only VITE_ variables may reach the browser or the Electron renderer, and only public values get that prefix.
- Commit in small steps with clear messages, and run pnpm lint && pnpm typecheck && pnpm test before each commit.
- When the container check passes, open one pull request for M0 into main. In the PR description, list what was built, how to run it, anything you couldn't check here, and the manual Windows check from M0 for me (install the CI artifact, open the app, see the dark window).
- Stop after M0. Tell me what's next (M1) but don't start it.
```

