import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { I18nProvider } from '@/contexts/I18nContext';
import { TooltipProvider } from '@/components/ui/tooltip';

const {
  logEventMock,
  httpsCallableMock,
  getDocsMock,
  getDocMock,
  getCountFromServerMock,
  collectionMock,
  queryMock,
  whereMock,
  docMock,
  mockNavigate,
} = vi.hoisted(() => ({
  logEventMock: vi.fn((..._args: any[]) => Promise.resolve()),
  httpsCallableMock: vi.fn(),
  getDocsMock: vi.fn(),
  getDocMock: vi.fn(),
  getCountFromServerMock: vi.fn((..._args: any[]) => Promise.resolve({ data: () => ({ count: 0 }) })),
  collectionMock: vi.fn((...args: any[]) => ({ __collection: args[1] })),
  queryMock: vi.fn((...args: any[]) => ({ colRef: args[0], constraints: args.slice(1) })),
  whereMock: vi.fn((...args: any[]) => ({ field: args[0], op: args[1], value: args[2] })),
  docMock: vi.fn((...args: any[]) => ({ col: args[1], id: args[2] })),
  mockNavigate: vi.fn(),
}));

vi.mock('@/lib/analytics', () => ({
  EVENT_LINK_CREATED: 'link_created',
  EVENT_SCREEN_STARTED: 'screen_started',
  EVENT_SCREEN_COMPLETE: 'screen_complete',
  logEvent: (...args: any[]) => logEventMock(...args),
}));

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  connectFunctionsEmulator: vi.fn(),
  httpsCallable: (...args: any[]) => httpsCallableMock(...args),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    collection: (...args: any[]) => collectionMock(...args),
    query: (...args: any[]) => queryMock(...args),
    where: (...args: any[]) => whereMock(...args),
    orderBy: vi.fn(),
    getDocs: (...args: any[]) => getDocsMock(...args),
    getDoc: (...args: any[]) => getDocMock(...args),
    getCountFromServer: (...args: any[]) => getCountFromServerMock(...args),
    doc: (...args: any[]) => docMock(...args),
  };
});

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ user: { uid: 'recruiter_42' }, role: 'recruiter', loading: false })),
}));

vi.mock('@/contexts/ImpersonationContext', () => ({
  useImpersonation: vi.fn(() => ({ targetId: null, setTargetId: vi.fn() })),
}));

import { DashboardPage } from '../DashboardPage';
import { TestPage } from '../TestPage';
import { AdminPage } from '../AdminPage';

