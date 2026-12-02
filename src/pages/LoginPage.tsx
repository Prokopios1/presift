import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { sendSignInLinkToEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';

const EMAIL_FOR_SIGNIN_KEY = 'presift_email_for_signin';

export const LoginPage = () => {
  const navigate = useNavigate();
  const { user, role, loading: authLoading } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user) {
      if (role === 'admin') {
        navigate('/admin');
      } else if (role === 'recruiter') {
        navigate('/dashboard');
      }
    }
  }, [user, role, authLoading, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setLinkSent(false);

    try {
      await signInWithEmailAndPassword(auth, email, password);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || t('login.error.default', 'Failed to login. Please check your credentials.'));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLink = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError(t('auth.email_link.email_required', 'Please enter a valid email address first.'));
      setLinkSent(false);
      return;
    }

    setLinkLoading(true);
    setError(null);
    setLinkSent(false);

    try {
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
        setError(err?.message || t('login.error.default', 'Failed to login. Please check your credentials.'));
      }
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
          <CardTitle className="text-2xl font-bold tracking-tight">{t('login.title', 'Sign in')}</CardTitle>
          <CardDescription>
            {t('login.description', 'Enter your email and password to access your account.')}
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleLogin}>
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
              <Label htmlFor="email">{t('login.email', 'Email')}</Label>
              <Input 
                id="email" 
                type="email" 
                placeholder="m@example.com" 
                required 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{t('login.password', 'Password')}</Label>
              <Input 
                id="password" 
                type="password" 
                required 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col space-y-4">
            <Button type="submit" className="w-full" disabled={loading || linkLoading}>
              {loading ? t('login.submitting', 'Signing in...') : t('login.submit', 'Sign in')}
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
              {t('login.no_account', 'Don\'t have an account?')} {' '}
              <Link to="/register" className="text-blue-600 hover:underline">
                {t('login.register', 'Register here')}
              </Link>
            </div>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
};
