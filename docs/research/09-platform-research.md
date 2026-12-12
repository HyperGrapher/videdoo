# 09. Platform research and sources

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

How italki, Preply, Cambly and Verbling run lessons, from their own help centres and terms pages, read in December 2026. Help pages change often; re-check before hard-coding. Items I couldn't confirm are marked **[unverified]**.

## italki numbers (checked)

| Claim | Result | Source |
|---|---|---|
| Commission 0% trial / 21% single / 19% 5-pack / 17% 10-pack / 15% 15–20-pack / 30% group | Confirmed (italki says rounded) | https://support.italki.com/hc/en-us/articles/206352068-How-does-italki-charge-a-commission |
| $30 minimum withdrawal | Confirmed; no italki fee, providers charge (PayPal 2%, Hyperwallet 1.5%, Payoneer $3) | https://support.italki.com/hc/en-us/articles/210002367-How-do-I-get-paid-and-what-s-the-withdrawal-fee |
| Auto-confirm 72 h | Confirmed; same 72 h is the window to report "Lesson incomplete" | https://support.italki.com/hc/en-us/articles/900003688846-Confirm-a-Lesson-and-Leave-Lesson-Review |
| Packages expire after 6 months | Confirmed; reminders, can be extended; on expiry completed lessons re-priced at single rate, rest refunded as credits | https://www.italki.com/en/paymentterms (s.3.7) |
| Wallet credits expire after 12 months of inactivity | Confirmed; any activity resets; can be reactivated once via support | https://www.italki.com/en/paymentterms (s.4.2) |
| Up to 3 trials | Confirmed; each with a different teacher; refund guarantee up to 2 times | https://www.italki.com/en/blog/italki-price |
| Price limits | Professional $10–120, Community $5–120 per lesson | https://support.italki.com/hc/en-us/articles/900002978766-Difference-between-Professional-Teacher-and-Community-Tutor |
| Purchases final | Refunds for cancelled/declined lessons come back as credits | https://www.italki.com/en/paymentterms (s.3.2, 3.4) |

## Teacher onboarding

- **italki:** choose Professional (credentials required) or Community Tutor; native/C2 language; professional photo; 1–3 min 16:9 intro video; 60–200 word intro; tech check; one teacher account per person. Up to 6 courses per language; categories General, Conversation, Business, Test Prep, Kids. https://support.italki.com/hc/en-us/articles/62531281769241-What-should-I-prepare-before-applying
- **Preply:** photo, 3+ specialties with descriptions, intro video, education, availability, rate; reviewed **within 5 business days**; rejects under-18s, low-demand subjects, sanctioned countries. https://help.preply.com/en/articles/4175138-register-as-a-tutor
- **Cambly:** connection test, every profile field required, 1–3 min intro video, native English speakers; camera on at all times. https://support.cambly.com/hc/en-us/articles/360055993652-Prospective-Tutors-FAQs
- **Verbling:** new teachers get a ranking boost; teachers can't message students who haven't visited their profile. Vetting details **[unverified]**. https://support.verbling.com/hc/en-us/articles/360007886158-NEW-TEACHERS-How-does-Verbling-work-and-what-should-I-know

## Booking

| | italki | Preply | Cambly | Verbling |
|---|---|---|---|---|
| Model | Request → teacher accepts (or proposes new time) | Trials: tutor accepts/declines; regular lessons from balance/subscription | Reservations need tutor confirmation, except auto-confirmed Priority Hours; instant lessons too | Instant booking of open hours |
| Teacher response window | **48 h or lesson start, whichever sooner**; expiry refunds and lowers attendance rate | [unverified] | Unconfirmed reservations auto-cancel 1 h / 4 h / 12 h before start depending on how far ahead booked | n/a |
| Minimum notice | Default 2 h; teacher sets 15 min–24 h | Some tutors set one | — | Default 12 h; up to 24/48 h |

