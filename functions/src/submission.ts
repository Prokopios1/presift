import { ScoringResult, evaluateCandidate } from './psychometrics';
import { SessionKey, ItemBank } from './session';
import { SmileAnswer, validateSmileAnswers, SmileTrialConfig } from './smile';

export interface AssessmentSubmission {
  sessionId: string;
  answers: {
    itemId: string;
    selectedIndex: number | null;
  }[];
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

export function validateSubmission(payload: any, bank: ItemBank) {
  if (!payload || typeof payload !== 'object') throw new SubmissionError('ERR_INVALID_PAYLOAD');
  if (!payload.sessionId) throw new SubmissionError('ERR_MISSING_SESSION_ID');

  if (!Array.isArray(payload.icar) || payload.icar.length !== bank.cognitive.items.length) throw new SubmissionError('ERR_INVALID_ICAR_ARRAY');

  const icarIds = new Set<string>();
  const normalizedIcar: { itemId: string; selectedIndex: number | null }[] = [];
  for (const item of payload.icar) {
    if ('correctAnswerKey' in item || 'correctIndex' in item || 'irt' in item || 'difficulty' in item || 'parameterization' in item) {
      throw new SubmissionError('ERR_FORBIDDEN_KEY');
    }
    const bankItem = bank.cognitive.items.find(i => i.id === item.itemId);
    if (!bankItem) throw new SubmissionError(`ERR_UNKNOWN_ICAR_ITEM`);
    if (icarIds.has(item.itemId)) throw new SubmissionError(`ERR_DUPLICATE_ICAR_ITEM`);
    icarIds.add(item.itemId);
    if (item.selectedIndex !== null && (!Number.isInteger(item.selectedIndex) || item.selectedIndex < 0 || item.selectedIndex > 3)) {
      throw new SubmissionError(`ERR_INVALID_SELECTED_INDEX`);
    }
    normalizedIcar.push({ itemId: item.itemId, selectedIndex: item.selectedIndex });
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
    icar: normalizedIcar,
    ...(smileAnswers !== undefined ? { smileAnswers } : {}),
  };
}

export function processSubmission(submission: AssessmentSubmission, sessionKeys: SessionKey[]): ScoringResult {
  if (submission.answers.length !== sessionKeys.length) {
    throw new SubmissionError("ERR_LENGTH_MISMATCH");
  }

  const responseVector: number[] = [];
  const irtParams = [];

  for (const sessionKey of sessionKeys) {
    const submittedAnswer = submission.answers.find(a => a.itemId === sessionKey.itemId);
    if (!submittedAnswer) {
      throw new SubmissionError(`ERR_MISSING_ANSWER`);
    }

    const isCorrect = submittedAnswer.selectedIndex === sessionKey.correctIndex ? 1 : 0;
    responseVector.push(isCorrect);
    irtParams.push(sessionKey.irt);
  }

  return evaluateCandidate(responseVector, irtParams);
}
