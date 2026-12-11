# Approved copy v1 — preSift outreach (Batch 1)

Date: 30 Nov 2026. Written by A2 from verified live/code facts. Replaces the chat-only draft.

## Verified before writing

- Live landing: "Δοκιμάστε το PreSift σε 15 υποψηφίους, δωρεάν χωρίς πιστωτική κάρτα."
- Code: `PILOT_SIGNUP_CREDITS` default **15** (`functions/src/index.ts:35-38`), granted once at
  `registerRecruiter`. The free pilot is real, not marketing copy.
- Price: €5/credit, €1 promo at quantity 1 only, PaymentPage default = 5.
- The candidate never gets filmed. In the smile task the **candidate rates 20 clips of other
  people** (`src/pages/TestPage.tsx:566`). No biometric capture of the applicant.
- New recruiter must enter company name + job title + password before any value.

## Four lenses

**1. Cold Outbound Copywriter (spam / reply rate)**
- "15" appeared three times in the draft (companies, minutes, candidates). Keep it once: the offer.
- Price in touch 1 is a mistake. €5/candidate invites a price argument before any value, and it
  screens for the cheapest buyers. Remove it.
- "Χωρίς κάρτα" alone reads defensive; one short clause or nothing.
- Plain-text question CTA, no link, no image, no tracking pixel — that protects inbox placement.
- Send 1:1 from P.'s own address, max 15/day, no BCC.

**2. Greek HR Director / Talent Acquisition buyer**
- "Ανάλυση αυθεντικής έκφρασης" / facial analysis in a hiring context reads as biometric
  profiling: GDPR Art. 9 special-category data + EU AI Act Annex III high-risk. Delete every
  such phrase. It is also untrue — the applicant is not filmed.
- "CV noise" is a translated calque. Greeks say "θόρυβος στα βιογραφικά", or simply "πολλά βιογραφικά".
- Credibility in Athens needs a real sender: full name, company, VAT-registered domain,
  postal address in the footer. A gmail address kills the reply.
- "Τεστ 10 λεπτών" sounds light and safe. Use "ψυχομετρικό" only with instrument names (ICAR-16,
  WLEIS-16), never alone.

**3. B2B SaaS Positioning & Pricing**
- 15 free screens = €75 of list value. That is already a complete offer; stacking €5 on top
  splits attention and lowers perceived value.
- €5/candidate positions preSift as a consumer toy. Anchor on the cost of a bad hire
  (€1,800–3,000/month), never on the unit price.
- The risk reversal belongs at the demo moment, not in the email: if the report does not change
  the next interview, they pay nothing.
- One decision per message: "free pilot, yes or no".

**4. Conversion & Funnel Architect**
- Biggest drop-off: registration demands company + job title + password before any value is
  visible. Most will stop there and never create a candidate link.
- Second: candidate invites go by email and can land in spam; with no tracking we cannot see
  where the drop happens.
- Fix, in order: make company and job title optional; magic-link login; give the recruiter a
  copy-paste candidate link plus a WhatsApp-ready message.
- Until then expect under 20% register → 15 completed screens.

## Final copy

### Greek cold email (64 words, no links)

> Γεια σου [όνομα],
>
> Είμαι ο Προκόπιος Ανδριανός και φτιάχνω το PreSift: ένα τεστ 10 λεπτών που δείχνει αν ένας
> υποψήφιος είναι τόσο ικανός όσο λέει.
>
> Αυτόν τον μήνα μιλάω με εταιρείες που προσλαμβάνουν, για να δω πώς κρίνουν κάποιον πριν τον
> προσλάβουν. Θέλω λίγα λεπτά από εσένα.
>
> Σε αντάλλαγμα: δωρεάν πρόσβαση για 15 υποψηφίους και σύνοψη του τι μου λένε οι άλλοι.
>
> Αξίζει;
>
> Προκόπιος

### English cold email (72 words, no links)

> Hi [name],
>
> I'm Prokopios. I build PreSift, a 10-minute test that shows whether a candidate is as capable
> as they claim — self-rating placed next to real task performance.
>
> This month I'm talking to companies that hire, to learn how they judge someone before they hire
> them. Could I have a few minutes?
>
> In return: free access for 15 candidates and a summary of what the others told me.
>
> Worth it?
>
> Prokopios

### LinkedIn connection note — Greek (214 characters)

> Γεια σας, είμαι ο Προκόπιος. Φτιάχνω το PreSift: τεστ 10 λεπτών που δείχνει αν ένας υποψήφιος
> είναι τόσο ικανός όσο λέει. Μιλάω με εταιρείες που προσλαμβάνουν — δωρεάν πρόσβαση για 15
> υποψηφίους. Αξίζει λίγα λεπτά;

### LinkedIn connection note — English (207 characters)

> Hi, I'm Prokopios. I build PreSift: a 10-minute test that shows whether a candidate is as
> capable as they claim. I'm talking to companies that are hiring — free access for 15 candidates.
> Worth a few minutes?

## Before Batch 1 goes out

1. Reply-to and From must be P.'s real name on a domain with SPF/DKIM (not gmail).
2. Signature block: name, PreSift, city, VAT number, one-line unsubscribe.
3. No price, no link, no attachment in touch 1.
4. Log every send in `docs/marketing/discovery-tracker.csv` (one row per company).
