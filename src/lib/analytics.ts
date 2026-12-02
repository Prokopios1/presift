import { getApps } from 'firebase/app';
import { getAnalytics, logEvent as firebaseLogEvent, type Analytics } from 'firebase/analytics';

export const EVENT_LANDING_VIEW = 'landing_view' as const;
export const EVENT_REGISTER_COMPLETE = 'register_complete' as const;
// Batch 2 wires link_created (DashboardPage), screen_started and screen_complete (TestPage).
export const EVENT_LINK_CREATED = 'link_created' as const;
export const EVENT_SCREEN_STARTED = 'screen_started' as const;
export const EVENT_SCREEN_COMPLETE = 'screen_complete' as const;

export const ANALYTICS_EVENTS = [
  EVENT_LANDING_VIEW,
  EVENT_REGISTER_COMPLETE,
  EVENT_LINK_CREATED,
  EVENT_SCREEN_STARTED,
  EVENT_SCREEN_COMPLETE,
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

const ALLOWED_EVENTS: ReadonlySet<string> = new Set(ANALYTICS_EVENTS);

export interface AnalyticsEventParams {
  lang?: 'el' | 'en';
  purpose?: 'hire' | 'benchmark';
  uid?: string;
  candidate_id?: string;
}

let cachedAnalytics: Analytics | null = null;

function getMeasurementId(): string | undefined {
  const id = import.meta.env.VITE_FIREBASE_MEASUREMENT_ID;
  return typeof id === 'string' && id.trim() ? id.trim() : undefined;
}

function resolveAnalytics(): Analytics | null {
  if (!getMeasurementId()) return null;
  if (cachedAnalytics) return cachedAnalytics;
  if (typeof window === 'undefined') return null;
  try {
    const firebaseApp = getApps()[0];
    if (!firebaseApp) return null;
    cachedAnalytics = getAnalytics(firebaseApp);
    return cachedAnalytics;
  } catch {
    return null;
  }
}

export async function hashCandidateId(rawId: string): Promise<string> {
  const trimmed = rawId.trim();
  if (!trimmed) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(trimmed);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 16);
    }
  } catch {
    return '';
  }
  return '';
}

export async function logEvent(
  name: AnalyticsEventName,
  params: AnalyticsEventParams = {}
): Promise<void> {
  try {
    if (!ALLOWED_EVENTS.has(name)) return;
    const instance = resolveAnalytics();
    if (!instance) return;

    const payload: Record<string, string> = {};
    if (params.lang === 'el' || params.lang === 'en') {
      payload.lang = params.lang;
    }
    if (params.purpose === 'hire' || params.purpose === 'benchmark') {
      payload.purpose = params.purpose;
    }
    if (typeof params.uid === 'string' && params.uid.trim()) {
      payload.uid = params.uid.trim();
    }
    if (typeof params.candidate_id === 'string' && params.candidate_id.trim()) {
      const hashed = await hashCandidateId(params.candidate_id);
      if (hashed) {
        payload.candidate_id = hashed;
      }
    }

    firebaseLogEvent(instance, name, payload);
  } catch {
    // Never throw from analytics
  }
}
