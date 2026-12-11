/**
 * Fixed reference means for the report's red marker.
 *
 * PROVISIONAL: no per-sex means are published for the IPIP-EI scales (the
 * published table on ipip.ori.org gives coefficient alpha only). These values
 * are a stand-in until real numbers arrive; the report says "προσωρινές τιμές"
 * while `provisional` is true.
 */
export const FACET_REFERENCE = {
  provisional: true,
  male:   { PROS: 3.2, CARE: 3.3, JOY: 3.3, DIST: 3.1, POSEX: 3.0, NEGEX: 3.0, EBDM: 3.1 },
  female: { PROS: 3.4, CARE: 3.7, JOY: 3.5, DIST: 3.4, POSEX: 3.2, NEGEX: 3.2, EBDM: 3.1 },
} as const;

export const SMILE_REFERENCE = { hits: 12, outOf: 20 } as const;

export function facetReference(sex: 'male' | 'female' | null, code: string): number | null {
  if (sex !== 'male' && sex !== 'female') return null;
  const row = FACET_REFERENCE[sex] as Record<string, number>;
  return code in row ? row[code] : null;
}

export function smileReferencePercent(): number {
  return Math.round((SMILE_REFERENCE.hits / SMILE_REFERENCE.outOf) * 100);
}
