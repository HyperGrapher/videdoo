# 04. Credits and ledger

Simulated in v1. The design is the same one real payments will use; only top-up and payout change later.

## Units and currencies

- **1 credit = 100 credit cents.** Every amount in the database is an integer in credit cents.
- Display currencies (config, admin-editable): **1 EUR = 1 credit, 1 USD = 1 credit, 50 TRY = 1 credit**.
- Prices are set and stored in credits. The UI shows the user's display currency, e.g. "20 credits (€20 · $20 · ₺1,000)". Conversion is a pure function in `packages/shared/currency.ts`.
- **Simulated top-up** packs: 10, 25, 50, 100 credits, shown in the user's currency (e.g. ₺500 for 10 credits). A fake checkout page always succeeds; a dev-only switch simulates a failure.

## Prices and teacher types

| | Professional | Community |
|---|---|---|
| Needs | Credentials uploaded and checked by admin | Native or C2 speaker |
| Price limits per lesson | 10–120 credits | 5–120 credits |

Teachers set prices for 25 and 50 min lessons and optional trial prices. Limits are config values and apply per lesson, whatever the length (decision A5).

Packages: 5, 10, 15 or 20 lessons of one duration with one teacher. The teacher sets a discount % per size. Packages expire 6 months after purchase; reminders at 30 and 7 days; teacher or student can extend once by up to 3 months (config).

## Commission

Default rates (basis points, admin-editable):

| Booking | Rate |
|---|---|
| Trial | 0% |
| Single | 21% |
| 5-pack | 19% |
| 10-pack | 17% |
| 15- and 20-pack | 15% |

**Campaigns** (optional; decision A2): admin creates a campaign in the admin panel with a name, a date range, who it targets and its own rates. Targeting:

- **New teachers:** the teacher's `registeredAt` is within N days of the booking.
- **New students:** the student's `registeredAt` is within N days of the booking.
- **Both:** set both limits; a booking qualifies only when both match. For "either one", create two campaigns.

A new-student campaign lowers the commission on that student's bookings, so the teacher earns more from a new student. That's an incentive for teachers to take new students; the student pays the teacher's normal price. A student-side discount (platform-funded credits) is a later option, not in v1.

At booking time, `pickCommissionRate({ teacher, student, kind, now, campaigns, settings })` (pure function in `packages/shared/policy.ts`) picks the lowest applicable rate, default or campaign. The rate and `campaignId` are **snapshotted on the lesson/package**, so later changes don't affect booked lessons.

## Accounts

| Account key | Meaning |
|---|---|
| `student:<userId>:wallet` | Spendable credits |
| `package:<packageId>` | Prepaid package value |
| `escrow:<lessonId>` | Held for one lesson |
| `holdback:<lessonId>` | 5% of the price held until the recording is settled |
| `teacher:<userId>:wallet` | Earned, withdrawable |
| `payout:<payoutId>` | Requested, not yet paid |
| `platform:revenue` | Commission and penalties |
| `platform:promo` | Goodwill credits, trial refunds |
| `clearing:simulated` | The outside world in v1 (later `clearing:<provider>`) |

## Transactions

Every transaction has entries that **sum to zero**, an `idempotencyKey`, and is written in the same Convex mutation as the business change. Balances are cached on `ledgerAccounts` and updated in that mutation. Wallet balances can't go below zero (checked in the mutation).

Example: single 50-min lesson at 20 credits (2000), commission 21%.

