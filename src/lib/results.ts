/**
 * Signal-detection helpers for the smile task.
 *
 * The task has 20 scored clips: 10 spontaneous ("genuine") and 10 posed
 * ("fake"). Chance is therefore 50% by construction, so these numbers need no
 * population norms to be meaningful — unlike the IPIP facets, which stay as
 * raw 1-5 means because no Greek norms exist.
 *
 * Everything here is pure and tolerant of missing fields: documents written
 * before the per-trial `answers` array existed simply render less detail.
 */

export interface StoredSmileAnswer {
  trialId: string;
  perceived: 'genuine' | 'fake' | null;
  correct: boolean | null;
  rtMs: number | null;
  status?: 'answered' | 'timeout';
}

export interface StoredSmileResult {
  accuracy?: number;
  score?: number;
  total?: number;
  answeredCount?: number;
  timeoutCount?: number;
  realAccuracy?: number | null;
  fakeAccuracy?: number | null;
  genuineBias?: number | null;
  answers?: StoredSmileAnswer[];
}

export interface HitMiss {
  hits: number;
  misses: number;
  falseAlarms: number;
  correctRejections: number;
  answered: number;
  timeouts: number;
}

/**
 * Contingency table from the stored per-trial answers.
 * `perceived` plus `correct` is enough: a "genuine" answer that is wrong was a
 * posed clip, and a "fake" answer that is wrong was a spontaneous clip.
 */
export function hitMiss(smile?: StoredSmileResult | null): HitMiss | null {
  const answers = smile?.answers;
  if (!Array.isArray(answers) || answers.length === 0) return null;

  let hits = 0;
  let misses = 0;
  let falseAlarms = 0;
  let correctRejections = 0;
  let timeouts = 0;

  for (const a of answers) {
    if (a.status === 'timeout' || a.perceived === null || a.correct === null) {
      timeouts += 1;
      continue;
    }
    if (a.perceived === 'genuine') {
      if (a.correct) hits += 1;
      else falseAlarms += 1;
    } else {
      if (a.correct) correctRejections += 1;
      else misses += 1;
    }
  }

  return {
    hits,
    misses,
    falseAlarms,
    correctRejections,
    answered: hits + misses + falseAlarms + correctRejections,
    timeouts,
  };
}

/** Wilson score interval for a proportion, as percentages rounded to 1 dp. */
export function wilsonPercent(k: number, n: number, z = 1.96): [number, number] | null {
  if (!Number.isFinite(k) || !Number.isFinite(n) || n <= 0) return null;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [round1(100 * Math.max(0, centre - margin)), round1(100 * Math.min(1, centre + margin))];
}

/** Inverse standard normal CDF (Acklam's approximation, |error| < 1.15e-9). */
export function probit(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > phigh) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * d' (sensitivity) and c (response bias) from a contingency table.
 * A half-count correction keeps the numbers finite when someone scores 0 or 10
 * on one type; the correction pulls extreme cells toward chance, which is the
 * honest direction.
 */
export function sensitivity(table: HitMiss | null): { dPrime: number; biasC: number } | null {
  if (!table) return null;
  const nGenuine = table.hits + table.misses;
  const nFake = table.falseAlarms + table.correctRejections;
  if (nGenuine === 0 || nFake === 0) return null;
  const hitRate = (table.hits + 0.5) / (nGenuine + 1);
  const faRate = (table.falseAlarms + 0.5) / (nFake + 1);
  const dPrime = probit(hitRate) - probit(faRate);
  const biasC = -0.5 * (probit(hitRate) + probit(faRate));
  return { dPrime: round2(dPrime), biasC: round2(biasC) };
}

/** Plain words for d'. Deliberately coarse: 20 trials cannot support fine bands. */
export function sensitivityBand(dPrime: number, t: (k: string, d?: string) => string): string {
  if (dPrime < 0.5) return t('results.dprime.chance', 'Near chance');
  if (dPrime < 1.2) return t('results.dprime.modest', 'Slightly better than chance');
  if (dPrime < 2.5) return t('results.dprime.clear', 'Clearly better than chance');
  return t('results.dprime.strong', 'Well above chance');
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
