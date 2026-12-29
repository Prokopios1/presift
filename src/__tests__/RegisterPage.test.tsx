import { useEffect } from 'react';
import { I18nProvider, useI18n } from '@/contexts/I18nContext';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RegisterPage } from '../pages/RegisterPage';
import { TooltipProvider } from '../components/ui/tooltip';

const registerRecruiterMock = vi.fn();
const navigateMock = vi.fn();

vi.mock('firebase/functions', () => ({
  httpsCallable: () => registerRecruiterMock,
}));

const { createUserWithEmailAndPasswordMock, updateProfileMock } = vi.hoisted(() => ({
  createUserWithEmailAndPasswordMock: vi.fn(),
  updateProfileMock: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  createUserWithEmailAndPassword: (...args: any[]) => createUserWithEmailAndPasswordMock(...args),
  updateProfile: (...args: any[]) => updateProfileMock(...args),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ user: { uid: localStorage.getItem('presift_uid') || null } })),
}));
vi.mock('@/contexts/ImpersonationContext', () => ({
  useImpersonation: vi.fn(() => ({ targetId: null, setTargetId: vi.fn() })),
}));

const LanguageSetter = ({ lang }: { lang: 'gr' | 'en' }) => {
  const { setLanguage } = useI18n();
  useEffect(() => {
    setLanguage(lang);
  }, [lang, setLanguage]);
  return null;
};

const renderRegisterPage = (lang?: 'gr' | 'en') =>
  render(
    <TooltipProvider>
      <I18nProvider>
        {lang ? <LanguageSetter lang={lang} /> : null}
        <MemoryRouter>
          <RegisterPage />
        </MemoryRouter>
      </I18nProvider>
    </TooltipProvider>
  );

