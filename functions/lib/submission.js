"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubmissionError = void 0;
exports.candidateDocId = candidateDocId;
exports.validateSubmission = validateSubmission;
exports.processSubmission = processSubmission;
const psychometrics_1 = require("./psychometrics");
const smile_1 = require("./smile");
class SubmissionError extends Error {
    constructor(message) {
        super(message);
        this.name = 'SubmissionError';
    }
}
exports.SubmissionError = SubmissionError;
function candidateDocId(sessionId) {
    if (!sessionId)
        throw new SubmissionError('ERR_MISSING_SESSION_ID');
    return 'cand_' + sessionId;
}
/**
 * Validate a submitAssessment payload.
 *
 * The IPIP stage is a self-report: there is no answer key to leak, so the checks
 * are about shape and range, not about guessing. Exactly one answer per bank item,
 * 1-5 integer, no duplicates, no smuggled scoring fields.
 */
function validateSubmission(payload, bank) {
    if (!payload || typeof payload !== 'object')
        throw new SubmissionError('ERR_INVALID_PAYLOAD');
    if (!payload.sessionId)
        throw new SubmissionError('ERR_MISSING_SESSION_ID');
    const expectedIds = new Set(bank.ipip.items.map((i) => i.id));
    const rawIpip = payload.ipip ?? payload.answers;
    if (!Array.isArray(rawIpip) || rawIpip.length !== expectedIds.size) {
        throw new SubmissionError('ERR_INVALID_IPIP_ARRAY');
    }
    const seen = new Set();
    const normalizedIpip = [];
    for (const item of rawIpip) {
        if (!item || typeof item !== 'object')
            throw new SubmissionError('ERR_INVALID_IPIP_ARRAY');
        if ('facet' in item || 'reverse' in item || 'correctIndex' in item || 'score' in item) {
            throw new SubmissionError('ERR_FORBIDDEN_KEY');
        }
        if (!expectedIds.has(item.itemId))
            throw new SubmissionError('ERR_UNKNOWN_IPIP_ITEM');
        if (seen.has(item.itemId))
            throw new SubmissionError('ERR_DUPLICATE_IPIP_ITEM');
        seen.add(item.itemId);
        if (!Number.isInteger(item.value) || item.value < 1 || item.value > 5) {
            throw new SubmissionError('ERR_INVALID_LIKERT_VALUE');
        }
        normalizedIpip.push({ itemId: item.itemId, value: item.value });
    }
    let smileAnswers = undefined;
    const rawSmile = payload.smileAnswers || payload.smile;
    if (rawSmile !== undefined) {
        if (!Array.isArray(rawSmile))
            throw new SubmissionError('ERR_INVALID_SMILE_ARRAY');
        const smileTrials = (bank.smileTask?.trials || [])
            .filter((t) => !t.isPractice)
            .map((t) => ({
            trialId: t.trialId,
            start: t.start,
            end: t.end,
            groundTruth: (t.groundTruth === 'fake' ? 'fake' : 'genuine'),
        }));
        smileAnswers = (0, smile_1.validateSmileAnswers)(rawSmile, smileTrials);
    }
    return {
        sessionId: payload.sessionId,
        ipip: normalizedIpip,
        ...(smileAnswers !== undefined ? { smileAnswers } : {}),
    };
}
/** Score a validated submission's IPIP stage. */
function processSubmission(submission, ipipBank) {
    if (submission.answers.length !== ipipBank.items.length) {
        throw new SubmissionError('ERR_LENGTH_MISMATCH');
    }
    return (0, psychometrics_1.scoreIpip)(submission.answers, ipipBank);
}
//# sourceMappingURL=submission.js.map