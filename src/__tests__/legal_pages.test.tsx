import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/contexts/I18nContext';
import { PrivacyPage, TermsPage, DpaPage } from '@/pages/LegalPage';

/**
 * M2 contract (docs/marketing/LAUNCH_PLAN.md): the three legal pages exist and
 * carry the identity of the business plus the phrases a Greek DPA check looks for.
 */

const renderPage = (ui: React.ReactElement) =>
  render(
    <MemoryRouter>
      <I18nProvider>{ui}</I18nProvider>
    </MemoryRouter>
  );

const REQUIRED = [
  'Προκόπιος Ανδριανός',
  '055472725',
  'Μαραθώνος 15',
  '18900',
  'prokopios.adrianos@oooops.eu',
];

describe('legal pages', () => {
  it.each([
    ['privacy', <PrivacyPage />],
    ['terms', <TermsPage />],
    ['dpa', <DpaPage />],
  ] as const)('%s states the controller identity', (_name, ui) => {
    const view = renderPage(ui);
    const text = view.container.textContent || '';
    REQUIRED.forEach((needle) => expect(text).toContain(needle));
  });

  it('privacy names purpose, legal basis, rights and the authority', () => {
    const view = renderPage(<PrivacyPage />);
    const text = view.container.textContent || '';
    expect(text).toContain('Σκοπός');
    expect(text).toContain('ΓΚΠΔ');
    expect(text).toContain('δικαιώματ');
    expect(text).toContain('dpa.gr');
    expect(text).toContain('Δεν καταγράφεται βίντεο');
  });

  it('terms state that results are descriptive and not a diagnosis', () => {
    const view = renderPage(<TermsPage />);
    const text = view.container.textContent || '';
    expect(text).toContain('περιγραφικές');
    expect(text).toContain('όχι κλινική διάγνωση');
    expect(text).toContain('συνδρομή');
  });

  it('dpa names the roles and the sub-processors', () => {
    const view = renderPage(<DpaPage />);
    const text = view.container.textContent || '';
    expect(text).toContain('εκτελών την επεξεργασία');
    expect(text).toContain('Google');
    expect(text).toContain('Stripe');
  });

  it('links the three pages to each other', () => {
    renderPage(<TermsPage />);
    expect(screen.getByRole('link', { name: 'Απόρρητο' }).getAttribute('href')).toBe('/privacy');
    expect(screen.getByRole('link', { name: 'Επεξεργασία δεδομένων (DPA)' }).getAttribute('href')).toBe('/dpa');
  });
});
