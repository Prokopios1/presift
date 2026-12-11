import { describe, it, expect } from 'vitest';
import { buildDemoData } from '../seeder';
import { bank } from '../data/presift-bank';

const FACETS = ['PROS', 'CARE', 'JOY', 'DIST', 'POSEX', 'NEGEX', 'EBDM'];

describe('buildDemoData shape', () => {
  const demo = buildDemoData();

  it('builds the demo roster with one row per status', () => {
    expect(demo.candidates.length).toBe(9);
    expect(demo.candidates.some((c: any) => c.status === 'Completed')).toBe(true);
    expect(demo.candidates.some((c: any) => c.isLocked === true)).toBe(true);
  });

  it('carries no fit badge: the product issues profiles, not verdicts', () => {
    for (const c of demo.candidates) {
      expect((c as any).fitBadge).toBeNull();
    }
  });

  it('gives every completed candidate an IPIP profile with all seven facets', () => {
    for (const c of demo.candidates) {
      const ipip = (c as any).scoreResult.ipip;
      expect(Object.keys(ipip.facets).sort()).toEqual([...FACETS].sort());
      for (const code of FACETS) {
        expect(typeof ipip.facets[code].mean).toBe('number');
        expect(ipip.facets[code].mean).toBeGreaterThanOrEqual(1);
        expect(ipip.facets[code].mean).toBeLessThanOrEqual(5);
      }
      expect(ipip.ranked).toBe(false);
      expect(ipip.answered).toBe(24);
      expect(ipip.form).toBe(bank.ipip.form);
    }
  });

  it('gives every candidate a smile accuracy between 0 and 1', () => {
    for (const c of demo.candidates) {
      const smile = (c as any).scoreResult.smile;
      expect(smile.accuracy).toBeGreaterThanOrEqual(0);
      expect(smile.accuracy).toBeLessThanOrEqual(1);
      expect(smile.total).toBe(20);
    }
  });

  it('writes no ICAR or WLEIS fields', () => {
    const dump = JSON.stringify(demo);
    expect(dump).not.toMatch(/icar|percentile|wleis/i);
  });
});
