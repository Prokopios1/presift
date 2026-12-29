import { useEffect } from 'react';
import { I18nProvider, useI18n } from '@/contexts/I18nContext';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../pages/LandingPage';
import { TooltipProvider } from '../components/ui/tooltip';


vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ 
    user: localStorage.getItem('presift_uid') ? { uid: localStorage.getItem('presift_uid') } : null 
  }))
}));
vi.mock('@/contexts/ImpersonationContext', () => ({
  useImpersonation: vi.fn(() => ({ targetId: null, setTargetId: vi.fn() }))
}));


describe('LandingPage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders the hero section without navigation but with footer', () => {
    // Arrange
    render(
      <TooltipProvider>
        <I18nProvider><MemoryRouter>
          <LandingPage />
        </MemoryRouter></I18nProvider>
      </TooltipProvider>
    );

    // Act & Assert
    // Core hero elements
    expect(screen.queryByText(/B2B Psychometric Screening Engine/i)).toBeNull();
    expect(screen.getByText(/often wrong about themselves/i)).toBeTruthy();
    
    // Nav items are removed
    expect(screen.queryByRole('button', { name: /Register/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Pricing/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /🌙 Dark|☀️ Light/i })).toBeNull();

    // Try Free CTA is present and links to /register for unauthenticated users
    const tryFreeLink = screen.getByRole('link', { name: /Try Free/i });
    expect(tryFreeLink.getAttribute('href')).toBe('/register');

    // Secondary Benchmark Your Team CTA is removed; pilot note is plain non-clickable text
    expect(screen.queryByRole('link', { name: /Benchmark Your Team/i })).toBeNull();
    // primary CTA plus the three legal links the footer carries
    expect(screen.getAllByRole('link')).toHaveLength(4);
    ['/terms', '/privacy', '/dpa'].forEach((href) =>
      expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === href)).toBe(true)
    );
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '#how-it-works')).toBe(false);
    const pilotNote = screen.getByText(/Try PreSift on 15 candidates — zero risk, no credit card required\./i);
    expect(pilotNote.tagName).toBe('P');
    expect(pilotNote.closest('a')).toBeNull();
    
    expect(screen.queryByRole('button', { name: /View Demo Dashboard/i })).toBeNull();
    
    // Footer
    expect(screen.getByText(/All rights reserved/i)).toBeTruthy();
    // Ensure removed elements are not present
    expect(screen.queryByText(/Pay-As-You-Go Credits/i)).toBeNull();
    expect(screen.queryByText(/Start Free Trial/i)).toBeNull();
    expect(screen.queryByText(/ICAR-16 Cognitive/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/Berlin, Germany/i)).toBeNull();
  });

  it('links Try Free to /dashboard for registered users', () => {
    // Arrange
    localStorage.setItem('presift_uid', 'recruiter-123');

    // Act
    render(
      <TooltipProvider>
        <I18nProvider><MemoryRouter>
          <LandingPage />
        </MemoryRouter></I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const tryFreeLink = screen.getByRole('link', { name: /Try Free/i });
    expect(tryFreeLink.getAttribute('href')).toBe('/dashboard');
    expect(screen.queryByRole('link', { name: /Benchmark Your Team/i })).toBeNull();
    // primary CTA plus the three legal links the footer carries
    expect(screen.getAllByRole('link')).toHaveLength(4);
    ['/terms', '/privacy', '/dpa'].forEach((href) =>
      expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === href)).toBe(true)
    );
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '#how-it-works')).toBe(false);
  });

  it('renders as standalone page with no nav and no theme toggle', () => {
    // Arrange
    const { container } = render(
      <TooltipProvider>
        <I18nProvider><MemoryRouter>
          <LandingPage />
        </MemoryRouter></I18nProvider>
      </TooltipProvider>
    );

    // Act
    const nav = container.querySelector('main nav');
    const themeBtn = screen.queryByRole('button', { name: /🌙 Dark|☀️ Light/i });
    const fixedOverlay = container.querySelector('.fixed.top-4.right-4.z-50');

    // Assert
    expect(fixedOverlay).toBeNull();
    expect(nav).toBeNull();
    expect(themeBtn).toBeNull();
  });

  it('renders only the Greek headline without the English highlight when language is gr', () => {
    // Arrange
    const LanguageSetter = () => {
      const { setLanguage } = useI18n();
      useEffect(() => {
        setLanguage('gr');
      }, [setLanguage]);
      return null;
    };

    // Act
    render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const heading = screen.getByRole('heading', { level: 1 });
    const normalizedText = (heading.textContent ?? '').trim().replace(/\s+/g, ' ');
    expect(normalizedText).toBe('Αξιολόγηση συναισθηματικής νοημοσύνης σε πραγματικό χρόνο.');
    expect(normalizedText).not.toContain('PreSift shows you the difference.');
  });

  it('uses md:text-5xl for the Greek H1 and keeps md:text-6xl for English', () => {
    // Arrange
    const LanguageSetter = ({ lang }: { lang: 'gr' | 'en' }) => {
      const { setLanguage } = useI18n();
      useEffect(() => {
        setLanguage(lang);
      }, [lang, setLanguage]);
      return null;
    };

    // Act
    const { unmount } = render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter lang="gr" />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const grHeading = screen.getByRole('heading', { level: 1 });
    expect(grHeading.classList.contains('md:text-5xl')).toBe(true);
    expect(grHeading.classList.contains('md:text-6xl')).toBe(false);

    unmount();

    render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter lang="en" />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    const enHeading = screen.getByRole('heading', { level: 1 });
    expect(enHeading.classList.contains('md:text-6xl')).toBe(true);
    expect(enHeading.classList.contains('md:text-5xl')).toBe(false);
  });

  it('has no secondary a[href="#how-it-works"] link in the CTA row in either gr or en', () => {
    // Arrange
    const LanguageSetter = ({ lang }: { lang: 'gr' | 'en' }) => {
      const { setLanguage } = useI18n();
      useEffect(() => {
        setLanguage(lang);
      }, [lang, setLanguage]);
      return null;
    };

    // Act
    const { container: grContainer, unmount } = render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter lang="gr" />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const grCtaRow = screen.getByRole('link', { name: 'Δοκιμάστε Δωρεάν' }).parentElement;
    expect(grCtaRow?.querySelector('a[href="#how-it-works"]')).toBeNull();
    expect(grContainer.querySelector('a[href="#how-it-works"]')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Δείτε πώς λειτουργεί' })).toBeNull();

    unmount();

    // Act
    const { container: enContainer } = render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter lang="en" />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const enCtaRow = screen.getByRole('link', { name: 'Try Free' }).parentElement;
    expect(enCtaRow?.querySelector('a[href="#how-it-works"]')).toBeNull();
    expect(enContainer.querySelector('a[href="#how-it-works"]')).toBeNull();
    expect(screen.queryByRole('link', { name: 'See how it works' })).toBeNull();
  });

  it('renders section#how-it-works with the three step texts and removes the id from the hero body paragraph', () => {
    // Arrange
    const LanguageSetter = ({ lang }: { lang: 'gr' | 'en' }) => {
      const { setLanguage } = useI18n();
      useEffect(() => {
        setLanguage(lang);
      }, [lang, setLanguage]);
      return null;
    };

    // Act
    const { container, unmount } = render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter lang="en" />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const enSection = container.querySelector('section#how-it-works');
    expect(enSection).not.toBeNull();
    expect(enSection?.textContent).toContain('How it works');
    expect(enSection?.textContent).toContain('The candidate answers 24 short self-assessment items — about 4 minutes.');
    expect(enSection?.textContent).toContain('Then a short task: 20 clips, a real or a posed smile — about 3 minutes.');
    expect(enSection?.textContent).toContain('The report shows the six directions and the clip score next to the reference line — and you download it as one PNG image.');

    const heroBodyEn = screen.getByText(/Ask people to rate themselves/i);
    expect(heroBodyEn.tagName).toBe('P');
    expect(heroBodyEn.getAttribute('id')).toBeNull();
    expect(container.querySelector('p#how-it-works')).toBeNull();

    unmount();

    // Act
    const { container: grContainer } = render(
      <TooltipProvider>
        <I18nProvider>
          <LanguageSetter lang="gr" />
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </I18nProvider>
      </TooltipProvider>
    );

    // Assert
    const grSection = grContainer.querySelector('section#how-it-works');
    expect(grSection).not.toBeNull();
    expect(grSection?.textContent).toContain('Πώς λειτουργεί');
    expect(grSection?.textContent).toContain('Ο υποψήφιος απαντά σε 24 σύντομες ερωτήσεις αυτοαξιολόγησης — περίπου 4 λεπτά.');
    expect(grSection?.textContent).toContain('Ακολουθεί μια πρακτική άσκηση: 20 σύντομα κλιπ, πραγματικό ή προσποιητό χαμόγελο — περίπου 3 λεπτά.');
    expect(grSection?.textContent).toContain('Η αναφορά δείχνει τις έξι κατευθύνσεις και το σκορ στα κλιπ, δίπλα στη γραμμή αναφοράς — και την κατεβάζετε ως εικόνα PNG.');
    expect(grContainer.querySelector('p#how-it-works')).toBeNull();
  });
});
