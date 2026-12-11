import { describe, it, expect } from 'vitest';
import {
  scoreIpip,
  reverseKey,
  transformLikert,
  PsychometricError,
  type IpipsBank,
} from '../psychometrics';

const bank: IpipsBank = {
  form: 'IPIP-EI-24-GR-v1.1',
  facets: {
    PROS: { el: 'Προσοχή', en: 'Attending', directional: true },
    CARE: { el: 'Ενδιαφέρον', en: 'Concern', directional: true },
    EBDM: { el: 'Αποφάσεις', en: 'Decisions', directional: false },
  },
  items: [
    { id: 'A1', facet: 'PROS', reverse: false },
    { id: 'A2', facet: 'PROS', reverse: false },
    { id: 'A3', facet: 'PROS', reverse: true },
    { id: 'B1', facet: 'CARE', reverse: false },
    { id: 'B2', facet: 'CARE', reverse: true },
    { id: 'C1', facet: 'EBDM', reverse: false },
  ],
};

describe('reverseKey / transformLikert', () => {
  it('mirrors a value on the 1-5 scale', () => {
    expect(reverseKey(1)).toBe(5);
    expect(reverseKey(3)).toBe(3);
    expect(reverseKey(5)).toBe(1);
  });

  it('rejects non-integers and out-of-range values', () => {
    expect(() => transformLikert(0, false)).toThrow(PsychometricError);
    expect(() => transformLikert(6, false)).toThrow(PsychometricError);
    expect(() => transformLikert(2.5, false)).toThrow(PsychometricError);
  });

  it('reverse-keys only when asked', () => {
    expect(transformLikert(2, false)).toBe(2);
    expect(transformLikert(2, true)).toBe(4);
  });
});

describe('scoreIpip', () => {
  it('computes facet means on the reverse-keyed scale', () => {
    const profile = scoreIpip(
      [
        { itemId: 'A1', value: 5 },
        { itemId: 'A2', value: 3 },
        { itemId: 'A3', value: 2 }, // reverse → 4
        { itemId: 'B1', value: 4 },
        { itemId: 'B2', value: 1 }, // reverse → 5
        { itemId: 'C1', value: 2 },
      ],
      bank
    );
    expect(profile.facets.PROS.mean).toBe(4); // (5+3+4)/3
    expect(profile.facets.CARE.mean).toBe(4.5); // (4+5)/2
    expect(profile.facets.EBDM.mean).toBe(2);
    expect(profile.answered).toBe(6);
    expect(profile.expected).toBe(6);
  });

  it('excludes non-directional facets from directionalMean', () => {
    const profile = scoreIpip(
      [
        { itemId: 'A1', value: 5 },
        { itemId: 'A2', value: 5 },
        { itemId: 'A3', value: 1 },
        { itemId: 'B1', value: 4 },
        { itemId: 'B2', value: 2 },
        { itemId: 'C1', value: 1 },
      ],
      bank
    );
    // directional facets: PROS (5,5,5)=5 and CARE (4,4)=4 → 4.5; EBDM (1) ignored
    expect(profile.facets.EBDM.mean).toBe(1);
    expect(profile.directionalMean).toBe(4.5);
  });

  it('never ranks: ranked is always false', () => {
    const profile = scoreIpip([{ itemId: 'A1', value: 3 }], bank);
    expect(profile.ranked).toBe(false);
    expect(profile.scaleMin).toBe(1);
    expect(profile.scaleMax).toBe(5);
  });

  it('returns null means for unanswered facets', () => {
    const profile = scoreIpip([{ itemId: 'A1', value: 4 }], bank);
    expect(profile.facets.CARE.mean).toBeNull();
    expect(profile.facets.CARE.count).toBe(0);
    expect(profile.facets.PROS.mean).toBe(4);
  });

  it('rejects unknown, duplicate and out-of-range answers', () => {
    expect(() => scoreIpip([{ itemId: 'ZZ', value: 3 }], bank)).toThrow(/ERR_UNKNOWN_IPIP_ITEM/);
    expect(() =>
      scoreIpip(
        [
          { itemId: 'A1', value: 3 },
          { itemId: 'A1', value: 4 },
        ],
        bank
      )
    ).toThrow(/ERR_DUPLICATE_IPIP_ITEM/);
    expect(() => scoreIpip([{ itemId: 'A1', value: 6 }], bank)).toThrow(PsychometricError);
  });

  it('rejects an empty bank', () => {
    expect(() => scoreIpip([], { ...bank, items: [] })).toThrow(/ERR_INVALID_BANK/);
  });

  it('keeps facet item lists in bank order', () => {
    const profile = scoreIpip([{ itemId: 'A1', value: 4 }], bank);
    expect(profile.facets.PROS.items).toEqual(['A1', 'A2', 'A3']);
  });
});