Sources: https://support.italki.com/hc/en-us/articles/360019884734-I-got-a-new-lesson-request-What-do-I-do-now ; https://help.preply.com/en/articles/4182853-trial-lessons ; https://support.cambly.com/hc/en-us/articles/360049774972-Cancellations-No-shows-and-Returning-Student-Lessons ; Verbling as above.

**Preply subscriptions:** tied to one tutor, 28-day cycles, at least 4 lessons, auto-renew; unbooked lessons expire at renewal; pause once per cycle up to 20 days. https://help.preply.com/en/articles/4966680-how-does-my-preply-subscription-work . Unused funds forfeited after 180 days. https://help.preply.com/en/articles/4179289-rules-for-students

## Cancellation

| | Student in time | Student late | Teacher |
|---|---|---|---|
| italki | >24 h: refund | <24 h: can't cancel, teacher paid in full | Only with student's consent and >24 h, except emergencies; breaches can restrict or suspend |
| Preply | ≥12 h: refund | <12 h: charged, tutor paid | Can cancel only ≥12 h ahead; counts against tutor unless tagged "student asked" |
| Cambly | 12 or 24 h (tutor setting) free | ≤12 h: student pays tutor $2 | Late cancels → 7-day "Regulars Only" restriction |
| Verbling | >12 h: 100% credit | <12 h: 50% credit, teacher gets 50% | Teacher cancelling at any time loses pay, student refunded; too many → removal |

Sources: https://support.italki.com/hc/en-us/articles/360022945974-How-to-cancel-a-lesson ; https://www.italki.com/en/instructorterms ; https://help.preply.com/en/articles/4179413-student-cancellation-policy ; https://help.preply.com/en/articles/9094590-how-the-cancellation-policy-works-for-tutors ; https://support.verbling.com/hc/en-us/articles/360019459298-Verbling-cancellation-policy

## No-shows

- **italki:** teacher must wait until the end of the slot for a late student; no make-up time owed. https://www.italki.com/en/instructorterms (s.4.3). Teacher no-shows go through "Lesson incomplete".
- **Preply:** student waits ~15–20 min, then reports "tutor absent" → refund, tutor unpaid. https://help.preply.com/en/articles/4171553-my-tutor-didn-t-join-the-lesson . Tutor has 72 h to report "student absent" → student charged; after 3 missed lessons in a row the student's remaining plan is cancelled. https://help.preply.com/en/articles/4178953-what-to-do-if-your-student-doesn-t-show-up
- **Cambly:** tutor paid to wait 10 min; 2-min grace before "late"; repeat lateness → restrictions. Source as above (Cambly cancellations page).

## Confirmation and disputes

- **italki:** student confirms or auto-confirm after 72 h. "Lesson incomplete": either side within 72 h → other side has 3 days to accept or counter → italki decides; filing pauses auto-confirm. https://support.italki.com/hc/en-us/articles/360023118333 ; https://www.italki.com/en/paymentterms (s.8)
- **Preply:** auto-confirm **15 min after the end if both joined Preply Classroom**, 72 h otherwise; rating a lesson also confirms it. "Report an issue" only while awaiting confirmation; Preply decides using classroom activity records. https://help.preply.com/en/articles/4179432-how-lesson-auto-confirmation-works ; https://help.preply.com/en/articles/4182862-how-to-report-an-issue-with-a-lesson
- **Verbling:** lessons must start and end on time to register. **Cambly:** paid per connected minute, so no confirmation step.

## Reviews

| | When | Unit | Visibility |
|---|---|---|---|
| italki | When confirming | Per lesson | Star rating + tags anonymous; written review public; can't edit |
| Preply | After 3rd lesson | Per tutor | Public, moderated (no names, contacts, links); editable |
| Cambly | After every lesson | Per lesson 1–5 | Shown as % of last 200 lessons rated 4–5 |

Sources: italki confirm page above; https://help.preply.com/en/articles/4182856-how-to-leave-a-public-review-to-your-tutor ; https://studentsupport.cambly.com/hc/en-us/articles/46512051804557-Tutor-Rating-and-Testimonials

## Messaging and off-platform rules

