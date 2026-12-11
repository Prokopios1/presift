import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { validateSmileAnswers, scoreSmileTask } from '../smile';
import { bank } from '../data/presift-bank';

const SMILE_TRIALS = (bank.smileTask?.trials || []).filter((t: any) => !t.isPractice);

const buildValidAnswers = () =>
  SMILE_TRIALS.map((t, idx) => ({
    trialId: t.trialId,
    perceived: (idx % 2 === 0 ? 'genuine' : 'fake') as 'genuine' | 'fake',
    rtMs: 1200 + idx * 50,
  }));

describe('Smile Perception Module (smile.ts)', () => {
  describe('validateSmileAnswers', () => {
    it('accepts valid 20 smile trial answers', () => {
      const valid = buildValidAnswers();
      const validated = validateSmileAnswers(valid, SMILE_TRIALS);
      expect(validated).toHaveLength(20);
      expect(validated[0].perceived).toBe('genuine');
    });

    it('rejects payload missing a trial', () => {
      const valid = buildValidAnswers();
      const incomplete = valid.slice(0, 19);
      expect(() => validateSmileAnswers(incomplete, SMILE_TRIALS)).toThrow(/ERR_SMILE_LENGTH_MISMATCH/);
    });

    it('rejects payload with duplicate trialId', () => {
      const valid = buildValidAnswers();
      valid[1] = { ...valid[0] };
      expect(() => validateSmileAnswers(valid, SMILE_TRIALS)).toThrow(/ERR_DUPLICATE_TRIAL_ID/);
    });

    it('rejects invalid perceived response string', () => {
      const valid = buildValidAnswers();
      (valid[0] as any).perceived = 'happy';
      expect(() => validateSmileAnswers(valid, SMILE_TRIALS)).toThrow(/ERR_INVALID_PERCEIVED_STRING/);
    });

    it('rejects negative reaction time rtMs < 0', () => {
      const valid = buildValidAnswers();
      valid[0].rtMs = -500;
      expect(() => validateSmileAnswers(valid, SMILE_TRIALS)).toThrow(/ERR_INVALID_RT_MS/);
    });

    it('accepts timeout entry with perceived null and rtMs null', () => {
      // Arrange
      const valid: any[] = buildValidAnswers();
      valid[0] = { trialId: SMILE_TRIALS[0].trialId, perceived: null, rtMs: null };

      // Act
      const validated = validateSmileAnswers(valid, SMILE_TRIALS);

      // Assert
      expect(validated).toHaveLength(SMILE_TRIALS.length);
      expect(validated[0].perceived).toBeNull();
      expect(validated[0].rtMs).toBeNull();
      expect(validated[0].status).toBe('timeout');
      expect(validated[1].status).toBe('answered');
    });

    it('rejects non-finite rtMs on answered trial and invalid rtMs on timeout trial', () => {
      // Arrange
      const nonFinite: any[] = buildValidAnswers();
      nonFinite[0].rtMs = Infinity;
      const badTimeoutRt: any[] = buildValidAnswers();
      badTimeoutRt[0] = { trialId: SMILE_TRIALS[0].trialId, perceived: null, rtMs: -1 };

      // Act & Assert
      expect(() => validateSmileAnswers(nonFinite, SMILE_TRIALS)).toThrow(/ERR_INVALID_RT_MS/);
      expect(() => validateSmileAnswers(badTimeoutRt, SMILE_TRIALS)).toThrow(/ERR_INVALID_RT_MS/);
    });
  });

  describe('scoreSmileTask', () => {
    it('scores 100% accuracy when all answers match ground truth', () => {
      const perfectAnswers = SMILE_TRIALS.map((t) => ({
        trialId: t.trialId,
        perceived: t.groundTruth as 'genuine' | 'fake',
        rtMs: 1000,
      }));

      const res = scoreSmileTask(perfectAnswers, SMILE_TRIALS);
      expect(res.score).toBe(20);
      expect(res.accuracy).toBe(1.0);
    });

    it('scores 0% accuracy when all answers invert ground truth', () => {
      const zeroAnswers = SMILE_TRIALS.map((t) => ({
        trialId: t.trialId,
        perceived: (t.groundTruth === 'genuine' ? 'fake' : 'genuine') as 'genuine' | 'fake',
        rtMs: 1000,
      }));

      const res = scoreSmileTask(zeroAnswers, SMILE_TRIALS);
      expect(res.score).toBe(0);
      expect(res.accuracy).toBe(0.0);
    });

    it('handles all-timeout payload without NaN and with zero score/accuracy', () => {
      // Arrange
      const allTimeouts = SMILE_TRIALS.map((t) => ({
        trialId: t.trialId,
        perceived: null,
        rtMs: null,
      }));

      // Act
      const res = scoreSmileTask(allTimeouts, SMILE_TRIALS);

      // Assert
      expect(res.score).toBe(0);
      expect(res.total).toBe(SMILE_TRIALS.length);
      expect(res.answeredCount).toBe(0);
      expect(res.timeoutCount).toBe(SMILE_TRIALS.length);
      expect(res.missCount).toBe(SMILE_TRIALS.length);
      expect(res.accuracy).toBe(0);
      expect(Number.isNaN(res.accuracy)).toBe(false);
      expect(res.realAccuracy).toBeNull();
      expect(res.fakeAccuracy).toBeNull();
      expect(res.realAnsweredCount).toBe(0);
      expect(res.fakeAnsweredCount).toBe(0);
      expect(res.realResponseRate).toBeNull();
      expect(res.genuineBias).toBeNull();
      expect(res.answers.every((a) => a.correct === null && a.status === 'timeout')).toBe(true);
    });

    it('scores mixed answered/timeout payload over answeredCount only and never credits timeouts', () => {
      // Arrange: first 10 answered (8 correct, 2 wrong), remaining 10 timed out (including fake trials)
      const mixedAnswers = SMILE_TRIALS.map((t, idx) => {
        if (idx >= 10) {
          return { trialId: t.trialId, perceived: null, rtMs: null };
        }
        const correctAnswer = t.groundTruth as 'genuine' | 'fake';
        const wrongAnswer = (t.groundTruth === 'genuine' ? 'fake' : 'genuine') as 'genuine' | 'fake';
        return {
          trialId: t.trialId,
          perceived: idx < 8 ? correctAnswer : wrongAnswer,
          rtMs: 1500,
        };
      });

      // Act
      const res = scoreSmileTask(mixedAnswers, SMILE_TRIALS);

      // Assert
      expect(res.score).toBe(8);
      expect(res.answeredCount).toBe(10);
      expect(res.timeoutCount).toBe(10);
      expect(res.missCount).toBe(10);
      expect(res.accuracy).toBeCloseTo(8 / 10, 6);
      expect(res.answers[10].correct).toBeNull();
      expect(res.answers[10].status).toBe('timeout');
    });

    it('computes fast and late RT flags on answered trials and preserves rtMs verbatim', () => {
      // Arrange
      const answers = SMILE_TRIALS.map((t, idx) => {
        if (idx === 0) return { trialId: t.trialId, perceived: t.groundTruth as 'genuine' | 'fake', rtMs: 250 };
        if (idx === 1) return { trialId: t.trialId, perceived: t.groundTruth as 'genuine' | 'fake', rtMs: 7001 };
        if (idx === 2) return { trialId: t.trialId, perceived: null, rtMs: null };
        return { trialId: t.trialId, perceived: t.groundTruth as 'genuine' | 'fake', rtMs: 300 };
      });

      // Act
      const res = scoreSmileTask(answers, SMILE_TRIALS);

      // Assert
      expect(res.answers[0].fast).toBe(true);
      expect(res.answers[0].late).toBe(false);
      expect(res.answers[0].rtMs).toBe(250);
      expect(res.answers[1].fast).toBe(false);
      expect(res.answers[1].late).toBe(true);
      expect(res.answers[1].rtMs).toBe(7001);
      expect(res.answers[2].fast).toBe(false);
      expect(res.answers[2].late).toBe(false);
      expect(res.answers[2].rtMs).toBeNull();
      expect(res.answers[3].fast).toBe(false);
      expect(res.answers[3].late).toBe(false);
      expect(res.fastTrialCount).toBe(1);
      expect(res.lateTrialCount).toBe(1);
      expect(res.rtFlags).toEqual({
        fastThresholdMs: 300,
        lateThresholdMs: 7000,
        fastCount: 1,
        lateCount: 1,
        outlierCount: 2,
      });
    });

    it('computes exact realAccuracy, fakeAccuracy, realResponseRate, and genuineBias', () => {
      // Arrange: 4-trial crafted set (2 genuine, 2 fake; baselineRealRate = 0.5)
      // On genuine trials: 2/2 answered 'genuine' (realAccuracy = 1.0)
      // On fake trials: 1 answered 'genuine' (wrong), 1 answered 'fake' (right) -> fakeAccuracy = 0.5
      // realResponseRate = 3/4 = 0.75 -> genuineBias = 0.75 - 0.5 = +0.25
      const craftedTrials = [
        { trialId: 't1', start: 0, end: 4, groundTruth: 'genuine' as const },
        { trialId: 't2', start: 5, end: 9, groundTruth: 'genuine' as const },
        { trialId: 't3', start: 10, end: 14, groundTruth: 'fake' as const },
        { trialId: 't4', start: 15, end: 19, groundTruth: 'fake' as const },
      ];
      const craftedAnswers = [
        { trialId: 't1', perceived: 'genuine' as const, rtMs: 1000 },
        { trialId: 't2', perceived: 'genuine' as const, rtMs: 1000 },
        { trialId: 't3', perceived: 'genuine' as const, rtMs: 1000 },
        { trialId: 't4', perceived: 'fake' as const, rtMs: 1000 },
      ];

      // Act
      const res = scoreSmileTask(craftedAnswers, craftedTrials);

      // Assert
      expect(res.realAnsweredCount).toBe(2);
      expect(res.fakeAnsweredCount).toBe(2);
      expect(res.realAccuracy).toBeCloseTo(1.0, 6);
      expect(res.fakeAccuracy).toBeCloseTo(0.5, 6);
      expect(res.realResponseRate).toBeCloseTo(0.75, 6);
      expect(res.genuineBias).toBeCloseTo(0.25, 6);
    });

    it('excludes fast guesses (<300 ms) from accuracy and subscale accuracies while keeping score raw', () => {
      // Arrange
      const trials = Array.from({ length: 10 }, (_, idx) => ({
        trialId: `t_${idx}`,
        start: idx * 5,
        end: idx * 5 + 4,
        groundTruth: (idx % 2 === 0 ? 'genuine' : 'fake') as 'genuine' | 'fake',
      }));
      const answers = trials.map((t, idx) => {
        if (idx === 0) {
          return {
            trialId: t.trialId,
            perceived: 'fake' as const, // wrong answer on genuine trial
            rtMs: 250,
          };
        }
        return {
          trialId: t.trialId,
          perceived: t.groundTruth,
          rtMs: 1000,
        };
      });

      // Act
      const res = scoreSmileTask(answers, trials);

      // Assert
      expect(res.score).toBe(9);
      expect(res.answeredCount).toBe(10);
      expect(res.validCount).toBe(9);
      expect(res.fastTrialCount).toBe(1);
      expect(res.excludedFastCount).toBe(1);
      expect(res.accuracy).toBe(1.0);
      expect(res.realValidCount).toBe(4);
      expect(res.fakeValidCount).toBe(5);
      expect(res.realAccuracy).toBe(1.0);
      expect(res.fakeAccuracy).toBe(1.0);
    });

    it('flags lowEffort strictly above 20% fast trials (10/45 true vs 9/45 false)', () => {
      // Arrange
      const trials = Array.from({ length: 45 }, (_, idx) => ({
        trialId: `t_${idx}`,
        start: idx * 5,
        end: idx * 5 + 4,
        groundTruth: (idx % 2 === 0 ? 'genuine' : 'fake') as 'genuine' | 'fake',
      }));
      const buildWithFastCount = (fastCount: number) =>
        trials.map((t, idx) => ({
          trialId: t.trialId,
          perceived: t.groundTruth,
          rtMs: idx < fastCount ? 200 : 1200,
        }));

      // Act
      const resTenFast = scoreSmileTask(buildWithFastCount(10), trials);
      const resNineFast = scoreSmileTask(buildWithFastCount(9), trials);

      // Assert
      expect(resTenFast.lowEffort).toBe(true);
      expect(resTenFast.lowEffortRatio).toBeCloseTo(10 / 45, 6);
      expect(resNineFast.lowEffort).toBe(false);
      expect(resNineFast.lowEffortRatio).toBeCloseTo(9 / 45, 6);
    });

    it('returns validCount 0, accuracy 0 (no NaN), and lowEffort true when all trials are fast', () => {
      // Arrange
      const trials = Array.from({ length: 45 }, (_, idx) => ({
        trialId: `t_${idx}`,
        start: idx * 5,
        end: idx * 5 + 4,
        groundTruth: (idx % 2 === 0 ? 'genuine' : 'fake') as 'genuine' | 'fake',
      }));
      const allFastAnswers = trials.map((t) => ({
        trialId: t.trialId,
        perceived: t.groundTruth,
        rtMs: 100,
      }));

      // Act
      const res = scoreSmileTask(allFastAnswers, trials);

      // Assert
      expect(res.validCount).toBe(0);
      expect(res.excludedFastCount).toBe(45);
      expect(res.accuracy).toBe(0);
      expect(Number.isNaN(res.accuracy)).toBe(false);
      expect(res.realAccuracy).toBeNull();
      expect(res.fakeAccuracy).toBeNull();
      expect(res.lowEffort).toBe(true);
      expect(res.lowEffortRatio).toBe(1);
    });
  });

  describe('bank ↔ asset contract', () => {
    it('enforces 21-clip bank structure (1 practice, 10 genuine + 10 fake scored) and resolves all video assets on disk', () => {
      // Arrange
      const trials = bank.smileTask?.trials ?? [];
      const repoRoot = path.resolve(__dirname, '../../..');
      const videoDir = path.join(repoRoot, 'public', 'assets', 'video');

      // Act
      const practiceTrials = trials.filter((t: any) => Boolean(t.isPractice));
      const scoredTrials = trials.filter((t: any) => !t.isPractice);
      const genuineScored = scoredTrials.filter((t: any) => t.groundTruth === 'genuine');
      const fakeScored = scoredTrials.filter((t: any) => t.groundTruth === 'fake');

      // Assert
      expect(trials).toHaveLength(21);
      expect(practiceTrials).toHaveLength(1);
      expect(scoredTrials).toHaveLength(20);
      expect(genuineScored).toHaveLength(10);
      expect(fakeScored).toHaveLength(10);
      expect(fs.existsSync(videoDir)).toBe(true);

      for (const trial of trials) {
        expect(trial.videoUrl.startsWith('/assets/video/')).toBe(true);
        const filename = trial.videoUrl.slice('/assets/video/'.length);
        expect(filename.length).toBeGreaterThan(0);
        const assetPath = path.join(videoDir, filename);
        expect(fs.existsSync(assetPath)).toBe(true);
      }
    });
  });
});
