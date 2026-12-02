import { describe, it, expect, vi, beforeEach } from 'vitest';
import { bank } from '../data/presift-bank';
import { resolveSession, buildSessionKeys } from '../session';

const {
  sessionGetMock,
  sessionDeleteMock,
  candidateGetMock,
  candidateSetMock,
  userGetMock,
  sendMailMock,
} = vi.hoisted(() => ({
  sessionGetMock: vi.fn(),
  sessionDeleteMock: vi.fn(),
  candidateGetMock: vi.fn(),
  candidateSetMock: vi.fn(),
  userGetMock: vi.fn(),
  sendMailMock: vi.fn(),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'TIMESTAMP'),
    increment: vi.fn((n: number) => `INCREMENT_${n}`),
  },
}));

vi.mock('firebase-admin', () => {
  const collectionMock = vi.fn((coll: string) => ({
    doc: vi.fn(() => {
      if (coll === 'sessions') {
        return { get: sessionGetMock, ref: { delete: sessionDeleteMock } };
      }
      if (coll === 'candidates') {
        return { get: candidateGetMock, set: candidateSetMock };
      }
      if (coll === 'users') {
        return { get: userGetMock };
      }
      return { get: vi.fn(), set: vi.fn() };
    }),
  }));

  return {
    apps: ['mock'],
    initializeApp: vi.fn(),
    firestore: Object.assign(() => ({ collection: collectionMock }), {
      FieldValue: { serverTimestamp: vi.fn(() => 'TIMESTAMP') },
    }),
  };
});

vi.mock('../mailer', async () => {
  const actual = await vi.importActual<typeof import('../mailer')>('../mailer');
  return {
    ...actual,
    sendMail: (...args: any[]) => sendMailMock(...args),
  };
});

import { submitAssessment } from '../index';

const ICAR_IDS = bank.cognitive.items.map((i) => i.id);
const WLEIS_IDS = bank.wleis.items.map((i) => i.id);

const validPayload = () => ({
  sessionId: 'sess_notify_123',
  icar: ICAR_IDS.map((itemId, i) => ({ itemId, selectedIndex: i % 4 })),
  wleis: WLEIS_IDS.map((itemId, i) => ({ itemId, value: (i % 5) + 1 })),
});

