import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useI18n } from '@/contexts/I18nContext';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowLeft, ArrowRight } from 'lucide-react';

import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { httpsCallable } from 'firebase/functions';
import { functions, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { EVENT_SCREEN_STARTED, EVENT_SCREEN_COMPLETE, logEvent } from '@/lib/analytics';

interface SessionItem {
  itemId: string;
  domain: string;
  prompt: string;
  options: string[];
}

interface SmileTrialConfig {
  trialId: string;
  start: number;
  end: number;
  groundTruth: "genuine" | "fake";
  isPractice?: boolean;
  videoUrl?: string;
}

interface SmileTaskConfig {
  videoId: string;
  videoUrl: string;
  totalTrials: number;
  trials: SmileTrialConfig[];
}

interface SessionData {
  sessionId: string;
  items: SessionItem[];
  lang?: 'el' | 'en';
  purpose?: 'hire' | 'benchmark';
  smileTask?: SmileTaskConfig;
}

type TestStage = 'landing' | 'ipip_intro' | 'ipip' | 'smile_intro' | 'smile_trials' | 'smile_summary';

interface SmileAnswerEntry {
  trialId: string;
  perceived: 'genuine' | 'fake' | null;
  rtMs: number | null;
  status?: 'answered' | 'timeout';
}

const SMILE_RESPONSE_WINDOW_MS = 7000;
const SMILE_RESPONSE_WINDOW_SEC = Math.ceil(SMILE_RESPONSE_WINDOW_MS / 1000);


export const TestPage = () => {
  const { t, setLanguage } = useI18n();
  const { assessmentId } = useParams();
  const navigate = useNavigate();

  const [loadingSession, setLoadingSession] = useState(true);
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [screenPurpose, setScreenPurpose] = useState<'hire' | 'benchmark'>('hire');
  const [error, setError] = useState<string | null>(null);

  const [started, setStarted] = useState(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_started`);
    return saved ? JSON.parse(saved) : false;
  });
  const [consent, setConsent] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_gender`);
    if (saved === 'male' || saved === 'female') setGender(saved);
  }, [assessmentId]);
  const [ackChecked, setAckChecked] = useState(false);
  // Declared sex: drives which reference mean the report highlights. Kept in
  // localStorage so a mid-test refresh does not silently drop it.
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [ipipConsent, setIpipConsent] = useState(false);

  const [currentQuestion, setCurrentQuestion] = useState(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_current`);
    return saved ? JSON.parse(saved) : 0;
  });
  const isSubmitting = useRef(false);

  // Storage for answers
  const [ipipAnswers, setIpipAnswers] = useState<{ itemId: string; value: number }[]>(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_ipip`);
    return saved ? JSON.parse(saved) : [];
  });

  // Smile Perception state
  const [smileStage, setSmileStage] = useState<'instructions' | 'trials' | 'summary'>(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_smileStage`);
    return saved ? JSON.parse(saved) : 'instructions';
  });
  const [smileTrialIndex, setSmileTrialIndex] = useState<number>(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_smileTrialIndex`);
    return saved ? JSON.parse(saved) : 0;
  });
  const [smileAnswers, setSmileAnswers] = useState<SmileAnswerEntry[]>(() => {
    const saved = localStorage.getItem(`assessment_${assessmentId}_smile`);
    return saved ? JSON.parse(saved) : [];
  });
  const [smileTimeLeft, setSmileTimeLeft] = useState(SMILE_RESPONSE_WINDOW_SEC);
  const [stage, setStage] = useState<TestStage>(() => {
    const savedStage = localStorage.getItem(`assessment_${assessmentId}_stage`);
    if (savedStage) return savedStage as TestStage;
    const savedStarted = localStorage.getItem(`assessment_${assessmentId}_started`);
    const isStarted = savedStarted ? JSON.parse(savedStarted) : false;
    if (!isStarted) return 'landing';
    const savedSmileStage = localStorage.getItem(`assessment_${assessmentId}_smileStage`);
    if (savedSmileStage === 'trials') return 'smile_trials';
    if (savedSmileStage === 'summary') return 'smile_summary';
    return 'ipip';
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const trialStartTimeRef = useRef<number>(Date.now());
  const recordedSmileTrialIdRef = useRef<string | null>(null);
  const recordSmileAnswerRef = useRef<(perceived: 'genuine' | 'fake' | null) => Promise<void> | void>(() => {});

  const clearLocalStorage = () => {
    localStorage.removeItem(`assessment_${assessmentId}_ipip`);
    localStorage.removeItem(`assessment_${assessmentId}_current`);
    localStorage.removeItem(`assessment_${assessmentId}_sessionData`);
    localStorage.removeItem(`assessment_${assessmentId}_started`);
    localStorage.removeItem(`assessment_${assessmentId}_stage`);
    localStorage.removeItem(`assessment_${assessmentId}_smile`);
    localStorage.removeItem(`assessment_${assessmentId}_smileStage`);
    localStorage.removeItem(`assessment_${assessmentId}_smileTrialIndex`);
    localStorage.removeItem(`assessment_${assessmentId}_submittedResult`);
  };

  useEffect(() => {
    localStorage.setItem(`assessment_${assessmentId}_ipip`, JSON.stringify(ipipAnswers));
    localStorage.setItem(`assessment_${assessmentId}_current`, JSON.stringify(currentQuestion));
    localStorage.setItem(`assessment_${assessmentId}_started`, JSON.stringify(started));
    localStorage.setItem(`assessment_${assessmentId}_stage`, stage);
    localStorage.setItem(`assessment_${assessmentId}_smile`, JSON.stringify(smileAnswers));
    localStorage.setItem(`assessment_${assessmentId}_smileStage`, JSON.stringify(smileStage));
    localStorage.setItem(`assessment_${assessmentId}_smileTrialIndex`, JSON.stringify(smileTrialIndex));
  }, [ipipAnswers, currentQuestion, started, stage, smileAnswers, smileStage, smileTrialIndex, assessmentId]);

  useEffect(() => {
    const fetchSession = async () => {
      try {
        let currentSession: SessionData | null = null;
        const savedSession = localStorage.getItem(`assessment_${assessmentId}_sessionData`);
        if (savedSession) {
          currentSession = JSON.parse(savedSession);
          setSessionData(currentSession);
        } else {
          const startSession = httpsCallable(functions, 'startSession');
          const response = await startSession({ assessmentId });
          currentSession = response.data as SessionData;
          setSessionData(currentSession);
          localStorage.setItem(`assessment_${assessmentId}_sessionData`, JSON.stringify(currentSession));
        }

        if (currentSession && currentSession.sessionId) {
          // Candidate link language drives all candidate-facing chrome. Guarded:
          // only switch when the server told us a lang (mocked startSession
          // responses in unit tests carry none and keep the test 'en' default).
          if (currentSession.lang === 'el' || currentSession.lang === 'en') {
            setLanguage(currentSession.lang === 'el' ? 'gr' : 'en');
          }
          if (currentSession.purpose === 'benchmark' || currentSession.purpose === 'hire') {
            setScreenPurpose(currentSession.purpose);
          } else if (assessmentId) {
            try {
              const candSnap = await getDoc(doc(db, 'candidates', assessmentId));
              if (candSnap.exists() && candSnap.data()?.purpose === 'benchmark') {
                setScreenPurpose('benchmark');
              }
            } catch {}
          }
          try {
            const docSnap = await getDoc(doc(db, 'sessions', currentSession.sessionId));
            if (docSnap.exists()) {
              const data = docSnap.data();
              if (data.answers && data.answers.length > 0) {
                const resumedIpip = data.answers.filter((a: any) => typeof a.value === 'number');
                setIpipAnswers(resumedIpip);
                setCurrentQuestion(resumedIpip.length);
                setStarted(true);
                if (resumedIpip.length < currentSession.items.length) {
                  setStage('ipip');
                } else if (currentSession.smileTask) {
                  setStage('smile_intro');
                }
                setLoadingSession(false);
                return;
              }
            }
          } catch {}
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load session.');
      } finally {
        setLoadingSession(false);
      }
    };
    fetchSession();
  }, [assessmentId]);

  // Anti-cheat measures
  useEffect(() => {
    if (!started) return;

    const handleContextMenu = (e: MouseEvent) => e.preventDefault();
    const handleCopy = (e: ClipboardEvent) => e.preventDefault();

    const handleBlur = () => {
      console.warn('INTEGRITY FLAG: User switched tabs!');
      if (sessionData?.sessionId) {
        fetch('/api/integrity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sessionData.sessionId, type: 'blur', at: Date.now() }),
        }).catch(() => {});
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopy);
    window.addEventListener('blur', handleBlur);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopy);
      window.removeEventListener('blur', handleBlur);
    };
  }, [started, sessionData?.sessionId]);

  // Video trial control
  const currentSmileTrial = sessionData?.smileTask?.trials?.[smileTrialIndex];
  const currentSmileTrialId = currentSmileTrial?.trialId ?? null;
  const inSmileTrials =
    started &&
    stage !== 'landing' &&
    stage !== 'smile_intro' &&
    smileStage !== 'instructions' &&
    stage !== 'smile_summary' &&
    smileStage !== 'summary' &&
    (stage === 'smile_trials' || smileStage === 'trials') &&
    Boolean(currentSmileTrialId);

  useEffect(() => {
    if (!inSmileTrials || !currentSmileTrialId) return;
    trialStartTimeRef.current = Date.now();
    if (recordedSmileTrialIdRef.current !== currentSmileTrialId) {
      recordedSmileTrialIdRef.current = null;
    }
    setSmileTimeLeft(SMILE_RESPONSE_WINDOW_SEC);

    const timeoutId = setTimeout(() => {
      void recordSmileAnswerRef.current(null);
    }, SMILE_RESPONSE_WINDOW_MS);

    const intervalId = setInterval(() => {
      const elapsed = Date.now() - trialStartTimeRef.current;
      const remaining = Math.max(0, Math.ceil((SMILE_RESPONSE_WINDOW_MS - elapsed) / 1000));
      setSmileTimeLeft(remaining);
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
    };
  }, [inSmileTrials, currentSmileTrialId, smileTrialIndex]);



  const submitTest = async (finalIpip: any, finalSmile?: any) => {
    if (!sessionData || isSubmitting.current) return;
    isSubmitting.current = true;
    try {
      const submitAssessment = httpsCallable(functions, 'submitAssessment');
      const response = await submitAssessment({
        sessionId: sessionData.sessionId,
        ipip: finalIpip,
        ...(finalSmile ? { smileAnswers: finalSmile } : {}),
        ...(gender ? { gender } : {}),
      });
      const resData = response.data as any;
      const langParam: 'el' | 'en' = sessionData.lang === 'en' ? 'en' : 'el';
      void logEvent(EVENT_SCREEN_COMPLETE, {
        lang: langParam,
        purpose: screenPurpose,
        candidate_id: assessmentId,
      });
      // clearLocalStorage() removes every assessment_<id>_* key, so write the
      // result AFTER the clear or the candidate's own results page would find
      // nothing to show.
      clearLocalStorage();
      localStorage.setItem(`assessment_${assessmentId}_submittedResult`, JSON.stringify(resData?.scoreResult ?? null));
      navigate(`/thank-you?lang=${langParam}&c=${assessmentId}`);
    } catch (err: any) {
      isSubmitting.current = false;
      if (String(err?.message || '').includes('ERR_GENDER_REQUIRED')) {
        alert(t('error.ERR_GENDER_REQUIRED', 'Δηλώστε φύλο για να υποβληθεί η αξιολόγηση.'));
        setStage('landing');
      } else if (err?.code === 'not-found' || err?.code === 'functions/not-found' || err?.message?.includes('not found')) {
        alert(t('testpage.alert.9', 'This test session has expired or is invalid — please start a new assessment.'));
        clearLocalStorage();
        navigate('/');
      } else {
        alert(t('testpage.alert.10', 'Error submitting assessment.'));
      }
      console.error(err);
    }
  };

  /** One tap on the accuracy scale records the answer and moves on. */
  const handleNextQuestion = (value: number) => {
    if (!sessionData) return;

    const activeItem = sessionData.items[currentQuestion];
    if (!activeItem) return;

    const next = [...ipipAnswers, { itemId: activeItem.itemId, value }];
    setIpipAnswers(next);

    const totalQuestions = sessionData.items.length;

    if (currentQuestion >= totalQuestions - 1) {
      if (sessionData.smileTask) {
        setCurrentQuestion(totalQuestions);
        setStage('smile_intro');
        setSmileStage('instructions');
        setAckChecked(false);
        setIpipConsent(false);
      } else {
        submitTest(next);
      }
    } else {
      setCurrentQuestion((prev: number) => prev + 1);
    }
  };

  const recordSmileAnswer = async (perceived: 'genuine' | 'fake' | null) => {
    if (!currentSmileTrial || !sessionData?.smileTask) return;
    if (recordedSmileTrialIdRef.current === currentSmileTrial.trialId) return;
    recordedSmileTrialIdRef.current = currentSmileTrial.trialId;

    if (currentSmileTrial.isPractice) {
      setSmileTrialIndex((prev) => prev + 1);
      return;
    }

    const entry: SmileAnswerEntry =
      perceived === null
        ? {
            trialId: currentSmileTrial.trialId,
            perceived: null,
            rtMs: null,
            status: 'timeout',
          }
        : {
            trialId: currentSmileTrial.trialId,
            perceived,
            rtMs: Math.max(100, Date.now() - trialStartTimeRef.current),
            status: 'answered',
          };

    const newAnswers = [...smileAnswers, entry];
    setSmileAnswers(newAnswers);

    const totalTrials = sessionData.smileTask.trials.length;
    if (smileTrialIndex >= totalTrials - 1) {
      setStage('smile_summary');
      setSmileStage('summary');
      await submitTest(ipipAnswers, newAnswers);
    } else {
      setSmileTrialIndex((prev) => prev + 1);
    }
  };
  recordSmileAnswerRef.current = recordSmileAnswer;

  const startTest = () => {
    setStarted(true);
    setAckChecked(false);
    setIpipConsent(false);
    const eventLang: 'el' | 'en' = sessionData?.lang === 'en' ? 'en' : 'el';
    void logEvent(EVENT_SCREEN_STARTED, {
      lang: eventLang,
      purpose: screenPurpose,
      candidate_id: assessmentId,
    });
    if (sessionData && sessionData.items.length > 0) {
      setStage('ipip_intro');
    } else if (sessionData?.smileTask) {
      setStage('smile_intro');
      setSmileStage('instructions');
    } else {
      setStage('ipip_intro');
    }
  };

  if (loadingSession) {
    return <div className="min-h-screen flex items-center justify-center text-white bg-slate-950">{t("test.loading", "Loading assessment session...")}</div>;
  }

  if (error || !sessionData) {
    return (
      <div className="min-h-screen flex items-center justify-center text-red-500 bg-slate-950">
        {t("test.load_error", "Error")}: {error}
      </div>
    );
  }

  // Pre-test landing screen
  if (!started || stage === 'landing') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 dark:bg-slate-950 relative">
        <nav className="absolute top-0 left-0 w-full p-4 flex items-center z-40 bg-transparent">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(-1)}><ArrowLeft className="w-4 h-4 mr-1" /> {t("test_page.back", "Back")}</Button>
            <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(1)}>{t("test_page.forward", "Forward ")}<ArrowRight className="w-4 h-4 ml-1" /></Button>
          </div>
        </nav>
        <Card className="max-w-2xl w-full shadow-lg border-t-4 border-t-slate-800">
          <CardHeader>
            <CardTitle className="text-3xl">{t("test_page.psychometric", "Psychometric Assessment")}</CardTitle>
            <CardDescription>{t("test_page.session_id", "Session ID:")} {sessionData.sessionId}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
             {/* Declared sex — used to pick the matching reference mean, nothing else. */}
             <div className="space-y-2">
               <p className="font-medium text-sm">{t('test_page.gender_q', 'Φύλο (απαιτείται για τη σύγκριση με το δείγμα)')}</p>
               <div className="grid grid-cols-2 gap-3">
                 {([
                   { value: 'male', key: 'test_page.gender_male', fallback: 'Άνδρας' },
                   { value: 'female', key: 'test_page.gender_female', fallback: 'Γυναίκα' },
                 ] as const).map((opt) => (
                   <Button
                     key={opt.value}
                     type="button"
                     variant="outline"
                     aria-pressed={gender === opt.value}
                     className={`h-12 text-base ${gender === opt.value
                       ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-500 hover:text-white'
                       : 'bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white'}`}
                     onClick={() => {
                       setGender(opt.value);
                       localStorage.setItem(`assessment_${assessmentId}_gender`, opt.value);
                     }}
                   >
                     {t(opt.key, opt.fallback)}
                   </Button>
                 ))}
               </div>
             </div>



            <div className="flex items-start space-x-2">
              <Checkbox id="terms" checked={consent} onCheckedChange={(checked) => setConsent(checked as boolean)} className="mt-1 shrink-0 border-slate-400 bg-slate-800 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600 data-[state=checked]:text-white" />
              <label htmlFor="terms" className="grid gap-1.5 leading-none cursor-pointer min-h-[44px] justify-center flex flex-col">
                <span className="font-medium text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{t("test_page.gdpr_consent", "Mandatory GDPR Consent")}</span>
                <p className="text-sm text-slate-500 leading-relaxed">
                  {t("test_page.gdpr_consent_body", "I agree to the processing of my responses for psychological and perceptual assessment.")}{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer" className="underline">
                    {t("legal.privacy_full", "Πολιτική απορρήτου")}
                  </a>
                </p>
              </label>
            </div>
          </CardContent>
          <CardFooter>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button className="w-full h-12 text-lg" disabled={!consent || !gender} onClick={startTest}>
                  {t("test.btn.begin", "Begin Assessment")}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("test.btn.start", "Start timed assessment session")}</TooltipContent>
            </Tooltip>
          </CardFooter>
        </Card>
      </div>
    );
  }

  // Stage 1 Instructions: IPIP-EI self-report
  if (stage === 'ipip_intro') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-50 p-4 relative">
        <nav className="absolute top-0 left-0 w-full p-4 flex items-center z-40 bg-transparent">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(-1)}><ArrowLeft className="w-4 h-4 mr-1" /> {t("test_page.back", "Back")}</Button>
            <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(1)}>{t("test_page.forward", "Forward ")}<ArrowRight className="w-4 h-4 ml-1" /></Button>
          </div>
        </nav>
        <Card className="max-w-2xl w-full bg-slate-900 border-slate-800 text-slate-100 shadow-xl">
          <CardHeader>
            <CardTitle className="text-2xl text-blue-400">{t("test_page.stage1_title", "Στάδιο 1: Περιγραφή του εαυτού σας")}</CardTitle>
            <CardDescription className="text-slate-400">
              {t("test_page.stage1_desc", "24 statements about how you usually are. There are no right answers.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 text-slate-300">
            <div className="p-4 bg-slate-800/60 rounded-lg border border-slate-700 text-sm leading-relaxed space-y-3">
              <p>
                {t("test_page.stage1_instr", "Περιγράψτε τον εαυτό σας όπως είστε συνήθως τώρα, όχι όπως θα θέλατε να είστε. Απαντήστε με ειλικρίνεια, σε σχέση με άλλους ανθρώπους που γνωρίζετε, ίδιου φύλου και περίπου ίδιας ηλικίας με εσάς. Οι απαντήσεις σας θα παραμείνουν εμπιστευτικές. Δεν υπάρχει χρονικό όριο και δεν υπάρχουν σωστές απαντήσεις.")}
              </p>
            </div>
            <div className="flex items-start space-x-2">
              <Checkbox id="ack-ipip" checked={ackChecked} onCheckedChange={(checked) => setAckChecked(checked as boolean)} className="mt-1 shrink-0 border-slate-400 bg-slate-800 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600 data-[state=checked]:text-white" />
              <label htmlFor="ack-ipip" className="grid gap-1.5 leading-none cursor-pointer min-h-[44px] justify-center flex flex-col">
                <span className="font-medium text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{t("test_page.instr_ack", "I have read and understand these instructions.")}</span>
              </label>
            </div>
            <div className="flex items-start space-x-2">
              <Checkbox id="ipip-consent" checked={ipipConsent} onCheckedChange={(checked) => setIpipConsent(checked as boolean)} className="mt-1 shrink-0 border-slate-400 bg-slate-800 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600 data-[state=checked]:text-white" />
              <label htmlFor="ipip-consent" className="grid gap-1.5 leading-none cursor-pointer min-h-[44px] justify-center flex flex-col">
                <span className="font-medium text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{t("test_page.gdpr_consent", "Mandatory GDPR Consent")}</span>
                <p className="text-sm text-slate-500 leading-relaxed">
                  {t("test_page.gdpr_consent_body", "I agree to the processing of my responses for psychological and perceptual assessment.")}{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer" className="underline">
                    {t("legal.privacy_full", "Πολιτική απορρήτου")}
                  </a>
                </p>
              </label>
            </div>
          </CardContent>
          <CardFooter>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  className="w-full h-12 text-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                  disabled={!ackChecked || !ipipConsent}
                  onClick={() => setStage('ipip')}
                >
                  {t("test.btn.go", "Go")}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("test.btn.begin_ipip", "Ξεκινήστε τις 24 δηλώσεις")}</TooltipContent>
            </Tooltip>
          </CardFooter>
        </Card>
      </div>
    );
  }



  const totalQuestions = sessionData.items.length;

  // Active Stage 3: Smile Task UI
  if ((stage === 'smile_intro' || stage === 'smile_trials' || stage === 'smile_summary' || currentQuestion >= totalQuestions) && sessionData.smileTask) {
    const smileTask = sessionData.smileTask;
    const scoredTrials = smileTask.trials.filter((t) => !t.isPractice).length;
    const totalDisplayTrials = scoredTrials > 0 ? scoredTrials : smileTask.trials.length;
    const scoredPosition = smileTask.trials.slice(0, smileTrialIndex + 1).filter((t) => !t.isPractice).length;
    const currentDisplayTrial = Math.min(Math.max(1, scoredPosition), totalDisplayTrials);

    if (stage === 'smile_intro' || smileStage === 'instructions') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-50 p-4 relative">
          <nav className="absolute top-0 left-0 w-full p-4 flex items-center z-40 bg-transparent">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(-1)}><ArrowLeft className="w-4 h-4 mr-1" /> {t("test_page.back", "Back")}</Button>
              <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(1)}>{t("test_page.forward", "Forward ")}<ArrowRight className="w-4 h-4 ml-1" /></Button>
            </div>
          </nav>
          <Card className="max-w-2xl w-full bg-slate-900 border-slate-800 text-slate-100 shadow-xl">
            <CardHeader>
              <CardTitle className="text-2xl text-emerald-400">{t("test_page.stage3_title", "Stage 3: Smile Perception Assessment")}</CardTitle>
              <CardDescription className="text-slate-400">
                {t("test_page.stage3_desc", "Evaluating social perceptiveness and non-verbal emotion appraisal.")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6 text-slate-300">
              <div className="p-4 bg-slate-800/60 rounded-lg border border-slate-700 text-sm leading-relaxed space-y-3">
                <p>
                  {t("test_page.stage3_instr", "In this short task you'll see a series of facial expressions. For each one, decide whether it looks spontaneous or posed. Trust your first impression — there are no trick questions. Expected time: ~2 minutes.")}
                </p>
              </div>
              <div className="flex items-start space-x-2">
                <Checkbox id="ack-smile" checked={ackChecked} onCheckedChange={(checked) => setAckChecked(checked as boolean)} className="mt-1 shrink-0 border-slate-400 bg-slate-800 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600 data-[state=checked]:text-white" />
                <label htmlFor="ack-smile" className="grid gap-1.5 leading-none cursor-pointer min-h-[44px] justify-center flex flex-col">
                  <span className="font-medium text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{t("test_page.instr_ack", "I have read and understand these instructions.")}</span>
                </label>
              </div>
            </CardContent>
            <CardFooter>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    className="w-full h-12 text-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                    disabled={!ackChecked}
                    onClick={() => {
                      setStage('smile_trials');
                      setSmileStage('trials');
                      setSmileTrialIndex(0);
                    }}
                  >
                    {t("test.btn.go", "Go")}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("test.btn.begin_video", "Begin video perception trials")}</TooltipContent>
              </Tooltip>
            </CardFooter>
          </Card>
        </div>
      );
    }

    if ((stage === 'smile_trials' || smileStage === 'trials') && currentSmileTrial) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col select-none">
          <header className="px-3 py-2 border-b border-slate-800 flex justify-between items-center bg-slate-900">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(-1)}><ArrowLeft className="w-4 h-4 mr-1" /> {t("test_page.back", "Back")}</Button>
                <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(1)}>{t("test_page.forward", "Forward ")}<ArrowRight className="w-4 h-4 ml-1" /></Button>
              </div>
              <div className="font-mono text-sm text-slate-400">
                {t("test_page.smile_trial_of", "Smile Perception: Trial {current} of {total}").replace("{current}", String(currentDisplayTrial)).replace("{total}", String(totalDisplayTrials))}
              </div>
            </div>
            <div className="flex items-center gap-4 w-1/3 justify-end">
              <div
                data-testid="smile-countdown"
                className={`font-mono text-sm shrink-0 ${smileTimeLeft <= 2 ? 'text-red-500 animate-pulse' : 'text-white'}`}
              >
                {t("test_page.smile_time_left", "{seconds}s left").replace("{seconds}", String(smileTimeLeft))}
              </div>
              <Progress value={(currentDisplayTrial / totalDisplayTrials) * 100} className="flex-1 h-2 bg-slate-800" />
            </div>
          </header>

          <main className="flex-1 min-h-0 flex flex-col items-center gap-3 p-3 w-full">
            {/* The clip gets the whole screen: no width cap, no crop. */}
            <div className="relative flex-1 min-h-0 w-full bg-black rounded-xl overflow-hidden shadow-2xl border border-slate-800 flex items-center justify-center">
              <video
                key={currentSmileTrial.trialId}
                ref={videoRef}
                src={currentSmileTrial.videoUrl ?? smileTask.videoUrl}
                autoPlay
                playsInline
                preload="auto"
                muted
                className="h-full w-full object-contain"
              />
            </div>

            <div className="w-full max-w-5xl flex flex-col items-center gap-2">
              <div className="text-center">
                <h3 className="text-lg font-medium text-slate-200">{t("test_page.smile_question", "Does this expression look spontaneous or posed?")}</h3>
                <p className="text-xs text-slate-400 mt-1">{t("test.video.instruct", "Once the clip finishes playing, choose whether the expression looks spontaneous or posed.")}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 w-full">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      className="h-auto min-h-14 py-2 text-base leading-tight whitespace-normal text-center border-emerald-500/50 bg-emerald-950/40 hover:bg-emerald-600 text-emerald-100 font-semibold"
                      onClick={() => recordSmileAnswer('genuine')}
                    >
                      {t("test_page.genuine", "Spontaneous")}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("test.btn.authentic", "Judge the expression as spontaneous")}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      className="h-auto min-h-14 py-2 text-base leading-tight whitespace-normal text-center border-rose-500/50 bg-rose-950/40 hover:bg-rose-600 text-rose-100 font-semibold"
                      onClick={() => recordSmileAnswer('fake')}
                    >
                      {t("test_page.fake", "Posed")}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("test.btn.posed", "Spontaneous or posed?")}</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </main>
        </div>
      );
    }

    if (stage === 'smile_summary' || smileStage === 'summary') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-50 p-4">
          <div className="text-center py-8 text-slate-400 space-y-2">
            <div className="animate-pulse text-emerald-400 font-semibold">{t("test.submitting", "Submitting your responses...")}</div>
          </div>
        </div>
      );
    }
  }

  // Active Stage 1: IPIP-EI five-point self-report
  const progressPercent = (currentQuestion / totalQuestions) * 100;

  const activeItem = sessionData.items[currentQuestion];

  return (
    <div className="min-h-screen bg-slate-900 text-slate-50 flex flex-col select-none">
      <header className="p-4 border-b border-slate-800 flex justify-between items-center gap-2 md:gap-0 bg-slate-950">
        <div className="flex items-center gap-2 md:gap-4 min-w-0 flex-1">
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(-1)}><ArrowLeft className="w-4 h-4 mr-1" /> {t("test_page.back", "Back")}</Button>
            <Button variant="outline" size="sm" className="bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700 hover:text-white disabled:text-slate-500" onClick={() => navigate(1)}>{t("test_page.forward", "Forward ")}<ArrowRight className="w-4 h-4 ml-1" /></Button>
          </div>
          <div className="font-mono text-sm text-slate-400 min-w-0">
            {t("test_page.question_of", "Question {current} of {total}").replace("{current}", String(currentQuestion + 1)).replace("{total}", String(totalQuestions))}
          </div>
        </div>
      </header>
      <Progress value={progressPercent} className="h-1 rounded-none bg-slate-800" />

      <main className="flex-1 flex flex-col items-center justify-center p-8">
        <div className="w-full max-w-3xl space-y-12">
          <div className="bg-white text-black p-12 rounded-xl shadow-2xl relative flex items-center justify-center text-center">
            <div className="font-serif text-2xl font-bold whitespace-pre-wrap">{activeItem.prompt}</div>
          </div>

          <div className="flex flex-col gap-3">
            {activeItem.options.map((opt: string, i: number) => (
              <Button
                key={i}
                variant="outline"
                className="h-auto min-h-[56px] p-4 text-lg border-slate-700 bg-slate-800 hover:bg-slate-700 text-white whitespace-normal text-left justify-start"
                onClick={() => handleNextQuestion(i + 1)}
              >
                <span className="mr-3 font-mono text-slate-400">{i + 1}</span>
                {opt}
              </Button>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
};