describe('RegisterPage', () => {
  beforeEach(() => {
    registerRecruiterMock.mockReset();
    createUserWithEmailAndPasswordMock.mockReset();
    updateProfileMock.mockReset();
    navigateMock.mockReset();
    localStorage.clear();
  });

  it('renders all registration form fields and buttons', () => {
    // Arrange & Act
    renderRegisterPage();

    // Assert
    expect(screen.getByText(/Create an account/i)).toBeTruthy();
    expect(screen.getByLabelText(/Full Name/i)).toBeTruthy();
    expect(screen.getByLabelText(/Work Email/i)).toBeTruthy();
    expect(screen.getByLabelText(/Company Name/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Create account/i })).toBeTruthy();
  });

  it('shows Greek inline validation messages on empty submit, preserves typed values, and skips Firebase', () => {
    // Arrange
    const { container } = renderRegisterPage('gr');
    const form = container.querySelector('form')!;
    expect(form.hasAttribute('novalidate')).toBe(true);

    // Act — submit completely empty form
    fireEvent.submit(form);

    // Assert — all three Greek required messages render with alert role and aria wiring
    const nameError = container.querySelector('#name-error');
    const emailError = container.querySelector('#email-error');
    const passwordError = container.querySelector('#password-error');
    expect(nameError?.textContent).toBe('Συμπληρώστε το ονοματεπώνυμό σας.');
    expect(nameError?.getAttribute('role')).toBe('alert');
    expect(emailError?.textContent).toBe('Συμπληρώστε το email σας.');
    expect(emailError?.getAttribute('role')).toBe('alert');
    expect(passwordError?.textContent).toBe('Συμπληρώστε κωδικό πρόσβασης.');
    expect(passwordError?.getAttribute('role')).toBe('alert');

    const nameInput = container.querySelector('#name') as HTMLInputElement;
    const emailInput = container.querySelector('#email') as HTMLInputElement;
    const passwordInput = container.querySelector('#password') as HTMLInputElement;
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(nameInput.getAttribute('aria-describedby')).toBe('name-error');
    expect(document.activeElement).toBe(nameInput);
    expect(createUserWithEmailAndPasswordMock).not.toHaveBeenCalled();
    expect(registerRecruiterMock).not.toHaveBeenCalled();

    // Act — type into #name (clears its error), then submit again with empty email/password
    fireEvent.change(nameInput, { target: { value: 'Μαρία Κ.' } });
    expect(container.querySelector('#name-error')).toBeNull();
    fireEvent.submit(form);

    // Assert — typed value in #name is preserved, focus moves to #email, Firebase still not called
    expect(nameInput.value).toBe('Μαρία Κ.');
    expect(document.activeElement).toBe(emailInput);
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(createUserWithEmailAndPasswordMock).not.toHaveBeenCalled();
  });

  it('shows Greek invalid-email message for malformed email and does not call Firebase', () => {
    // Arrange
    const { container } = renderRegisterPage('gr');
    const nameInput = container.querySelector('#name') as HTMLInputElement;
    const emailInput = container.querySelector('#email') as HTMLInputElement;
    const passwordInput = container.querySelector('#password') as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: 'Γιάννης Παπαδόπουλος' } });
    fireEvent.change(emailInput, { target: { value: 'not-an-email' } });
    fireEvent.change(passwordInput, { target: { value: 'password123' } });

    // Act
    fireEvent.submit(container.querySelector('form')!);

    // Assert
    const emailError = container.querySelector('#email-error');
    expect(emailError?.textContent).toBe('Γράψτε μια έγκυρη διεύθυνση email, π.χ. όνομα@εταιρεία.gr.');
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput.getAttribute('aria-describedby')).toBe('email-error');
    expect(document.activeElement).toBe(emailInput);
    expect(emailInput.value).toBe('not-an-email');
    expect(createUserWithEmailAndPasswordMock).not.toHaveBeenCalled();
    expect(registerRecruiterMock).not.toHaveBeenCalled();
  });

  it('shows Greek short-password message when password is under 6 characters', () => {
    // Arrange
    const { container } = renderRegisterPage('gr');
    fireEvent.change(container.querySelector('#name')!, { target: { value: 'Γιάννης Παπαδόπουλος' } });
    fireEvent.change(container.querySelector('#email')!, { target: { value: 'giannis@company.gr' } });
    fireEvent.change(container.querySelector('#password')!, { target: { value: '123' } });

    // Act
    fireEvent.submit(container.querySelector('form')!);

    // Assert
    const passwordError = container.querySelector('#password-error');
    const passwordInput = container.querySelector('#password') as HTMLInputElement;
    expect(passwordError?.textContent).toBe('Ο κωδικός χρειάζεται τουλάχιστον 6 χαρακτήρες.');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-describedby')).toBe('password-error');
    expect(document.activeElement).toBe(passwordInput);
    expect(createUserWithEmailAndPasswordMock).not.toHaveBeenCalled();
  });

  it('renders English validation messages when app language is set to EN', () => {
    // Arrange
    const { container } = renderRegisterPage('en');

    // Act
    fireEvent.submit(container.querySelector('form')!);

    // Assert
    expect(container.querySelector('#name-error')?.textContent).toBe('Enter your full name.');
    expect(container.querySelector('#email-error')?.textContent).toBe('Enter your email address.');
    expect(container.querySelector('#password-error')?.textContent).toBe('Enter a password.');
    expect(screen.queryByText(/Συμπληρώστε/)).toBeNull();
    expect(createUserWithEmailAndPasswordMock).not.toHaveBeenCalled();
  });

  it('successfully registers recruiter, calls createUserWithEmailAndPassword once, and navigates to /dashboard', async () => {
    // Arrange
    createUserWithEmailAndPasswordMock.mockResolvedValue({
      user: { uid: 'recruiter_generated_123' },
    });
    updateProfileMock.mockResolvedValue(undefined);
    registerRecruiterMock.mockResolvedValue({
      data: {
        uid: 'recruiter_generated_123',
        created: true,
        profile: {
          uid: 'recruiter_generated_123',
          name: 'Sarah Connor',
          email: 'sarah@skynet-defence.com',
          companyName: 'Skynet Defence Inc',
          credits: 0,
        },
      },
    });

    renderRegisterPage('en');

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Sarah Connor' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'sarah@skynet-defence.com' } });
    fireEvent.change(screen.getByLabelText(/Company Name/i), { target: { value: 'Skynet Defence Inc' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'password123' } });

    // Act
    fireEvent.submit(screen.getByRole('button', { name: /Create account/i }).closest('form')!);

    // Assert
    await waitFor(() => {
      expect(createUserWithEmailAndPasswordMock).toHaveBeenCalledTimes(1);
      expect(registerRecruiterMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Sarah Connor',
          email: 'sarah@skynet-defence.com',
          companyName: 'Skynet Defence Inc',
        })
      );
    });

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('handles backend error gracefully and displays server error message', async () => {
    // Arrange
    createUserWithEmailAndPasswordMock.mockRejectedValue(new Error('Email already registered or network failure'));

    renderRegisterPage('en');

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Sarah Connor' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'sarah@skynet-defence.com' } });
    fireEvent.change(screen.getByLabelText(/Company Name/i), { target: { value: 'Skynet Defence Inc' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'password123' } });

    // Act
    fireEvent.submit(screen.getByRole('button', { name: /Create account/i }).closest('form')!);

    // Assert
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Email already registered or network failure/i)).toBeTruthy();
    });
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
