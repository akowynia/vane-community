'use client';

import React, { useState } from 'react';
import { Lock, LogIn, User } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import VaneLogo from '@/components/VaneLogo';

interface AuthGateScreenProps {
  onLoginSuccess?: () => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  onLoginSuccess,
}) => {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      toast.error(t('auth.invalidCredentials') || 'Enter a username and password');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || t('auth.invalidCredentials') || 'Login error');
      }

      toast.success(t('auth.loginSuccess') || 'Logged in successfully');
      setUsername('');
      setPassword('');
      onLoginSuccess?.();
      window.dispatchEvent(new CustomEvent('auth-changed'));
    } catch (err: any) {
      toast.error(err?.message || t('auth.loginFailed') || 'Failed to log in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-[85vh] flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full p-6 sm:p-8 rounded-2xl border border-light-200 dark:border-[#2b241c] bg-light-primary/90 dark:bg-[#120f0c]/95 shadow-xl flex flex-col items-center space-y-5">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative p-3.5 rounded-2xl bg-[#b8864d]/15 border border-[#b8864d]/30 text-[#b8864d]">
            <VaneLogo size={32} />
            <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-light-primary dark:bg-[#120f0c] border border-[#b8864d]/40">
              <Lock className="w-3 h-3 text-[#b8864d]" />
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-semibold text-black dark:text-stone-100">
              {t('auth.loginRequiredTitle') || 'Sign In Required'}
            </h2>
            <p className="text-xs text-black/60 dark:text-stone-400 leading-relaxed max-w-sm">
              {t('auth.loginRequiredDesc') ||
                'Please sign in to view available AI models, providers, and start chatting.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="w-full space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-black/70 dark:text-stone-400 mb-1">
              {t('auth.username') || 'Username'}
            </label>
            <div className="relative">
              <User
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
              />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('auth.usernamePlaceholder') || 'Enter username'}
                autoComplete="username"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-black/70 dark:text-stone-400 mb-1">
              {t('auth.password') || 'Password'}
            </label>
            <div className="relative">
              <Lock
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40 dark:text-stone-500"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-100 focus:outline-none focus:border-[#b8864d]"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition active:scale-[0.99] flex items-center justify-center gap-2"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>
              {loading
                ? t('auth.signingIn') || 'Signing in...'
                : t('auth.signIn') || 'Sign In'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};

export default AuthGateScreen;
