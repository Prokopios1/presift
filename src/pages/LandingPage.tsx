import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { EVENT_LANDING_VIEW, logEvent } from '@/lib/analytics';

export const LandingPage = () => {
  const { user } = useAuth();
  const { t, language } = useI18n();
  const isRegistered = !!user;
  const loggedViewRef = useRef(false);

  useEffect(() => {
    if (loggedViewRef.current) return;
    loggedViewRef.current = true;
    void logEvent(EVENT_LANDING_VIEW, {
      lang: language === 'gr' ? 'el' : 'en',
      ...(user?.uid ? { uid: user.uid } : {}),
    });
  }, [language, user?.uid]);

  const bodyText = t(
    'landing.hero.body',
    'Ask people to rate themselves and you get an opinion — usually a flattering one. PreSift pairs that self-rating with a real task that measures the same ability. When self-view and performance don\'t match, you learn something no single questionnaire can tell you.'
  );
  const [bodyBefore, ...bodyRest] = bodyText.split('PreSift');

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-slate-50 dark:from-slate-950 dark:via-blue-950/20 dark:to-slate-950 text-slate-900 dark:text-slate-50 selection:bg-blue-200">
      <main className="flex-1 w-full">
        <header className="absolute top-4 right-4 z-10">
          <LanguageSwitcher />
        </header>
        {/* Hero Section */}
        <main className="max-w-6xl mx-auto px-6 py-20 md:py-28">
          <div className="max-w-3xl mx-auto text-center space-y-8">
            <h1
              className={
                language === 'gr'
                  ? 'text-4xl sm:text-5xl md:text-5xl font-extrabold tracking-tight leading-[1.1]'
                  : 'text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.1]'
              }
            >
              {t('landing.hero.title_start', 'People aren\'t lying about themselves — they\'re just often wrong about themselves. ')}
              {language !== 'gr' && (
                <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                  {t('landing.hero.title_highlight', 'PreSift shows you the difference.')}
                </span>
              )}
            </h1>
            <p className="text-lg md:text-xl text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
              {t('landing.hero.subtitle', '10 minutes to measure IQ & EQ. Zero guesswork.')}
            </p>
            <p
              id="how-it-works"
              className="text-base md:text-lg text-slate-500 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed scroll-mt-24"
            >
              {language === 'gr' && bodyRest.length > 0 ? (
                <>
                  {bodyBefore}
                  <span className="text-blue-600">PreSift</span>
                  {bodyRest.join('PreSift')}
                </>
              ) : (
                bodyText
              )}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
              <Link
                to={isRegistered ? '/dashboard' : '/register'}
                className="h-14 px-8 text-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-lg shadow-blue-500/25 rounded-md flex items-center justify-center"
              >
                {t('landing.cta.start', 'Try Free')}
              </Link>
              {language === 'gr' && (
                <a
                  href="#how-it-works"
                  className="text-sm text-slate-600 hover:text-blue-600 underline underline-offset-4"
                >
                  {t('landing.cta.secondary', 'Δείτε πώς λειτουργεί')}
                </a>
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 pt-1 text-center">
              {t('landing.cta.pilot_note', 'Try PreSift on 15 candidates — zero risk, no credit card required.')}
            </p>
          </div>
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200/60 dark:border-slate-800/60 py-8 text-center text-sm text-slate-400">
          <p>{t('landing.footer', `© ${new Date().getFullYear()} PreSift. All rights reserved.`)}</p>
          <p className="mt-2 space-x-3 text-xs">
            <Link to="/terms" className="hover:underline">{t('legal.terms', 'Όροι χρήσης')}</Link>
            <Link to="/privacy" className="hover:underline">{t('legal.privacy', 'Απόρρητο')}</Link>
            <Link to="/dpa" className="hover:underline">{t('legal.dpa', 'DPA')}</Link>
          </p>
        </footer>
      </main>
    </div>
  );
};