describe('DashboardPage W3b link_created event & W6 handover buttons', () => {
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    getDocMock.mockResolvedValue({
      exists: () => true,
      data: () => ({ credits: 15, name: 'Prokopios', companyName: 'PreSift' }),
    });
    getDocsMock.mockResolvedValue({ docs: [] });
  });

  afterEach(() => {
    openSpy.mockClear();
  });

  it('logs link_created, opens WhatsApp handover link, and shows Email fallback when emailStatus !== sent', async () => {
    // Arrange
    const createLinkFn = vi.fn().mockResolvedValue({
      data: {
        url: 'https://presift.web.app/assessment/cand_w6',
        candidateId: 'cand_w6',
        emailStatus: 'no-email',
      },
    });
    httpsCallableMock.mockImplementation((_fns: unknown, name: string) => {
      if (name === 'createAssessmentLink') return createLinkFn;
      return vi.fn(() => Promise.resolve({ data: {} }));
    });

    render(
      <TooltipProvider>
        <I18nProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Act — open Create New Assessment dialog and submit
    const createBtn = await screen.findByRole('button', { name: /\+ Create New Assessment/i });
    fireEvent.click(createBtn);

    const roleInput = await screen.findByPlaceholderText(/Role Title/i);
    fireEvent.change(roleInput, { target: { value: 'Sales Lead' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Assessment Link/i }));

    // Assert — dialog opens, W3b event logged
    expect(await screen.findByText('https://presift.web.app/assessment/cand_w6')).toBeInTheDocument();
    expect(logEventMock).toHaveBeenCalledWith('link_created', {
      lang: 'el',
      purpose: 'hire',
      uid: 'recruiter_42',
    });

    // Act — click WhatsApp button
    const waBtn = screen.getByRole('button', { name: /Send via WhatsApp/i });
    fireEvent.click(waBtn);

    // Assert — WhatsApp URL properly encoded and opened safely
    const expectedMessage = 'Hi, here is the link for the PreSift assessment (10 minutes): https://presift.web.app/assessment/cand_w6';
    expect(openSpy).toHaveBeenCalledWith(
      `https://wa.me/?text=${encodeURIComponent(expectedMessage)}`,
      '_blank',
      'noopener'
    );

    // Assert — Email fallback link shown when emailStatus !== 'sent'
    const emailLink = screen.getByRole('link', { name: /Send via Email/i });
    expect(emailLink.getAttribute('href')).toContain('mailto:?subject=');
    expect(emailLink.getAttribute('href')).toContain(encodeURIComponent(expectedMessage));
  });

  it('hides Email fallback button when emailStatus === sent', async () => {
    // Arrange
    const createLinkFn = vi.fn().mockResolvedValue({
      data: {
        url: 'https://presift.web.app/assessment/cand_sent',
        candidateId: 'cand_sent',
        emailStatus: 'sent',
      },
    });
    httpsCallableMock.mockImplementation((_fns: unknown, name: string) => {
      if (name === 'createAssessmentLink') return createLinkFn;
      return vi.fn(() => Promise.resolve({ data: {} }));
    });

    render(
      <TooltipProvider>
        <I18nProvider>
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Act
    fireEvent.click(await screen.findByRole('button', { name: /\+ Create New Assessment/i }));
    fireEvent.change(await screen.findByPlaceholderText(/Role Title/i), { target: { value: 'Engineer' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Assessment Link/i }));

    // Assert
    expect(await screen.findByText('https://presift.web.app/assessment/cand_sent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send via WhatsApp/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Send via Email/i })).not.toBeInTheDocument();
  });
});

describe('TestPage W3b events & W7 smile counter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('uses scoredTrials (20, excluding practice) in header counter and fires screen_started + screen_complete', async () => {
    // Arrange — 1 practice trial + 2 scored trials (scoredTrials = 2), candidate doc has benchmark purpose
    const startSessionFn = vi.fn().mockResolvedValue({
      data: {
        sessionId: 'sess_w7',
        lang: 'en',
        items: [],
        smileTask: {
          videoId: 'individual-clips',
          videoUrl: '/assets/video/',
          totalTrials: 3,
          trials: [
            { trialId: 'smile_01', start: 0, end: 5, groundTruth: 'genuine', isPractice: true },
            { trialId: 'smile_02', start: 0, end: 5, groundTruth: 'fake' },
            { trialId: 'smile_03', start: 0, end: 5, groundTruth: 'genuine' },
          ],
        },
      },
    });
    const submitAssessmentFn = vi.fn().mockResolvedValue({
      data: { success: true, scoreResult: { icar: { percentile: 75 } } },
    });
    httpsCallableMock.mockImplementation((_fns: unknown, name: string) => {
      if (name === 'startSession') return startSessionFn;
      if (name === 'submitAssessment') return submitAssessmentFn;
      return vi.fn();
    });
    getDocMock.mockImplementation((ref: any) => {
      if (ref?.col === 'candidates') {
        return Promise.resolve({ exists: () => true, data: () => ({ purpose: 'benchmark' }) });
      }
      return Promise.resolve({ exists: () => false, data: () => ({}) });
    });

    render(
      <TooltipProvider>
        <I18nProvider>
          <MemoryRouter initialEntries={['/assessment/cand_w7_id']}>
            <Routes>
              <Route path="/assessment/:assessmentId" element={<TestPage />} />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Act — accept consent and begin assessment
    const consentBox = await screen.findByRole('checkbox');
    fireEvent.click(consentBox);
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Begin Assessment/i }));

    // Assert — screen_started fired with raw candidate_id and benchmark purpose
    expect(logEventMock).toHaveBeenCalledWith('screen_started', {
      lang: 'en',
      purpose: 'benchmark',
      candidate_id: 'cand_w7_id',
    });

    // Act — enter smile trials
    fireEvent.click(await screen.findByRole('checkbox', { name: /I have read/i }));
    fireEvent.click(screen.getByRole('button', { name: /Go/i }));

    // Assert — total is 2 (scoredTrials), NOT 3 (trials.length)
    expect(await screen.findByText(/1 of 2/i)).toBeInTheDocument();
    expect(screen.queryByText(/of 3/i)).not.toBeInTheDocument();

    // Act — answer practice trial, then 1st scored, then 2nd scored
    fireEvent.click(screen.getByRole('button', { name: /Spontaneous/i }));
    expect(await screen.findByText(/1 of 2/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Posed/i }));
    expect(await screen.findByText(/2 of 2/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Spontaneous/i }));

    // Assert — submitAssessment resolved and screen_complete fired
    await waitFor(() => {
      expect(submitAssessmentFn).toHaveBeenCalledTimes(1);
      expect(logEventMock).toHaveBeenCalledWith('screen_complete', {
        lang: 'en',
        purpose: 'benchmark',
        candidate_id: 'cand_w7_id',
      });
    });
  });

  it('defaults purpose to hire when candidate doc is unreadable or empty', async () => {
    // Arrange
    const startSessionFn = vi.fn().mockResolvedValue({
      data: {
        sessionId: 'sess_default_hire',
        lang: 'el',
        items: [{ itemId: 'q1', domain: 'verbal', prompt: 'Q1', options: ['A', 'B'] }],
      },
    });
    httpsCallableMock.mockReturnValue(startSessionFn);
    getDocMock.mockRejectedValue(new Error('permission-denied'));

    render(
      <TooltipProvider>
        <I18nProvider>
          <MemoryRouter initialEntries={['/assessment/cand_default']}>
            <Routes>
              <Route path="/assessment/:assessmentId" element={<TestPage />} />
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Act
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Έναρξη Αξιολόγησης|Begin Assessment/i }));

    // Assert
    expect(logEventMock).toHaveBeenCalledWith('screen_started', {
      lang: 'el',
      purpose: 'hire',
      candidate_id: 'cand_default',
    });
  });
});

