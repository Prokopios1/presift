/** IPIP-EI facets, in reporting order. EBDM has no better/worse direction. */
export const IPIP_FACETS: { code: string; el: string; en: string; directional: boolean }[] = [
  { code: 'PROS', el: 'Δίνει προσοχή στα συναισθήματα (Ενσυνειδητότητα)', en: 'Attends to emotions (awareness)', directional: true },
  { code: 'CARE', el: 'Ενδιαφέρον για τους άλλους', en: 'Concern for others', directional: true },
  { code: 'JOY', el: 'Επηρεάζεται θετικά από τους άλλους', en: 'Positively influenced by others', directional: true },
  { code: 'DIST', el: 'Επηρεάζεται αρνητικά από τους άλλους', en: 'Negatively influenced by others', directional: true },
  { code: 'POSEX', el: 'Θετική έκφραση', en: 'Positive expressivity', directional: true },
  { code: 'NEGEX', el: 'Αρνητική έκφραση', en: 'Negative expressivity', directional: true },
  { code: 'EBDM', el: 'Αποφάσεις με συναίσθημα', en: 'Emotion-based decisions', directional: false },
];

