'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { KeyRound, Lock, X, CheckCircle2, LogIn } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import PasswordInput from '@/components/ui/PasswordInput';

const ResetPasswordForm = () => {
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      toast.error(
        t('auth.resetPasswordInvalid') ||
          'This reset link is invalid or has expired.',
      );
    }
  }, [token, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error(
        t('setup.adminPasswordMinLength') ||
          'Password must be at least 8 characters long.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(
        t('accessControl.passwordsDoNotMatch') || 'Passwords do not match.',
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.message ||
            t('auth.resetPasswordInvalid') ||
            'This reset link is invalid or has expired.',
        );
      }

      setDone(true);
      toast.success(
        t('auth.resetPasswordSuccess') || 'Password has been reset.',
      );
    } catch (err: any) {
      toast.error(
        err.message ||
          t('auth.resetPasswordInvalid') ||
          'This reset link is invalid or has expired.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-light-primary dark:bg-[#0c0a08]">
      <div className="w-full max-w-sm space-y-5 p-6 border border-light-200 dark:border-[#2b241c] bg-light-primary dark:bg-[#120f0c] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between pb-2 border-b border-light-200 dark:border-[#221c16]">
          <div className="flex items-center space-x-2 text-[#b8864d]">
            <KeyRound size={20} />
            <h1 className="text-sm font-semibold text-black dark:text-stone-100">
              {t('auth.setPasswordTitle') || 'Set a new password'}
            </h1>
          </div>
          <X size={16} className="text-stone-400" />
        </div>

        {done ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center space-x-2 text-emerald-400 text-xs">
              <CheckCircle2 size={18} />
              <span>
                {t('auth.resetPasswordSuccess') ||
                  'Password has been reset. You can now log in.'}
              </span>
            </div>
            <Link
              href="/"
              className="w-full flex items-center justify-center space-x-2 py-2 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95"
            >
              <LogIn size={15} />
              <span>
                {t('auth.resetPasswordBackToLogin') || 'Back to login'}
              </span>
            </Link>
          </div>
        ) : token ? (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="text-xs text-stone-400">
                {t('auth.newPassword') || 'New password'}
              </label>
              <PasswordInput
                wrapperClassName="mt-1"
                leftIcon={
                  <Lock
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
                  />
                }
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className="w-full pl-9 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">
                {t('auth.confirmNewPassword') || 'Confirm new password'}
              </label>
              <PasswordInput
                wrapperClassName="mt-1"
                leftIcon={
                  <Lock
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
                  />
                }
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className="w-full pl-9 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95 mt-2 disabled:opacity-50"
            >
              {t('common.save') || 'Save'}
            </button>
          </form>
        ) : (
          <div className="space-y-4 py-2">
            <p className="text-xs text-stone-400 leading-relaxed">
              {t('auth.resetPasswordInvalid') ||
                'This reset link is invalid or has expired.'}
            </p>
            <Link
              href="/"
              className="w-full flex items-center justify-center space-x-2 py-2 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95"
            >
              <LogIn size={15} />
              <span>
                {t('auth.resetPasswordBackToLogin') || 'Back to login'}
              </span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

const ResetPasswordPage = () => (
  <Suspense
    fallback={
      <div className="min-h-screen flex items-center justify-center bg-light-primary dark:bg-[#0c0a08]">
        <div className="text-xs text-stone-400">...</div>
      </div>
    }
  >
    <ResetPasswordForm />
  </Suspense>
);

export default ResetPasswordPage;
