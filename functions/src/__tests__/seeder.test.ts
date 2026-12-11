import { describe, it, expect } from 'vitest';
import { buildDemoData } from '../seeder';

describe('buildDemoData', () => {
  it('returns a demo recruiter with 5 credits and VAT info', () => {
    // Arrange
    // Act
    const data = buildDemoData();
    // Assert
    expect(data.recruiter.email).toBe('demo_recruiter@presift.app');
    expect(data.recruiter.credits).toBe(5);
    expect(data.recruiter.vatId).toBeTruthy();
  });

  it('creates exactly 3 active assessment links', () => {
    // Act
    const data = buildDemoData();
    // Assert
    expect(data.assessments).toHaveLength(3);
    for (const a of data.assessments) expect(a.active).toBe(true);
  });

  it('creates 9 candidates: 8 completed, 1 locked, 1 integrity-flagged, no fit badges', () => {
    // Act
    const data = buildDemoData();
    // Assert
    expect(data.candidates).toHaveLength(9);
    expect(data.candidates.filter((c) => c.isLocked)).toHaveLength(1);
    expect(data.candidates.filter((c) => c.status === 'Completed')).toHaveLength(8);
    expect(data.candidates.every((c) => c.fitBadge === null)).toBe(true);
  });

  it('locks exactly one candidate and it is Frank Pending', () => {
    // Act
    const data = buildDemoData();
    // Assert
    const lockedCandidates = data.candidates.filter((c) => c.isLocked);
    expect(lockedCandidates).toHaveLength(1);
    expect(lockedCandidates[0].name).toBe('Frank Pending');
  });

  it('flags exactly one candidate with 3+ integrity events', () => {
    // Act
    const data = buildDemoData();
    // Assert
    const flagged = data.candidates.filter((c) => (c.integrityEvents?.length ?? 0) >= 3);
    expect(flagged).toHaveLength(1);
  });

  it('produces IPIP profiles and smile accuracies within range', () => {
    // Act
    const data = buildDemoData();
    // Assert
    for (const c of data.candidates) {
      for (const facet of Object.values(c.scoreResult.ipip.facets) as any[]) {
        expect(facet.mean).toBeGreaterThanOrEqual(1);
        expect(facet.mean).toBeLessThanOrEqual(5);
      }
      expect(c.scoreResult.smile.accuracy).toBeGreaterThanOrEqual(0);
      expect(c.scoreResult.smile.accuracy).toBeLessThanOrEqual(1);
    }
  });
});