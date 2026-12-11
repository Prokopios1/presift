import { I18nProvider } from '@/contexts/I18nContext';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { TestPage } from '../pages/TestPage';
import { TooltipProvider } from '../components/ui/tooltip';

const renderTest = () =>
  render(
    <TooltipProvider>
      <I18nProvider><MemoryRouter initialEntries={['/test/assess_1']}>
        <Routes>
          <Route path="/test/:assessmentId" element={<TestPage />} />
        </Routes>
      </MemoryRouter></I18nProvider>
    </TooltipProvider>
  );


vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ user: { uid: localStorage.getItem('presift_uid') || null } }))
}));
vi.mock('@/contexts/ImpersonationContext', () => ({
  useImpersonation: vi.fn(() => ({ targetId: null, setTargetId: vi.fn() }))
}));


describe('TestPage pre-test gate', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('keeps the start button disabled until a sex is declared', async () => {
    renderTest();
    const checkbox = await screen.findByRole('checkbox');
    fireEvent.click(checkbox);
    const btn = await screen.findByRole('button', { name: /Begin Assessment/i });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });

  it('blocks start until GDPR consent is checked', async () => {
    renderTest();
    const btn = await screen.findByRole('button', { name: /Begin Assessment/i });
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    fireEvent.click(btn);
    expect(screen.getByText(/Psychometric Assessment/)).toBeTruthy();
  });

  it('does not display Total Items or Total Trials on the landing screen', async () => {
    renderTest();
    expect(await screen.findByText(/Psychometric Assessment/)).toBeTruthy();
    expect(screen.queryByText(/Total Items/i)).toBeNull();
    expect(screen.queryByText(/Total Trials/i)).toBeNull();
  });

  it('starts the test after consent, presents the IPIP instructions, then the first statement', async () => {
    renderTest();

    const checkbox = await screen.findByRole('checkbox');
    const btn = await screen.findByRole('button', { name: /Begin Assessment/i });

    fireEvent.click(checkbox);
    // Sex is required: it selects the reference mean in the report.
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    fireEvent.click(btn);

    // Stage 1 is the IPIP-EI self-report, not a timed reasoning test.
    expect(screen.getByText(/Περιγραφή του εαυτού σας|About yourself/i)).toBeTruthy();
    expect(screen.queryByText(/ICAR/i)).toBeNull();

    const goBtn = screen.getByRole('button', { name: /Go/i });
    // Stage-1 intro gates on TWO boxes: instructions ack + GDPR consent.
    expect((goBtn as HTMLButtonElement).disabled).toBe(true);
    const ack = await screen.findByRole('checkbox', { name: /I have read/i });
    fireEvent.click(ack);
    expect((goBtn as HTMLButtonElement).disabled).toBe(true);
    const consentBox = await screen.findByRole('checkbox', { name: /Mandatory GDPR Consent/i });
    fireEvent.click(consentBox);
    expect((goBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(goBtn);

    // 24 statements, five answer buttons, and no countdown clock.
    expect(screen.getByText(/Question 1 of 24/)).toBeTruthy();
    expect(screen.queryByText(/00:45/)).toBeNull();
    expect(screen.getAllByRole('button', { name: /ακριβές/ }).length).toBe(5);

    fireEvent.click(screen.getAllByRole('button', { name: /ακριβές/ })[3]);
    expect(screen.getByText(/Question 2 of 24/)).toBeTruthy();
  });

  it('renders the smile stage instructions with a Go button after the 24 statements', async () => {
    vi.mocked(httpsCallable).mockReturnValueOnce((() => Promise.resolve({
      data: {
        sessionId: 'sess_smile_123',
        items: [], // Skip to end of ICAR
        smileTask: {
          videoId: 'smile.mp4',
          videoUrl: 'http://example.com/smile.mp4',
          totalTrials: 1,
          trials: [{ trialId: 's1', start: 0, end: 1, groundTruth: 'genuine' }]
        }
      }
    })) as any);

    renderTest();
    
    const checkbox = await screen.findByRole('checkbox');
    const btn = await screen.findByRole('button', { name: /Begin Assessment/i });
    
    fireEvent.click(checkbox);
    // Sex is required: it selects the reference mean in the report.
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    fireEvent.click(btn);
    
    expect(await screen.findByText(/Stage 2: Emotion Perception \(EPA\)/i)).toBeTruthy();
    expect(screen.getByText(/In this short task you'll see a series of facial expressions/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Go/i })).toBeTruthy();
  });

  it('renders Genuine and Fake buttons on SMILE trials', async () => {
    vi.mocked(httpsCallable).mockReturnValueOnce((() => Promise.resolve({
      data: {
        sessionId: 'sess_smile_trials',
        items: [],
        smileTask: {
          videoId: 'smile.mp4',
          videoUrl: 'http://example.com/smile.mp4',
          totalTrials: 1,
          trials: [{ trialId: 's1', start: 0, end: 1, groundTruth: 'genuine' }]
        }
      }
    })) as any);

    renderTest();

    const checkbox = await screen.findByRole('checkbox');
    const btn = await screen.findByRole('button', { name: /Begin Assessment/i });
    fireEvent.click(checkbox);
    // Sex is required: it selects the reference mean in the report.
    fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
    fireEvent.click(btn);

    const goBtn = await screen.findByRole('button', { name: /Go/i });
    const ack = await screen.findByRole('checkbox', { name: /I have read/i });
    fireEvent.click(ack);
    fireEvent.click(goBtn);

    expect(await screen.findByRole('button', { name: /Spontaneous/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Posed/i })).toBeTruthy();
  });

  it('records timeout entry and submits after 7000 ms with no click on scored smile trial', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const startMock = vi.fn().mockResolvedValue({
        data: {
          sessionId: 'sess_smile_timeout',
          items: [],
          smileTask: {
            videoId: 'smile.mp4',
            videoUrl: 'http://example.com/smile.mp4',
            totalTrials: 1,
            trials: [{ trialId: 's1', start: 0, end: 1, groundTruth: 'genuine' }],
          },
        },
      });
      const submitMock = vi.fn().mockResolvedValue({ data: { scoreResult: {} } });
      vi.mocked(httpsCallable)
        .mockReturnValueOnce(startMock as any)
        .mockReturnValueOnce(submitMock as any);

      renderTest();

      const checkbox = await screen.findByRole('checkbox');
      const btn = await screen.findByRole('button', { name: /Begin Assessment/i });
      fireEvent.click(checkbox);
      fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
      fireEvent.click(btn);

      const goBtn = await screen.findByRole('button', { name: /Go/i });
      const ack = await screen.findByRole('checkbox', { name: /I have read/i });
      fireEvent.click(ack);
      fireEvent.click(goBtn);

      await screen.findByRole('button', { name: /Spontaneous/i });
      expect(screen.getByTestId('smile-countdown').textContent).toContain('7s left');

      // Act
      await act(async () => {
        vi.advanceTimersByTime(7100);
      });

      // Assert
      expect(submitMock).toHaveBeenCalledTimes(1);
      expect(submitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: 'sess_smile_timeout',
          smileAnswers: [
            {
              trialId: 's1',
              perceived: null,
              rtMs: null,
              status: 'timeout',
            },
          ],
        })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('records click entry with perceived genuine and numeric rtMs and blocks duplicate timer record', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const startMock = vi.fn().mockResolvedValue({
        data: {
          sessionId: 'sess_smile_click',
          items: [],
          smileTask: {
            videoId: 'smile.mp4',
            videoUrl: 'http://example.com/smile.mp4',
            totalTrials: 1,
            trials: [{ trialId: 's1', start: 0, end: 1, groundTruth: 'genuine' }],
          },
        },
      });
      const submitMock = vi.fn().mockResolvedValue({ data: { scoreResult: {} } });
      vi.mocked(httpsCallable)
        .mockReturnValueOnce(startMock as any)
        .mockReturnValueOnce(submitMock as any);

      renderTest();

      const checkbox = await screen.findByRole('checkbox');
      const btn = await screen.findByRole('button', { name: /Begin Assessment/i });
      fireEvent.click(checkbox);
      fireEvent.click(screen.getByRole('button', { name: /^(Άνδρας|Man)$/ }));
      fireEvent.click(btn);

      const goBtn = await screen.findByRole('button', { name: /Go/i });
      const ack = await screen.findByRole('checkbox', { name: /I have read/i });
      fireEvent.click(ack);
      fireEvent.click(goBtn);

      const spontaneousBtn = await screen.findByRole('button', { name: /Spontaneous/i });

      // Act
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      await act(async () => {
        fireEvent.click(spontaneousBtn);
      });
      await act(async () => {
        vi.advanceTimersByTime(7000);
      });

      // Assert
      expect(submitMock).toHaveBeenCalledTimes(1);
      const callArg = submitMock.mock.calls[0][0];
      expect(callArg.smileAnswers).toHaveLength(1);
      expect(callArg.smileAnswers[0].trialId).toBe('s1');
      expect(callArg.smileAnswers[0].perceived).toBe('genuine');
      expect(callArg.smileAnswers[0].status).toBe('answered');
      expect(typeof callArg.smileAnswers[0].rtMs).toBe('number');
      expect(callArg.smileAnswers[0].rtMs).toBeGreaterThanOrEqual(100);
    } finally {
      vi.useRealTimers();
    }
  });
});