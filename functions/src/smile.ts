export interface SmileTrialConfig {
  trialId: string;
  start: number;
  end: number;
  groundTruth: 'genuine' | 'fake';
  isPractice?: boolean;
}

export interface SmileAnswer {
  trialId: string;
  perceived: 'genuine' | 'fake' | null;
  rtMs: number | null;
  status?: 'answered' | 'timeout';
}

export interface SmileRtFlags {
  fastThresholdMs: number;
  lateThresholdMs: number;
  fastCount: number;
  lateCount: number;
  outlierCount: number;
}

export interface SmileScoredAnswer {
  trialId: string;
  perceived: 'genuine' | 'fake' | null;
  correct: boolean | null;
  rtMs: number | null;
  status: 'answered' | 'timeout';
  fast: boolean;
  late: boolean;
}

export interface SmileScoringResult {
  score: number;
  total: number;
  answeredCount: number;
  validCount: number;
  excludedFastCount: number;
  timeoutCount: number;
  missCount: number;
  accuracy: number;
  lowEffort: boolean;
  lowEffortRatio: number;
  fastTrialCount: number;
  lateTrialCount: number;
  rtFlags: SmileRtFlags;
  realAccuracy: number | null;
  fakeAccuracy: number | null;
  realAnsweredCount: number;
  fakeAnsweredCount: number;
  realValidCount: number;
  fakeValidCount: number;
  realResponseRate: number | null;
  genuineBias: number | null;
  answers: SmileScoredAnswer[];
}

const FAST_RT_THRESHOLD_MS = 300;
const VALID_RT_MIN_MS = 300;
const LATE_RT_THRESHOLD_MS = 7000;

export function validateSmileAnswers(answers: any, trials: SmileTrialConfig[]): SmileAnswer[] {
  if (!Array.isArray(answers)) {
    throw new Error('ERR_INVALID_SMILE_ARRAY');
  }

  if (answers.length !== trials.length) {
    throw new Error(`ERR_SMILE_LENGTH_MISMATCH`);
  }

  const validTrialIds = new Set(trials.map((t) => t.trialId));
  const seenTrialIds = new Set<string>();

  const validated: SmileAnswer[] = [];

  for (const ans of answers) {
    if (!ans || typeof ans !== 'object') {
      throw new Error('ERR_INVALID_SMILE_ANSWER');
    }

    const { trialId, perceived, rtMs, status } = ans;

    if (!trialId || !validTrialIds.has(trialId)) {
      throw new Error(`ERR_INVALID_TRIAL_ID`);
    }

    if (seenTrialIds.has(trialId)) {
      throw new Error(`ERR_DUPLICATE_TRIAL_ID`);
    }
    seenTrialIds.add(trialId);

    if (perceived !== 'genuine' && perceived !== 'fake' && perceived !== null) {
      throw new Error(`ERR_INVALID_PERCEIVED_STRING`);
    }

    if (status !== undefined && status !== 'answered' && status !== 'timeout') {
      throw new Error('ERR_INVALID_SMILE_ANSWER');
    }

    const resolvedStatus: 'answered' | 'timeout' =
      status ?? (perceived === null ? 'timeout' : 'answered');

    if (
      (resolvedStatus === 'timeout' && perceived !== null) ||
      (resolvedStatus === 'answered' && perceived === null)
    ) {
      throw new Error(`ERR_INVALID_PERCEIVED_STRING`);
    }

    if (resolvedStatus === 'timeout') {
      if (rtMs !== null && (typeof rtMs !== 'number' || !Number.isFinite(rtMs) || rtMs < 0)) {
        throw new Error(`ERR_INVALID_RT_MS`);
      }
    } else if (typeof rtMs !== 'number' || !Number.isFinite(rtMs) || rtMs < 0) {
      throw new Error(`ERR_INVALID_RT_MS`);
    }

    validated.push({
      trialId,
      perceived,
      rtMs,
      status: resolvedStatus,
    });
  }

  return validated;
}

