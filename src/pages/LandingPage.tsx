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
        <main className="max-w-6xl mx-auto px-6 py-20 md:py-28 min-h-screen">
          <div className="max-w-3xl mx-auto text-center space-y-8">
            <div className="md:min-h-[400px] md:flex md:items-center md:justify-center">
              <h1
                className={
                  language === 'gr'
                    ? 'text-4xl sm:text-5xl md:text-5xl font-extrabold tracking-tight leading-[1.1] md:self-stretch md:flex md:flex-col md:justify-center'
                    : 'text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.1] md:self-stretch md:flex md:flex-col md:justify-center'
                }
              >
                {t('landing.hero.title_start', 'People aren\'t lying about themselves — they\'re just often wrong about themselves. ')}
                {language !== 'gr' && (
                  <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                    {t('landing.hero.title_highlight', 'PreSift shows you the difference.')}
                  </span>
                )}
              </h1>
            </div>
            <div className="md:min-h-[100px] md:flex md:items-center md:justify-center">
              <p className="text-lg md:text-xl text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed md:self-stretch md:flex md:flex-col md:justify-center">
                {t('landing.hero.subtitle', '10 minutes to measure IQ & EQ. Zero guesswork.')}
              </p>
            </div>
            <div className="md:min-h-[150px] md:flex md:items-center">
              <p className="text-base md:text-lg text-slate-500 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed md:self-stretch">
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
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
              <Link
                to={isRegistered ? '/dashboard' : '/register'}
                className="h-14 px-8 text-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-lg shadow-blue-500/25 rounded-md flex items-center justify-center md:min-w-[222px]"
              >
                {t('landing.cta.start', 'Try Free')}
              </Link>
              <a
                href="#how-it-works"
                className="text-sm text-slate-600 hover:text-blue-600 underline underline-offset-4 md:min-w-[137px] md:text-center"
              >
                {t('landing.cta.secondary', 'Δείτε πώς λειτουργεί')}
              </a>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 pt-1 text-center">
              {t('landing.cta.pilot_note', 'Try PreSift on 15 candidates — zero risk, no credit card required.')}
            </p>
          </div>
        </main>

        {/* How It Works Section */}
        <section id="how-it-works" className="max-w-4xl mx-auto px-6 pb-24 scroll-mt-24">
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-center mb-10">
            {t('landing.how.title', 'Πώς λειτουργεί')}
          </h2>
          <ol className="grid gap-6 md:grid-cols-3">
            <li className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50 p-6 space-y-3">
              <span className="block text-3xl font-extrabold text-blue-600">1</span>
              <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(
                  'landing.how.step1',
                  'Ο υποψήφιος απαντά σε 24 σύντομες ερωτήσεις αυτοαξιολόγησης — περίπου 4 λεπτά.'
                )}
              </p>
            </li>
            <li className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50 p-6 space-y-3">
              <span className="block text-3xl font-extrabold text-blue-600">2</span>
              <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(
                  'landing.how.step2',
                  'Ακολουθεί μια πρακτική άσκηση: 20 σύντομα κλιπ, πραγματικό ή προσποιητό χαμόγελο — περίπου 3 λεπτά.'
                )}
              </p>
            </li>
            <li className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50 p-6 space-y-3">
              <span className="block text-3xl font-extrabold text-blue-600">3</span>
              <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(
                  'landing.how.step3',
                  'Η αναφορά δείχνει τις έξι κατευθύνσεις και το σκορ στα κλιπ, δίπλα στη γραμμή αναφοράς — και την κατεβάζετε ως εικόνα PNG.'
                )}
              </p>
            </li>
          </ol>
        </section>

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