- **italki:** teachers must not encourage off-platform lessons; a teacher taking payment outside owes italki the commission. https://www.italki.com/en/instructorterms . (italki does allow lessons over Zoom etc. instead of its classroom.)
- **Preply:** no contact details in photos or messages before the first lesson is paid; hide → warn → deactivate. https://help.preply.com/en/articles/4179289-rules-for-students
- **Verbling:** all lessons must happen on Verbling.

## Recording on these platforms

- **italki Classroom:** audio recording only, web only, never required; each participant decides for their own audio; used for AI summaries. https://support.italki.com/hc/en-us/articles/29759239845657-Audio-recording-in-italki-Classroom
- **Preply Lesson Insights:** audio only (English lessons), both sides opt in; users can download and delete. https://help.preply.com/en/articles/8800590-lesson-insights
- **Cambly:** lesson videos recorded; students can download them from Lesson History; told not to post them publicly without the tutor's permission. https://studentsupport.cambly.com/hc/en-us/articles/360000312686-Download-a-lesson-video

Your plan (every lesson recorded on video, students download) is closest to Cambly.

## Trials and commission comparison

| | Trial | Commission | Payout |
|---|---|---|---|
| italki | Teacher-priced; 3 per student; 0% commission | 15–21% by booking type; 30% group | $30 min withdrawal |
| Preply | 25 or 50 min; one per tutor; **100% commission** (tutor earns nothing); up to 2 free replacement trials | 33% new tutors → 28% after 20 h → down to 18% (lifetime hours; intermediate tiers [unverified]) | Wise, Payoneer, PayPal, Skrill |
| Cambly | No per-teacher trial | Fixed pay $0.17/min ($10.20/h) | Weekly |
| Verbling | 30 min, if teacher offers | 15% flat | Weekly cash-out |

Sources: https://help.preply.com/en/articles/4171383-preply-commission-model ; https://help.preply.com/en/articles/4182743-how-to-request-a-free-trial-lesson-replacement ; Cambly and Verbling teacher pages above.

## Teacher standards

- **Preply Tutoring Standards Policy** (from 6 Oct 2025): tutors with 5+ bookings in a rolling 90 days need fewer than 5 absences, short-notice reschedule rate under 40%, cancellation rate under 20%, or they're hidden from search until it improves. https://help.preply.com/en/articles/11405781-tutoring-standards-policy
- **italki:** expired requests lower the public attendance rate. **Cambly:** temporary restrictions (7-day Regulars Only, 3-day Priority Hours block).

## Minors

- italki: account holders 18+; parents hold accounts; an adult nearby during kids' lessons. https://support.italki.com/hc/en-us/articles/6732554220825-For-parents-your-guide-to-kids-learning-on-italki
- Verbling: 13+ (14–16 in some EEA countries), under-18s supervised (page dated 2018). https://support.verbling.com/hc/en-us/articles/360007839117-What-is-the-Verbling-Age-Restriction

## Privacy law notes (not legal advice)

- **KVKK:** an academic article in the Turkish Bar Association journal on recording online lessons: notice (aydınlatma) is required; consent must be free, and making it a condition of attending can make it invalid; legitimate interest is possible only if recording is truly necessary; keep data only as long as needed. https://tbbdergisi.barobirlik.org.tr/ViewPDF-cevrimici-egitimde-universite-ogrencilerinin-kisisel-verilerinin-islenmesinin-hukuki-sebepleri-1992
- **KVKK cross-border transfers** (since 1 June 2024): adequacy, standard contracts (notify the Authority within 5 business days), BCRs or undertakings; consent only for occasional transfers. Relevant because R2 stores data abroad. https://cms.law/en/tur/legal-updates/turkiye-adopts-new-legal-framework-for-cross-border-transfer-of-personal-data
- **GDPR:** same principles for EU users. Get legal advice before real users.

## Not found

italki teacher no-show page and metric formulas; whether teachers can reply to reviews; Preply refund destination, withdrawal minimum and intermediate commission tiers; Verbling vetting, recording and disputes; Cambly video retention; AmazingTalker (not researched).