describe('submitAssessment logic and recruiter completion notification', () => {
  let validKeys: any;

  beforeEach(() => {
    vi.clearAllMocks();
    const session = resolveSession('cand_notify_1', bank, () => 0);
    validKeys = buildSessionKeys(session, bank, () => 0);
    candidateSetMock.mockResolvedValue(undefined);
    sessionDeleteMock.mockResolvedValue(undefined);
    sendMailMock.mockResolvedValue({ status: 'sent', messageId: 'msg_1' });
  });

  it('mocks successfully', () => {
    // Arrange & Act & Assert
    expect(true).toBe(true);
  });

  it('attempts recruiter completion email once in candidate link language and sets notifiedRecruiterAt', async () => {
    // Arrange
    const assessmentId = 'cand_notify_1';
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId,
        integrityEvents: [],
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        name: 'Elena Papadopoulou',
        appliedRole: 'Product Manager',
        lang: 'el',
        recruiterId: 'recruiter_1',
      }),
    });
    userGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        email: 'hr@company.gr',
        name: 'Nikos HR',
      }),
    });

    // Act
    const res: any = await (submitAssessment as any).run(validPayload(), { auth: null });

    // Assert
    expect(res.success).toBe(true);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailArgs = sendMailMock.mock.calls[0][0];
    expect(mailArgs.to).toBe('hr@company.gr');
    expect(mailArgs.kind).toBe('result');
    expect(mailArgs.lang).toBe('el');
    expect(mailArgs.candidateId).toBe(assessmentId);
    expect(mailArgs.recruiterId).toBe('recruiter_1');
    expect(mailArgs.subject).toContain('Elena Papadopoulou');
    expect(mailArgs.text).toContain('Product Manager');
    expect(mailArgs.text).toContain(`/candidate/${assessmentId}`);
    expect(candidateSetMock).toHaveBeenCalledWith(
      { notifiedRecruiterAt: 'TIMESTAMP' },
      { merge: true }
    );
  });

  it('does not fail submitAssessment when sendMail throws and still sets notifiedRecruiterAt', async () => {
    // Arrange
    const assessmentId = 'cand_notify_throw';
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId,
        integrityEvents: [],
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        name: 'Alex Smith',
        appliedRole: 'Backend Engineer',
        lang: 'en',
        recruiterId: 'recruiter_2',
      }),
    });
    userGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        email: 'recruiter@corp.com',
      }),
    });
    sendMailMock.mockRejectedValueOnce(new Error('SMTP connection refused'));

    // Act
    const res: any = await (submitAssessment as any).run(validPayload(), { auth: null });

    // Assert
    expect(res.success).toBe(true);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0][0].lang).toBe('en');
    expect(candidateSetMock).toHaveBeenCalledWith(
      { notifiedRecruiterAt: 'TIMESTAMP' },
      { merge: true }
    );
    expect(sessionDeleteMock).toHaveBeenCalledTimes(1);
  });

  it('skips recruiter mail silently when recruiter doc has no email', async () => {
    // Arrange
    const assessmentId = 'cand_notify_no_email';
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId,
        integrityEvents: [],
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        name: 'Maria K.',
        appliedRole: 'Analyst',
        lang: 'el',
        recruiterId: 'recruiter_no_mail',
      }),
    });
    userGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        name: 'No Email Recruiter',
      }),
    });

    // Act
    const res: any = await (submitAssessment as any).run(validPayload(), { auth: null });

    // Assert
    expect(res.success).toBe(true);
    expect(sendMailMock).not.toHaveBeenCalled();
    expect(candidateSetMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ notifiedRecruiterAt: expect.anything() }),
      expect.anything()
    );
  });

  it('appends implausible-speed integrityEvent when duration < 90s without altering fitBadge or blocking submission (W9)', async () => {
    // Arrange
    const assessmentId = 'cand_fast_17s';
    const now = Date.now();
    const existingEvents = [{ type: 'blur', at: 1700000000000 }];
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId,
        integrityEvents: existingEvents,
        createdAt: { toMillis: () => now - 17_000 },
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        name: 'Fast Candidate',
        appliedRole: 'Sales',
        lang: 'el',
        recruiterId: 'recruiter_fast',
      }),
    });
    userGetMock.mockResolvedValueOnce({ exists: false, data: () => ({}) });

    // Act
    const res: any = await (submitAssessment as any).run(validPayload(), { auth: null });

    // Assert
    expect(res.success).toBe(true);
    expect(candidateSetMock).toHaveBeenCalled();
    const writtenPayload = candidateSetMock.mock.calls[0][0];
    expect(['🔴 Low Fit', '🟡 Conditional Fit', '🟢 Strong Fit']).toContain(writtenPayload.fitBadge);
    expect(writtenPayload.duration).toBeGreaterThanOrEqual(16);
    expect(writtenPayload.duration).toBeLessThan(90);
    expect(writtenPayload.integrityEvents).toHaveLength(2);
    expect(writtenPayload.integrityEvents[0]).toEqual(existingEvents[0]);
    expect(writtenPayload.integrityEvents[1]).toEqual(
      expect.objectContaining({
        type: 'implausible-speed',
        durationSeconds: writtenPayload.duration,
        at: expect.any(String),
      })
    );
    expect(Number.isNaN(Date.parse(writtenPayload.integrityEvents[1].at))).toBe(false);
  });

  it('appends implausible-speed at boundary duration = 89s and does not append at boundary duration = 90s (W9)', async () => {
    // Arrange — 89s (below threshold)
    const now = Date.now();
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId: 'cand_89s',
        integrityEvents: [],
        createdAt: { toMillis: () => now - 89_000 },
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({ name: 'Edge 89', appliedRole: 'Ops', recruiterId: 'rec_1' }),
    });
    userGetMock.mockResolvedValueOnce({ exists: false, data: () => ({}) });

    // Act
    await (submitAssessment as any).run(validPayload(), { auth: null });
    const payload89 = candidateSetMock.mock.calls[0][0];

    // Assert — 89s flagged
    expect(payload89.integrityEvents).toEqual([
      expect.objectContaining({ type: 'implausible-speed', durationSeconds: 89 }),
    ]);

    // Arrange — 90s (at threshold, NOT < 90)
    vi.clearAllMocks();
    candidateSetMock.mockResolvedValue(undefined);
    sessionDeleteMock.mockResolvedValue(undefined);
    const now2 = Date.now();
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId: 'cand_90s',
        integrityEvents: [],
        createdAt: { toMillis: () => now2 - 90_000 },
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({ name: 'Edge 90', appliedRole: 'Ops', recruiterId: 'rec_1' }),
    });
    userGetMock.mockResolvedValueOnce({ exists: false, data: () => ({}) });

    // Act
    await (submitAssessment as any).run(validPayload(), { auth: null });
    const payload90 = candidateSetMock.mock.calls[0][0];

    // Assert — 90s not flagged
    expect(payload90.integrityEvents).toEqual([]);
  });

  it('does not append implausible-speed when createdAt is missing (null/undefined duration)', async () => {
    // Arrange
    sessionGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        keys: validKeys,
        assessmentId: 'cand_no_created_at',
        integrityEvents: null,
      }),
      ref: { delete: sessionDeleteMock },
    });
    candidateGetMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({ name: 'No Timestamp', appliedRole: 'Ops', recruiterId: 'rec_1' }),
    });
    userGetMock.mockResolvedValueOnce({ exists: false, data: () => ({}) });

    // Act
    const res: any = await (submitAssessment as any).run(validPayload(), { auth: null });
    const payload = candidateSetMock.mock.calls[0][0];

    // Assert
    expect(res.success).toBe(true);
    expect(payload.integrityEvents).toEqual([]);
  });
});
