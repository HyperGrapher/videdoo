# Phase D7: teacher dashboard, requests, lessons

```
Read CLAUDE.md, docs/plan/08-web-app.md, docs/plan/03-lesson-lifecycle.md, docs/plan/07-recording-upload-playback.md, docs/progress/README.md, docs/progress/D6.md and docs/design/overhaul-spec.md first (sections 9.1 to 9.3). The content reference is mockups/teacher-dashboard.html. Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D7.md. Don't change behaviour beyond what is listed: accept, decline, suggest-a-time, expiry and payout rules stay as they are; reuse the existing queries and mutations.

1. Teacher dashboard /teach (spec 9.1) with the dashboard layout: greeting with date and time zone, instant-booking status chip (links to the Calendar page), upload banner with progress (due and missed variants), setup checklist for new teachers (only steps with an existing data source), four KPI tiles, booking requests (up to 3, See all). Rail: Today timeline with Start / Open desktop app, Recordings, Earnings with Request payout. Keep data-testid="teach-home" on the page.
2. RequestCard component (spec 9.2) used by the dashboard and /teach/requests: student info and badges, learning profile, note quote, TimeInZones, price and commission line, CountdownRing for expiry, Accept / Suggest another time / Decline (ConfirmDialog with optional reason). Accepting collapses the card with Presence and shows a toast; expired requests fade out with a toast.
3. Requests /teach/requests: feed layout, filter chips All · Trials · Expiring soon, sorted by expiry, empty state.
4. Teacher lessons /teach/lessons (spec 9.3): same structure as the student lessons list with attendance and recording status and Start in desktop app inside the start window.
5. Micro-interactions: KPI number roll, accept collapse and "Lessons this week" increment, countdown tones, upload progress animation.
6. Loading, empty and error states for every card. Update the affected e2e specs (booking, recordings, teachers) and keep the axe checks in both themes. Strings in tr and en.
```
