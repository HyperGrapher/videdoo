# Phase D6: my teachers, notebooks, messages, wallet, settings, welcome

```
Read CLAUDE.md, docs/plan/08-web-app.md, docs/progress/README.md, docs/progress/D5.md and docs/design/overhaul-spec.md first (sections 8.7 to 8.12). The content reference is mockups/my-teachers.html, mockups/notebook.html and mockups/wallet.html. Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D6.md. Don't change behaviour beyond what is listed.

1. My teachers /app/teachers (spec 8.7): card grid with next lesson, package progress and expiry, notebook stats, Book again (links to the booking page), Notebook, Message; empty state.
2. Notebooks (spec 8.8): two-pane layout with the notebook list and the editor, saved indicator and presence; /app/notebooks opens the most recently edited notebook on desktop; list → detail with a back button on phones. The editor and its sync stay as they are.
3. Messages (spec 8.9), shared by /app/messages and /teach/messages: two-pane full-height layout, conversation rows, thread header with Block and Report in a menu, grouped bubbles with day separators, contact-filter notice, auto-growing composer (Enter sends, Shift+Enter new line, counter near 2000). Keep the existing limits, filter and block rules. Keep the mode filter chips from D2.
4. Wallet /app/wallet and /app/wallet/top-up (spec 8.10): currency segmented control (saves the display currency as today), simulated-credits banner, three stat tiles, history with filter tabs (table on desktop, list on phones), Add credits rail with amount chips that open the top-up page with the amount preselected, restyled top-up page with the success animation.
5. Settings (spec 8.11) for /app/settings and /teach/settings: sub-nav + sections (Account, Preferences, Notifications, Calendar feed, Learning profile or Teaching, About with the service status line), per-section save with toasts and an unsaved-changes bar, Reset link behind a ConfirmDialog.
6. Welcome /app/welcome (spec 8.12): centred stepper card, progress, Skip for now, success check, then /app.
7. Update messages.spec.ts, notes.spec.ts, wallet.spec.ts and the settings parts of app.spec.ts; keep the axe checks in both themes. Strings in tr and en.
```
