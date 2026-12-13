# Phase D2: learning and teaching modes

```
Read CLAUDE.md, docs/plan/00-overview.md, docs/plan/08-web-app.md, docs/progress/README.md, docs/progress/D1.md and docs/design/overhaul-spec.md first (section 7 is this phase, plus 6.2 and 6.4). Work on `dev`, one commit per item, run `pnpm lint && pnpm typecheck && pnpm test` before each commit, and write docs/progress/D2.md. Don't change behaviour beyond what is listed.

A user can be both student and teacher. Give each role its own mode with its own navigation, so it's always clear which hat you're wearing. The mode comes from the route (/app = learning, /teach = teaching, /admin = admin); switching modes navigates, there is no separate global mode state.

1. Mode switcher. In the top bar (from 1024 px) add a pill "Switch to teaching" in student mode and "Switch to learning" in teacher mode, shown only when the user's roles include teacher. Below 1024 px it lives in the account menu and the phone Menu sheet. Admins also get an "Admin" entry in the account menu. Switching plays the mode-switch motion from spec §4.3 (tabs cross-fade, Teach chip scales in), shows a toast "You're in teaching mode" / "You're in learning mode", and announces it in a polite live region.

2. Account menu mode rows (spec §6.2 item 2): Switch row for teachers; "Become a teacher" (→ /become-a-teacher) for people without the teacher role; "Teacher application · In review" (→ /teach/apply) while an application is waiting (from teacherApplications.mine). In teacher mode the Wallet row becomes Earnings (→ /teach/earnings) with the available amount.

3. Remember the last mode. Write `videdoo.lastMode` to localStorage when a /app or /teach page renders. Add a `/home` route that sends people whose roles include teacher and whose last mode is teacher to /teach, everyone else to /app. Point sign-in's fallback redirect (only when there's no redirect param), the public top bar's "Open app" button and the public logo for signed-in people to /home. Sign-up still goes to /app/welcome.

4. Shared pages stay in the current mode:
   - Add /teach/settings rendering the same settings page inside the teacher shell (Learning profile section hidden, a Teaching section with links to Pricing and Calendar). The account menu's Settings goes to the current mode's settings route.
   - Signed-in /teachers and /teachers/:id render in the shell of the last mode (BrowseFrame), so "My public profile" from teacher mode doesn't jump to student mode.
   - The Messages icon goes to /app/messages or /teach/messages by mode (as today).

5. Crossing modes. When a notification or link opens a page of the other mode, show the toast "Switched to teaching" / "Switched to learning" once the new mode's page renders, so a mode change is never silent.

6. Other-mode dot. In student mode, show a small brand dot on the switch pill (and in the menu row) when the person has requests to answer as a teacher; in teacher mode, when they have a lesson as a student within the next hour. Use existing queries; give the dot an accessible label ("3 requests waiting in teaching").

7. Messages filter chips. For people with both roles, add chips All · Learning · Teaching above the conversation list, preselected to the current mode, filtering on the client using fields listConversations already returns. No backend change.

8. Non-teachers on /teach URLs: keep RoleGate's behaviour, but show it as an empty state with a "Become a teacher" action.

9. One-time "You're approved" toast in student mode after a teacher application is approved, with a Switch to teaching action (remember in localStorage that it was shown).

10. Tests and docs: unit tests for the /home redirect logic and the menu rows per role; e2e for switching modes as a teacher (pill, tabs change, URL, toast) and for a student seeing "Become a teacher"; update docs/plan/08-web-app.md (shell section and routes table with /home and /teach/settings). Strings in tr and en.
```
