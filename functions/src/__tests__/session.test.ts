import { describe, it, expect } from 'vitest';
import { resolveSession, localizeSession } from '../session';
import { bank } from '../data/presift-bank';

describe('resolveSession (IPIP-EI)', () => {
  it('serves all 24 items in bank order with the five scale labels each', () => {
    const session = resolveSession('cand_abc', bank as any);
    expect(session.items).toHaveLength(24);
    expect(session.items.map((i) => i.itemId)).toEqual(bank.ipip.items.map((i) => i.id));
    for (const item of session.items) {
      expect(item.options).toHaveLength(5);
      expect(item.options[0].el).toBe('Καθόλου ακριβές');
      expect(item.options[4].el).toBe('Απόλυτα ακριβές');
    }
  });

  it('carries the facet code as the item domain', () => {
    const session = resolveSession('cand_abc', bank as any);
    expect(session.items[0].domain).toBe('PROS');
    expect(session.items[23].domain).toBe('EBDM');
  });

  it('leaks no scoring metadata to the client', () => {
    const session = resolveSession('cand_abc', bank as any);
    expect(JSON.stringify(session)).not.toMatch(/reverse|groundTruth|correctIndex/);
  });

  it('passes the smile task through without ground truth', () => {
    const session = resolveSession('cand_abc', bank as any);
    expect(session.smileTask).toBeDefined();
    expect(session.smileTask!.trials.length).toBeGreaterThan(0);
    expect(JSON.stringify(session.smileTask)).not.toMatch(/groundTruth/);
  });

  it('is deterministic in item order for the same bank', () => {
    const a = resolveSession('cand_abc', bank as any);
    const b = resolveSession('cand_abc', bank as any);
    expect(a.items.map((i) => i.itemId)).toEqual(b.items.map((i) => i.itemId));
    expect(a.sessionId).not.toBe(b.sessionId);
  });

  it('rejects an empty assessment id or an empty bank', () => {
    expect(() => resolveSession('', bank as any)).toThrow(/ERR_MISSING_ASSESSMENT_ID/);
    expect(() => resolveSession('cand_abc', { ipip: { items: [] } } as any)).toThrow(/ERR_INVALID_BANK/);
  });
});

describe('localizeSession', () => {
  it('collapses bilingual prompts and options into one language', () => {
    const session = resolveSession('cand_abc', bank as any);
    const el = localizeSession(session, 'el');
    const en = localizeSession(session, 'en');
    expect(el.items[0].prompt).toBe('Σκέφτομαι τις αιτίες των συναισθημάτων μου.');
    expect(en.items[0].prompt).toBe('I think about the causes of my feelings.');
    expect(el.items[0].options[2]).toBe('Ούτε ακριβές ούτε όχι');
    expect(en.items[0].options[2]).toBe('Neither accurate nor inaccurate');
  });

  it('defaults to Greek', () => {
    const session = resolveSession('cand_abc', bank as any);
    expect(localizeSession(session).items[1].prompt).toBe('Παρατηρώ τα συναισθήματά μου.');
  });
});
