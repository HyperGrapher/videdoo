# 06. Credits and simulated payments

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

Requirement: no real payments in v1, but build the full money flow with **simulated** payments. Students get **App Credits**; teachers get simulated earnings. Model it on italki.

## italki's model (verified December 2026)

| Rule | italki | Source |
|---|---|---|
| Credits | 1 credit = $1; buy credits or pay at checkout | https://www.italki.com/en/paymentterms |
| Lesson prices | Teacher sets price per duration (30/45/60/90 min). Hard limits: Professional $10–120, Community $5–120 per lesson | https://support.italki.com/hc/en-us/articles/900002978766-Difference-between-Professional-Teacher-and-Community-Tutor |
| Packages | 5/10/15/20 lessons, discounted; expire after **6 months** (both sides reminded, can extend). On expiry, completed lessons are **re-priced at the single-lesson rate** and leftover credits return to the student's wallet | https://www.italki.com/en/paymentterms (s.3.7) |
| Trials | Up to **3** trials, each with a different teacher; teacher sets trial price; refund guarantee up to 2 times | https://www.italki.com/en/blog/italki-price |
| Escrow | Credits held at booking; released to teacher when student confirms or **72 h** after the lesson | https://support.italki.com/hc/en-us/articles/900003688846-Confirm-a-Lesson-and-Leave-Lesson-Review |
| Commission | Trial 0%, single 21%, 5-pack 19%, 10-pack 17%, 15/20-pack 15%, group 30% (rounded) | https://support.italki.com/hc/en-us/articles/206352068-How-does-italki-charge-a-commission |
| Wallet expiry | Credits expire after 12 months of inactivity; any activity resets the clock | https://www.italki.com/en/paymentterms (s.4.2) |
| Refunds | Purchases are final; refunds for cancelled/declined lessons come back as **credits** | https://www.italki.com/en/paymentterms (s.3.2, 3.4) |
| Withdrawal | $30 minimum; italki charges no fee, providers do (PayPal 2%, Payoneer $3, Hyperwallet 1.5%) | https://support.italki.com/hc/en-us/articles/210002367-How-do-I-get-paid-and-what-s-the-withdrawal-fee |

## Proposed v1 rules (simulated)

Start with italki's numbers and make every number a **config value**, so you can change them without code changes.

- **App Credits:** 1 credit = 1 USD (or pick a display currency later; store integers in **cents**, never floats).
- **Simulated top-up:** a "Buy credits" page with fixed amounts (10, 25, 50, 100). The "payment" is a fake checkout that always succeeds (plus a test switch to simulate failure). It creates the same records a real provider would later.
- **Booking** moves credits from the student's wallet into **escrow** for that lesson.
- **Completion** releases escrow: teacher earnings (minus commission) to the teacher wallet, commission to the platform.
- **Teacher withdrawal:** "Request payout" with a minimum (e.g. 30), creating a simulated payout that an admin marks "paid".

## Ledger design (double-entry)

Don't store "balance" as a field you edit. Store **immutable ledger entries**, and derive balances. That's what makes plugging real payments in later safe, and makes every refund or dispute auditable.

### Accounts

Every balance is an account:

| Account | Example key | Meaning |
|---|---|---|
| Student wallet | `student:<id>:wallet` | Spendable credits |
| Student package | `student:<id>:package:<pkgId>` | Credits prepaid into a package with one teacher |
| Lesson escrow | `escrow:lesson:<lessonId>` | Held for one booked lesson |
| Teacher pending | `teacher:<id>:pending` | Optional: earned but not yet withdrawable (e.g. clearing period) |
| Teacher wallet | `teacher:<id>:wallet` | Withdrawable earnings |
| Platform revenue | `platform:revenue` | Commission |
| Payment clearing | `platform:clearing:<provider>` | Money in/out with the outside world: `simulated` now, `iyzico` / `paddle` etc. later |
| Promotions | `platform:promo` | Free credits, refund guarantees, goodwill |

### Transactions

Each business event is one **transaction** with two or more **entries** that sum to zero:

```
transaction { id, type, createdAt, actor, idempotencyKey, lessonId?, packageId?, externalRef? }
entry       { transactionId, account, amountCents (+/-), currency }
```

Rule: `sum(entries.amountCents) == 0` for every transaction. Balance of an account = sum of its entries. Keep a cached balance per account for fast reads, updated in the same Convex mutation (Convex mutations are transactional, which fits this well).

### The events

| Event | Entries |
|---|---|
| **Top-up** (simulated) | clearing:simulated −2500, student wallet +2500 |
| **Book single lesson** (20.00) | student wallet −2000, escrow +2000 |
| **Buy 10-pack** (10 × 18.00) | student wallet −18000, package +18000 |
| **Book from package** | package −1800, escrow +1800 |
| **Lesson completed** (single, 21%) | escrow −2000, teacher wallet +1580, platform revenue +420 |
| **Lesson completed** (10-pack, 17%) | escrow −1800, teacher wallet +1494, platform revenue +306 |
| **Trial completed** (0%) | escrow −X, teacher wallet +X |
| **Cancelled in time / declined / expired request** | escrow −2000, student wallet (or package) +2000 |
| **Late student cancel / student no-show** | same as completed |
| **Teacher no-show / dispute won by student** | escrow → student wallet; plus optional promo credit |
| **Package expired** | re-price completed lessons at single rate (move the difference from package to teacher/platform per policy), then package remainder → student wallet |
| **Payout requested** | teacher wallet −5000, payout pending +5000 |
| **Payout paid** (simulated, admin) | payout pending −5000, clearing:simulated +5000 |

Store the **commission rate on the booking** at booking time (and the price), so later rule changes don't change past lessons.

### Rules that keep it safe

- **Integers only** (cents). Commission rounding: compute teacher share, round down; platform gets the remainder. Write it once in one function.
- **Idempotency keys** on every money mutation (e.g. `complete:<lessonId>`), so retries or double clicks can't pay twice.
- **No negative wallets**: a booking mutation checks the balance and writes in the same transaction.
- **State machine on the lesson** (doc 07) decides which money event is allowed. Money moves only through those transitions.
- **Admin adjustments** are transactions too, with a reason and the admin's id. Never edit entries.

### Plugging in real payments later

Only the edges change:

- **Top-up:** the fake checkout is replaced by a real provider. The provider's webhook ("payment succeeded") creates the same `clearing:<provider> → student wallet` transaction, with the provider's payment id as `externalRef` and idempotency key.
- **Payout:** "Payout paid" is triggered by the provider's payout webhook instead of an admin button.
- **Refunds to card** (if you ever allow them): `student wallet → clearing:<provider>` plus a provider refund call.
- Provider candidates noted earlier: iyzico or PayTR for Türkiye; Paddle or Lemon Squeezy as merchant of record for international sales. (Stripe doesn't onboard Turkish businesses directly.) Teacher payouts are the harder part: a marketplace paying many individuals across countries needs a provider that supports split payments / marketplace payouts (iyzico has a marketplace product; check this when you get there).

Everything inside (wallets, escrow, packages, commission, disputes) stays exactly the same.

## Decisions to make (now answered in ../decisions.md)

- Cancellation window for students: 24 h (italki) or 12 h (Preply)?
- Trial commission: 0% (italki; teacher gets everything) or 100% (Preply; platform keeps the trial)? For a new marketplace that needs teachers, 0% is friendlier.
- Package expiry and the re-pricing rule: copy italki?
- Show prices in USD credits only, or also TRY?
- Should teachers be able to offer packages from day one, or only single lessons and trials in v1?
