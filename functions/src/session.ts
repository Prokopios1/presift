import { IpipsBank } from './psychometrics';

export interface BilingualString {
  en: string;
  el: string;
}

export interface ResolvedSessionItem {
  itemId: string;
  /** Facet code for IPIP items (PROS, CARE, JOY, DIST, POSEX, NEGEX, EBDM). */
  domain: string;
  prompt: BilingualString;
  /** The five answer labels of the accuracy scale, in order 1-5. */
  options: BilingualString[];
}

export interface LocalizedSessionItem {
  itemId: string;
  domain: string;
  prompt: string;
  options: string[];
}

export interface SmileClientTrial {
  trialId: string;
  start: number;
  end: number;
  videoUrl?: string;
  isPractice?: boolean;
}

export interface SmileClientTask {
  videoId: string;
  videoUrl: string;
  totalTrials: number;
  trials: SmileClientTrial[];
}

export interface ItemBank {
  ipip: IpipsBank & {
    instructions?: BilingualString;
    scale: { el: string[]; en: string[] };
  };
  smileTask?: {
    videoId: string;
    videoUrl: string;
    totalTrials?: number;
    trials: Array<{
      trialId: string;
      start: number;
      end: number;
      groundTruth?: string;
      videoUrl?: string;
      isPractice?: boolean;
    }>;
  };
}

export type Language = 'el' | 'en';

export interface ResolvedSession {
  sessionId: string;
  items: ResolvedSessionItem[];
  smileTask?: SmileClientTask;
}

/**
 * Single-language view of a resolved session. Collapses the bilingual prompt and
 * options of each item to the requested language. PURE helper.
 */
export function localizeSession(
  session: { items: ResolvedSessionItem[] },
  lang: Language = 'el'
): { items: LocalizedSessionItem[] } {
  const pick = (b: BilingualString): string => (lang === 'en' ? b.en : b.el);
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
export function resolveSession(assessmentId: string, bank: ItemBank): ResolvedSession {
  if (!assessmentId) throw new Error('ERR_MISSING_ASSESSMENT_ID');
  if (!bank?.ipip?.items?.length) throw new Error('ERR_INVALID_BANK');
  if (!Array.isArray(bank.ipip.scale?.el) || bank.ipip.scale.el.length !== 5) {
    throw new Error('ERR_INVALID_BANK');
  }

  const optionPairs: BilingualString[] = bank.ipip.scale.el.map((el: string, i: number) => ({
    el,
    en: bank.ipip.scale.en[i],
  }));

  const items: ResolvedSessionItem[] = bank.ipip.items.map((item) => ({
    itemId: item.id,
    domain: item.facet,
    prompt: { en: (item as any).prompt?.en ?? '', el: (item as any).prompt?.el ?? '' },
    options: optionPairs,
  }));

  const smileTask: SmileClientTask | undefined = bank.smileTask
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
