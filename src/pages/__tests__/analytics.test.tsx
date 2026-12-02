import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getAnalyticsMock, firebaseLogEventMock, getAppsMock } = vi.hoisted(() => ({
  getAnalyticsMock: vi.fn(() => ({ app: { name: 'mock' } })),
  firebaseLogEventMock: vi.fn(),
  getAppsMock: vi.fn(() => [{ name: 'mock-app' }]),
}));

vi.mock('firebase/app', () => ({
  getApps: getAppsMock,
}));

vi.mock('firebase/analytics', () => ({
  getAnalytics: getAnalyticsMock,
  logEvent: firebaseLogEventMock,
}));

import {
  ANALYTICS_EVENTS,
  EVENT_LANDING_VIEW,
  EVENT_REGISTER_COMPLETE,
  EVENT_LINK_CREATED,
  EVENT_SCREEN_STARTED,
  EVENT_SCREEN_COMPLETE,
  hashCandidateId,
  logEvent,
} from '@/lib/analytics';

describe('analytics helper (W3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('exports exactly the five allowed event names', () => {
    // Arrange & Act & Assert
    expect(ANALYTICS_EVENTS).toEqual([
      'landing_view',
      'register_complete',
      'link_created',
      'screen_started',
      'screen_complete',
    ]);
    expect(EVENT_LANDING_VIEW).toBe('landing_view');
    expect(EVENT_REGISTER_COMPLETE).toBe('register_complete');
    expect(EVENT_LINK_CREATED).toBe('link_created');
    expect(EVENT_SCREEN_STARTED).toBe('screen_started');
    expect(EVENT_SCREEN_COMPLETE).toBe('screen_complete');
  });

  it('no-ops without VITE_FIREBASE_MEASUREMENT_ID and never throws', async () => {
    // Arrange
    vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', '');

    // Act
    await expect(
      logEvent('landing_view', { lang: 'el', uid: 'user_1', candidate_id: 'cand_secret_123' })
    ).resolves.toBeUndefined();

    // Assert
    expect(getAnalyticsMock).not.toHaveBeenCalled();
    expect(firebaseLogEventMock).not.toHaveBeenCalled();
  });

  it('hashes candidate_id to first 16 hex chars of SHA-256 and never sends raw candidate_id', async () => {
    // Arrange
    vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', 'G-TEST12345');

    // Act
    const hashed = await hashCandidateId('cand_raw_id_999');
    await logEvent('screen_complete', {
      lang: 'en',
      purpose: 'hire',
      uid: 'recruiter_7',
      candidate_id: 'cand_raw_id_999',
    });

    // Assert
    expect(hashed).toMatch(/^[0-9a-f]{16}$/);
    expect(hashed).not.toContain('cand_raw_id_999');
    expect(firebaseLogEventMock).toHaveBeenCalledTimes(1);
    expect(firebaseLogEventMock).toHaveBeenCalledWith(
      expect.anything(),
      'screen_complete',
      {
        lang: 'en',
        purpose: 'hire',
        uid: 'recruiter_7',
        candidate_id: hashed,
      }
    );
  });

  it('never throws even when firebase/analytics logEvent throws', async () => {
    // Arrange
    vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', 'G-TEST12345');
    firebaseLogEventMock.mockImplementationOnce(() => {
      throw new Error('Analytics blocked');
    });

    // Act & Assert
    await expect(logEvent('register_complete', { lang: 'el', uid: 'u1' })).resolves.toBeUndefined();
  });
});
