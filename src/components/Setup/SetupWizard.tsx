'use client';

import { useEffect, useState } from 'react';
import { UIConfigSections } from '@/lib/config/types';
import { AnimatePresence, motion } from 'framer-motion';
import SetupConfig from './SetupConfig';
import { useTranslation } from '@/lib/i18n';
import { Globe, KeyRound, Lock } from 'lucide-react';
import { toast } from 'sonner';

const SetupWizard = ({
  configSections,
  initialSetupAuthorized = true,
}: {
  configSections: UIConfigSections;
  initialSetupAuthorized?: boolean;
}) => {
  const { t, locale, setLocale, availableLocales } = useTranslation();
  const [setupAuthorized, setSetupAuthorized] = useState(
    initialSetupAuthorized,
  );
  const [setupTokenInput, setSetupTokenInput] = useState('');
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [showWelcome, setShowWelcome] = useState(initialSetupAuthorized);
  const [showSetup, setShowSetup] = useState(false);
  const [setupState, setSetupState] = useState(1);

  const delay = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  useEffect(() => {
    if (!setupAuthorized) return;
    let cancelled = false;
    (async () => {
      await delay(2000);
      if (cancelled) return;
      setShowWelcome(false);
      await delay(400);
      if (cancelled) return;
      setShowSetup(true);
      setSetupState(1);
      await delay(1200);
      if (cancelled) return;
      setSetupState(2);
    })();
    return () => {
      cancelled = true;
    };
  }, [setupAuthorized]);

  const handleVerifySetupToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = setupTokenInput.trim();
    if (!token) {
      toast.error(
        t('setup.setupVerifyInvalid') || 'Invalid setup token or API key.',
      );
      return;
    }

    setVerifyingToken(true);
    try {
      const res = await fetch('/api/auth/setup-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.message ||
            t('setup.setupVerifyInvalid') ||
            'Invalid setup token or API key.',
        );
      }

      setSetupTokenInput('');
      setSetupAuthorized(true);
      setShowWelcome(true);
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('setup.setupVerifyInvalid') ||
          'Invalid setup token or API key.',
      );
    } finally {
      setVerifyingToken(false);
    }
  };

  return (
    <div className="bg-light-primary dark:bg-dark-primary h-screen w-screen fixed inset-0 overflow-hidden">
      {/* Floating Language Selector in top right corner from 1st second */}
      <div className="fixed top-4 right-4 z-[100] flex items-center space-x-2 bg-light-secondary/90 dark:bg-[#14110d]/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-light-200 dark:border-[#332a1e] shadow-lg">
        <Globe size={14} className="text-[#b8864d]" />
        <select
          value={locale}
          onChange={(e) => setLocale(e.target.value as any)}
          className="bg-transparent text-xs font-medium text-black dark:text-stone-200 focus:outline-none cursor-pointer"
        >
          {availableLocales.map((loc) => (
            <option
              key={loc.code}
              value={loc.code}
              className="bg-light-primary dark:bg-[#14110d] text-black dark:text-stone-200"
            >
              {loc.nativeName} ({loc.name})
            </option>
          ))}
        </select>
      </div>
      <AnimatePresence>
        {!setupAuthorized && (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="max-w-md w-full p-6 sm:p-8 rounded-2xl border border-light-200 dark:border-[#2b241c] bg-light-primary/95 dark:bg-[#120f0c]/95 shadow-2xl space-y-5">
              <div className="flex flex-col items-center text-center space-y-2.5">
                <div className="p-3 rounded-2xl bg-[#b8864d]/15 border border-[#b8864d]/30 text-[#b8864d]">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-semibold text-black dark:text-stone-100">
                  {t('setup.setupVerifyTitle') || 'Verify First-Run Setup'}
                </h2>
                <p className="text-xs text-black/60 dark:text-stone-400 leading-relaxed">
                  {t('setup.setupVerifyDesc') ||
                    'This instance is not accessed over local loopback. Enter the SETUP_TOKEN from server logs or your configured API_KEY to unlock initial setup.'}
                </p>
              </div>
              <form onSubmit={handleVerifySetupToken} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-black/70 dark:text-stone-400 mb-1">
                    {t('setup.setupTokenLabel') || 'Setup Token or API Key'}
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
                    />
                    <input
                      type="password"
                      value={setupTokenInput}
                      onChange={(e) => setSetupTokenInput(e.target.value)}
                      placeholder={
                        t('setup.setupTokenPlaceholder') ||
                        'Paste SETUP_TOKEN or API_KEY'
                      }
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                      required
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={verifyingToken}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition"
                >
                  {verifyingToken
                    ? t('setup.setupVerifyVerifying') || 'Verifying...'
                    : t('setup.setupVerifySubmit') || 'Unlock Setup'}
                </button>
              </form>
            </div>
          </div>
        )}
        {setupAuthorized && showWelcome && (
          <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
            <motion.div
              className="absolute flex flex-col items-center justify-center h-full"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 1.1 }}
              transition={{ duration: 0.6 }}
            >
              <motion.h2
                transition={{ duration: 0.6 }}
                initial={{ opacity: 0, translateY: '30px' }}
                animate={{ opacity: 1, translateY: '0px' }}
                className="text-4xl md:text-6xl xl:text-8xl font-normal font-['Instrument_Serif'] tracking-tight"
              >
                Welcome to
                <span className="text-[#24A0ED] italic font-['PP_Editorial']">
                  Vane-Community
                </span>
              </motion.h2>
              <motion.p
                transition={{ delay: 0.8, duration: 0.7 }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-black/70 dark:text-white/70 text-sm md:text-lg xl:text-2xl mt-2"
              >
                <span className="font-light">Web search,</span>{' '}
                <span className="font-light font-['PP_Editorial'] italic">
                  reimagined
                </span>
              </motion.p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{
                opacity: 0.2,
                scale: 1,
                transition: { delay: 0.8, duration: 0.7 },
              }}
              exit={{ opacity: 0, scale: 1.1, transition: { duration: 0.6 } }}
              className="bg-[#24A0ED] left-50 translate-x-[-50%] h-[250px] w-[250px] rounded-full relative z-40 blur-[100px]"
            />
          </div>
        )}
        {showSetup && (
          <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
            <AnimatePresence mode="wait">
              {setupState === 1 && (
                <motion.p
                  key="setup-text"
                  transition={{ duration: 0.6 }}
                  initial={{ opacity: 0, translateY: '30px' }}
                  animate={{ opacity: 1, translateY: '0px' }}
                  exit={{
                    opacity: 0,
                    translateY: '-30px',
                    transition: { duration: 0.6 },
                  }}
                  className="text-2xl md:text-4xl xl:text-6xl font-normal font-['Instrument_Serif'] tracking-tight"
                >
                  Let us get
                  <span className="text-[#24A0ED] italic font-['PP_Editorial']">
                    Vane-Community
                  </span>{' '}
                  set up for you
                </motion.p>
              )}
              {setupState > 1 && (
                <motion.div
                  key="setup-config"
                  initial={{ opacity: 0, translateY: '30px' }}
                  animate={{
                    opacity: 1,
                    translateY: '0px',
                    transition: { duration: 0.6 },
                  }}
                >
                  <SetupConfig
                    configSections={configSections}
                    setupState={setupState}
                    setSetupState={setSetupState}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SetupWizard;