describe('AdminPage W8b Companies with a completed screen stat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('counts distinct recruiterId values among candidates with status Completed', async () => {
    // Arrange
    getDocsMock.mockImplementation((arg: any) => {
      if (arg?.__collection === 'users') {
        return Promise.resolve({
          docs: [
            { id: 'rec_a', data: () => ({ companyName: 'Alpha', email: 'a@alpha.gr', credits: 10, totalSpent: 50 }) },
            { id: 'rec_b', data: () => ({ companyName: 'Beta', email: 'b@beta.gr', credits: 5, totalSpent: 0 }) },
            { id: 'rec_c', data: () => ({ companyName: 'Gamma', email: 'c@gamma.gr', credits: 15, totalSpent: 0 }) },
          ],
        });
      }
      // Completed candidates query: rec_a appears twice, rec_b once, empty/null recruiterId and non-Completed ignored
      return Promise.resolve({
        docs: [
          { id: 'c1', data: () => ({ status: 'Completed', recruiterId: 'rec_a' }) },
          { id: 'c2', data: () => ({ status: 'Completed', recruiterId: 'rec_a' }) },
          { id: 'c3', data: () => ({ status: 'Completed', recruiterId: 'rec_b' }) },
          { id: 'c4', data: () => ({ status: 'Completed', recruiterId: '' }) },
          { id: 'c5', data: () => ({ status: 'Completed', recruiterId: null }) },
          { id: 'c6', data: () => ({ status: 'Invited', recruiterId: 'rec_c' }) },
        ],
      });
    });

    // Act
    render(
      <TooltipProvider>
        <I18nProvider>
          <MemoryRouter initialEntries={['/admin']}>
            <AdminPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert — card label rendered and distinct count is 2 (rec_a, rec_b)
    const labelEl = await screen.findByText('Companies with a completed screen');
    expect(labelEl).toBeInTheDocument();
    expect(whereMock).toHaveBeenCalledWith('status', '==', 'Completed');
    const card = labelEl.closest('[class*="shadow-sm"]');
    expect(card?.textContent).toContain('2');
  });

  it('displays 0 when no completed candidates exist', async () => {
    // Arrange
    getDocsMock.mockImplementation((arg: any) => {
      if (arg?.__collection === 'users') {
        return Promise.resolve({
          docs: [{ id: 'rec_a', data: () => ({ companyName: 'Alpha', email: 'a@alpha.gr', credits: 15, totalSpent: 0 }) }],
        });
      }
      return Promise.resolve({ docs: [] });
    });

    // Act
    render(
      <TooltipProvider>
        <I18nProvider>
          <MemoryRouter initialEntries={['/admin']}>
            <AdminPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const labelEl = await screen.findByText('Companies with a completed screen');
    const card = labelEl.closest('[class*="shadow-sm"]');
    await waitFor(() => {
      expect(card?.textContent).toContain('0');
    });
  });
});