export function scoreSmileTask(answers: SmileAnswer[], trials: SmileTrialConfig[]): SmileScoringResult {
  const validated = validateSmileAnswers(answers, trials);
  const trialMap = new Map(trials.map((t) => [t.trialId, t]));

  let correctCount = 0;
  let answeredCount = 0;
  let validCount = 0;
  let validCorrectCount = 0;
  let excludedFastCount = 0;
  let timeoutCount = 0;
  let fastTrialCount = 0;
  let lateTrialCount = 0;
  let realAnsweredCount = 0;
  let realValidCount = 0;
  let realValidCorrectCount = 0;
  let fakeAnsweredCount = 0;
  let fakeValidCount = 0;
  let fakeValidCorrectCount = 0;
  let genuineResponseCount = 0;

  const scoredAnswers: SmileScoredAnswer[] = validated.map((ans) => {
    const trial = trialMap.get(ans.trialId)!;
    const status: 'answered' | 'timeout' =
      ans.status ?? (ans.perceived === null ? 'timeout' : 'answered');

    if (status === 'timeout' || ans.perceived === null) {
      timeoutCount += 1;
      return {
        trialId: ans.trialId,
        perceived: ans.perceived,
        correct: null,
        rtMs: ans.rtMs,
        status: 'timeout',
        fast: false,
        late: false,
      };
    }

    answeredCount += 1;
    const correct = ans.perceived === trial.groundTruth;
    if (correct) correctCount += 1;

    if (ans.perceived === 'genuine') {
      genuineResponseCount += 1;
    }

    const valid = ans.rtMs !== null && ans.rtMs >= VALID_RT_MIN_MS;
    if (valid) {
      validCount += 1;
      if (correct) validCorrectCount += 1;
    } else {
      excludedFastCount += 1;
    }

    if (trial.groundTruth === 'genuine') {
      realAnsweredCount += 1;
      if (valid) {
        realValidCount += 1;
        if (correct) realValidCorrectCount += 1;
      }
    } else {
      fakeAnsweredCount += 1;
      if (valid) {
        fakeValidCount += 1;
        if (correct) fakeValidCorrectCount += 1;
      }
    }

    const fast = ans.rtMs !== null && ans.rtMs < FAST_RT_THRESHOLD_MS;
    const late = ans.rtMs !== null && ans.rtMs > LATE_RT_THRESHOLD_MS;
    if (fast) fastTrialCount += 1;
    if (late) lateTrialCount += 1;

    return {
      trialId: ans.trialId,
      perceived: ans.perceived,
      correct,
      rtMs: ans.rtMs,
      status: 'answered',
      fast,
      late,
    };
  });

  const total = trials.length;
  // score is raw correct count over all answered trials; accuracy excludes fast (<300 ms) guesses.
  const accuracy = validCount > 0 ? validCorrectCount / validCount : 0;
  const lowEffortRatio = total > 0 ? fastTrialCount / total : 0;
  const lowEffort = total > 0 && lowEffortRatio > 0.20;
  const realAccuracy = realValidCount > 0 ? realValidCorrectCount / realValidCount : null;
  const fakeAccuracy = fakeValidCount > 0 ? fakeValidCorrectCount / fakeValidCount : null;

  const genuineTrialCount = trials.filter((t) => t.groundTruth === 'genuine').length;
  const baselineRealRate = total > 0 ? genuineTrialCount / total : 0;
  const realResponseRate = answeredCount > 0 ? genuineResponseCount / answeredCount : null;
  const genuineBias = realResponseRate !== null ? realResponseRate - baselineRealRate : null;


  return {
    score: correctCount,
    total,
    answeredCount,
    validCount,
    excludedFastCount,
    timeoutCount,
    missCount: timeoutCount,
    accuracy,
    lowEffort,
    lowEffortRatio,
    fastTrialCount,
    lateTrialCount,
    rtFlags: {
      fastThresholdMs: FAST_RT_THRESHOLD_MS,
      lateThresholdMs: LATE_RT_THRESHOLD_MS,
      fastCount: fastTrialCount,
      lateCount: lateTrialCount,
      outlierCount: fastTrialCount + lateTrialCount,
    },
    realAccuracy,
    fakeAccuracy,
    realAnsweredCount,
    fakeAnsweredCount,
    realValidCount,
    fakeValidCount,
    realResponseRate,
    genuineBias,
    answers: scoredAnswers,
  };
}
