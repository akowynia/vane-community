'use client';

import React, { useState } from 'react';
import { Globe, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';

interface NetworkLockGateProps {
  hasAdminPassword: boolean;
  hasEnvApiKey: boolean;
}

export const NetworkLockGate: React.FC<NetworkLockGateProps> = ({
  hasAdminPassword,
  hasEnvApiKey,
}) => {
  const { t, locale, setLocale, availableLocales } = useTranslation();
  const [token, setToken] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const requiresNewPassword = !hasAdminPassword && !hasEnvApiKey;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedToken = token.trim();
    if (!trimmedToken) {
      toast.error(
        t('networkLock.invalidToken') ||
          'Invalid network unlock token or API key.',
      );
      return;
    }

    if (requiresNewPassword) {
      if (adminPassword.length < 8) {
        toast.error(
          t('setup.adminPasswordMinLength') || 'Minimum 8 characters',
        );
        return;
      }
      if (adminPassword !== confirmPassword) {
        toast.error(
          t('setup.passwordsDoNotMatch') || 'Passwords do not match.',
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/network-unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: trimmedToken,
          ...(requiresNewPassword ? { adminPassword } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.message ||
            t('networkLock.unlockError') ||
            'Failed to unlock network access.',
        );
      }

      toast.success(
        t('networkLock.unlockSuccess') ||
          'Network exposure enabled. Redirecting...',
      );
      window.location.href = '/';
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('networkLock.unlockError') ||
          'Failed to unlock network access.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-light-primary dark:bg-dark-primary min-h-screen w-screen fixed inset-0 overflow-y-auto flex items-center justify-center p-4">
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

      <div className="max-w-md w-full p-6 sm:p-8 rounded-2xl border border-light-200 dark:border-[#2b241c] bg-light-primary/95 dark:bg-[#120f0c]/95 shadow-2xl space-y-5">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="p-3 rounded-2xl bg-[#b8864d]/15 border border-[#b8864d]/30 text-[#b8864d]">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-black dark:text-stone-100">
            {t('networkLock.title') || 'External Network Access Disabled'}
          </h2>
          <p className="text-xs text-black/65 dark:text-stone-400 leading-relaxed">
            {t('networkLock.description') ||
              'This instance is running in Single-User mode without network exposure enabled, and the connection does not originate from local loopback (for example via Docker bridge, reverse proxy, or LAN). Enter NETWORK_UNLOCK_TOKEN from server logs or your API_KEY to enable network access.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-black/70 dark:text-stone-400 mb-1">
              {t('networkLock.tokenLabel') || 'Network Unlock Token or API Key'}
            </label>
            <div className="relative">
              <KeyRound
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
              />
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={
                  t('networkLock.tokenPlaceholder') ||
                  'Paste NETWORK_UNLOCK_TOKEN or API_KEY'
                }
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                required
              />
            </div>
          </div>

          {requiresNewPassword && (
            <>
              <div>
                <label className="block text-xs font-medium text-black/70 dark:text-stone-400 mb-1">
                  {t('networkLock.adminPasswordLabel') ||
                    'Set Administrator Password (min. 8 characters)'}
                </label>
                <div className="relative">
                  <Lock
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
                  />
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-black/70 dark:text-stone-400 mb-1">
                  {t('setup.confirmAdminPassword') || 'Confirm Admin Password'}
                </label>
                <div className="relative">
                  <Lock
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                    required
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition"
          >
            {submitting
              ? t('networkLock.unlocking') || 'Unlocking...'
              : t('networkLock.submit') || 'Unlock & Expose to Network'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default NetworkLockGate;
