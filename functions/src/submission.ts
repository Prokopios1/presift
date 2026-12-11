import { IpipAnswer, IpipProfile, IpipsBank, scoreIpip } from './psychometrics';
import { ItemBank } from './session';
import { SmileAnswer, validateSmileAnswers, SmileTrialConfig } from './smile';

export interface AssessmentSubmission {
  sessionId: string;
  answers: IpipAnswer[];
  smileAnswers?: SmileAnswer[];
}

export class SubmissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubmissionError';
  }
}

export function candidateDocId(sessionId: string): string {
  if (!sessionId) throw new SubmissionError('ERR_MISSING_SESSION_ID');
  return 'cand_' + sessionId;
}

/**
 * Validate a submitAssessment payload.
 *
 * The IPIP stage is a self-report: there is no answer key to leak, so the checks
 * are about shape and range, not about guessing. Exactly one answer per bank item,
 * 1-5 integer, no duplicates, no smuggled scoring fields.
 */
export function validateSubmission(payload: any, bank: ItemBank) {
  if (!payload || typeof payload !== 'object') throw new SubmissionError('ERR_INVALID_PAYLOAD');
  if (!payload.sessionId) throw new SubmissionError('ERR_MISSING_SESSION_ID');

  const expectedIds = new Set(bank.ipip.items.map((i) => i.id));

  const rawIpip = payload.ipip ?? payload.answers;
  if (!Array.isArray(rawIpip) || rawIpip.length !== expectedIds.size) {
    throw new SubmissionError('ERR_INVALID_IPIP_ARRAY');
  }

  const seen = new Set<string>();
  const normalizedIpip: IpipAnswer[] = [];
  for (const item of rawIpip) {
    if (!item || typeof item !== 'object') throw new SubmissionError('ERR_INVALID_IPIP_ARRAY');
    if ('facet' in item || 'reverse' in item || 'correctIndex' in item || 'score' in item) {
      throw new SubmissionError('ERR_FORBIDDEN_KEY');
    }
    if (!expectedIds.has(item.itemId)) throw new SubmissionError('ERR_UNKNOWN_IPIP_ITEM');
    if (seen.has(item.itemId)) throw new SubmissionError('ERR_DUPLICATE_IPIP_ITEM');
    seen.add(item.itemId);
    if (!Number.isInteger(item.value) || item.value < 1 || item.value > 5) {
      throw new SubmissionError('ERR_INVALID_LIKERT_VALUE');
    }
    normalizedIpip.push({ itemId: item.itemId, value: item.value });
  }

  let smileAnswers: SmileAnswer[] | undefined = undefined;
  const rawSmile = payload.smileAnswers || payload.smile;
  if (rawSmile !== undefined) {
    if (!Array.isArray(rawSmile)) throw new SubmissionError('ERR_INVALID_SMILE_ARRAY');
    const smileTrials: SmileTrialConfig[] = (bank.smileTask?.trials || [])
      .filter((t: any) => !t.isPractice)
      .map((t: any) => ({
        trialId: t.trialId,
        start: t.start,
        end: t.end,
        groundTruth: (t.groundTruth === 'fake' ? 'fake' : 'genuine') as 'genuine' | 'fake',
      }));
    smileAnswers = validateSmileAnswers(rawSmile, smileTrials);
  }

  return {
    sessionId: payload.sessionId,
    ipip: normalizedIpip,
    ...(smileAnswers !== undefined ? { smileAnswers } : {}),
  };
}

/** Score a validated submission's IPIP stage. */
export function processSubmission(submission: AssessmentSubmission, ipipBank: IpipsBank): IpipProfile {
  if (submission.answers.length !== ipipBank.items.length) {
    throw new SubmissionError('ERR_LENGTH_MISMATCH');
  }
  return scoreIpip(submission.answers, ipipBank);
}