| Event | Entries |
|---|---|
| `topup` | `clearing:simulated` −2500, `student wallet` +2500 |
| `escrow_hold` (book) | `student wallet` −2000, `escrow` +2000 |
| `escrow_release` (completed) | `escrow` −2000, `teacher wallet` +1480, `holdback` +100, `platform:revenue` +420 |
| `holdback_release` (recording uploaded by the deadline) | `holdback` −100, `teacher wallet` +100 |
| `holdback_penalty` (deadline missed) | `holdback` −100, `platform:revenue` +100 |
| `escrow_refund` (cancel/decline/expire/teacher no-show) | `escrow` −2000, `student wallet` +2000 |
| `package_purchase` (10 × 18.00) | `student wallet` −18000, `package` +18000 |
| `package_book` | `package` −1800, `escrow` +1800 |
| `package_expire` | re-price completed lessons at the single price (difference from `package` to teacher/platform at the snapshotted rates), rest of `package` → `student wallet` |
| `issue_split` (partial refund 50%) | `escrow` −2000, `student wallet` +1000, then release the remaining 1000 as above |
| `payout_request` | `teacher wallet` −5000, `payout` +5000 |
| `payout_paid` | `payout` −5000, `clearing:simulated` +5000 |
| `payout_reject` | `payout` −5000, `teacher wallet` +5000 |
| `admin_adjust` | any accounts, with `reason` and `actorId` |

**Implementation notes (M2).** `postTransaction` in `packages/backend/convex/lib/ledger.ts` is the only writer. Wallets, packages, escrow, holdback, payout and `platform:revenue` can never go below zero; only `clearing:*` and `platform:promo` can. The browser sends one key per top-up attempt (ledger key `topup:<userId>:<key>`). `npx convex run ledger:verify` re-adds the ledger and reports anything that does not balance.

### Missed recording deadline (5% cut)

- At escrow release, **5% of the lesson's gross price** goes to `holdback:<lessonId>` instead of the teacher wallet.
- When the recording becomes `ready` before `dueAt` → `holdback_release`.
- When `dueAt` passes without a ready recording → `holdback_penalty` (platform keeps it) and the teacher's on-time upload metric drops. A late upload is still accepted and shown to the student, but the 5% isn't returned.
- If escrow hasn't been released yet when the deadline passes (e.g. lesson in issue), the holdback is taken when it is released.
- **As built (M11):** `settleHoldback` (`packages/backend/convex/lib/holdback.ts`) does all of this and is safe to call any number of times: on-time ready → `holdback_release`; `missed`, or ready but late → `holdback_penalty`; otherwise nothing. The deadline job and `completeUpload` call it. M13's escrow release must call it right after it moves the 5% into `holdback:<lessonId>`.
- Trials (0% commission) and no-show-student lessons follow the same rule; a teacher no-show is refunded in full, so there's no holdback (decisions 17 and A1).

### Rounding

`splitLessonPrice(price, rateBp, holdbackBp)` in `packages/shared/money.ts`:
- `commission = floor(price × rateBp / 10000)`
- `holdback = floor(price × holdbackBp / 10000)`
- `teacher = price − commission − holdback`

Unit-test this exhaustively; it's the only place money is split.

## Payouts (simulated)

- Teacher requests a payout of at least **30 credits** from the teacher wallet.
- Admin sees requests in the admin panel and presses **Mark paid** (or **Reject**, which returns the credits).
- **As built (M14):** whole credits only; a request key makes retries safe; Reject posts `payout_reject` and needs a reason that the teacher sees; wallet corrections by an admin are `admin_adjust` against `platform:promo`, on wallets only, with a reason of at least 5 characters, and write the audit log. See [docs/progress/M14.md](../progress/M14.md).

## Plugging in real payments later

- Top-up: replace the fake checkout with a provider's checkout; its webhook (Convex HTTP action) posts the same `topup` transaction with `clearing:<provider>` and the provider payment id as `externalRef` + idempotency key.
- Payout: a provider payout API call on admin approval; its webhook posts `payout_paid`.
- Everything inside (wallets, escrow, holdback, packages, commission, issues) stays the same.

- **As built (M13):** `lib/completion.ts` posts `escrow_release` (and calls `settleHoldback` right after), `issue_split` for a partial refund (the student's share to the wallet, then the normal release of the rest) and `escrow_refund` for a full refund, a teacher no-show or a teacher who never joined. Every path is covered by a `convex-test` case that checks the books balance.
