'use client';

import { Dialog, DialogPanel } from '@headlessui/react';
import {
  ChevronDown,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  User,
  Lock,
  X,
  ArrowLeft,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@/lib/i18n';
import { clearPersistedBatchSession } from '@/lib/batch-search/storage';
import PasswordInput from '@/components/ui/PasswordInput';

interface LoginDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  currentUser: {
    id: string;
    username: string;
    role: string;
    displayName?: string | null;
    email?: string | null;
  } | null;
  onAuthChange: () => void;
  hasAdminPassword?: boolean;
  hasEnvApiKey?: boolean;
  instanceMode?: 'single' | 'multi';
}

export const LoginDialog = ({
  isOpen,
  setIsOpen,
  currentUser,
  onAuthChange,
  hasAdminPassword = true,
  hasEnvApiKey = false,
  instanceMode = 'single',
}: LoginDialogProps) => {
  const { t } = useTranslation();
  const canUsePassword = instanceMode === 'multi' || Boolean(hasAdminPassword);
  const canUseApiKey = Boolean(hasEnvApiKey);

  const [authMethod, setAuthMethod] = useState<'password' | 'apiKey'>(
    !canUsePassword && canUseApiKey ? 'apiKey' : 'password',
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [authView, setAuthView] = useState<'login' | 'forgot'>('login');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);

  const canChangePassword =
    Boolean(currentUser) &&
    currentUser!.role !== 'guest' &&
    (instanceMode === 'multi' || hasAdminPassword);

  const canEditEmail =
    Boolean(currentUser) &&
    currentUser!.role !== 'guest' &&
    currentUser!.id !== 'admin' &&
    currentUser!.id !== 'guest';

  useEffect(() => {
    if (!isOpen) {
      setAuthView('login');
      setForgotIdentifier('');
    }
  }, [isOpen]);

  useEffect(() => {
    setEmailInput(currentUser?.email || '');
  }, [currentUser]);

  useEffect(() => {
    if (!canUsePassword && canUseApiKey) {
      setAuthMethod('apiKey');
    } else if (canUsePassword && !canUseApiKey) {
      setAuthMethod('password');
    }
  }, [canUsePassword, canUseApiKey]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMethod === 'apiKey') {
      if (!apiKey.trim()) {
        toast.error(t('auth.apiKeyRequired') || 'Enter an API key');
        return;
      }
    } else if (!username.trim() || !password.trim()) {
      toast.error(
        t('auth.invalidCredentials') || 'Enter a username and password',
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          authMethod === 'apiKey'
            ? { apiKey: apiKey.trim() }
            : { username: username.trim(), password },
        ),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.message ||
            (authMethod === 'apiKey'
              ? t('auth.invalidApiKey') || 'Invalid API key'
              : t('auth.invalidCredentials') || 'Login error'),
        );
      }

      toast.success(t('auth.loginSuccess') || 'Logged in successfully');
      setUsername('');
      setPassword('');
      setApiKey('');
      setIsOpen(false);
      onAuthChange();
      window.dispatchEvent(new CustomEvent('auth-changed'));
    } catch (err: any) {
      toast.error(err.message || t('auth.loginFailed') || 'Failed to log in');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      await clearPersistedBatchSession();
      try {
        localStorage.removeItem('chatModelKey');
        localStorage.removeItem('chatModelProviderId');
        localStorage.removeItem('embeddingModelKey');
        localStorage.removeItem('embeddingModelProviderId');
      } catch {}
      toast.success(t('auth.logoutSuccess') || 'Logged out');
      setIsOpen(false);
      onAuthChange();
      window.dispatchEvent(new CustomEvent('auth-changed'));
    } catch (err) {
      toast.error(t('auth.logoutFailed') || 'Failed to log out');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      toast.error(
        t('setup.adminPasswordMinLength') ||
          'Password must be at least 8 characters long.',
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error(
        t('accessControl.passwordsDoNotMatch') || 'Passwords do not match.',
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.message ||
            t('auth.changePasswordFailed') ||
            'Failed to change password.',
        );
      }

      toast.success(
        t('auth.changePasswordSuccess') || 'Password changed successfully.',
      );
      setShowChangePassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: any) {
      toast.error(
        err.message ||
          t('auth.changePasswordFailed') ||
          'Failed to change password.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotIdentifier.trim()) {
      toast.error(
        t('auth.forgotPasswordUsernamePlaceholder') ||
          'Enter your username or email',
      );
      return;
    }

    setForgotLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usernameOrEmail: forgotIdentifier.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.message ||
            t('auth.forgotPasswordFailed') ||
            'Failed to send the reset link.',
        );
      }

      toast.success(
        data.message ||
          t('auth.forgotPasswordSent') ||
          'If the account exists, a reset link has been sent.',
      );
      setAuthView('login');
      setForgotIdentifier('');
    } catch (err: any) {
      toast.error(
        err.message ||
          t('auth.forgotPasswordFailed') ||
          'Failed to send the reset link.',
      );
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();

    setEmailLoading(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput.trim() }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.message ||
            t('auth.emailSaveFailed') ||
            'Failed to save the email address.',
        );
      }

      toast.success(t('auth.emailSaveSuccess') || 'Email address saved.');
      window.dispatchEvent(new CustomEvent('auth-changed'));
    } catch (err: any) {
      toast.error(
        err.message ||
          t('auth.emailSaveFailed') ||
          'Failed to save the email address.',
      );
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={() => setIsOpen(false)}
      className="relative z-50"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 flex w-screen items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      >
        <DialogPanel className="border border-light-200 dark:border-[#2b241c] bg-light-primary dark:bg-[#120f0c] rounded-2xl w-full max-w-sm p-6 overflow-hidden shadow-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-light-200 dark:border-[#221c16]">
            <div className="flex items-center space-x-2 text-[#b8864d]">
              <LogIn size={20} />
              <h3 className="text-sm font-semibold text-black dark:text-stone-100">
                {currentUser ? t('auth.loggedInAs') : t('auth.login')}
              </h3>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1 rounded text-stone-400 hover:text-stone-200"
            >
              <X size={16} />
            </button>
          </div>

          {currentUser ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center space-x-3 p-3 rounded-xl bg-light-secondary/50 dark:bg-[#1a1511] border border-[#2e251a]">
                <div className="p-2 rounded-full bg-[#b8864d]/20 text-[#b8864d]">
                  <User size={20} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-stone-200">
                    {currentUser.username}
                  </p>
                  <p className="text-[11px] text-stone-400">
                    {t('auth.roleLabel') || 'Role'}:{' '}
                    <span className="text-[#b8864d] font-medium">
                      {currentUser.role}
                    </span>
                  </p>
                </div>
              </div>

              {canEditEmail && (
                <div className="rounded-xl border border-light-200 dark:border-[#2e251a] p-3 space-y-2">
                  <div className="flex items-center space-x-2 text-xs text-stone-400">
                    <Mail size={14} className="text-[#b8864d]" />
                    <span>{t('auth.email') || 'Email address'}</span>
                  </div>
                  <p className="text-[10px] text-stone-500 leading-relaxed">
                    {t('auth.emailDesc') ||
                      'Used only for password recovery links.'}
                  </p>
                  <form
                    onSubmit={handleSaveEmail}
                    className="flex items-center space-x-2"
                  >
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder={
                        t('auth.emailPlaceholder') || 'name@example.com'
                      }
                      autoComplete="email"
                      className="flex-1 px-3 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                    />
                    <button
                      type="submit"
                      disabled={emailLoading}
                      className="px-3 py-2 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-50"
                    >
                      {t('common.save') || 'Save'}
                    </button>
                  </form>
                </div>
              )}

              {canChangePassword && (
                <div className="rounded-xl border border-light-200 dark:border-[#2e251a] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowChangePassword((v) => !v)}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-black/80 dark:text-stone-200 hover:bg-light-secondary/60 dark:hover:bg-[#1a1511] transition"
                  >
                    <span className="flex items-center space-x-2 text-[#b8864d]">
                      <KeyRound size={15} />
                      <span>
                        {t('auth.changePassword') || 'Change Password'}
                      </span>
                    </span>
                    <ChevronDown
                      size={15}
                      className={`text-stone-400 transition-transform ${
                        showChangePassword ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {showChangePassword && (
                    <form
                      onSubmit={handleChangePassword}
                      className="px-3 pb-3 pt-1 space-y-2.5 border-t border-light-200 dark:border-[#2e251a]"
                    >
                      <div>
                        <label className="text-xs text-stone-400">
                          {t('auth.currentPassword') || 'Current password'}
                        </label>
                        <PasswordInput
                          wrapperClassName="mt-1"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="••••••••"
                          autoComplete="current-password"
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                          required
                          autoFocus
                        />
                      </div>
                      <div>
                        <label className="text-xs text-stone-400">
                          {t('auth.newPassword') || 'New password'}
                        </label>
                        <PasswordInput
                          wrapperClassName="mt-1"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="••••••••"
                          autoComplete="new-password"
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-xs text-stone-400">
                          {t('auth.confirmNewPassword') ||
                            'Confirm new password'}
                        </label>
                        <PasswordInput
                          wrapperClassName="mt-1"
                          value={confirmNewPassword}
                          onChange={(e) =>
                            setConfirmNewPassword(e.target.value)
                          }
                          placeholder="••••••••"
                          autoComplete="new-password"
                          className="w-full px-3 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                          required
                        />
                      </div>
                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          disabled={loading}
                          className="px-4 py-2 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95 disabled:opacity-50"
                        >
                          {loading
                            ? t('auth.signingIn')
                            : t('common.save') || 'Save'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <button
                onClick={handleLogout}
                disabled={loading}
                className="w-full flex items-center justify-center space-x-2 py-2 px-4 rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold transition"
              >
                <LogOut size={15} />
                <span>{t('auth.logout')}</span>
              </button>
            </div>
          ) : authView === 'forgot' ? (
            <form onSubmit={handleForgotPassword} className="space-y-3.5">
              <button
                type="button"
                onClick={() => setAuthView('login')}
                className="flex items-center space-x-1 text-[11px] text-stone-400 hover:text-stone-200 transition"
              >
                <ArrowLeft size={13} />
                <span>{t('common.back') || 'Back'}</span>
              </button>

              <p className="text-[11px] text-stone-400 leading-relaxed">
                {t('auth.forgotPasswordDesc') ||
                  'Enter your username or email address to receive a reset link.'}
              </p>

              <div>
                <label className="text-xs text-stone-400">
                  {t('auth.forgotPasswordUsernamePlaceholder') ||
                    'Username or email'}
                </label>
                <div className="relative mt-1">
                  <Mail
                    size={14}
                    className="absolute left-3 top-2.5 text-stone-500"
                  />
                  <input
                    type="text"
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    placeholder={
                      t('auth.forgotPasswordUsernamePlaceholder') ||
                      'Username or email'
                    }
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                    required
                    autoFocus
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={forgotLoading}
                className="w-full py-2 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95 mt-2 disabled:opacity-50"
              >
                {forgotLoading
                  ? t('auth.signingIn')
                  : t('auth.sendResetLink') || 'Send reset link'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3.5">
              {canUsePassword && canUseApiKey && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-light-secondary dark:bg-[#0c0a08] border border-light-200 dark:border-[#2b241c]">
                  <button
                    type="button"
                    onClick={() => setAuthMethod('password')}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-medium transition ${
                      authMethod === 'password'
                        ? 'bg-[#b8864d] text-white shadow-sm'
                        : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200'
                    }`}
                  >
                    {t('auth.signInWithPassword') || 'Password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMethod('apiKey')}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-medium transition ${
                      authMethod === 'apiKey'
                        ? 'bg-[#b8864d] text-white shadow-sm'
                        : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-200'
                    }`}
                  >
                    {t('auth.signInWithApiKey') || 'API Key'}
                  </button>
                </div>
              )}

              {authMethod === 'apiKey' ? (
                <div>
                  <label className="text-xs text-stone-400">
                    {t('auth.apiKey') || 'API Key'}
                  </label>
                  <PasswordInput
                    wrapperClassName="mt-1"
                    leftIcon={
                      <KeyRound
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
                      />
                    }
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={t('auth.apiKeyPlaceholder') || 'Enter API key'}
                    autoComplete="off"
                    className="w-full pl-9 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                    required
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-xs text-stone-400">
                      {t('auth.username')}
                    </label>
                    <div className="relative mt-1">
                      <User
                        size={14}
                        className="absolute left-3 top-2.5 text-stone-500"
                      />
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={
                          t('auth.usernamePlaceholder') || 'Enter username'
                        }
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-stone-400">
                      {t('auth.password')}
                    </label>
                    <PasswordInput
                      wrapperClassName="mt-1"
                      leftIcon={
                        <Lock
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
                        />
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 py-2 rounded-xl border border-light-200 dark:border-[#382d20] bg-light-secondary dark:bg-[#0c0a08] text-xs text-black dark:text-stone-200 focus:outline-none focus:border-[#b8864d]"
                      required
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 px-4 rounded-xl bg-[#b8864d] hover:bg-[#a37540] text-white text-xs font-semibold shadow-sm transition active:scale-95 mt-2"
              >
                {loading ? t('auth.signingIn') : t('auth.signIn')}
              </button>

              {authMethod === 'password' && (
                <button
                  type="button"
                  onClick={() => setAuthView('forgot')}
                  className="w-full text-center text-[11px] text-[#b8864d] hover:underline transition"
                >
                  {t('auth.forgotPassword') || 'Forgot password?'}
                </button>
              )}
            </form>
          )}
        </DialogPanel>
      </motion.div>
    </Dialog>
  );
};

export default LoginDialog;
