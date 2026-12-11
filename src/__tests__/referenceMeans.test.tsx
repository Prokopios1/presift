import { describe, it, expect } from 'vitest';
import { FACET_REFERENCE, facetReference, smileReferencePercent } from '@/lib/referenceMeans';

describe('referenceMeans', () => {
  it('returns the male row for "male"', () => {
    // Arrange
    const codes = Object.keys(FACET_REFERENCE.male) as (keyof typeof FACET_REFERENCE.male)[];
    // Act
    const results = codes.map((code) => facetReference('male', code));
    // Assert
    expect(results).toEqual(codes.map((code) => FACET_REFERENCE.male[code]));
  });

  it('returns the female row for "female"', () => {
    // Arrange
    const codes = Object.keys(FACET_REFERENCE.female) as (keyof typeof FACET_REFERENCE.female)[];
    // Act
    const results = codes.map((code) => facetReference('female', code));
    // Assert
    expect(results).toEqual(codes.map((code) => FACET_REFERENCE.female[code]));
  });

  it('returns null when sex is null or unknown and when facet code is missing', () => {
    // Arrange
    const invalidSex = 'other' as unknown as null;
    // Act
    const fromNull = facetReference(null, 'PROS');
    const fromBadSex = facetReference(invalidSex, 'PROS');
    const fromEmptyCode = facetReference('male', '');
    const fromUnknownCode = facetReference('female', 'UNKNOWN');
    // Assert
    expect(fromNull).toBeNull();
    expect(fromBadSex).toBeNull();
    expect(fromEmptyCode).toBeNull();
    expect(fromUnknownCode).toBeNull();
  });

  it('computes smileReferencePercent() as 60', () => {
    // Arrange & Act
    const pct = smileReferencePercent();
    // Assert
    expect(pct).toBe(60);
  });
});
