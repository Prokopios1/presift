import { describe, it, expect } from 'vitest';
import { buildReference, type RawReference } from '@/lib/reference';

const t = (k: string, d?: string) => d ?? k;

const raw = (over: Partial<RawReference> = {}): RawReference => ({
  minGroupN: 10,
  counts: { all: 30, male: 12, female: 18, unknown: 0 },
  means: {
    all: { PROS: { mean: 3.6, n: 30 } },
    male: { PROS: { mean: 3.4, n: 12 } },
    female: { PROS: { mean: 3.8, n: 18 } },
  },
  smile: { all: { mean: 0.61, n: 30 }, male: { mean: 0.59, n: 12 }, female: { mean: 0.63, n: 18 } },
  window: { from: '2026-01-02T10:00:00.000Z', to: '2026-02-09T10:00:00.000Z' },
  ...over,
});

describe('reference means', () => {
  it('picks the bucket that matches the declared sex', () => {
    expect(buildReference(raw(), 'male', t)?.means.PROS).toBe(3.4);
    expect(buildReference(raw(), 'female', t)?.means.PROS).toBe(3.8);
    expect(buildReference(raw(), null, t)?.means.PROS).toBe(3.6);
  });

  it('names the group and the window so the sample is identifiable', () => {
    const ref = buildReference(raw(), 'female', t)!;
    expect(ref.n).toBe(18);
    expect(ref.label).toContain('Women');
    expect(ref.label).toContain('02.01.2026');
  });

  it('refuses to draw a mean below the minimum group size', () => {
    const small = raw({ counts: { all: 4, male: 4, female: 0, unknown: 0 }, means: { male: { PROS: { mean: 3.4, n: 4 } } } });
    const ref = buildReference(small, 'male', t)!;
    expect(ref.n).toBe(4);
    expect(Object.keys(ref.means)).toHaveLength(0);
    expect(ref.smileMean).toBeNull();
  });

  it('returns null when the group is empty or the payload is missing', () => {
    expect(buildReference(raw({ counts: { all: 0, male: 0, female: 0, unknown: 0 } }), 'male', t)).toBeNull();
    expect(buildReference(null, 'male', t)).toBeNull();
  });
});
