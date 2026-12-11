"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.localizeSession = localizeSession;
exports.resolveSession = resolveSession;
/**
 * Single-language view of a resolved session. Collapses the bilingual prompt and
 * options of each item to the requested language. PURE helper.
 */
function localizeSession(session, lang = 'el') {
    const pick = (b) => (lang === 'en' ? b.en : b.el);
    return {
        items: session.items.map((item) => ({
            itemId: item.itemId,
            domain: item.domain,
            prompt: pick(item.prompt),
            options: item.options.map(pick),
        })),
    };
}
/**
 * Build a session instance for one assessment.
 *
 * There are no answer keys, no parameterisation and no item-response-theory
 * parameters: the IPIP-EI is a self-report, so every item is administered, in
 * bank order, on one five-point scale. The smile task is passed through as media
 * only — ground truth stays server-side.
 */
function resolveSession(assessmentId, bank) {
    if (!assessmentId)
        throw new Error('ERR_MISSING_ASSESSMENT_ID');
    if (!bank?.ipip?.items?.length)
        throw new Error('ERR_INVALID_BANK');
    if (!Array.isArray(bank.ipip.scale?.el) || bank.ipip.scale.el.length !== 5) {
        throw new Error('ERR_INVALID_BANK');
    }
    const optionPairs = bank.ipip.scale.el.map((el, i) => ({
        el,
        en: bank.ipip.scale.en[i],
    }));
    const items = bank.ipip.items.map((item) => ({
        itemId: item.id,
        domain: item.facet,
        prompt: { en: item.prompt?.en ?? '', el: item.prompt?.el ?? '' },
        options: optionPairs,
    }));
    const smileTask = bank.smileTask
        ? {
            videoId: bank.smileTask.videoId,
            videoUrl: bank.smileTask.videoUrl,
            totalTrials: bank.smileTask.totalTrials || bank.smileTask.trials?.length || 20,
            trials: (bank.smileTask.trials || []).map((t) => ({
                trialId: t.trialId,
                start: t.start,
                end: t.end,
                isPractice: t.isPractice,
                videoUrl: t.videoUrl,
            })),
        }
        : undefined;
    const sessionId = `${assessmentId}_sess_${Math.random().toString(36).substring(2, 9)}`;
    return { sessionId, items, smileTask };
}
//# sourceMappingURL=session.js.map