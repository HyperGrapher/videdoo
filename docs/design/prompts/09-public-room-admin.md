# Phase D9: public pages, lesson room restyle, admin

```
Read CLAUDE.md, docs/plan/05-call-and-studio.md, docs/plan/08-web-app.md, docs/progress/README.md, docs/progress/D8.md and docs/design/overhaul-spec.md first (section 10). The content reference is mockups/landing.html and mockups/lesson-room.html. Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D9.md. Don't change behaviour beyond what is listed. In packages/call this is a visual restyle only: no change to signaling, media, timers, recording, the student pen rules or the data channel.

1. Public shell (spec 10.1): top bar with Find a teacher, How it works, Become a teacher, TR/EN, Log in, Get started; Open app → /home for signed-in visitors; footer with terms, privacy, recording notice and the simulated-credits line.
2. Landing / (spec 10.1): hero with the stylised lesson card built from real components and sample data, language chips, proof line, How it works, six feature cards, Teach on Videdoo band, footer; hero stagger and chip sequence on first view.
3. Become a teacher /become-a-teacher: hero, Professional vs Community comparison, requirements checklist, steps, CTA to /teach/apply (sign-up first when signed out).
4. Lesson room restyle in packages/call (spec 10.2): top status strip (title, REC with live dot, timer pill with tones, connection quality with a word, Audio only, Rejoin), sliding banners (5-minute notice, weak connection), stage and tiles, floating dock with tooltips and labels, side panel tabs Notes · Notebook · Chat with an unread badge, phone sheet. Keep every existing test id and accessible name the call and keyboard e2e tests use.
5. Admin (spec 10.3): PageHeader and StatTiles on the overview, restyled tables (sticky header, row hover, density toggle), tabs + More from D1. No other admin changes.
6. Update public.spec.ts, call.spec.ts, studio.spec.ts and admin.spec.ts where selectors change; keep the axe checks in both themes. Strings in tr and en.
```
