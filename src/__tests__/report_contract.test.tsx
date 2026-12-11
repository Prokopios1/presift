import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from '@/contexts/I18nContext';
import { ResultSummary } from '@/components/ResultSummary';
import { IPIP_FACETS } from '@/lib/ipip';
import { REFERENCE_SCORE, scalePercent, smileReferencePercent } from '@/lib/referenceMeans';

/**
 * Contract lock (P.'s standing rule: every order locks what already works).
 *
 * These assertions are deliberately about things that have gone missing before:
 * the clip squares, the red mean line, the reference line, the exact percentage.
 * If a future refactor drops one of them, this file fails instead of the page
 * quietly getting shorter.
 */

const answers = Array.from({ length: 20 }, (_, i) => ({
  trialId: `smile_${String(i + 2).padStart(2, '0')}`,
  perceived: i === 3 ? null : i % 2 === 0 ? 'genuine' : 'fake',
  correct: i === 3 ? false : i % 3 !== 0,
  rtMs: 900 + i * 10,
  status: i === 3 ? 'timeout' : 'answered',
}));

const smile = {
  accuracy: 0.65,
  score: 13,
  answeredCount: 19,
  timeoutCount: 1,
  answers,
};

const facets = {
  PROS: { mean: 3.5, count: 4 },
  CARE: { mean: 3.5, count: 4 },
  JOY: { mean: 3.0, count: 3 },
  DIST: { mean: 4.0, count: 4 },
  POSEX: { mean: 2.674, count: 4 },
  NEGEX: { mean: 3.0, count: 4 },
  EBDM: { mean: 3.0, count: 3 },
};

const renderPanel = (variant: 'candidate' | 'recruiter') =>
  render(
    <I18nProvider>
      <ResultSummary
        variant={variant}
        smile={smile as any}
        ipipFacets={facets as any}
        directionalMean={3.35}
        facets={IPIP_FACETS}
      />
    </I18nProvider>
  );

describe.each(['candidate', 'recruiter'] as const)('report contract — %s variant', (variant) => {
  it('keeps the 20 clip squares, coloured by outcome', () => {
    // Arrange
    const view = renderPanel(variant);
    // Act
    const strip = view.container.querySelector('[data-testid="clip-strip"]');
    const cells = view.container.querySelectorAll('[data-testid^="clip-cell-"]');
    const outcomes = Array.from(cells).map((c) => c.getAttribute('data-outcome'));
    // Assert
    expect(strip).not.toBeNull();
    expect(cells).toHaveLength(20);
    expect(outcomes).toContain('correct');
    expect(outcomes).toContain('wrong');
    expect(outcomes).toContain('timeout');
  });

  it('keeps one red mean line on each of the 7 facets, at the reference score', () => {
    // Arrange
    const view = renderPanel(variant);
    // Act
    const ticks = Array.from(view.container.querySelectorAll('[data-testid^="reference-tick-"]'));
    // Assert
    expect(ticks).toHaveLength(7);
    expect(parseFloat((ticks[0] as HTMLElement).style.left)).toBeCloseTo(scalePercent(REFERENCE_SCORE), 3);
  });

  it('keeps the smile reference line at 12/20', () => {
    // Arrange & Act
    renderPanel(variant);
    // Assert
    expect(screen.getByText(new RegExp(`12/20 \\(${smileReferencePercent()} %\\)`))).toBeTruthy();
  });

  it('prints the exact scale percentage for every facet that has a score', () => {
    // Arrange
    renderPanel(variant);
    // Act
    const shown = ['62.5 %', '50.0 %', '75.0 %', '41.9 %'];
    // Assert
    shown.forEach((pct) => expect(screen.getAllByText(pct).length).toBeGreaterThan(0));
  });
});
