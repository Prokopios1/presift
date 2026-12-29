# preSift — marketing milestones, January 2027

Written 29 Dec 2026. Replaces the December objectives, whose two dates (11 Dec calls,
19 Dec screens) passed with the tracker still holding only its example row. The method from
`OBJECTIVES.md` and `b2b-offer-and-outreach` still stands; only the clock and the numbers reset.

## The one number

**6 companies with at least one completed candidate screen by Friday 29 January 2027.**
Completed = the candidate finishes all stages AND the recruiter opens the report.

Supporting counts, never the headline: touches sent, calls held, companies registered.

## Where we actually stand (29 Dec 2026)

| Item | State |
|---|---|
| `discovery-tracker.csv` | 1 row, the example → **0 real outreach recorded** |
| December targets | missed by non-start, not by rejection |
| Discovery script | written (`docs/marketing/DISCOVERY_SCRIPT.md`) |
| Outreach copy | approved v1 (`outreach/approved_copy_v1.md`) |
| Prospect list | **does not exist** |
| Lead capture inside the app | recruiter can copy a link and share by WhatsApp |
| Stripe | test mode (live key needed before any card sale; invoice works meanwhile) |
| Legal pages | live (29 Dec): /terms, /privacy, /dpa |

## Milestones

| # | By | Milestone | Proof it is done |
|---|---|---|---|
| M1 | Fri 8 Jan | **List of 30** named Greek SMB contacts (10–200 staff, hiring for sales / customer service / HR), verified work email, one line on why them | 30 real rows in `discovery-tracker.csv`, no example row left |
| M2 | Fri 8 Jan | **15 touches sent** (plain text, ≤80 words, one question, 1:1, ≤15/day) | Sent folder count 15; tracker `channel=email` for those 15 |
| M3 | Fri 15 Jan | **60 touches sent, 5 discovery calls held** | tracker `call_held=yes` on ≥5 rows; call notes in the row |
| M4 | Fri 15 Jan | **3 companies registered** out of those calls | `users` count with company != test; each one traced to a row in the tracker |
| M5 | Fri 22 Jan | **First completed screen by a stranger** | candidate doc `status=Completed` for a company that did not come from the owner; recruiter opened the report |
| M6 | Fri 29 Jan | **6 companies with ≥1 completed screen** + **2 unprompted price questions** | tracker `screen_completed=yes` on 6 companies; `price_asked=yes` on 2 |

If M3 lands under 5 calls: the list is the problem, not the product. Change targets, not the message.
If M6 shows 0 price questions after 6 screens: the value is not landing. Rework the report, not the price.

## Why the numbers are what they are

15 calls → ~8 registrations at 50 % → ~5–6 that run a screen. Every step is the same conversion
chain the December plan used; only the dates move.

## Dependencies that are not marketing

| Dependency | Needed at | Owner |
|---|---|---|
| Prospect list of 30 | M1 | me (ΓΕΜΗ / company sites / job boards), you approve the 30 names |
| Sender identity: real name, `prokopios.adrianos@oooops.eu`, postal address, one-line unsubscribe | M2 | you send from your own mailbox — the app's SMTP is a gmail address and a gmail sender kills replies with Greek HR buyers |
| `PILOT_SIGNUP_CREDITS` decision (0 / 1 / 2 / 15) | M4 | you — the copy promises 15 free screens today, so the copy and the setting must match |
| Stripe live key | before the first card sale | you (M1 of `LAUNCH_PLAN.md`) |
| Tracking of the five events | before the second batch | me — today there is no analytics, so every number is counted by hand |

## Weekly ritual (Friday, 15 minutes)

Three numbers, one line per company in `discovery-tracker.csv`:
**calls held · companies registered · screens completed.** Nothing else gets reported.

## What is not an objective this month

Followers, impressions, LinkedIn reach, ad spend, signups without a screen, any copy that says
"AI" or claims GDPR compliance, and any price pitch before M6.
