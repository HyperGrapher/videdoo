# Phase D8: calendar, pricing, students, earnings, reviews, apply

```
Read CLAUDE.md, docs/plan/08-web-app.md, docs/plan/04-credits-and-ledger.md, docs/progress/README.md, docs/progress/D7.md and docs/design/overhaul-spec.md first (sections 9.4 to 9.10). Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D8.md. Don't change behaviour beyond what is listed: availability, price limits, commission and payout rules stay as they are.

1. Calendar /teach/availability (spec 9.4): settings strip (instant booking, minimum notice, buffer, time zone line), weekly hours drawn as a week grid with today's form controls in a side panel for adding and removing ranges (no drag-to-paint in this phase), exceptions list with an Add dialog, "How students see it" preview with a time zone select.
2. Pricing /teach/pricing (spec 9.5): price inputs with limits and "You earn" helpers from the shared commission code, package discounts, live preview of the booking rail as students see it (reuse the component from D5 read-only), "Listed in search" chip (keep data-testid="pricing-listed"), sticky Save bar when dirty.
3. Students /teach/students and /teach/students/:studentId (spec 9.6): searchable list, detail with learning profile header and tabs Notebook · Lessons, link to Messages.
4. Earnings /teach/earnings (spec 9.7): stat tiles, movements and payouts tables, Request payout card with ConfirmDialog stating the amount and the success check.
5. Reviews /teach/reviews (spec 9.8): summary with distribution bars, star filter chips, list, empty state.
6. Apply /teach/apply (spec 9.10): stepper wizard with progress and autosave indicator, upload progress and previews, status screens for submitted, approved and rejected. The wizard's steps, validation and uploads stay as they are.
7. Update teachers.spec.ts and any spec that reads these pages; keep the axe checks in both themes. Strings in tr and en.
```
