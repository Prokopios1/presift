# preSift — launch fix plan (verifiable milestones)

Baseline at writing: `main` = 4ea3afa, 296 frontend tests / 179 functions tests green,
`https://presift.web.app` serving `index-CEVkH5Tr.js`.
Every milestone below closes only when its check prints the stated result.

## M0 — Freeze the baseline (10 min)

Work: tag the current commit, export Firestore.

    git tag pre-launch-<date> && git push --tags
    gcloud firestore export gs://<bucket>/pre-launch-<date> --project presift

Exit: the tag exists on origin; the export folder holds a manifest.

## M1 — Payments live (Stripe) — BLOCKER, needs P.'s Stripe login (2-3 h)

Work:
1. Stripe Dashboard (live mode) → create secret key + publishable key.
2. Webhook endpoint `https://us-central1-presift.cloudfunctions.net/stripeWebhook`,
   events: `checkout.session.completed` (and `checkout.session.async_payment_succeeded`
   if async methods are on).
3. `firebase functions:config:set stripe.secret_key=sk_live_... stripe.publishable_key=pk_live_... stripe.webhook_secret=whsec_...`
   then redeploy the two functions.
4. Confirm prices in `functions/src/stripe.ts`: promo 1 credit = €1.00, else €5.00/credit.

Exit (all four):
- `createCheckoutSession` returns a URL containing `cs_live_` (today it returns `cs_test_`).
- A real €1 purchase with a real card → checkout succeeds.
- Firestore `users/<uid>.credits` rises by exactly 1 (read before/after).
- Stripe Dashboard shows the payment; the function log shows `stripeWebhook` 200.
Negative check: a declined card must add 0 credits.

## M2 — Legal pages — BLOCKER (2 h, drafting can be done by the agent)

Work: routes `/terms`, `/privacy`, `/dpa` in Greek, linked from the landing footer
and from the candidate consent checkbox. Required content: υπεύθυνος επεξεργασίας
(επωνυμία, ΑΦΜ, διεύθυνση, email), τι δεδομένα (απαντήσεις 24 στοιχείων, κρίσεις στα
20 κλιπ, φύλο, όνομα/email), σκοπός, νομική βάση, αποδέκτες/εκτελούντες (Google
Firebase, Stripe), χρόνος διατήρησης, δικαιώματα (πρόσβαση, διαγραφή, καταγγελία στην
ΑΠΔΠΧ), υποχρέωση ενημέρωσης υποψηφίου από τον recruiter.

Exit: `curl -o /dev/null -w '%{http_code}'` returns 200 for all three; each page contains
the words «υπεύθυνος επεξεργασίας», «σκοπός», «νομική βάση», «δικαιώματα», «ΑΠΔΠΧ»;
footer of `/` links to them.

## M3 — Credit policy — BLOCKER (15 min, one decision from P.)

Finding: `PILOT_SIGNUP_CREDITS` defaults to 15 and nothing reads `PILOT_DAILY_CAP`,
so every new signup gets 15 free screens with no ceiling.

Work: set `PILOT_SIGNUP_CREDITS=<n>` (0 = no gift), implement the daily cap or delete
the dead variable, redeploy.

Exit:
- New recruiter doc shows `credits == <n>` chosen.
- `createAssessmentLink` with credits 0 → error `failed-precondition / Insufficient credits`.
- `grep -r PILOT_DAILY_CAP functions/src` shows it read, not dead.

## M4 — Production data hygiene (15 min)

Work: export, then delete candidates whose data is test/demo (`isDemo`, `demo_showcase`,
`@local`/`@example` emails) and the leftover demo sessions.

Exit: `candidates` count equals the real list (today 39, mostly test); dashboard list
matches; `/thank-you?c=<deleted id>` shows no data.

## M5 — Abuse and observability (1-2 h)

Work: require auth on `createCheckoutSession`, put App Check or a simple per-IP
throttle on `submitAssessment`/`startSession`, add a Cloud Logging alert on function
errors, set a GCP budget alert (€5).

Exit: anonymous POST to `createCheckoutSession` → 401; error rate alert fires on a
seeded error; budget alert visible in Billing.

## M6 — Honesty of the reference numbers (decision, not code)

3.3 and 12/20 are still stand-ins and the "(προσωρινές τιμές)" label was removed at
P.'s request. Either supply the real per-sex means or put the label back before a
paying client reads them as published norms.

Exit: either the numbers carry a cited source in `src/lib/referenceMeans.ts`, or the
label string is present in the live bundle.

## M7 — Housekeeping (no deadline, before March 2027)

`functions.config()` is deprecated and stops deploying March 2027. Migrate stripe/demo
config to `defineSecret`/`params` and delete `stripe.publishable_key` (unused).

Suggested order: M1 (needs P.) → M2 (agent) → M3 (P. decides) → M4 → M5 → M6.
