import { describe, it, expect } from 'vitest';
import { REFERENCE_SCORE, scalePercent, smileReferencePercent } from '@/lib/referenceMeans';

describe('referenceMeans', () => {
  it('uses one reference mean for the whole profile, not one per facet', () => {
    // Arrange & Act & Assert
    expect(REFERENCE_SCORE).toBe(3.3);
  });

  it('places a score on its own 1-5 scale as an exact percentage', () => {
    // Arrange & Act
    const score3_5 = scalePercent(3.5);
    const score2_7 = scalePercent(2.7);
    const score4 = scalePercent(4);
    // Assert
    expect(score3_5).toBeCloseTo(62.5, 5);
    expect(score2_7).toBeCloseTo(42.5, 5);
    expect(score4).toBeCloseTo(75, 5);
  });

  it('computes smileReferencePercent() as 60', () => {
    // Arrange & Act
    const pct = smileReferencePercent();
    // Assert
    expect(pct).toBe(60);
  });
});
