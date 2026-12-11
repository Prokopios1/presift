import { type TFn } from '@/lib/fitBadge';

/** IPIP-EI facets, in reporting order. EBDM has no better/worse direction. */
export const IPIP_FACETS: { code: string; el: string; en: string; directional: boolean }[] = [
  { code: 'PROS', el: 'Προσοχή στα συναισθήματα', en: 'Attending to emotions', directional: true },
  { code: 'CARE', el: 'Ενδιαφέρον για τους άλλους', en: 'Concern for others', directional: true },
  { code: 'JOY', el: "Χαρά των άλλων", en: "Others' joy", directional: true },
  { code: 'DIST', el: 'Αναστάτωση από τους άλλους', en: "Distress at others' misfortune", directional: true },
  { code: 'POSEX', el: 'Θετική έκφραση', en: 'Positive expressivity', directional: true },
  { code: 'NEGEX', el: 'Αρνητική έκφραση', en: 'Negative expressivity', directional: true },
  { code: 'EBDM', el: 'Αποφάσεις με συναίσθημα', en: 'Emotion-based decisions', directional: false },
];

/** Plain band word for a facet mean on the 1-5 scale. Deliberately not a percentile. */
export function facetBand(mean: number, t: TFn): string {
  // The label states where the score sits on the 1-5 scale, as a share of that
  // scale: (mean - 1) / 4. It is not a percentile of people. P. asked for the
  // range instead of a band word, so the same four cut points are printed as
  // percentages: 4.2 = 80 %, 3.2 = 55 %, 2.2 = 30 %.
  if (mean >= 4.2) return t('candidate_detail.facet.high', '> 80 %');
  if (mean >= 3.2) return t('candidate_detail.facet.mid', '55–80 %');
  if (mean >= 2.2) return t('candidate_detail.facet.lowmid', '30–55 %');
  return t('candidate_detail.facet.low', '< 30 %');
}
