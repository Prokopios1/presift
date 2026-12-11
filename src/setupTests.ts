import '@testing-library/jest-dom';
import { vi } from 'vitest';

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  connectFunctionsEmulator: vi.fn(),
  httpsCallable: vi.fn(() => async () => ({
    data: {
      sessionId: 'sess_123',
      items: Array.from({ length: 24 }, (_, i) => ({
        itemId: `ipip_${i}`,
        domain: 'PROS',
        prompt: `Δήλωση ${i}`,
        options: ['Καθόλου ακριβές', 'Λίγο ακριβές', 'Ούτε ακριβές ούτε όχι', 'Αρκετά ακριβές', 'Απόλυτα ακριβές']
      }))
    }
  }))
}));

vi.mock('@/lib/firebase', () => ({
  functions: {},
  db: {},
  auth: {}
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({ docs: [] })),
  doc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => ({}) })),
  setDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  deleteDoc: vi.fn(() => Promise.resolve()),
  getFirestore: vi.fn(),
  connectFirestoreEmulator: vi.fn()
}));
