import { I18nProvider } from '@/contexts/I18nContext';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { toPng } from 'html-to-image';
import { ThankYouPage } from '../pages/ThankYouPage';

vi.mock('html-to-image', () => ({
  toPng: vi.fn(),
}));

const calls: { name: string; payload: unknown }[] = [];
const installCallable = (overrides: Record<string, unknown> = {}) => {
  vi.mocked(httpsCallable).mockImplementation(((_f: unknown, name: string) =>
    async (payload: unknown) => {
      calls.push({ name, payload });
      if (overrides[name] !== undefined) return { data: overrides[name] };
      if (name === 'getCandidateSelf') return { data: { name: 'Jane Doe', email: 'jane@example.com', status: 'Completed' } };
      if (name === 'deleteCandidateSelf') return { data: { deleted: true } };
      return { data: {} };
    }) as never);
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ user: null }))
}));
vi.mock('@/contexts/ImpersonationContext', () => ({
  useImpersonation: vi.fn(() => ({ targetId: null, setTargetId: vi.fn() }))
}));

const renderThankYou = (initialPath = '/thank-you') =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <ThankYouPage />
      </MemoryRouter>
    </I18nProvider>
  );

describe('ThankYouPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("renders the EN confirmation when the UI language is 'en'", () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou();
    // Assert
    expect(screen.getByText('Thank you for completing the assessment.')).toBeTruthy();
    expect(screen.getByText('Assessment Complete')).toBeTruthy();
    expect(
      screen.getByText(
        'Your responses have been submitted. The recruiter will review your results and contact you if your profile matches the role.'
      )
    ).toBeTruthy();
  });

  it("renders the Greek confirmation for the el language path", () => {
    // Arrange — in test mode I18nContext pins the initial UI language to 'en',
    // so Greek is exercised through the ?lang=el signal (the same setLanguage
    // path a real candidate link uses).
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou('/thank-you?lang=el');
    // Assert
    expect(screen.getByText('Ευχαριστούμε για την ολοκλήρωση της αξιολόγησης.')).toBeTruthy();
    expect(
      screen.getByText(
        'Οι απαντήσεις σας υποβλήθηκαν. Ο υπεύθυνος προσλήψεων θα εξετάσει τα αποτελέσματά σας και θα επικοινωνήσει μαζί σας εφόσον το προφίλ σας ταιριάζει με τη θέση.'
      )
    ).toBeTruthy();
    expect(screen.queryByText('Επιστροφή στην αρχή')).toBeNull();
  });

  it('renders in Greek when arrived with ?lang=el even if the UI is English', () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou('/thank-you?lang=el');
    // Assert
    expect(screen.getByText('Ευχαριστούμε για την ολοκλήρωση της αξιολόγησης.')).toBeTruthy();
  });

  it('shows NO scores, calibration, or accuracy', () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou();
    // Assert
    expect(screen.queryByText(/Perceptual Calibration/i)).toBeNull();
    expect(screen.queryByText(/% Correct/i)).toBeNull();
    expect(screen.queryByText(/Alignment Level/i)).toBeNull();
    expect(screen.queryByText(/OEA Score/i)).toBeNull();
  });

  it('renders no link back to the home page', () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou();
    // Assert
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  // --- Candidate data rights (GDPR): download image / delete my data ---
  it('renders NO data buttons when the candidate id (?c=) is absent', () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou('/thank-you?lang=en');
    // Assert
    expect(screen.queryByRole('button', { name: /Download as image/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Delete my data/i })).toBeNull();
  });

  it('renders both data buttons when ?c= is present', () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    // Act
    renderThankYou('/thank-you?lang=en&c=cand_123');
    // Assert
    expect(screen.getByRole('button', { name: /Download as image/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Delete my data/i })).toBeTruthy();
  });

  it('"Download as image" generates a PNG download named presift_<id>_<YYYYMMDD>.png without creating a JSON Blob', async () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    localStorage.setItem('assessment_cand_123_gender', 'female');
    localStorage.setItem(
      'assessment_cand_123_submittedResult',
      JSON.stringify({
        smile: { accuracy: 0.7, score: 14, answeredCount: 20, answers: [] },
        ipip: { directionalMean: 3.4, facets: { PROS: { mean: 3.5 } } },
      })
    );
    vi.mocked(toPng).mockResolvedValue('data:image/png;base64,MOCK');
    const createObjectUrlSpy = vi.fn(() => 'blob:mock');
    (URL as any).createObjectURL = createObjectUrlSpy;
    const origBlob = globalThis.Blob;
    const blobSpy = vi.fn((...args: any[]) => new (origBlob as any)(...args));
    (globalThis as any).Blob = blobSpy;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const origCreateElement = document.createElement.bind(document);
    const createdAnchors: HTMLAnchorElement[] = [];
    const createElSpy = vi.spyOn(document, 'createElement').mockImplementation((tagName: string, options?: any) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'a') createdAnchors.push(el as HTMLAnchorElement);
      return el;
    });
    calls.length = 0;
    installCallable();

    try {
      renderThankYou('/thank-you?lang=en&c=cand_123');

      // Act
      fireEvent.click(screen.getByRole('button', { name: /Download as image/i }));

      // Assert
      await waitFor(() => expect(toPng).toHaveBeenCalledTimes(1));
      expect(vi.mocked(toPng).mock.calls[0][1]).toEqual({ pixelRatio: 2, backgroundColor: '#ffffff' });
      await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
      expect(createdAnchors).toHaveLength(1);
      expect(createdAnchors[0].download).toMatch(/^presift_.+_\d{8}\.png$/);
      expect(createdAnchors[0].download).toMatch(/^presift_cand_123_\d{8}\.png$/);
      expect(createObjectUrlSpy).not.toHaveBeenCalled();
      expect(blobSpy).not.toHaveBeenCalled();
      expect(calls.some((c) => c.name === 'getCandidateSelf')).toBe(false);
    } finally {
      createElSpy.mockRestore();
      clickSpy.mockRestore();
      (globalThis as any).Blob = origBlob;
    }
  });

  it('"Download as image" shows an error message when image creation fails', async () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    localStorage.setItem(
      'assessment_cand_123_submittedResult',
      JSON.stringify({
        smile: { accuracy: 0.7, score: 14, answeredCount: 20, answers: [] },
      })
    );
    vi.mocked(toPng).mockRejectedValue(new Error('render failed'));
    renderThankYou('/thank-you?lang=en&c=cand_123');

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Download as image/i }));

    // Assert
    expect(await screen.findByText('Could not create the image. Please try again.')).toBeTruthy();
  });

  it('"Delete my data" confirms, calls deleteCandidateSelf, shows success and disables both', async () => {
    // Arrange
    localStorage.setItem('presift_language', 'en');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    calls.length = 0;
    installCallable();
    renderThankYou('/thank-you?lang=en&c=cand_123');

    // Act
    fireEvent.click(screen.getByRole('button', { name: /Delete my data/i }));

    // Assert
    await waitFor(() => expect(calls.some(c => c.name === 'deleteCandidateSelf')).toBe(true));
    expect(calls.find(c => c.name === 'deleteCandidateSelf')?.payload).toEqual({ candidateId: 'cand_123' });
    expect(await screen.findByText('Your data has been successfully deleted.')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Delete my data/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Download as image/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('"Delete my data" does NOT call the function when the user cancels', async () => {
    localStorage.setItem('presift_language', 'en');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    calls.length = 0;
    installCallable();
    renderThankYou('/thank-you?lang=en&c=cand_123');

    fireEvent.click(screen.getByRole('button', { name: /Delete my data/i }));
    await new Promise(r => setTimeout(r, 20));
    expect(calls.some(c => c.name === 'deleteCandidateSelf')).toBe(false);
  });
});
