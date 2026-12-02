/**
 * Tests for registerRecruiter callable.
 * Covers:
 * - New user registration (created: true, credits: 15 pilot grant, default counters, server timestamps)
 * - Existing user registration / merge (created: false, preserves credits and existing counters)
 * - Adoption of existing admin-created doc by email
 * - Validation errors (missing/empty name, invalid/missing email, missing companyName, invalid uid)
 * - Demo mode / auth checks
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  getMock,
  setMock,
  updateMock,
  deleteMock,
  collectionMock,
  docMock,
  whereMock,
  whereGetMock,
  batchCommitMock,
  batchSetMock,
  batchDeleteMock
} = vi.hoisted(() => {
  const setMock = vi.fn().mockResolvedValue(undefined);
  const updateMock = vi.fn().mockResolvedValue(undefined);
  const deleteMock = vi.fn();
  const getMock = vi.fn();
  
  const whereGetMock = vi.fn().mockResolvedValue({ empty: true, docs: [] });
  const whereMock = vi.fn(() => ({ get: whereGetMock }));
  
  // Need to hoist collectionMock but it calls docMock and vice versa. 
  // Let's define them in a way they can reference each other.
  const collectionMockFn = vi.fn();
  const docMockFn = vi.fn(() => ({ get: getMock, set: setMock, update: updateMock, delete: deleteMock, collection: collectionMockFn }));
  collectionMockFn.mockImplementation(() => ({ doc: docMockFn, where: whereMock, get: getMock }));
  
  const batchSetMock = vi.fn();
  const batchDeleteMock = vi.fn();
  const batchCommitMock = vi.fn().mockResolvedValue(undefined);

  return { getMock, setMock, updateMock, deleteMock, collectionMock: collectionMockFn, docMock: docMockFn, whereMock, whereGetMock, batchCommitMock, batchSetMock, batchDeleteMock };
});

vi.mock('firebase-admin', () => {
  const firestoreMock = () => ({
    collection: collectionMock,
    batch: () => ({ set: batchSetMock, delete: batchDeleteMock, commit: batchCommitMock }),
  });

  return {
    apps: ['mock'],
    initializeApp: vi.fn(),
    firestore: Object.assign(firestoreMock, {}),
  };
});

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => '__SERVER_TIMESTAMP__',
    delete: () => '__DELETE__',
    increment: (n: number) => `__INCREMENT_${n}__`,
  },
}));

vi.mock('firebase-functions', () => {
  class HttpsError extends Error {
    public code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return {
    https: {
      onCall: (handler: any) => handler,
      onRequest: (handler: any) => handler,
      HttpsError,
    },
    pubsub: {
      schedule: () => ({ onRun: (handler: any) => handler }),
    },
    config: () => ({ demo: { allow_anon: 'true' } }),
  };
});

import { registerRecruiter } from '../index';

const AUTH_CTX = { auth: { uid: 'auth_recruiter_123' } } as any;
const ANON_CTX = { auth: undefined } as any;

describe('registerRecruiter callable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMock.mockResolvedValue(undefined);
    whereGetMock.mockResolvedValue({ empty: true, docs: [] });
  });

  it('creates new recruiter profile with 15 pilot credits and timestamps when user doc does not exist', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({ exists: false }); // User doc check
    const payload = {
      uid: 'new_recruiter_1',
      name: 'Jane Recruiter',
      email: 'jane@company.com',
      companyName: 'Tech Hires Inc',
      vatId: 'DE987654321',
      billingAddress: 'Main St 10, Berlin',
    };

    // Act
    const res = await registerRecruiter(payload, { auth: { uid: 'new_recruiter_1' } } as any);

    // Assert
    expect(res).toEqual({
      uid: 'new_recruiter_1',
      created: true,
      profile: {
        uid: 'new_recruiter_1',
        name: 'Jane Recruiter',
        email: 'jane@company.com',
        companyName: 'Tech Hires Inc',
        vatId: 'DE987654321',
        billingAddress: 'Main St 10, Berlin',
        credits: 15,
        totalSpent: 0,
        totalPurchased: 0,
        role: 'recruiter',
      },
    });
    expect(setMock).toHaveBeenCalledWith({
      name: 'Jane Recruiter',
      email: 'jane@company.com',
      companyName: 'Tech Hires Inc',
      vatId: 'DE987654321',
      billingAddress: 'Main St 10, Berlin',
      role: 'recruiter',
      credits: 15,
      totalSpent: 0,
      totalPurchased: 0,
      createdAt: '__SERVER_TIMESTAMP__',
      updatedAt: '__SERVER_TIMESTAMP__',
    });
  });

  it('enforces pilot cap: grants exactly 15 credits once and does not re-grant on second registration of same uid', async () => {
    // Arrange
    const payload = {
      uid: 'pilot_cap_recruiter',
      name: 'Pilot User',
      email: 'pilot@company.com',
      companyName: 'Pilot Corp',
    };
    getMock
      .mockResolvedValueOnce({ exists: false })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({
          name: 'Pilot User',
          email: 'pilot@company.com',
          companyName: 'Pilot Corp',
          credits: 15,
          totalSpent: 0,
          totalPurchased: 0,
          role: 'recruiter',
        }),
      });

    // Act
    const pilotCtx = { auth: { uid: 'pilot_cap_recruiter' } } as any;
    const first = await registerRecruiter(payload, pilotCtx);
    const second = await registerRecruiter(payload, pilotCtx);

    // Assert
    expect(first.created).toBe(true);
    expect(first.profile.credits).toBe(15);
    expect(second.created).toBe(false);
    expect(second.profile.credits).toBe(15);
    expect(setMock).toHaveBeenCalledTimes(2);
    expect(setMock.mock.calls[1][0]).not.toHaveProperty('credits');
  });

  it('merges profile and preserves credits/counters when user doc already exists (idempotent)', async () => {
    // Arrange
    const existingUserData = {
      name: 'Old Name',
      email: 'old@company.com',
      companyName: 'Old Corp',
      credits: 15,
      totalSpent: 75,
      totalPurchased: 15,
      role: 'recruiter',
    };
    getMock.mockResolvedValueOnce({
      exists: true,
      data: () => existingUserData,
    });
    const payload = {
      uid: 'existing_recruiter_1',
      name: 'Updated Name',
      email: 'updated@company.com',
      companyName: 'Updated Corp',
      vatId: 'FR123456789',
    };

    // Act
    const res = await registerRecruiter(payload, { auth: { uid: 'existing_recruiter_1' } } as any);

    // Assert
    expect(res).toEqual({
      uid: 'existing_recruiter_1',
      created: false,
      profile: {
        uid: 'existing_recruiter_1',
        name: 'Updated Name',
        email: 'updated@company.com',
        companyName: 'Updated Corp',
        vatId: 'FR123456789',
        billingAddress: '',
        credits: 15,
        totalSpent: 75,
        totalPurchased: 15,
        role: 'recruiter',
      },
    });
    expect(setMock).toHaveBeenCalledWith(
      {
        name: 'Updated Name',
        email: 'updated@company.com',
        companyName: 'Updated Corp',
        vatId: 'FR123456789',
        billingAddress: '',
        updatedAt: '__SERVER_TIMESTAMP__',
      },
      { merge: true }
    );
  });

  it('adopts existing admin-created doc by email, moving credits and archiving old doc', async () => {
    const oldDocId = 'random_admin_created_id';
    const oldDocData = {
      name: 'Admin Added Name',
      email: 'match@company.com',
      companyName: 'Admin Corp',
      credits: 5,
      totalPurchased: 5,
      role: 'recruiter',
      createdAt: { toMillis: () => 1000 }
    };
    
    whereGetMock.mockResolvedValueOnce({
      empty: false,
      docs: [{
        id: oldDocId,
        data: () => oldDocData,
        ref: { update: updateMock, collection: collectionMock }
      }]
    });
    
    // Simulate creditAuditLog returned by getMock when getting the subcollection
    getMock.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'log1', data: () => ({ amount: 5, reason: 'grant' }), ref: 'log1_ref' }]
    });

    const payload = {
      uid: 'new_auth_uid_123',
      name: 'Real Name',
      email: 'match@company.com',
      companyName: 'Real Corp'
    };

    const res = await registerRecruiter(payload, { auth: { uid: 'new_auth_uid_123' } } as any);

    expect(res.adopted).toBe(true);
    expect(res.profile.credits).toBe(5);
    
    // Check that we merged into the new doc
    expect(setMock).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Admin Added Name',
      credits: 5,
      adoptedFrom: oldDocId,
    }), { merge: true });

    // Check old doc was archived
    expect(updateMock).toHaveBeenCalledWith({
      archived: true,
      archivedAt: '__SERVER_TIMESTAMP__',
      mergedInto: 'new_auth_uid_123'
    });

    // Check audit logs were moved
    expect(batchSetMock).toHaveBeenCalled();
    expect(batchDeleteMock).toHaveBeenCalledWith('log1_ref');
    expect(batchCommitMock).toHaveBeenCalled();
  });

  it('is idempotent on adoption: ignores docs that already have mergedInto', async () => {
    const oldDocId = 'random_admin_created_id';
    const oldDocData = {
      name: 'Already Merged',
      email: 'match@company.com',
      mergedInto: 'some_other_uid'
    };
    
    whereGetMock.mockResolvedValueOnce({
      empty: false,
      docs: [{
        id: oldDocId,
        data: () => oldDocData,
      }]
    });
    
    getMock.mockResolvedValueOnce({ exists: false }); // Fallback to normal create

    const payload = {
      uid: 'new_auth_uid_123',
      name: 'Real Name',
      email: 'match@company.com',
      companyName: 'Real Corp'
    };

    const res = await registerRecruiter(payload, { auth: { uid: 'new_auth_uid_123' } } as any);

    expect(res.created).toBe(true);
    expect(res.adopted).toBeUndefined();
    expect(res.profile.credits).toBe(15); // Did not adopt credits; received pilot grant
  });


  it('generates a new uid if uid is omitted and no auth uid is present', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({ exists: false });
    const payload = {
      name: 'Anonymous Recruiter',
      email: 'anon@recruit.com',
      companyName: 'Anon Recruiting',
    };

    // Act
    const res = await registerRecruiter(payload, ANON_CTX);

    // Assert
    expect(res.created).toBe(true);
    expect(typeof res.uid).toBe('string');
    expect(res.uid.length).toBeGreaterThan(0);
    expect(res.profile.email).toBe('anon@recruit.com');
  });

  it('rejects missing or empty full name with invalid-argument', async () => {
    const payload = { name: '   ', email: 'recruiter@company.com', companyName: 'Company Inc' };
    await expect(registerRecruiter(payload, AUTH_CTX)).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('rejects missing or malformed email with invalid-argument', async () => {
    const payloadMissing = { name: 'John Doe', email: '', companyName: 'Company Inc' };
    const payloadInvalid = { name: 'John Doe', email: 'not-an-email', companyName: 'Company Inc' };
    await expect(registerRecruiter(payloadMissing, AUTH_CTX)).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(registerRecruiter(payloadInvalid, AUTH_CTX)).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('accepts empty or absent companyName and stores empty string', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({ exists: false }).mockResolvedValueOnce({ exists: false });
    const payloadEmpty = { name: 'John Doe', email: 'john@company.com', companyName: '' };
    const payloadAbsent = { name: 'Jane Doe', email: 'jane@company.com' };

    // Act
    const resEmpty = await registerRecruiter(payloadEmpty, AUTH_CTX);
    const resAbsent = await registerRecruiter(payloadAbsent, AUTH_CTX);

    // Assert
    expect(resEmpty.created).toBe(true);
    expect(resEmpty.profile.companyName).toBe('');
    expect(setMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ companyName: '' })
    );
    expect(resAbsent.created).toBe(true);
    expect(resAbsent.profile.companyName).toBe('');
    expect(setMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ companyName: '' })
    );
  });

  it('rejects clientUid differing from authenticated uid with permission-denied', async () => {
    // Arrange
    const payload = {
      uid: 'someone_elses_uid',
      name: 'Mallory',
      email: 'mallory@evil.com',
      companyName: 'Evil Corp',
    };

    // Act & Assert
    await expect(registerRecruiter(payload, AUTH_CTX)).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect(setMock).not.toHaveBeenCalled();
  });

  it('allows caller-provided uid under anonymous demo mode when _context.auth is absent', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({ exists: false });
    const payload = {
      uid: 'demo_recruiter_42',
      name: 'Demo User',
      email: 'demo@company.com',
      companyName: '',
    };

    // Act
    const res = await registerRecruiter(payload, ANON_CTX);

    // Assert
    expect(res.uid).toBe('demo_recruiter_42');
    expect(res.created).toBe(true);
    expect(res.profile.companyName).toBe('');
  });

  it('allows empty name on passwordless email-link path and preserves existing profile on repeat sign-in', async () => {
    // Arrange
    getMock
      .mockResolvedValueOnce({ exists: false })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({
          name: 'Existing Name',
          email: 'link@company.com',
          companyName: 'Existing Corp',
          credits: 12,
          totalSpent: 0,
          totalPurchased: 0,
          role: 'recruiter',
        }),
      });
    const payload = {
      uid: 'auth_recruiter_123',
      email: 'link@company.com',
      name: '',
      companyName: '',
      authMethod: 'email-link',
    };

    // Act
    const first = await registerRecruiter(payload, AUTH_CTX);
    const second = await registerRecruiter(payload, AUTH_CTX);

    // Assert
    expect(first.created).toBe(true);
    expect(first.profile.name).toBe('');
    expect(first.profile.companyName).toBe('');
    expect(first.profile.credits).toBe(15);
    expect(second.created).toBe(false);
    expect(second.profile.credits).toBe(12);
    expect(second.profile.name).toBe('Existing Name');
    expect(second.profile.companyName).toBe('Existing Corp');
  });

  it('rejects invalid uid type or empty string with invalid-argument', async () => {
    // Arrange
    const payload = { uid: '   ', name: 'John Doe', email: 'john@company.com', companyName: 'Company Inc' };

    // Act & Assert
    await expect(registerRecruiter(payload, ANON_CTX)).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});
