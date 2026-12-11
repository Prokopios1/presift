/**
 * The reference values the report marks with a red line.
 *
 * P.'s instruction (2026-12-11): one mean for the whole profile, not a separate
 * average per facet, and the footnote names the community the number stands for.
 *
 * NOTE: no per-sex means are published for the IPIP-EI scales (ipip.ori.org
 * publishes coefficient alpha only), so 3.3 is a stand-in. It is the midpoint of
 * the six-facet range on the 1-5 scale, rounded the same way the report rounds.
 */
export const REFERENCE_SCORE = 3.3;

export const SMILE_REFERENCE = { hits: 12, outOf: 20 } as const;

export function smileReferencePercent(): number {
  return Math.round((SMILE_REFERENCE.hits / SMILE_REFERENCE.outOf) * 100);
}

/** Where a 1-5 score sits on its own scale, as a percentage. Not a percentile of people. */
export function scalePercent(value: number): number {
  return ((value - 1) / 4) * 100;
}
