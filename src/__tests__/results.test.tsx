import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from '@/contexts/I18nContext';
import { ResultSummary } from '@/components/ResultSummary';
import { IPIP_FACETS, facetBand } from '@/lib/ipip';
import { hitMiss, sensitivity, wilsonPercent, probit } from '@/lib/results';

const answer = (perceived: 'genuine' | 'fake', correct: boolean) => ({
  trialId: `t_${Math.random()}`,
  perceived,
  correct,
  rtMs: 1200,
  status: 'answered' as const,
});

describe('smile contingency table', () => {
  it('splits the four cells from perceived + correct alone', () => {
    const answers = [
      answer('genuine', true),
      answer('genuine', true),
      answer('genuine', false),
      answer('fake', true),
      answer('fake', false),
    ];
    expect(hitMiss({ answers })).toMatchObject({
      hits: 2,
      falseAlarms: 1,
      correctRejections: 1,
      misses: 1,
      answered: 5,
      timeouts: 0,
    });
  });

  it('counts unanswered trials separately and returns null without answers', () => {
    const withTimeout = [
      ...Array.from({ length: 4 }, () => answer('fake', true)),
      { trialId: 'x', perceived: null, correct: null, rtMs: null, status: 'timeout' as const },
    ];
    expect(hitMiss({ answers: withTimeout })?.timeouts).toBe(1);
    expect(hitMiss({ answers: withTimeout })?.correctRejections).toBe(4);
    expect(hitMiss({})).toBeNull();
    expect(hitMiss(null)).toBeNull();
  });
});

describe('sensitivity', () => {
  it('gives d′ = 0 and c = 0 when behaviour is at chance with no lean', () => {
    const t = hitMiss({
      answers: [
        ...Array.from({ length: 5 }, () => answer('genuine', true)),
        ...Array.from({ length: 5 }, () => answer('genuine', false)),
        ...Array.from({ length: 5 }, () => answer('fake', true)),
        ...Array.from({ length: 5 }, () => answer('fake', false)),
      ],
    });
    const s = sensitivity(t)!;
    expect(s.dPrime).toBeCloseTo(0, 1);
    expect(Math.abs(s.biasC)).toBeLessThan(0.01);
  });

  it('moves d′ up when hits rise and stays finite at the ceiling', () => {
    const perfect = sensitivity(
      hitMiss({
        answers: [
          ...Array.from({ length: 10 }, () => answer('genuine', true)),
          ...Array.from({ length: 10 }, () => answer('fake', true)),
        ],
      }),
    )!;
    expect(perfect.dPrime).toBeGreaterThan(2);
    expect(Number.isFinite(perfect.dPrime)).toBe(true);
  });

  it('returns null when one clip type is missing', () => {
    expect(sensitivity(hitMiss({ answers: [answer('genuine', true)] }))).toBeNull();
    expect(sensitivity(null)).toBeNull();
  });
});

describe('Wilson interval', () => {
  it('brackets 15 of 20 near the textbook 53–89%', () => {
    const [lo, hi] = wilsonPercent(15, 20)!;
    expect(lo).toBeGreaterThan(52);
    expect(lo).toBeLessThan(54);
    expect(hi).toBeGreaterThan(88);
    expect(hi).toBeLessThan(90);
  });

  it('stays inside 0–100 at the extremes', () => {
    const [loPerfect, hiPerfect] = wilsonPercent(20, 20)!;
    expect(loPerfect).toBeGreaterThan(80);
    expect(hiPerfect).toBe(100);
    const [loZero, hiZero] = wilsonPercent(0, 20)!;
    expect(loZero).toBe(0);
    expect(hiZero).toBeLessThan(20);
  });

  it('returns null for an empty denominator', () => {
    expect(wilsonPercent(0, 0)).toBeNull();
  });
});

describe('probit', () => {
  it('matches known quantiles', () => {
    expect(probit(0.5)).toBeCloseTo(0, 6);
    expect(probit(0.975)).toBeCloseTo(1.96, 2);
    expect(probit(0.025)).toBeCloseTo(-1.96, 2);
  });
});

const sampleFacets = Object.fromEntries(IPIP_FACETS.map((f) => [f.code, { mean: 3.5 }]));
const sampleSmile = {
  accuracy: 0.75,
  score: 15,
  answeredCount: 20,
  answers: [
    ...Array.from({ length: 8 }, () => answer('genuine', true)),
    ...Array.from({ length: 2 }, () => answer('genuine', false)),
    ...Array.from({ length: 7 }, () => answer('fake', true)),
    ...Array.from({ length: 3 }, () => answer('fake', false)),
  ],
};

describe('ResultSummary reference markers and copy', () => {
  it('draws 7 ticks for a male candidate, 7 for a female candidate with different positions, and 0 when sex is null', () => {
    // Arrange
    const renderPanel = (sex: 'male' | 'female' | null) =>
      render(
        <I18nProvider>
          <ResultSummary
            variant="candidate"
            sex={sex}
            smile={sampleSmile}
            ipipFacets={sampleFacets}
            directionalMean={3.5}
            facets={IPIP_FACETS}
            band={(m) => facetBand(m, (_k, d) => d ?? '')}
          />
        </I18nProvider>
      );

    // Act — male
    const maleView = renderPanel('male');
    const maleTicks = maleView.container.querySelectorAll('[data-testid^="reference-tick-"]');
    const maleLefts = Array.from(maleTicks).map((el) => (el as HTMLElement).style.left);
    maleView.unmount();

    // Act — female
    const femaleView = renderPanel('female');
    const femaleTicks = femaleView.container.querySelectorAll('[data-testid^="reference-tick-"]');
    const femaleLefts = Array.from(femaleTicks).map((el) => (el as HTMLElement).style.left);
    femaleView.unmount();

    // Act — null
    const nullView = renderPanel(null);
    const nullTicks = nullView.container.querySelectorAll('[data-testid^="reference-tick-"]');

    // Assert
    expect(maleTicks).toHaveLength(7);
    expect(femaleTicks).toHaveLength(7);
    expect(maleLefts).not.toEqual(femaleLefts);
    expect(nullTicks).toHaveLength(0);
  });

  it('prints the fixed 12/20 (60 %) smile reference line, shows the reference note, and omits removed caveats', () => {
    // Arrange & Act
    render(
      <I18nProvider>
        <ResultSummary
          variant="candidate"
          sex="male"
          smile={sampleSmile}
          ipipFacets={sampleFacets}
          directionalMean={3.5}
          facets={IPIP_FACETS}
          band={(m) => facetBand(m, (_k, d) => d ?? '')}
        />
      </I18nProvider>
    );

    // Assert
    expect(screen.getByText('Reference mean: 12/20 (60 %).')).toBeTruthy();
    expect(
      screen.getByText('The red line is the mean for men/women of an English-speaking sample (provisional values).')
    ).toBeTruthy();
    expect(screen.queryByText(/Ten completed assessments are needed/i)).toBeNull();
    expect(screen.queryByText(/No Greek population norms exist/i)).toBeNull();
    expect(screen.queryByText(/These are descriptions, not a verdict/i)).toBeNull();
  });
});
