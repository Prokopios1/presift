import { describe, it, expect } from 'vitest';
import { validateSubmission } from '../submission';
import { bank } from '../data/presift-bank';

const ICAR_IDS = bank.ipip.items.map((i) => i.id);

const validPayload = () => ({
  sessionId: 'sess_abc123',
  ipip: ICAR_IDS.map((itemId, i) => ({ itemId, value: (i % 5) + 1 })),
});

describe('validateSubmission', () => {
  it('accepts a well-formed payload', () => {
    // Arrange
    const payload = validPayload();
    // Act
    const result = validateSubmission(payload, bank);
    // Assert
    expect(result.sessionId).toBe('sess_abc123');
    const expectedIcarLength = bank.ipip.items.length;
    expect(result.ipip).toHaveLength(expectedIcarLength);
  });

  it('rejects a payload missing sessionId', () => {
    // Arrange
    const { sessionId: _omitted, ...payload } = validPayload();
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow();
  });

  it('rejects a payload containing correctAnswerKey (client-side key leak)', () => {
    // Arrange
    const payload = validPayload();
    payload.ipip[0] = { ...payload.ipip[0], facet: 'PROS' };
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow(/key|forbidden/i);
  });

  it('rejects a payload containing correctIndex', () => {
    // Arrange
    const payload = validPayload();
    payload.ipip[0] = { ...payload.ipip[0], reverse: true };
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow(/key|forbidden/i);
  });

  it('rejects a payload containing irt parameters', () => {
    // Arrange
    const payload = validPayload();
    payload.ipip[0] = { ...payload.ipip[0], score: 4 };
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow(/key|forbidden/i);
  });

  it('rejects non-integer or out-of-range selectedIndex', () => {
    // Arrange
    const payload = validPayload();
    payload.ipip[0] = { itemId: ICAR_IDS[0], selectedIndex: 4 };
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow();
  });

  it('rejects duplicate itemIds', () => {
    // Arrange
    const payload = validPayload();
    payload.ipip[1] = { ...payload.ipip[0] };
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow();
  });

  it('rejects unknown item ids', () => {
    // Arrange
    const payload = validPayload();
    payload.ipip[0] = { itemId: 'NOPE', value: 3 };
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow();
  });

  it('rejects wrong item counts', () => {
    // Arrange
    const payload = validPayload();
    const expectedLength = bank.ipip.items.length;
    payload.ipip = payload.ipip.slice(0, expectedLength - 1);
    // Act / Assert
    expect(() => validateSubmission(payload, bank)).toThrow();
  });

  it('rejects null and malformed payloads', () => {
    // Act / Assert
    expect(() => validateSubmission(null, bank)).toThrow();
    expect(() => validateSubmission({}, bank)).toThrow();
    expect(() => validateSubmission(42, bank)).toThrow();
  });
});