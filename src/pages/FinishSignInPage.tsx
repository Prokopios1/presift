import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '../lib/firebase';
import { useI18n } from '@/contexts/I18nContext';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { EVENT_REGISTER_COMPLETE, logEvent } from '@/lib/analytics';

const EMAIL_FOR_SIGNIN_KEY = 'presift_email_for_signin';

export const FinishSignInPage = () => {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [email, setEmail] = useState('');
  const [needsEmail, setNeedsEmail] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  const completeSignIn = useCallback(
    async (emailToUse: string) => {
      const trimmedEmail = emailToUse.trim();
      if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
        setError(t('auth.email_link.email_required', 'Please enter a valid email address first.'));
        setLoading(false);
        setNeedsEmail(true);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const href = window.location.href;
        const userCredential = await signInWithEmailLink(auth, trimmedEmail, href);
        const user = userCredential.user;
        localStorage.removeItem(EMAIL_FOR_SIGNIN_KEY);

        const registerCallable = httpsCallable(functions, 'registerRecruiter');
        await registerCallable({
          uid: user.uid,
          email: user.email || trimmedEmail,
          name: user.displayName ?? '',
          companyName: '',
          authMethod: 'email-link',
        });

        void logEvent(EVENT_REGISTER_COMPLETE, {
          lang: language === 'gr' ? 'el' : 'en',
          uid: user.uid,
        });

        navigate('/dashboard');
      } catch (err: any) {
        if (err?.code === 'auth/operation-not-allowed') {
          setError(
            t(
              'auth.email_link.not_enabled',
              'Email-link sign-in is not enabled yet. Please sign in with email and password.'
            )
          );
        } else {
          setError(err?.message || t('finish_signin.error.default', 'Failed to complete sign-in. Please try again.'));
        }
        setLoading(false);
      }
    },
    [language, navigate, t]
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const href = window.location.href;
    if (!isSignInWithEmailLink(auth, href)) {
      setError(
        t(
          'finish_signin.invalid_link',
          'This sign-in link is invalid or has expired. Please request a new one.'
        )
      );
      setLoading(false);
      return;
    }

    const storedEmail = localStorage.getItem(EMAIL_FOR_SIGNIN_KEY);
    if (storedEmail && storedEmail.trim()) {
      void completeSignIn(storedEmail);
    } else {
      setNeedsEmail(true);
      setLoading(false);
    }
  }, [completeSignIn, t]);

  const handleConfirmEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    await completeSignIn(email);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
      <header className="absolute top-4 right-4 z-10">
        <LanguageSwitcher />
      </header>
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold tracking-tight">
            {t('finish_signin.title', 'Finish signing in')}
          </CardTitle>
          {needsEmail && !loading && (
            <CardDescription>
              {t('finish_signin.confirm_email_desc', 'Please confirm your email address to complete sign-in.')}
            </CardDescription>
          )}
        </CardHeader>

        {needsEmail ? (
          <form onSubmit={handleConfirmEmail}>
            <CardContent className="space-y-4">
              {error && (
                <div role="alert" className="p-3 bg-red-100 text-red-700 rounded-md text-sm">
                  {error}
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="finish-signin-email">{t('login.email', 'Email')}</Label>
                <Input
                  id="finish-signin-email"
                  type="email"
                  placeholder="m@example.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </CardContent>
            <CardFooter className="flex flex-col space-y-4">
              <Button type="submit" className="w-full" disabled={loading}>
                {loading
                  ? t('finish_signin.completing', 'Completing your sign-in...')
                  : t('finish_signin.submit', 'Continue')}
              </Button>
              <div className="text-sm text-center text-slate-500">
                <Link to="/login" className="text-blue-600 hover:underline">
                  {t('finish_signin.back_login', 'Back to sign in')}
                </Link>
              </div>
            </CardFooter>
          </form>
        ) : (
          <>
            <CardContent className="space-y-4">
              {loading && (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t('finish_signin.completing', 'Completing your sign-in...')}
                </p>
              )}
              {error && (
                <div role="alert" className="p-3 bg-red-100 text-red-700 rounded-md text-sm">
                  {error}
                </div>
              )}
            </CardContent>
            {!loading && (
              <CardFooter className="flex justify-center gap-4 text-sm">
                <Link to="/login" className="text-blue-600 hover:underline">
                  {t('finish_signin.back_login', 'Back to sign in')}
                </Link>
                <Link to="/register" className="text-blue-600 hover:underline">
                  {t('finish_signin.back_register', 'Create an account')}
                </Link>
              </CardFooter>
            )}
          </>
        )}
      </Card>
    </div>
  );
};
