import { useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { auth, functions } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Building2, User, Mail, Briefcase, Lock } from 'lucide-react';
import { useI18n } from '@/contexts/I18nContext';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { EVENT_REGISTER_COMPLETE, logEvent } from '@/lib/analytics';

const EMAIL_FOR_SIGNIN_KEY = 'presift_email_for_signin';
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

type ValidatedField = 'name' | 'email' | 'password';
type FieldErrorKey =
  | 'register.errors.name_required'
  | 'register.errors.email_required'
  | 'register.errors.email_invalid'
  | 'register.errors.password_required'
  | 'register.errors.password_short';

const FIELD_ERROR_FALLBACKS: Record<FieldErrorKey, string> = {
  'register.errors.name_required': 'Enter your full name.',
  'register.errors.email_required': 'Enter your email address.',
  'register.errors.email_invalid': 'Enter a valid email address, e.g. name@company.com.',
  'register.errors.password_required': 'Enter a password.',
  'register.errors.password_short': 'The password needs at least 6 characters.',
};

export const RegisterPage = () => {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    companyName: '',
    jobTitle: ''
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ValidatedField, FieldErrorKey>>>({});
  const [loading, setLoading] = useState(false);
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const clearFieldError = (field: ValidatedField) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const nextFieldErrors: Partial<Record<ValidatedField, FieldErrorKey>> = {};
    if (formData.name.trim().length === 0) {
      nextFieldErrors.name = 'register.errors.name_required';
    }
    const trimmedEmail = formData.email.trim();
    if (trimmedEmail.length === 0) {
      nextFieldErrors.email = 'register.errors.email_required';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextFieldErrors.email = 'register.errors.email_invalid';
    }
    if (formData.password.length === 0) {
      nextFieldErrors.password = 'register.errors.password_required';
    } else if (formData.password.length < 6) {
      nextFieldErrors.password = 'register.errors.password_short';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      if (nextFieldErrors.name) {
        nameInputRef.current?.focus();
      } else if (nextFieldErrors.email) {
        emailInputRef.current?.focus();
      } else if (nextFieldErrors.password) {
        passwordInputRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setLoading(true);
    setError(null);
    setLinkSent(false);

    try {
      // 1. Create auth user
      const userCredential = await createUserWithEmailAndPassword(auth, formData.email, formData.password);
      const user = userCredential.user;

      // 2. Update profile name
      await updateProfile(user, { displayName: formData.name });

      // 3. Register with backend to create user doc and seed demo data
      const registerCallable = httpsCallable(functions, 'registerRecruiter');
      await registerCallable({
        uid: user.uid,
        name: formData.name,
        email: formData.email,
        companyName: formData.companyName,
        jobTitle: formData.jobTitle
      });

      void logEvent(EVENT_REGISTER_COMPLETE, {
        lang: language === 'gr' ? 'el' : 'en',
        uid: user.uid,
      });

      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || t('register.error.default', 'Failed to create account.'));
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLink = async () => {
    const trimmedEmail = formData.email.trim();
    if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError(t('auth.email_link.email_required', 'Please enter a valid email address first.'));
      setLinkSent(false);
      return;
    }

    setLinkLoading(true);
    setError(null);
    setLinkSent(false);

    try {
      const { sendSignInLinkToEmail } = await import('firebase/auth');
      await sendSignInLinkToEmail(auth, trimmedEmail, {
        url: `${window.location.origin}/finish-signin`,
        handleCodeInApp: true,
      });
      localStorage.setItem(EMAIL_FOR_SIGNIN_KEY, trimmedEmail);
      setLinkSent(true);
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setError(
          t(
            'auth.email_link.not_enabled',
            'Email-link sign-in is not enabled yet. Please sign in with email and password.'
          )
        );
      } else {
        setError(err?.message || t('register.error.default', 'Failed to create account.'));
      }
      console.error(err);
    } finally {
      setLinkLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
      <header className="absolute top-4 right-4 z-10">
        <LanguageSwitcher />
      </header>
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold tracking-tight">{t('register.title', 'Create an account')}</CardTitle>
          <CardDescription>
            {t('register.description', 'Enter your details below to get started with PreSift.')}
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-4">
            {error && (
              <div role="alert" className="p-3 bg-red-100 text-red-700 rounded-md text-sm">
                {error}
              </div>
            )}
            {linkSent && (
              <div role="status" className="p-3 bg-emerald-100 text-emerald-800 rounded-md text-sm">
                {t('auth.email_link.sent', 'Check your email for the sign-in link.')}
              </div>
            )}
            
            <div className="space-y-2">
              <Label htmlFor="name">{t('register.name', 'Full Name')}</Label>
              <div className="relative">
                <User className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  ref={nameInputRef}
                  id="name"
                  placeholder={t('register.name_placeholder', 'John Doe')}
                  required
                  aria-invalid={fieldErrors.name ? 'true' : undefined}
                  aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                  className="pl-9"
                  value={formData.name}
                  onChange={(e) => {
                    clearFieldError('name');
                    setFormData({ ...formData, name: e.target.value });
                  }}
                />
              </div>
              {fieldErrors.name && (
                <p id="name-error" role="alert" className="text-sm text-red-600">
                  {t(fieldErrors.name, FIELD_ERROR_FALLBACKS[fieldErrors.name])}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">{t('register.email', 'Work Email')}</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  ref={emailInputRef}
                  id="email"
                  type="email"
                  placeholder="m@example.com"
                  required
                  aria-invalid={fieldErrors.email ? 'true' : undefined}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  className="pl-9"
                  value={formData.email}
                  onChange={(e) => {
                    clearFieldError('email');
                    setFormData({ ...formData, email: e.target.value });
                  }}
                />
              </div>
              {fieldErrors.email && (
                <p id="email-error" role="alert" className="text-sm text-red-600">
                  {t(fieldErrors.email, FIELD_ERROR_FALLBACKS[fieldErrors.email])}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{t('register.password', 'Password')}</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  ref={passwordInputRef}
                  id="password"
                  type="password"
                  required
                  aria-invalid={fieldErrors.password ? 'true' : undefined}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  className="pl-9"
                  value={formData.password}
                  onChange={(e) => {
                    clearFieldError('password');
                    setFormData({ ...formData, password: e.target.value });
                  }}
                />
              </div>
              {fieldErrors.password && (
                <p id="password-error" role="alert" className="text-sm text-red-600">
                  {t(fieldErrors.password, FIELD_ERROR_FALLBACKS[fieldErrors.password])}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="companyName">{t('register.company', 'Company Name')}</Label>
              <div className="relative">
                <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="companyName"
                  placeholder={t('register.company_placeholder', 'Acme Corp')}
                  className="pl-9"
                  value={formData.companyName}
                  onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="jobTitle">{t('register.job', 'Job Title')}</Label>
              <div className="relative">
                <Briefcase className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="jobTitle"
                  placeholder={t('register.job_placeholder', 'Head of Talent')}
                  className="pl-9"
                  value={formData.jobTitle}
                  onChange={(e) => setFormData({ ...formData, jobTitle: e.target.value })}
                />
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex flex-col space-y-4">
            <Button type="submit" className="w-full" disabled={loading || linkLoading}>
              {loading ? t('register.submitting', 'Creating account...') : t('register.submit', 'Create account')}
            </Button>
            <div className="flex items-center gap-2 w-full text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>{t('auth.email_link.or', 'or')}</span>
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={loading || linkLoading}
              onClick={handleEmailLink}
            >
              {linkLoading
                ? t('auth.email_link.sending', 'Sending sign-in link...')
                : t('auth.email_link.button', 'Email me a sign-in link')}
            </Button>
            <div className="text-sm text-center text-slate-500">
              {t('register.has_account', 'Already have an account?')} {' '}
              <Link to="/login" className="text-blue-600 hover:underline">
                {t('register.login', 'Sign in')}
              </Link>
            </div>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
};
