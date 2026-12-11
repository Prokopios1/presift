"use strict";
/**
 * Scoring for the two instruments PreSift actually sells:
 *
 *   1. IPIP-EI 24-item self-report (public domain, Barchard 2001) — a facet
 *      PROFILE. There is no total score, no percentile and no fit verdict, by
 *      design: the facets are not one dimension and one of them (EBDM) has no
 *      better/worse direction.
 *   2. Smile real-vs-posed discrimination — scored in ./smile.ts.
 *
 * The ICAR item-response-theory path (3PL theta estimation, scaled scores,
 * percentiles) was removed with the ICAR items in bank schema 2.0.0. No norms
 * exist for the Greek IPIP form, so no transformed score may be produced.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PsychometricError = exports.IPIP_REVERSE_ITEM_NUMBERS = exports.IPIP_SCALE_MAX = exports.IPIP_SCALE_MIN = void 0;
exports.reverseKey = reverseKey;
exports.transformLikert = transformLikert;
exports.scoreIpip = scoreIpip;
exports.IPIP_SCALE_MIN = 1;
exports.IPIP_SCALE_MAX = 5;
/** Reverse-keyed item numbers of the frozen Greek form (score = 6 - answer). */
exports.IPIP_REVERSE_ITEM_NUMBERS = [4, 8, 11, 14, 17, 20, 23, 24];
class PsychometricError extends Error {
    constructor(message) {
        super(message);
        this.name = 'PsychometricError';
    }
}
exports.PsychometricError = PsychometricError;
/** Reverse-key a raw answer: the mirror of `value` on a 1-5 scale is 6 - value. */
function reverseKey(value, scaleMin = exports.IPIP_SCALE_MIN, scaleMax = exports.IPIP_SCALE_MAX) {
    return scaleMin + scaleMax - value;
}
/** Bounds-check and (optionally) reverse-key one answer. */
function transformLikert(value, reverse, scaleMin = 1, scaleMax = 5) {
    if (!Number.isInteger(value) || value < scaleMin || value > scaleMax) {
        throw new PsychometricError(`ERR_INVALID_LIKERT_VALUE: ${value}`);
    }
    return reverse ? scaleMin + scaleMax - value : value;
}
/**
 * Score the 24-item IPIP-EI form into facet means.
 *
 * Rules:
 *  - Every answer must name a known item, at most once.
 *  - A facet mean is the mean of its reverse-keyed answers on 1-5, rounded to 2 dp.
 *  - `directionalMean` averages the facets flagged directional in the bank, equally
 *    weighted. It is a profile summary, never a hiring verdict.
 */
function scoreIpip(answers, ipipBank) {
    if (!ipipBank || !Array.isArray(ipipBank.items) || ipipBank.items.length === 0) {
        throw new PsychometricError('ERR_INVALID_BANK');
    }
    const byId = new Map(ipipBank.items.map((i) => [i.id, i]));
    const seen = new Set();
    const grouped = new Map();
    for (const facet of Object.keys(ipipBank.facets))
        grouped.set(facet, []);
    for (const answer of answers) {
        const item = byId.get(answer.itemId);
        if (!item)
            throw new PsychometricError(`ERR_UNKNOWN_IPIP_ITEM: ${answer.itemId}`);
        if (seen.has(answer.itemId))
            throw new PsychometricError(`ERR_DUPLICATE_IPIP_ITEM: ${answer.itemId}`);
        seen.add(answer.itemId);
        const keyed = transformLikert(answer.value, item.reverse, exports.IPIP_SCALE_MIN, exports.IPIP_SCALE_MAX);
        const bucket = grouped.get(item.facet);
        if (!bucket)
            throw new PsychometricError(`ERR_UNKNOWN_FACET: ${item.facet}`);
        bucket.push(keyed);
    }
    const facets = {};
    for (const [code, values] of grouped.entries()) {
        const items = ipipBank.items.filter((i) => i.facet === code).map((i) => i.id);
        const mean = values.length === 0
            ? null
            : Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
        facets[code] = { code, mean, count: values.length, items };
    }
    const directional = Object.values(facets)
        .filter((f) => f.mean !== null && ipipBank.facets[f.code]?.directional)
        .map((f) => f.mean);
    const directionalMean = directional.length === 0
        ? null
        : Math.round((directional.reduce((a, b) => a + b, 0) / directional.length) * 100) / 100;
    return {
        form: ipipBank.form,
        facets,
        directionalMean,
        answered: seen.size,
        expected: ipipBank.items.length,
        scaleMin: exports.IPIP_SCALE_MIN,
        scaleMax: exports.IPIP_SCALE_MAX,
        ranked: false,
    };
}
//# sourceMappingURL=psychometrics.js.map