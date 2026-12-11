import { describe, it, expect } from 'vitest';
import { validateSubmission, candidateDocId } from '../submission';
import { bank } from '../data/presift-bank';

const ICAR_IDS = bank.ipip.items.map((i) => i.id);

const validPayload = () => ({
  sessionId: 'sess_abc123',
  ipip: ICAR_IDS.map((itemId, i) => ({ itemId, value: (i % 5) + 1 })),
});

describe('validateSubmission strict (iteration 5)', () => {
  it('rejects payloads carrying difficulty', () => {
    // Arrange
    const payload = validPayload();
    (payload.ipip[0] as any).score = 4;
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow(/key|forbidden/i);
  });

  it('rejects payloads carrying parameterization', () => {
    // Arrange — the forbidden-key guard must still bite on an ICAR item
    const payload = validPayload();
    (payload.ipip[0] as any).reverse = true;
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow(/key|forbidden/i);
  });

  it('returns a normalized object containing ONLY sessionId and ipip', () => {
    // Arrange
    const payload = validPayload() as Record<string, unknown>;
    payload.extra = 'sneaky';
    // Act
    const result = validateSubmission(payload, bank);
    // Assert
    expect(Object.keys(result).sort()).toEqual(['ipip', 'sessionId']);
  });
});

describe('candidateDocId', () => {
  it('derives the candidate doc id from the session id (never the assessment id)', () => {
    // Arrange
    const sessionId = 'assess_1_sess_abc123';
    // Act
    const docId = candidateDocId(sessionId);
    // Assert
    expect(docId).toBe('cand_' + sessionId);
  });

  it('throws on empty session id', () => {
    // Act / Assert
    expect(() => candidateDocId('')).toThrow();
  });
});
