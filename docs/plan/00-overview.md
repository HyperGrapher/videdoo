# 00. Product overview

## What we're building

**videdoo** is a marketplace for 1-on-1 live language lessons.

- **Students** (18+) find a teacher, book trial, single or package lessons with **App Credits**, join lessons in the browser, and watch or download the recording for one week.
- **Teachers** apply, are approved by an admin, set availability and prices, and teach from a **Windows desktop app** (Electron) that composes the lesson video, records it, and uploads it to Cloudflare R2.
- **Admin** approves teachers, resolves disputes, manages commission campaigns and marks simulated payouts as paid.

Calls are **peer-to-peer WebRTC** with no paid media server (TURN relay only when a direct connection fails). Money is **simulated** in v1 through a double-entry ledger that real payments can plug into later.

UI languages: **Turkish and English** at launch, more later. Prices shown in **EUR, USD and TRY**.

## Surfaces

| Surface | Users | Tech |
|---|---|---|
| Web app | Students, teachers (everything except teaching), admin | TanStack Start, React, Tailwind, shadcn/ui |
| Student lesson room | Students | Same web app, `/lesson/:id` |
| Teacher studio | Teachers | Electron app (Windows), renderer built from shared React packages |
| Backend | All | Convex (database, functions, realtime, scheduled jobs, signaling) |

## Main flows (v1)

1. Teacher signs up → applies (Professional or Community) → admin approves → profile goes live.
2. Student signs up → fills in a short learning profile (language, level, goals) → tops up credits (simulated) → searches teachers → books a trial with a note to the teacher (credits to escrow).
3. Teacher accepts (or it expires after 48 h / at start) → reminders; the lesson appears in both people's calendar feeds.
4. Lesson: teacher opens the studio in the desktop app (or, if they prefer, in a browser tab: decisions W1 to W3); student joins in the browser. Program feed (slides, webcam, second camera, screen share, annotations, and the student's pen when the teacher allows it) + a shared notes document + chat + a lesson timer. On a weak connection either side can switch to audio only.
5. Lesson ends → recording uploads in the background (24 h deadline) → student can watch/download.
6. Confirm (student) or auto-confirm (24 h verified / 72 h otherwise) → teacher earns credits minus commission → review.
7. Teacher requests a payout (min 30 credits) → admin marks it paid.

## Out of scope for v1

Never: lessons on outside platforms like Zoom or Google Meet (decision L1).


Real payments and payouts; macOS desktop app; tablet companion page; group classes; recurring subscriptions; mobile apps; saved boards and board downloads; flashcards and drills; lesson transcripts and AI summaries; two-way Google Calendar sync (the one-way calendar feed is in v1); gift cards and referrals.

## How to read the plan

| Doc | Content |
|---|---|
| [01 Monorepo and stack](01-monorepo-and-stack.md) | Repo layout, packages, tooling, environments, working in Claude Code Web |
| [02 Data model](02-data-model.md) | Convex tables and indexes |
| [03 Lesson lifecycle](03-lesson-lifecycle.md) | States, timers, policies with the chosen numbers |
| [04 Credits and ledger](04-credits-and-ledger.md) | Ledger, currencies, commission, campaigns, penalties, payouts |
| [05 Call and studio](05-call-and-studio.md) | WebRTC, signaling, TURN, program feed, second camera, shared notes, screen-share-only |
| [06 Desktop app](06-desktop-app.md) | Electron app responsibilities, tray, bridge, packaging |
| [07 Recording, upload, playback](07-recording-upload-playback.md) | Recorder, background upload, deadline, retention, playback |
| [08 Web app](08-web-app.md) | Pages per role, admin panel, notifications, i18n |
| [09 Milestones](09-milestones.md) | Build order with acceptance criteria |
| [10 Starter CLAUDE.md](10-claude-md-template.md) | The CLAUDE.md to put in the monorepo |
| [First Claude Code prompt](claude-code-initial-prompt.md) | The message that starts the first build session (M0) |
| [11 Open questions](11-open-questions.md) | What's left for later |

Research and sources behind these choices are in [`../research/`](../research/). Decisions are in [`../decisions.md`](../decisions.md). Where research and plan differ, **the plan wins**.
