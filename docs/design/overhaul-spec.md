# Design and layout overhaul

Status: proposal, December 13, 2026 (colours updated the same day: blue-700 brand on the shadcn gray scale). Written from the mockups in [`mockups/`](../../mockups/index.html), the plan in [`docs/plan/08-web-app.md`](../plan/08-web-app.md), decisions U1/U2 and the code on `dev` at `fff1e23`. The phase prompts that implement it are in [`prompts/`](prompts/).

Goal: a premium SaaS web app with a Facebook-app feel (top bar with icon tabs, gray canvas, white rounded cards, avatars everywhere, quick inline actions), our own brand, clear separation between learning and teaching, and small, quiet motion everywhere.

Contents

1. [What changes and why](#1-what-changes-and-why)
2. [Where the app differs from the mockups today](#2-where-the-app-differs-from-the-mockups-today)
3. [Design tokens](#3-design-tokens)
4. [Motion](#4-motion)
5. [Shared components and patterns](#5-shared-components-and-patterns)
6. [App shell](#6-app-shell)
7. [Learning and teaching modes (the switcher)](#7-learning-and-teaching-modes-the-switcher)
8. [Pages: student mode](#8-pages-student-mode)
9. [Pages: teacher mode](#9-pages-teacher-mode)
10. [Pages: public, lesson room, admin](#10-pages-public-lesson-room-admin)
11. [States: loading, empty, error](#11-states-loading-empty-error)
12. [Accessibility and tests](#12-accessibility-and-tests)
13. [Phases](#13-phases)
14. [Decisions to confirm](#14-decisions-to-confirm)

---

## 1. What changes and why

| Today | After the overhaul | Why |
| --- | --- | --- |
| Left sidebar (280 px, icons below 1280 px, drawer below 1024 px) plus top bar with a search box | **No sidebar.** Top bar with 4 to 5 **icon tabs in the centre** (Facebook-style), a **More** menu for the rest, and the account menu at the right. Phones keep the **bottom tab bar** | The mockups already use a top-only frame; a sidebar takes 280 px from every page for 8 links |
| Search box in the top bar (goes to `/teachers?q=`) | Removed. Students reach search through the **Find teachers** tab; the search field lives on `/teachers` itself | Teachers never need it; for students the page with filters is the real search |
| `/app` and `/teach` already have separate shells (`AppFrame area="student"` and `area="teacher"`) but nothing ties them together, and Settings for teachers opens `/app/settings` in the student shell | A **mode switcher** ("Switch to teaching" / "Switch to learning") in the top bar and account menu; each mode has its own tabs, home and right-side pill; Settings, Messages and Notifications open inside the current mode | Prevents the "which hat am I wearing" confusion; same pattern as Airbnb hosting and Facebook profile switching |
| Student home: four plain cards (balance, packages, notifications, a dev health check) | Mockup home: next-lesson hero with countdown and Join, "Needs your attention", upcoming lessons, right rail (wallet, packages, my teachers, learning profile, calendar feed) | The mockup is the agreed content |
| Teacher home: one placeholder card | Mockup dashboard: upload banner, four KPI tiles, booking requests with countdowns, today's timeline, recordings, earnings | Same |
| Neutral shadcn theme with an indigo brand, white page, no motion beyond Base UI defaults | Blue-700 brand on the shadcn gray scale, gray canvas with white cards, a tuned token set (status colours, elevation, motion), and one motion library | "Premium" comes mostly from spacing, elevation, hierarchy and motion consistency |

Decision U2 (left nav) is **replaced** by this document's shell. Phase 1 updates `docs/decisions.md` (new decision U3) and `docs/plan/08-web-app.md#look-and-layout` in the same commit series, as `CLAUDE.md` requires.

Nothing in this overhaul changes business rules, money, lesson status, permissions or Convex mutations. Where a page needs data that no query returns yet, the spec says so and the page shows what exists; adding a read-only query is allowed only where a phase prompt lists it.

## 2. Where the app differs from the mockups today

| Page | Mockup | Current app | Gap |
| --- | --- | --- | --- |
| Student home `/app` | Next lesson hero, attention list, upcoming table, rail with wallet/packages/teachers/profile/calendar | Greeting, welcome banner, BalanceCard, PackagesCard, NotificationsCard, HealthCard | Large: rebuild |
| Find teachers `/teachers` | Filter column, rich horizontal cards with intro thumbnail, next free slots, price block | FilterForm card + TeacherCard list | Medium: restyle cards, filters as sticky column / sheet |
| Teacher profile `/teachers/:id` | Hero, video, sticky section tabs, availability week, reviews, sticky booking card | Cards stacked, BookingPanel inline | Medium |
| Booking `/app/book/:teacherId` | 3 numbered steps + summary rail with wallet check | BookingPanel on the profile page | Medium: move to its own page (see decision D4) |
| My lessons `/app/lessons` | (Not drawn; upcoming table on home) | LessonCard list + PackagesCard | Medium: tabs, day groups, compact rows |
| Lesson room `/lesson/:id` | Full-screen, top status strip, banners, dock, Notes/Notebook/Chat panel | CallRoom from `packages/call` | Restyle only, later phase |
| Lesson page after the lesson | Player with chat marks, notes, confirm/rate rail, clickable chat | LessonRecord / RecordingSection | Medium |
| My teachers `/app/teachers` | Card per teacher: next lesson, package, notebook stats, actions | One card with a list | Medium |
| Notebook `/app/notebooks/:teacherId` | Left list of notebooks + editor with presence | Index page and separate NotebookPage | Small to medium: two-pane |
| Wallet `/app/wallet` | Currency switch, simulated banner, 3 stat tiles, history table with filters, top-up rail | BalanceCard + history card, separate top-up page | Medium |
| Teacher dashboard `/teach` | Upload banner, KPIs, request cards, today, recordings, earnings | Placeholder | Large: rebuild |
| Messages, settings, availability, pricing, students, earnings, reviews, apply, admin | Not drawn | Functional cards | Restyle with the shared patterns in this spec |
| Landing `/` | Hero with lesson illustration, language chips, 3 steps, 6 features, teach CTA, footer | Simple cards | Medium |

## 3. Design tokens

All tokens live in `packages/ui/src/styles/globals.css` as CSS variables, exposed to Tailwind through `@theme inline`, so components keep using class names (`bg-card`, `text-muted-foreground`, `shadow-md`, `ease-out-soft`). No hard-coded colours in components (rule in `CLAUDE.md`). The desktop renderer imports the same file and stays dark only.

### 3.1 Colour

The brand colour is **Tailwind/shadcn `blue-700`** and every surface and text colour comes from the **shadcn `gray` base** (Tailwind's `gray` scale, slightly cool, replacing today's `neutral`). Status colours get soft variants, and a few semantic extras are added. Values are OKLCH (the exact Tailwind v4 values); the Tailwind name and hex in brackets are for orientation only.

**Surfaces and text (gray base):**

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | `oklch(0.967 0.003 264.542)` (gray-100, #f3f4f6) | `oklch(0.13 0.028 261.692)` (gray-950, #030712) | Page canvas behind cards (was white) |
| `--foreground` | `oklch(0.13 0.028 261.692)` (gray-950) | `oklch(0.985 0.002 247.839)` (gray-50) | Main text |
| `--card` / `--card-foreground` | `oklch(1 0 0)` (white) / gray-950 | `oklch(0.21 0.034 264.665)` (gray-900, #111827) / gray-50 | Cards, top bar, bottom tab bar |
| `--popover` / `--popover-foreground` | white / gray-950 | `oklch(0.278 0.033 256.848)` (gray-800, #1f2937) / gray-50 | Menus and popovers sit one step above cards in dark |
| `--muted`, `--secondary`, `--accent` | `oklch(0.967 0.003 264.542)` (gray-100) | `oklch(0.278 0.033 256.848)` (gray-800) | Hover fills, input backgrounds, icon buttons, secondary buttons (used inside cards, since gray-100 is also the canvas) |
| `--muted-foreground` | `oklch(0.446 0.03 256.802)` (gray-600, #4b5563) | `oklch(0.707 0.022 261.325)` (gray-400, #9ca3af) | Secondary text. Gray-600 rather than shadcn's gray-500 because gray-500 on the gray-100 canvas is 4.4:1, under AA |
| `--border` / `--input` | `oklch(0.928 0.006 264.531)` (gray-200, #e5e7eb) | `oklch(1 0 0 / 10%)` / `oklch(1 0 0 / 15%)` | Hairlines and input borders |
| `--primary` / `--primary-foreground` | `oklch(0.21 0.034 264.665)` (gray-900) / gray-50 | `oklch(0.928 0.006 264.531)` (gray-200) / gray-900 | shadcn's default (dark) button; brand buttons use `--brand` |
| `--ring` | `oklch(0.707 0.022 261.325)` (gray-400) | `oklch(0.551 0.027 264.364)` (gray-500) | Focus ring |

**Brand (blue-700):**

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--brand` / `--brand-foreground` | `oklch(0.488 0.243 264.376)` (blue-700, #1d4ed8) / white | same blue-700 / white | Brand fills: primary buttons, my chat bubbles, count badges, the logo mark. White on blue-700 is 6.7:1 |
| `--brand-hover` | `oklch(0.424 0.199 265.638)` (blue-800, #1e40af) | `oklch(0.546 0.245 262.881)` (blue-600, #2563eb) | Hover of brand buttons (darker on light, lighter on dark) |
| `--brand-emphasis` (new) | blue-700 | `oklch(0.707 0.165 254.624)` (blue-400, #60a5fa) | Brand as **text or line on a surface**: active tab icon and label, the moving tab indicator, links, the "new" dot. Blue-700 on gray-900 is only 2.3:1, so dark uses blue-400 (6.8:1) |
| `--brand-soft` / `--brand-soft-foreground` | `oklch(0.97 0.014 254.604)` (blue-50, #eff6ff) / `oklch(0.424 0.199 265.638)` (blue-800) | `oklch(0.282 0.091 267.935)` (blue-950, #172554) / `oklch(0.809 0.105 251.813)` (blue-300, #93c5fd) | Teach chip, active tab pill on phones, selected chips and rows, hero gradient start |
| `--teach` | same as `--brand` (decision D1) | same | Accent in teacher mode: no second hue, teacher mode is marked by the "Teach" chip |

**Status and extras:**

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--success` / `--success-soft` / `--success-soft-foreground` | `oklch(0.627 0.17 149)` / `oklch(0.962 0.044 157)` / `oklch(0.393 0.095 152)` | `oklch(0.696 0.17 162)` / `oklch(0.262 0.051 160)` / `oklch(0.845 0.143 164)` | Confirmed, uploaded, paid |
| `--warning` / `--warning-soft` / `--warning-soft-foreground` | `oklch(0.666 0.179 58)` / `oklch(0.962 0.059 95)` / `oklch(0.414 0.112 46)` | `oklch(0.769 0.188 70)` / `oklch(0.279 0.077 46)` / `oklch(0.879 0.169 91)` | Waiting, expiring, held |
| `--info-soft` / `--info-soft-foreground` | `oklch(0.977 0.013 236.62)` (sky-50) / `oklch(0.443 0.11 240.79)` (sky-800) | `oklch(0.293 0.066 243.157)` (sky-950) / `oklch(0.828 0.111 230.318)` (sky-300) | Neutral notices ("credits are simulated"). Sky, not blue, so a notice doesn't look like a selected brand item |
| `--destructive-soft` / `--destructive-soft-foreground` | `oklch(0.936 0.032 17)` / `oklch(0.444 0.177 26)` | `oklch(0.258 0.092 26)` / `oklch(0.808 0.114 19)` | Declined, failed, missed |
| `--live` | `oklch(0.637 0.237 25)` (red-500) | same | REC dot, "live now" |
| `--student-ink` | `oklch(0.546 0.245 262.881)` (blue-600) | `oklch(0.623 0.214 259.815)` (blue-500) | Student pen (decision S1, "Your ink is blue"). Only drawn on the board in the lesson room, so being close to the brand blue doesn't matter |

The mockups and today's `globals.css` still use the old indigo brand and the neutral scale; this table replaces both.

The `--sidebar-*` and `--chart-*` tokens move to the gray scale too (the sidebar ones can go once nothing uses them). Set `"baseColor": "gray"` in `packages/ui/components.json` so new shadcn components come in with gray.

Every text/background pair must reach 4.5:1 (3:1 for large text and UI parts) in both themes; the existing axe tests check this. Rule of thumb: brand as a **fill** uses `--brand`, brand as **text, icon or line** uses `--brand-emphasis`.

Status → tone map (one place, `packages/ui/src/lib/status-tone.ts`): `requested` → warning, `confirmed` → brand, `live` → live, `completed`/`confirmed by student` → success, `cancelled`/`declined`/`expired` → neutral muted, `issue`/`no-show` → destructive. Used by `StatusBadge` everywhere so a status has one colour app-wide.

### 3.2 Typography

Keep **Geist Variable** (already installed). Add `font-feature-settings: 'tnum'` through a `tabular` utility for times, money, counters.

| Token | Size / line height | Weight | Tracking | Use |
| --- | --- | --- | --- | --- |
| `text-display` | 40 / 44 | 650 | -0.025em | Landing hero |
| `text-title` | 28 / 34 | 650 | -0.02em | Page titles (`h1`) |
| `text-heading` | 20 / 28 | 600 | -0.015em | Hero card titles, section titles |
| `text-subheading` | 16 / 24 | 600 | -0.01em | Card titles (`h2`/`h3`) |
| `text-body` | 14 / 21 | 400 | 0 | Default UI text |
| `text-body-lg` | 15 / 22 | 400 | 0 | Feed-like reading text (notes, messages, about) |
| `text-small` | 13 / 18 | 400/500 | 0 | Meta lines, table cells |
| `text-caption` | 12 / 16 | 500 | 0 | Badges, timestamps |
| `text-overline` | 11 / 14 | 600 | 0.06em, uppercase | Section labels in menus and rails |

### 3.3 Radius, elevation, spacing, layout

- **Radius:** keep `--radius: 0.625rem`. Cards `rounded-2xl` (≈18 px), buttons and inputs `rounded-lg`, chips and avatars `rounded-full`, menus `rounded-xl`.
- **Elevation** (new variables, mapped to `shadow-xs` … `shadow-xl`):
  - light: `xs 0 1px 2px oklch(0 0 0 / 5%)`; `sm 0 1px 3px oklch(0 0 0 / 7%), 0 1px 2px oklch(0 0 0 / 4%)`; `md 0 4px 12px -2px oklch(0 0 0 / 8%), 0 2px 4px oklch(0 0 0 / 4%)`; `lg 0 12px 28px -6px oklch(0 0 0 / 14%)`; `xl 0 24px 48px -12px oklch(0 0 0 / 22%)`.
  - dark: shadows are barely visible, so elevation comes from a lighter surface plus a top inner highlight: `inset 0 1px 0 oklch(1 0 0 / 5%)` on cards, menus use `--popover`.
  - Use: cards `xs` at rest, `md` on hover when clickable; top bar `none` at scroll 0 and `sm` once the page scrolls; menus and popovers `lg`; dialogs `xl`.
- **Spacing:** 4 px grid. Page gutter 12 px (phone), 16 px (tablet), 24 px (desktop). Card padding 16 px (phone) / 20 px (desktop). Gap between cards 16 px; between sections 24 px.
- **Layout widths:**
  - Container `max-w-[1200px]` centred (from the mockups).
  - **Dashboard layout:** main column `minmax(0,1fr)` + right rail `340px`, gap 24 px; rail is `sticky top-[72px]`; below 1024 px the rail moves under the main column.
  - **Filter layout:** `260px` + `minmax(0,1fr)`; filters become a sheet below 1024 px.
  - **Feed layout:** single column `max-w-[680px]` (messages list pages, settings).
  - **Two-pane layout:** list `320px` + detail (messages, notebooks); one pane at a time below 768 px.
- **Z-index:** top bar 40, bottom tab bar 40, sticky sub-headers 30, popovers 50, dialogs 60, toasts 70, skip link 80.
- **Breakpoints:** Tailwind defaults (`sm 640`, `md 768`, `lg 1024`, `xl 1280`).

### 3.4 Iconography and imagery

- lucide-react, 20 px in tabs and icon buttons, 16 px inline, stroke 1.75 (set once in a small `Icon` wrapper or via CSS `--lucide-stroke-width`).
- Avatars: photo when `avatarKey` exists, else initials on a tinted background picked from the person's id (eight tints derived from tokens, not random colours).
- Language flags as emoji (as in the mockups), always next to the language name, never alone.

## 4. Motion

### 4.1 Library: Motion for React

Use **Motion** (`motion` package, `import { motion } from 'motion/react'`), added to `packages/ui`.

- Layout animations (`layoutId`) make the sliding active-tab indicator, segmented controls and list re-ordering trivial; CSS can't do shared-element moves.
- `AnimatePresence` animates elements as they leave (a request card collapsing after Accept, a toast closing), which CSS needs extra state for.
- `MotionConfig reducedMotion="user"` turns transforms off for people who ask for less motion, in one place.
- `LazyMotion` + `domAnimation` with the `m` component keeps the added bundle near 15 KB gzip.
- It's framework-agnostic React, so the web app, `packages/call` and the Electron renderer share it.

Keep **CSS transitions** (`tw-animate-css` and Base UI's `data-starting-style` / `data-ending-style`) for menus, popovers, dialogs, tooltips and hover states. Motion is for layout, presence and numbers. Don't add a second animation library.

### 4.2 Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--duration-instant` | 80 ms | Press feedback, colour on hover |
| `--duration-fast` | 150 ms | Hover lift, tooltip, menu item highlight |
| `--duration-base` | 220 ms | Menus, popovers, tab indicator, card enter |
| `--duration-slow` | 320 ms | Sheets, dialogs, page section enter |
| `--ease-out-soft` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entering things |
| `--ease-in-soft` | `cubic-bezier(0.55, 0, 1, 0.45)` | Leaving things (use shorter durations) |
| `--ease-in-out-soft` | `cubic-bezier(0.65, 0, 0.35, 1)` | Moving things |
| Spring `snappy` | `{ type: 'spring', stiffness: 500, damping: 38, mass: 0.8 }` | Tab indicator, toggles, chips |
| Spring `gentle` | `{ type: 'spring', stiffness: 260, damping: 30 }` | Cards entering, layout shifts |

The motion presets live in `packages/ui/src/motion/` (`transitions.ts`, `variants.ts`, `motion-provider.tsx`), so pages never write raw numbers.

### 4.3 Catalogue of micro-interactions

| Pattern | Where | Behaviour |
| --- | --- | --- |
| Press | All buttons, tabs, chips | `scale(0.97)` for `--duration-instant` on pointer down; no scale on keyboard activation |
| Hover lift | Clickable cards (teacher cards, my teachers, lesson rows) | `translateY(-1px)`, shadow `xs → md`, border slightly darker, 150 ms |
| Active tab indicator | Top bar tabs, segmented controls, settings sub-nav | 3 px `--brand-emphasis` bar under the active tab moves with `layoutId` and spring `snappy` |
| Count badge | Messages, notifications, requests tab | Pops in (`scale 0.6 → 1`, spring) when the count goes from 0 to more; number changes cross-fade |
| Number roll | Wallet balance, earnings, booking total, KPIs | Digits slide up/down on change (`AnimatedNumber`, 320 ms); instant under reduced motion |
| Card enter | Dashboard cards, lists | Fade + 6 px rise, 220 ms, stagger 30 ms for at most the first 8 items; only on first load, never on refetch |
| Presence collapse | Accept / decline a request, dismiss an attention item, remove a vocabulary row | Height and opacity to 0 with `AnimatePresence`, then a toast with Undo where the action allows it |
| Countdown | Next lesson hero, request expiry, notes edit window | Ring or chip that changes tone (neutral → warning under 1 h → destructive under 10 min); digits use tabular numbers |
| Live dot | REC, "live now", presence ("Anna is here") | Soft pulse 1.6 s; static under reduced motion |
| Skeleton shimmer | Loading cards | Gradient sweep 1.4 s; static gray under reduced motion; skeleton shows only after 150 ms so fast loads don't flash |
| Success | Booking sent, payout requested, lesson confirmed | Check mark path draws in 400 ms inside a soft success circle, plus a toast |
| Menus and popovers | Account menu, More menu, overflow menus | Scale 0.96 → 1 and fade from the trigger's origin, 180 ms; exit 120 ms |
| Sheet | Mobile menu, filter sheet, booking on phones | Slides from its edge, 320 ms, with backdrop fade |
| Mode switch | Switching learning ↔ teaching | Top bar tabs cross-fade (old out 120 ms, new in 220 ms with 4 px slide), the "Teach" chip next to the logo scales in, toast "You're in teaching mode" |
| Top bar scroll | All shells | Shadow fades in after 4 px of scroll |
| Focus | Everything | Focus ring appears instantly (never animated) |

Rules: animate only `transform` and `opacity` (plus `height` inside `AnimatePresence`); nothing longer than 400 ms except the skeleton loop and the live dot; no animation blocks input; no route transition animations beyond the card enter; respect `prefers-reduced-motion` through `MotionConfig` and the existing CSS rule in `globals.css`.

## 5. Shared components and patterns

New or reworked in `packages/ui` (Base UI primitives through shadcn where one exists, per `CLAUDE.md`). Each has a Vitest test for its accessible name/role and its states.

**Primitives to add** (shadcn Base UI variants): `skeleton`, `popover`, `dialog`, `progress`, `scroll-area`, `toggle-group` (segmented control), `radio-group`, `switch`, `collapsible`, `toast` (Base UI Toast, wrapped as `toast()` helper and `<Toaster />`), `preview-card` (hover card), `meter` (KPI rings).

**Primitives to restyle:** `button` (add `brand` and `soft` variants, `size="lg"` 44 px, press scale), `card` (rounded-2xl, padding tokens, `interactive` variant with hover lift), `badge` (tones from §3.1), `tabs` (underline variant with the moving indicator), `input`/`select`/`textarea` (muted fill, focus ring, inline error), `dropdown-menu` (rounded-xl, item height 36 px, icons 16 px, shortcut slot), `avatar` (sizes xs 24, sm 32, md 40, lg 56, xl 96; status ring; initials tint).

**Patterns** (`packages/ui/src/patterns/`):

| Component | Content |
| --- | --- |
| `PageHeader` | Title, optional subtitle (date and time zone, counts), right-side actions, optional breadcrumb above |
| `SectionCard` | Card with title, description, header action link ("See all"), body, optional footer |
| `StatTile` | Label, value (`AnimatedNumber`), sub-line, optional tone and trend; used in KPI rows of 3 or 4 |
| `EmptyState` | Icon in a soft circle, title, one sentence, primary action; sizes `inline` (inside a card) and `page` |
| `ErrorState` | Same shape as `EmptyState` with Retry; used inside cards and by the route error page |
| `StatusBadge` | Lesson/request/recording/payout status with the tone map |
| `PersonRow` | Avatar, name, meta line, trailing slot (badge, button, time) |
| `AvatarStack` | Up to 3 avatars overlapping, "+n" |
| `CountdownChip` / `CountdownRing` | Remaining time with tone thresholds, polite live region at 5 and 1 minutes where the plan asks for it |
| `MoneyText` | Credits with the display-currency approximation ("42 credits · ≈ ₺2,100"), tabular numbers |
| `TimeInZones` | "Tue, Dec 15 · 19:00 your time · 17:00 for Anna" |
| `AttentionItem` | Icon, title, one line with the deadline, primary and secondary actions |
| `SegmentedControl` | Toggle group with moving pill indicator |
| `FilterChips` | Scrollable chip row with selected state, "Clear" |
| `RatingStars` | Read-only and input variants, hover preview, keyboard arrows |
| `ProgressBar` | Packages, uploads, onboarding checklist |
| `Stepper` | Booking steps, apply wizard, welcome |
| `ConfirmDialog` | Destructive and money-moving confirmations with the amount in the title |
| `StickyActionBar` | Phone-only bottom bar for the page's main action (Book trial, Send request) |
| `AnimatedNumber`, `FadeIn`, `Stagger`, `Presence` | Motion wrappers using the presets |

## 6. App shell

One `AppShell` in `packages/ui/src/app-shell`, used by student, teacher and admin modes. `PublicShell` keeps its own top bar for signed-out visitors, restyled to match.

### 6.1 Top bar (all widths ≥ 768 px)

Height 60 px, `bg-card`, bottom border, fixed, shadow after scroll. Three zones:

| Zone | Content |
| --- | --- |
| Left (≈ 280 px) | Logo (links to the mode's home). In teacher mode a **"Teach" chip** (brand-soft) sits after the logo; in admin mode an **"Admin" chip** |
| Centre | **Primary tabs**: icon + label at ≥ 1280 px, icon only with a tooltip at 768–1279 px. Each tab is ~96 px wide (icon-only ~64 px) and 60 px tall; hover fills a rounded `bg-muted` pill inside the tab; the active tab has its icon and label in `--brand-emphasis` and the moving 3 px indicator at the bottom. A tab may carry a count badge. The last item is **More** (grid icon) when the mode has more destinations |
| Right | Mode pill (see §7), balance pill (wallet in student mode, available earnings in teacher mode; hidden below 1024 px, then it's in the menu), Messages icon button with unread badge, Notifications bell, account avatar menu |

Primary tabs per mode:

| Mode | Tabs | In **More** |
| --- | --- | --- |
| Student | Home `/app`, Find teachers `/teachers`, Lessons `/app/lessons`, My teachers `/app/teachers`, Notebooks `/app/notebooks` | — (no More) |
| Teacher | Dashboard `/teach`, Requests `/teach/requests` (badge = requests to answer), Lessons `/teach/lessons`, Calendar `/teach/availability`, Students `/teach/students` | Pricing, Earnings, Reviews, My public profile (`/teachers/:myProfileId`), and Download desktop app once a download link exists (there is no `/download` route yet) |
| Admin | Overview `/admin`, Applications, Issues, Payouts, Users | Lessons, Ledger, Reviews, Campaigns, Platform settings, Audit log |

Removed from navigation: **Settings** (account menu), **Wallet** (balance pill and account menu), **Messages** (top-bar icon), **Search** (gone; `/teachers` has its own search field).

The tab `<nav>` keeps the accessible name **"Main navigation"** (the current e2e tests use it); the More button is a menu button inside it.

### 6.2 Account menu

Opened from the avatar (40 px, photo or initials). Width 320 px, `rounded-xl`, `shadow-lg`.

1. **Header card**: avatar 48 px, display name, e-mail (muted), and in teacher mode "View public profile" link.
2. **Mode row**: "Switch to teaching" / "Switch to learning" with an arrows icon and a short sub-line ("Dashboard, requests and earnings"); for students without a teacher role: "Become a teacher" (→ `/become-a-teacher`), and while an application is waiting: "Teacher application · In review" (→ `/teach/apply`). Admins also see "Admin" here.
3. **Wallet** (student mode) or **Earnings** (teacher mode), with the balance on the right.
4. **Settings** (→ the current mode's settings route).
5. **Language**: submenu with TR / EN radio items (current value on the right of the row).
6. **Theme**: inline segmented control with Light / Dark / System icons (labels for screen readers).
7. **Sign out**.

### 6.3 Phones (< 768 px)

- Top bar 56 px: logo (+ mode chip), then bell and avatar at the right. No centre tabs, no messages icon (it's a tab).
- **Bottom tab bar** (already exists; keep it): five items, 64 px tall plus the safe-area inset, icon + short label, active item in `--brand-emphasis` with a small `--brand-soft` pill behind the icon.
  - Student: Home, Find, Lessons, Messages, Menu.
  - Teacher: Dashboard, Requests, Lessons, Messages, Menu.
  - Admin: Overview, Applications, Issues, Users, Menu.
- **Menu** opens a full-height sheet (Facebook's menu tab): a profile row, the mode switch as a large card, a grid of shortcuts (every destination that isn't a tab: My teachers, Notebooks, Wallet, Settings; for teachers Calendar, Students, Pricing, Earnings, Reviews), then language, theme and sign out.
- Content gets bottom padding for the bar, and the sheet and the bar respect `env(safe-area-inset-bottom)`.

### 6.4 Notifications and messages

- **Bell**: popover 380 px wide with tabs **All / Unread**, items as `PersonRow`s (actor avatar, one-line text, relative time, unread dot), "Mark all as read". Clicking an item opens its target; if the target belongs to the other mode, the app switches mode (§7.4). On phones the bell opens a full sheet.
- **Messages icon**: goes to the current mode's messages route (`/app/messages` or `/teach/messages`); the badge counts all unread conversations, since the inbox is shared.

### 6.5 Page frame

Below the top bar, pages pick one of the layouts in §3.3 through a `layout` prop on the route's frame (`dashboard`, `filter`, `feed`, `two-pane`, `wide`). The lesson room and the desktop studio don't use the shell.

## 7. Learning and teaching modes (the switcher)

### 7.1 Model

- A **mode** is `student`, `teacher` or `admin`. The mode comes from the route: `/app/*` is student, `/teach/*` is teacher, `/admin/*` is admin. There is no global mode state to get out of sync; the switcher navigates.
- Signed-in `/teachers/*` (search and profiles) is shared: it renders in the shell of the last mode (§7.3), so a teacher opening their own public profile from teacher mode stays in teacher mode. In teacher mode no tab is active there.
- Who sees the switcher: people whose `roles` include `teacher` (learning ↔ teaching). Admins get "Admin" as a third entry. People with only the student role see "Become a teacher" in the account menu and nothing in the top bar.
- Pages both modes need: **Messages** (`/app/messages`, `/teach/messages`, same component), **Settings** (add `/teach/settings`, the same page with teacher sections; plan/08 already lists it), **Notifications** (bell), **lesson pages** (full screen, no shell).

### 7.2 Mode pill (top bar, ≥ 1024 px)

- Student mode: an outline pill "Switch to teaching" with an arrows icon. If the teacher has requests to answer, a small brand dot with an accessible label ("3 requests waiting in teaching") sits on the pill.
- Teacher mode: "Switch to learning". If the person has a lesson as a student starting within the next hour, the dot shows there too.
- Below 1024 px the pill moves into the account menu and the phone Menu sheet.

### 7.3 Remembering the mode

- Store the last mode in `localStorage` under `videdoo.lastMode` whenever a `/app` or `/teach` page renders (decision D3).
- Add a redirect route `/home`: reads `lastMode`, sends teachers who last used teaching mode to `/teach`, everyone else to `/app`. Sign-in's fallback redirect (when there's no `redirect` param), the public top bar's "Open app" button and the logo on public pages for signed-in people go to `/home`. Sign-up keeps forcing `/app/welcome`.
- After a teacher application is approved, the next visit shows a one-time toast in student mode: "You're approved. Switch to teaching to set prices and availability" with a Switch button.

### 7.4 Switching

- Clicking the pill or menu row navigates to the other mode's home (`/teach` or `/app`), plays the mode-switch motion (§4.3) and announces the new mode in a polite live region.
- Opening a teacher-mode link while in student mode (from a notification, an e-mail, a message) simply lands in teacher mode; a toast says "Switched to teaching" so the change is never silent.
- A person without the teacher role who opens a `/teach` URL keeps today's `RoleGate` behaviour, restyled as an `EmptyState` with "Become a teacher".

### 7.5 Messages in two modes

The inbox lists conversations as student and as teacher together (`messages.listConversations`). For people with both roles, the conversation list gets filter chips **All · Learning · Teaching**, preselected to the current mode, filtered on the client from the fields the query already returns. No backend change.

## 8. Pages: student mode

For each page: purpose, layout, components top to bottom, states, micro-interactions, and the current difference.

### 8.1 Home `/app`

- **Purpose:** what's next and what needs me.
- **Layout:** dashboard (main + 340 px rail).
- **Main column:**
  1. `PageHeader`: "Good evening, Elif" (morning/afternoon/evening from the user's time zone), sub-line "Saturday, December 12 · Istanbul time".
  2. **First-run cards** (only when they apply): learning profile prompt (today's welcome banner, now a card with an illustration icon, "Add your goals" and "Skip"); with no lessons ever, a **"Book your first trial"** card with three teacher suggestions from search (avatar, language, trial price, Book trial).
  3. **Next lesson hero** (when a lesson is today or tomorrow): brand-soft gradient card; overline "Today 19:00"; `CountdownChip` "Starts in 12 min"; title "German with Anna Schmidt"; meta "50 min · Lesson 5 of your 10-lesson package · Topic: …"; note "The room opens 10 minutes before. This lesson is recorded."; actions **Join lesson** (brand, enabled from 10 minutes before; disabled with a tooltip until then) and **Test camera and mic** (outline, opens the device check). Teacher avatar 56 px on the right.
  4. **Needs your attention** (`SectionCard`, hidden when empty): `AttentionItem`s for: lesson waiting for confirmation (deadline "confirms by itself today at 19:50", Confirm and rate / Report a problem), request waiting for the teacher (held credits, reply window, Cancel request), recording ready (available until), package expiring within 14 days, issue answered. Sorted by deadline.
  5. **Upcoming lessons** (`SectionCard`, "Times in Istanbul (UTC+3)", "All lessons" link): up to 5 rows: date block, teacher `PersonRow`, language and length, `StatusBadge`, row action (Join, Details, Reschedule). Empty: `EmptyState` "No lessons booked" + Find a teacher.
- **Rail:** Wallet card (`MoneyText` balance, held amount, "Simulated in this version", Add credits); Packages (teacher, `ProgressBar` lessons left, expiry); My teachers (3 `PersonRow`s with next lesson and Book again, "See all"); Learning profile (languages with level chips, goals, Edit, "Teachers see this with your booking requests"); Calendar feed (Add to Google, Add to Outlook, Copy link, Reset link).
- **Removed from home:** the `HealthCard` (a developer check from M0). Move it to Settings → About as a small "Service status" line and update `app.spec.ts`.
- **Notifications card:** removed from home; the bell covers it.
- **Data:** `lessons.listMine`, `packages.listMine`, `wallet.summary`, `lessons.myTeachers`, `recordings` (ready ones), `calendar.feedInfo`, `users.me`. The attention list is built on the client from these.
- **Loading:** skeleton hero, three skeleton rows, rail skeletons. **Error:** per-card `ErrorState`.
- **Motion:** card enter with stagger; countdown ticks every second only in the last 10 minutes (every minute before); the Join button gets a soft brand glow pulse once it becomes active (static under reduced motion).

### 8.2 Find teachers `/teachers`

- **Layout:** filter (260 px column + results); student shell for signed-in people, public shell otherwise.
- **Header:** `PageHeader` "German teachers" with a language select inline in the title, sub-line "48 teachers · times shown in Istanbul time (UTC+3)"; a **search field** (name, specialty; replaces the old top-bar search, keeps `?q=`); sort `SegmentedControl` (Best match, Price, Rating, Starts soon) on desktop, a select on phones.
- **Filter column** (sticky, scrolls on its own): I want to learn; Teacher type (segmented: All, Professional, Community); Price range (two inputs + slider, "1 credit = €1 = $1 = ₺50"); Availability (time-of-day chips, weekday toggles, "Starts in the next 24 hours" switch); Specialties (chips); Also speaks (select); Clear filters. Phones: a "Filters (3)" button opens a sheet with a sticky "Show 48 teachers" footer.
- **Active filter chips** above the results with ×, animated in and out.
- **Teacher card** (horizontal on ≥ 768 px, stacked on phones): intro video thumbnail with duration and play icon (hover plays the muted preview on desktop if the video URL exists; never autoplays under reduced motion); name, type badge, flag and city, "New teacher" badge; rating line (stars, lessons, students, attendance); two-line bio; "Speaks" chips; **next free slots** chips in the viewer's time zone (clicking one opens booking with the slot preselected); price block (50-min price, approximation, 25-min price, trial price); **Book trial** (brand) and **Message** (outline). Whole card is clickable to the profile (stretched link, keep the current focus treatment the keyboard test relies on).
- **List end:** "Show more teachers" button with skeleton cards while loading.
- **States:** loading skeletons (3 cards); no results `EmptyState` with the active filters as removable chips and "Clear all"; error state.
- **Motion:** card hover lift; filter changes cross-fade the list (no jumpy reflow, `layout` on cards); count in the header rolls.

### 8.3 Teacher profile `/teachers/:id`

- **Layout:** main + sticky 340 px booking rail; on phones a `StickyActionBar` with the trial price and **Book trial**.
- **Main:** breadcrumb ("German teachers"); hero (avatar 96 px, name, type label, headline, stats line: rating with review count, lessons, attendance, usual reply time if known; "Teaches / Speaks" chips with levels); intro video player (16:9, rounded, poster); **section tabs** sticky under the top bar (About, Schedule, Reviews, Resume) with scroll-spy and the moving indicator; About (rich text, specialty chips); Availability (week grid in the viewer's zone, both zones named, week paging, legend, notice and booking-mode line); Reviews (average, 5-bar distribution, three reviews, "Show all"); Resume/credentials (professional teachers).
- **Booking rail:** length `SegmentedControl` (25 / 50 min); trial price; single price with approximation; packages chips (5 −3%, 10 −5% …) with "valid 6 months"; **Book a trial lesson** (brand), **Book a lesson** (outline), **Send a message** (ghost); policy note (free cancellation 24 h, recording kept 7 days). Below: stats card (lessons taught, attendance, recordings on time, teaching since).
- **States:** not found page restyled with `EmptyState`; own profile in teacher mode shows a "This is how students see you" banner with Edit pricing / Edit availability.
- **Motion:** price values roll when switching 25/50; section tabs indicator; review distribution bars grow on first view.

### 8.4 Booking `/app/book/:teacherId`

Plan/08 and the mockup put booking on its own page; today it's a panel on the profile (decision D4).

- **Layout:** main + sticky summary rail; phones show the summary as a collapsible bar above a `StickyActionBar`.
- **Steps** (numbered `Stepper` cards, all on one page, completed steps show a check):
  1. **Lesson type**: radio cards Trial ("One time with each teacher", price), Single, Package (sizes and discounts); length segmented 25 / 50.
  2. **Pick a time**: 7-day strip with previous/next week, slot chips grouped Morning / Afternoon / Evening in the student's zone; below the selection a `TimeInZones` line ("…19:00 your time is 17:00 for Anna"). Slots that became taken fade out with a note.
  3. **Tell Anna about you**: learning profile summary with Edit (opens the form in a dialog), optional note textarea with a counter.
- **Summary rail:** teacher `PersonRow`, lesson, when, booking mode (request with reply window / instant), total (`AnimatedNumber`), "Wallet after booking: 34 of 42 credits", explanation of the hold; insufficient balance turns the box warning-soft with "You need 6 more credits" and **Add credits** (keeps a return link). CTA **Send booking request** / **Book now** (enabled when steps 1–2 are done). Policy line.
- **Success:** the main column becomes a confirmation card with the success check animation, "Request sent to Anna. She has 24 hours to reply." and actions **View lesson**, **Add to calendar**, **Back to home**.
- **Errors:** slot taken while booking → inline error on step 2 with the slot list refreshed; any other error → toast plus inline message, the form keeps its values.

### 8.5 Lessons `/app/lessons`

- **Layout:** feed (680 px) or wide; tabs **Upcoming · Requests · Past · Cancelled** (underline tabs with counts).
- **List:** grouped by day with sticky day headers ("Today", "Tomorrow", "Tue, Dec 15"); each lesson is a compact row card: time block (start–end, tabular), teacher `PersonRow`, language · length · kind, `StatusBadge`, primary action (Join / Details / Confirm and rate), overflow menu (Reschedule, Cancel, Report a problem, Message teacher, Add to calendar). Past rows show a recording chip ("Recording until Dec 18") and a notes link.
- **Cancel / reschedule** open `ConfirmDialog`s that state the refund or fee in the title, using the same mutations as today.
- **Packages** move to the rail on wide screens (not a card above the list).
- **States:** per-tab `EmptyState` ("No past lessons yet"); skeleton rows.

### 8.6 Lesson page after the lesson `/lesson/:id` (finished state)

- **Layout:** main + 340 px rail (dashboard), inside the student shell rather than full screen once the lesson is over.
- **Header:** breadcrumb "Lessons"; title "German with Anna Schmidt"; meta "Friday, December 11 · 19:00–19:50 · Lesson 4 of 10 · Both joined"; `StatusBadge` ("Waiting for your confirmation").
- **Recording card:** player with chat marks as brand ticks on the timeline (hover shows the message), speed menu, "Available until Fri, Dec 18. Only you and Anna can watch it.", Download MP4, Delete recording (`ConfirmDialog`). Processing state with progress; expired state with `EmptyState`.
- **Lesson notes card:** editor, `CountdownChip` "Editable for about 1 more hour", "Add selection to notebook", Open notebook.
- **Rail:** "How was the lesson?" card (auto-confirm deadline, `RatingStars` input, optional comment, **Confirm lesson**, Report a problem); Lesson chat (click a message to seek; the active message highlights while the video plays).
- **Motion:** stars fill with a small spring on hover; confirmation shows the success check then collapses the card into a "Confirmed · ★★★★★" line.

### 8.7 My teachers `/app/teachers`

- **Layout:** wide; `PageHeader` "My teachers", sub-line, action **Find a new teacher**.
- **Grid** (2 columns ≥ 1024 px, 1 below): card per teacher: avatar 56 px, name, type badge, "German · 14 lessons together since September"; three key-value rows (Next lesson, Package with `ProgressBar` and expiry, Notebook "48 words · 3 homework"); actions **Book again** (brand), Notebook, Message.
- **Empty:** "No teachers yet. Your teachers appear here after your first lesson." + Find a teacher.

### 8.8 Notebooks `/app/notebooks` and `/app/notebooks/:teacherId`

- **Layout:** two-pane. Left list (320 px): notebooks as `PersonRow`s (teacher, language, last edit time), selected row brand-soft; note "One notebook per teacher. You both edit it…". Right: notebook header (title "German with Anna", saved indicator "Saved · last edit by Anna yesterday", presence avatars with live dot "Anna is here"), toolbar (sticky), sections Vocabulary (table: word, meaning, example, source chip "From lesson chat · Dec 11"), Corrections (wrong → right with explanation), Homework (checklist with due dates, overdue in warning tone).
- **Phones:** list page → detail page with a back button and slide transition.
- `/app/notebooks` on desktop opens the most recently edited notebook in the right pane; with none, `EmptyState`.

### 8.9 Messages `/app/messages` (and `/teach/messages`)

- **Layout:** two-pane, full height below the top bar (no page scroll; panes scroll).
- **List pane:** title "Messages", filter chips (All · Learning · Teaching, dual-role people only), search within conversations (client-side over loaded names and previews), conversation rows (avatar, name, last message preview, relative time, unread bold + brand dot, blocked state muted).
- **Thread pane:** header (avatar, name, role/language line, "View profile", overflow menu with Block and Report); messages as bubbles (mine brand, theirs muted), grouped by sender within 5 minutes, day separators, timestamps on hover/focus; contact-filter notice as an info-soft inline banner on blocked messages; composer: auto-growing textarea, Enter sends, Shift+Enter new line, counter appears near the 2000 limit, send button scales in when there's text; a person who can't write sees the reason instead of the composer (as today).
- **States:** no conversations `EmptyState` ("Message a teacher from their profile"); no conversation selected → illustration and hint; loading skeleton bubbles.
- **Motion:** new message slides up 8 px and fades in; list re-orders with `layout`.

### 8.10 Wallet `/app/wallet` and top-up

- **Layout:** dashboard.
- **Main:** `PageHeader` "Wallet", sub-line "Credits pay for lessons and packages. 1 credit = €1 = $1 = ₺50.", currency `SegmentedControl` (EUR / USD / TRY, saves the display currency as today); info-soft banner "Credits are simulated in this version…"; three `StatTile`s (Available with approximation, Held for booked lessons with "1 request waiting", In packages); **History** `SectionCard` with filter tabs (All, Lessons, Top-ups, Refunds) and a table (date, description, credits signed and coloured, balance); phones show history as a list.
- **Rail:** Add credits (amount chips 25 / 50 / 100 / 200 with approximations, Other amount, **Add 50 credits**); Packages with Extend.
- **Top-up `/app/wallet/top-up`:** keep the page for the checkout flow, restyled as a centred card with the amount, the simulated notice and the success animation; the rail's Add credits goes there with the amount preselected.
- **Motion:** balance rolls after a top-up; new history row highlights for 2 s.

### 8.11 Settings `/app/settings` (and `/teach/settings`)

- **Layout:** sub-nav (220 px, sticky; on phones a select at the top) + feed column.
- **Sections:** Account (name, e-mail read-only, avatar), Preferences (language, time zone, display currency, theme), Notifications (e-mail switch, as today), Calendar feed (URL with Copy, Google, Outlook, Reset link with `ConfirmDialog`), Learning profile (student settings only), Teaching (teacher settings only: links to Pricing and Calendar; for non-teachers "Become a teacher"), About (version, service status line from the old HealthCard).
- **Saving:** each section saves on its own; a toast confirms; dirty sections show "Unsaved changes" with Save and Discard.

### 8.12 Welcome `/app/welcome`

Centred card (max 560 px) with a `Stepper` (Languages → Level → Goals), progress bar, Back / Continue, "Skip for now". Finishing plays the success check and goes to `/app`.

## 9. Pages: teacher mode

### 9.1 Dashboard `/teach`

- **Layout:** dashboard.
- **Main column:**
  1. `PageHeader`: "Hallo, Anna" (greeting in the teacher's UI language), sub-line "Saturday, December 12 · Berlin time (UTC+1)"; right side an **Instant booking** switch chip showing the current state (links to the Calendar page setting; doesn't change it inline unless the existing mutation is reused as-is).
  2. **Upload banner** (when a recording is uploading or due): warning-soft when due today, with progress bar, "72% · 1.4 GB of 1.9 GB · about 6 minutes left", "Keep the desktop app open until it finishes". Missed upload → destructive-soft with what happens next.
  3. **Setup checklist** for newly approved teachers (until done or dismissed): set prices, set weekly hours, install the desktop app and pass the tech check, add slides; `ProgressBar` "2 of 4 done"; each step links to its page. Derived from existing data (pricing set, availability set, tech check result where a query already returns it; a step with no data source is left out rather than guessed).
  4. **KPI row** (4 `StatTile`s): Requests to answer (count, "Oldest expires in 5 h"), Lessons this week ("4 today"), Available to pay out (credits, "46 held until lessons are confirmed"), Recordings on time (%, "Last 90 days").
  5. **Booking requests** (`SectionCard` "Accept or decline before they expire. Credits go back to the student if a request expires."): `RequestCard`s (see 9.2), oldest expiry first, max 3 with "See all requests".
- **Rail:** **Today** timeline (time, student `PersonRow`, length · level · topic, Start / Confirmed; the next lesson highlighted; "Lessons start in the Videdoo desktop app for Windows" + **Open desktop app**); **Recordings** (uploading / uploaded / due, with progress); **Earnings** (available, minimum payout note, **Request payout**, History link).
- **Data:** `lessons.listTeaching`, `recordings.myPending`, `recordings.onTimeStats`, `payouts.mine`, `availability.getMine`, `teachers.mine`, `teacherApplications.mine`.
- **Empty states:** no requests → "You're all caught up" with "Share your profile" (copies the public profile link); no lessons today → "No lessons today" + next lesson date.
- **Motion:** KPI numbers roll on load; accepting a request collapses its card and increments "Lessons this week".

### 9.2 Requests `/teach/requests`

- **Layout:** feed (680 px) with filter chips **All · Trials · Expiring soon** and sort by expiry.
- **RequestCard:** student avatar and name, badges (Trial, New student), location and "joined 3 days ago" or "12 lessons with you"; learning profile block (language, self-rated level, goals, also speaks); the student's note as a quote; proposed time with `TimeInZones` ("Sun, Dec 13 · 10:00–10:50 · 11:00–11:50 for Mert (Istanbul)"); price line ("8 credits · 0% commission on trials" or "22 credits · you earn 17.82 (19%)"); `CountdownRing` "Expires in 5 h"; actions **Accept** (brand), **Suggest another time** (outline), **Decline** (ghost, `ConfirmDialog` with optional reason). Same mutations as today.
- **States:** empty "No requests right now"; expired requests fade out with a toast "Request from Mert expired; credits went back".

### 9.3 Lessons `/teach/lessons`

Same structure as the student list (8.5) with teacher fields: tabs Upcoming · Past · Cancelled; rows add attendance (both joined / student late / no-show) and recording status (Recording · Uploading 72% · Uploaded · Missed) and the primary action **Start in desktop app** (deep link) when the lesson is within its start window.

### 9.4 Calendar `/teach/availability`

- **Layout:** wide.
- **Header strip** (card): Instant booking switch, Minimum notice select, Buffer between lessons select, time zone line ("Your hours are in Berlin time").
- **Weekly hours:** week grid (days as columns, 30-minute rows from 06:00 to 24:00, scrollable), existing ranges drawn as brand-soft blocks with handles; editing uses today's form controls in a side panel (add range, remove) so the saving logic doesn't change. Drag-to-paint is a later improvement (not in this overhaul).
- **Exceptions:** list of dates off / extra hours with Add (dialog) and remove.
- **Preview:** "How students see it" small week preview in a chosen time zone (select).

### 9.5 Pricing `/teach/pricing`

- **Layout:** main + rail.
- **Main:** 25-min and 50-min price inputs with the platform limits under each, trial prices, package discounts (5/10/15/20 with percent inputs or steppers); inline validation (as today); "You earn" helper under each price using the commission rules already in shared code.
- **Rail:** live **preview** of the booking card exactly as students see it (reuse the profile's booking rail component in a read-only mode); "Listed in search" status chip (the e2e test checks `pricing-listed`).
- **Saving:** sticky Save bar appears when the form is dirty.

### 9.6 Students `/teach/students` and `/teach/students/:studentId`

- **List:** search field (client-side), cards or rows: avatar, name, language and level chip, lessons together, next lesson, last lesson date, actions Notebook / Message.
- **Detail:** header (avatar, name, location and local time, learning profile with goals), tabs **Notebook** (the shared notebook, same component as the student's) · **Lessons** (past and upcoming with this student) · link to Messages.

### 9.7 Earnings `/teach/earnings`

- **Layout:** dashboard.
- **Main:** three `StatTile`s (Available, Held until confirmed, Paid out this month); **Movements** table with filters; **Payouts** history with `StatusBadge`s.
- **Rail:** **Request payout** card (minimum 30 credits, amount input defaulting to available, `ConfirmDialog` stating the amount, success check), simulated-payout notice.

### 9.8 Reviews `/teach/reviews`

Summary card (average large, stars, count, 5-bar distribution), filter chips by stars, review list (student name and initial, lessons count, date, text). Empty: "No reviews yet. Reviews appear after confirmed lessons."

### 9.9 Settings `/teach/settings`

The shared settings page (8.11) in the teacher shell with the Teaching section and without Learning profile.

### 9.10 Apply `/teach/apply` (student mode, since the person isn't a teacher yet)

Wizard with a left `Stepper` (Type, Languages, Photo, Intro video, About, Specialties, Credentials, Tech check), progress bar, autosave indicator, Back / Continue; status screens (submitted, approved, rejected with reason) as centred cards with an icon, one paragraph and the next action. Upload steps show progress and preview.

## 10. Pages: public, lesson room, admin

### 10.1 Public shell, landing `/`, become a teacher `/become-a-teacher`

- **Public top bar:** logo, links (Find a teacher, How it works, Become a teacher), TR/EN switch, Log in (ghost), Get started (brand); signed-in visitors see **Open app** (→ `/home`).
- **Landing** (mockup content): hero with eyebrow "Live 1-on-1 lessons, right in your browser", display title, sub-text, language chips with flags, rating proof line, and on the right a stylised lesson card (board with "Der, die oder das?", two video tiles, "Recorded" and "Added to notebook" chips) built from real components with sample data; **How it works** (3 numbered steps); **Features** (6 cards with icons: recorded lessons, one notebook per teacher, write on the board, works on a weak line, in your calendar, fair for both sides); **Teach on Videdoo** band with Become a teacher / See the studio; footer (terms, privacy, recording notice, simulated credits note).
- **Motion:** hero elements fade-rise with stagger; the lesson card's chips appear one after another once; feature cards lift on hover.
- **Become a teacher:** hero, Professional vs Community comparison cards, requirements checklist, steps, CTA to `/teach/apply` (sign-up first if signed out).

### 10.2 Lesson room `/lesson/:id` (live) and the web studio

Lives in `packages/call`; it isn't part of the shell. Restyle to the mockup without touching call logic:

- **Top strip:** logo, lesson title and "Lesson 5 of 10 · 19:00–19:50", REC indicator with live dot, timer pill (time left, warning tone at 5 min, destructive at 1 min), connection quality with a word (Good / Weak / Poor), Audio only toggle, Rejoin.
- **Banners** under the strip (slide down): 5-minute notice (Dismiss), weak connection (Switch to audio only).
- **Stage:** program feed with rounded corners on a near-black background; teacher camera tile and self-view tile (draggable corner on desktop is a later improvement); "Your teacher let you draw. Your ink is blue." chip when the pen is on.
- **Dock** (bottom centre, floating, `rounded-2xl`, `shadow-lg`): Mute, Camera, Pen (only when allowed), Notes large, then Leave (destructive) apart; every button has a tooltip and a visible label on hover/focus; "Teacher didn't come" appears only in the no-show window.
- **Side panel** (360 px): tabs Notes · Notebook · Chat with unread badge on Chat; collapses to a sheet on phones.
- The room stays full screen and keeps its dark-first look in both themes (video UI reads best on dark); decision D2 doesn't apply here.

The desktop studio (Electron, dark only) gets the token update automatically through `globals.css`; its layout overhaul is out of scope for these phases.

### 10.3 Admin

Admin is internal: apply the shell (tabs + More), tokens, `PageHeader`, `StatTile`s on the overview, and restyled tables (sticky header, row hover, density toggle). No page redesign beyond that.

## 11. States: loading, empty, error

- **Loading:** Convex `useQuery` returns `undefined` while loading. Each card renders its own skeleton of the same shape (no full-page spinners). Skeletons appear after 150 ms; content replaces them with a 150 ms fade.
- **Empty:** every list has an `EmptyState` with one sentence and one action; copy in both `tr` and `en`.
- **Error:** card-level `ErrorState` with Retry where a query can fail on its own; the route error page (`route-error.tsx`) uses the page-size `ErrorState` with Reload and Go home, and keeps reporting to Sentry as today. Not-found uses the page-size `EmptyState`.
- **Optimistic UI:** only where today's code already does it; the overhaul doesn't add optimistic writes to money or lesson status.
- **Toasts:** confirmations of actions (saved, sent, copied, switched mode), bottom-right on desktop, bottom-centre above the tab bar on phones, 4 s, pause on hover, max 3 visible, polite live region.

## 12. Accessibility and tests

- Keep WCAG 2.2 AA (decision G6): focus rings on every new control, accessible names for icon-only tabs (the label stays in the DOM as `sr-only` when hidden visually), tooltips aren't the only label, 24 × 24 px minimum targets, no colour-only status (badges have words).
- The top tabs are links inside `<nav aria-label="Main navigation">` with `aria-current="page"`; More and the account menu are Base UI menus; the mode switch announces the new mode.
- Reduced motion: `MotionConfig reducedMotion="user"` plus the existing CSS rule.
- Every phase keeps `pnpm lint && pnpm typecheck && pnpm test` green and updates the e2e specs whose selectors change. Known ones: `app.spec.ts` (nav contents, health check), `wallet.spec.ts` (nav link to Wallet), `teachers.spec.ts` (top-bar search box), `messages.spec.ts` (`messages-link` test id: keep it), `keyboard.spec.ts` (tab order), and the axe checks in both themes.
- Keep existing `data-testid`s unless a prompt says otherwise; add new ones for new interactive parts.

## 13. Phases

Each phase is one Claude Code Web session working on `dev`, one commit per item, ending with a progress doc in `docs/progress/` (`D1.md` … `D10.md`) and a pull request from `dev` to `master` as in the working agreement.

| Phase | Prompt | Scope |
| --- | --- | --- |
| D1 | [01-foundation-and-top-navbar.md](prompts/01-foundation-and-top-navbar.md) | Tokens, Motion, primitives restyle, top navbar shell (no sidebar, no search), account menu, phone tab bar and Menu sheet, decision U3 and plan update |
| D2 | [02-role-modes.md](prompts/02-role-modes.md) | Mode switcher, `/home` redirect and last mode, `/teach/settings`, Become a teacher / application rows, mode-crossing links, messages filter chips |
| D3 | [03-shared-patterns.md](prompts/03-shared-patterns.md) | Pattern components (§5), skeletons, empty/error states, toasts, route error page |
| D4 | [04-student-home-and-lessons.md](prompts/04-student-home-and-lessons.md) | Student home, Lessons, lesson page after the lesson |
| D5 | [05-discovery-and-booking.md](prompts/05-discovery-and-booking.md) | Find teachers, teacher profile, booking page |
| D6 | [06-student-pages.md](prompts/06-student-pages.md) | My teachers, Notebooks, Messages, Wallet and top-up, Settings, Welcome |
| D7 | [07-teacher-dashboard-requests-lessons.md](prompts/07-teacher-dashboard-requests-lessons.md) | Teacher dashboard, Requests, Lessons |
| D8 | [08-teacher-pages.md](prompts/08-teacher-pages.md) | Calendar, Pricing, Students, Earnings, Reviews, Apply |
| D9 | [09-public-room-admin.md](prompts/09-public-room-admin.md) | Landing, Become a teacher, public shell, lesson room restyle, admin restyle |
| D10 | [10-polish-pass.md](prompts/10-polish-pass.md) | Motion and consistency audit, dark theme pass, phone pass, accessibility pass, screenshots |

D1 must come first and D3 before the page phases; D4–D9 can follow in any order after D3, but the order above keeps the most-used pages first.

## 14. Decisions to confirm

Defaults are used in the prompts unless you change them.

| # | Question | Default (recommended) |
| --- | --- | --- |
| D1 | Should teacher mode use a different accent colour? | No. Same blue-700 brand everywhere; teacher mode is marked by the "Teach" chip next to the logo, its own tabs and the earnings pill. A second hue makes the brand weaker and doubles the contrast work |
| D2 | Gray page canvas with white cards (Facebook-like) or white page? | Settled (Dec 13): gray-100 canvas with white cards in light, gray-950 canvas with gray-900 cards in dark (§3.1) |
| D3 | Remember the last mode per device or on the account? | Per device (`localStorage`), no schema change. Moving it to the user record later is one field |
| D4 | Booking on its own page `/app/book/:teacherId` (mockup and plan) or keep the panel on the profile? | Own page. The profile's rail buttons link to it with the length, kind and slot preselected |
| D5 | Admin layout | Same top bar with tabs + More, no sidebar, so there is one shell |
