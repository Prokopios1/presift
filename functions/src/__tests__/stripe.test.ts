/**
 * Promo integrity and pricing tests for createCheckoutSession (W5b).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  getMock,
  setMock,
  collectionMock,
  stripeCreateMock,
} = vi.hoisted(() => {
  const getMock = vi.fn();
  const setMock = vi.fn().mockResolvedValue(undefined);
  const docMock = vi.fn(() => ({ get: getMock, set: setMock }));
  const collectionMock = vi.fn(() => ({ doc: docMock }));
  const stripeCreateMock = vi.fn();

  return { getMock, setMock, collectionMock, stripeCreateMock };
});

vi.mock('firebase-admin', () => {
  const firestoreMock = () => ({
    collection: collectionMock,
  });

  return {
    apps: ['mock'],
    initializeApp: vi.fn(),
    firestore: Object.assign(firestoreMock, {}),
  };
});

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: (n: number) => `__INCREMENT_${n}__`,
    serverTimestamp: () => '__SERVER_TIMESTAMP__',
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
    config: () => ({
      stripe: { secret_key: 'sk_test_mock', webhook_secret: 'whsec_mock' },
      demo: { allow_anon: 'true' },
    }),
  };
});

vi.mock('stripe', () => {
  return {
    default: class MockStripe {
      checkout = {
        sessions: {
          create: stripeCreateMock,
        },
      };
    },
  };
});

import { createCheckoutSession } from '../stripe';

const AUTH_CTX = { auth: { uid: 'recruiter_promo_1' } } as any;

describe('createCheckoutSession promo integrity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMock.mockResolvedValue(undefined);
    stripeCreateMock.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_promo_ok' });
  });

  it('charges 100 cents for first promo and records promoUsedAt after session creation', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({ email: 'buyer@acme.com', companyName: 'Acme' }),
    });
    const callOrder: string[] = [];
    stripeCreateMock.mockImplementationOnce(async () => {
      callOrder.push('stripe.create');
      return { url: 'https://checkout.stripe.com/c/pay/cs_promo_first' };
    });
    setMock.mockImplementationOnce(async () => {
      callOrder.push('firestore.set');
    });

    // Act
    const res = await createCheckoutSession(
      { quantity: 1, isPromo: true, uid: 'recruiter_promo_1' },
      AUTH_CTX
    );

    // Assert
    expect(res).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_promo_first' });
    expect(stripeCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              currency: 'eur',
              unit_amount: 100,
            }),
          }),
        ],
      })
    );
    expect(setMock).toHaveBeenCalledWith(
      { promoUsedAt: '__SERVER_TIMESTAMP__' },
      { merge: true }
    );
    expect(callOrder).toEqual(['stripe.create', 'firestore.set']);
  });

  it('refuses a second promo attempt for the same uid with failed-precondition', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        email: 'buyer@acme.com',
        promoUsedAt: { seconds: 1700000000 },
      }),
    });

    // Act & Assert
    await expect(
      createCheckoutSession({ quantity: 1, isPromo: true, uid: 'recruiter_promo_1' }, AUTH_CTX)
    ).rejects.toMatchObject({
      code: 'failed-precondition',
      message: 'promo already used',
    });
    expect(stripeCreateMock).not.toHaveBeenCalled();
    expect(setMock).not.toHaveBeenCalled();
  });

  it('charges 2500 cents for non-promo 5 credits and does not set promoUsedAt', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({ email: 'buyer@acme.com' }),
    });

    // Act
    const res = await createCheckoutSession(
      { quantity: 5, isPromo: false, uid: 'recruiter_promo_1' },
      AUTH_CTX
    );

    // Assert
    expect(res).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_promo_ok' });
    expect(stripeCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              currency: 'eur',
              unit_amount: 2500,
            }),
          }),
        ],
      })
    );
    expect(setMock).not.toHaveBeenCalled();
  });

  it('does not set promoUsedAt when Stripe session creation fails', async () => {
    // Arrange
    getMock.mockResolvedValueOnce({
      exists: true,
      data: () => ({ email: 'buyer@acme.com' }),
    });
    stripeCreateMock.mockRejectedValueOnce(new Error('Stripe upstream failure'));

    // Act & Assert
    await expect(
      createCheckoutSession({ quantity: 1, isPromo: true, uid: 'recruiter_promo_1' }, AUTH_CTX)
    ).rejects.toThrow('Stripe upstream failure');
    expect(setMock).not.toHaveBeenCalled();
  });
});
