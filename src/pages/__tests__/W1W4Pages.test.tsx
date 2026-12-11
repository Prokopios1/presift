import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/contexts/I18nContext';
import { TooltipProvider } from '@/components/ui/tooltip';

const {
  navigateMock,
  registerCallableMock,
  sendSignInLinkToEmailMock,
  isSignInWithEmailLinkMock,
  signInWithEmailLinkMock,
  signInWithEmailAndPasswordMock,
  createUserWithEmailAndPasswordMock,
  updateProfileMock,
  useAuthMock,
} = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  registerCallableMock: vi.fn(),
  sendSignInLinkToEmailMock: vi.fn(),
  isSignInWithEmailLinkMock: vi.fn(),
  signInWithEmailLinkMock: vi.fn(),
  signInWithEmailAndPasswordMock: vi.fn(),
  createUserWithEmailAndPasswordMock: vi.fn(),
  updateProfileMock: vi.fn(),
  useAuthMock: vi.fn((): { user: { uid: string } | null; role: string | null; loading: boolean } => ({
    user: null,
    role: null,
    loading: false,
  })),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(),
  sendSignInLinkToEmail: (...args: any[]) => sendSignInLinkToEmailMock(...args),
  isSignInWithEmailLink: (...args: any[]) => isSignInWithEmailLinkMock(...args),
  signInWithEmailLink: (...args: any[]) => signInWithEmailLinkMock(...args),
  signInWithEmailAndPassword: (...args: any[]) => signInWithEmailAndPasswordMock(...args),
  createUserWithEmailAndPassword: (...args: any[]) => createUserWithEmailAndPasswordMock(...args),
  updateProfile: (...args: any[]) => updateProfileMock(...args),
  signOut: vi.fn(),
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: () => registerCallableMock,
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock('@/contexts/ImpersonationContext', () => ({
  useImpersonation: () => ({ targetId: null, setTargetId: vi.fn() }),
}));

import { RegisterPage } from '../RegisterPage';
import { LoginPage } from '../LoginPage';
import { FinishSignInPage } from '../FinishSignInPage';
import { PaymentPage } from '../PaymentPage';

const wrap = (ui: React.ReactElement) => (
  <TooltipProvider>
    <I18nProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>
  </TooltipProvider>
);

describe('W1 email-link auth & optional companyName', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthMock.mockReturnValue({ user: null, role: null, loading: false });
  });

  it('RegisterPage keeps companyName visible and NOT required', () => {
    // Arrange & Act
    render(wrap(<RegisterPage />));
    const companyInput = screen.getByLabelText(/Company Name/i) as HTMLInputElement;

    // Assert
    expect(companyInput).toBeTruthy();
    expect(companyInput.required).toBe(false);
  });

  it('RegisterPage sends sign-in link and stores email in presift_email_for_signin', async () => {
    // Arrange
    sendSignInLinkToEmailMock.mockResolvedValueOnce(undefined);
    render(wrap(<RegisterPage />));

    // Act
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'hr@pilot.gr' } });
    fireEvent.click(screen.getByRole('button', { name: /Email me a sign-in link/i }));

    // Assert
    await waitFor(() => {
      expect(sendSignInLinkToEmailMock).toHaveBeenCalledWith(
        expect.anything(),
        'hr@pilot.gr',
        expect.objectContaining({
          url: `${window.location.origin}/finish-signin`,
          handleCodeInApp: true,
        })
      );
    });
    expect(localStorage.getItem('presift_email_for_signin')).toBe('hr@pilot.gr');
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('LoginPage surfaces a clear alert on auth/operation-not-allowed', async () => {
    // Arrange
    sendSignInLinkToEmailMock.mockRejectedValueOnce({ code: 'auth/operation-not-allowed' });
    render(wrap(<LoginPage />));

    // Act
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'hr@pilot.gr' } });
    fireEvent.click(screen.getByRole('button', { name: /Email me a sign-in link/i }));

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/not enabled yet/i);
  });

  it('FinishSignInPage signs in using localStorage email, registers recruiter, and navigates to /dashboard', async () => {
    // Arrange
    localStorage.setItem('presift_email_for_signin', 'magic@pilot.gr');
    isSignInWithEmailLinkMock.mockReturnValueOnce(true);
    signInWithEmailLinkMock.mockResolvedValueOnce({
      user: { uid: 'magic_uid_1', email: 'magic@pilot.gr', displayName: null },
    });
    registerCallableMock.mockResolvedValueOnce({ data: { uid: 'magic_uid_1', created: true } });

    // Act
    render(wrap(<FinishSignInPage />));

    // Assert
    await waitFor(() => {
      expect(signInWithEmailLinkMock).toHaveBeenCalledWith(
        expect.anything(),
        'magic@pilot.gr',
        window.location.href
      );
      expect(registerCallableMock).toHaveBeenCalledWith({
        uid: 'magic_uid_1',
        email: 'magic@pilot.gr',
        name: '',
        companyName: '',
        authMethod: 'email-link',
      });
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
    expect(localStorage.getItem('presift_email_for_signin')).toBeNull();
  });

  it('FinishSignInPage renders a clear alert when the email link is invalid', async () => {
    // Arrange
    isSignInWithEmailLinkMock.mockReturnValueOnce(false);

    // Act
    render(wrap(<FinishSignInPage />));

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/invalid or has expired/i);
  });
});

describe('W4 PaymentPage signed-out view and localized features', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthMock.mockReturnValue({ user: null, role: null, loading: false });
  });

  it('hides AppSidebar, Sign Out, Dashboard/Admin nav links, and GDPR claims when signed out', () => {
    // Arrange & Act
    const { container } = render(wrap(<PaymentPage />));

    // Assert
    expect(container.querySelector('aside')).toBeNull();
    expect(screen.queryByText(/Sign Out/i)).toBeNull();
    expect(screen.queryByText(/Αποσύνδεση/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Dashboard$/i })).toBeNull();
    expect(screen.queryByText(/GDPR/i)).toBeNull();
    expect(screen.getByText('IPIP-EI 24-item emotional-intelligence profile')).toBeTruthy();
    expect(screen.getByText('Auto-refund for abandoned sessions')).toBeTruthy();
  });

  it('renders AppSidebar when user is signed in', () => {
    // Arrange
    useAuthMock.mockReturnValue({ user: { uid: 'signed_in_user' } as any, role: 'recruiter', loading: false });

    // Act
    const { container } = render(wrap(<PaymentPage />));

    // Assert
    expect(container.querySelector('aside')).not.toBeNull();
  });
});
