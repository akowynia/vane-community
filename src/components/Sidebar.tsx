'use client';

import { cn } from '@/lib/utils';
import {
  Folder,
  Compass,
  Settings,
  Plus,
  LayoutGrid,
  ShieldCheck,
  User,
  Waypoints,
  NotebookPen,
  KeyRound,
  Layers,
  Files,
} from 'lucide-react';
import Link from 'next/link';
import {
  useSelectedLayoutSegments,
  useRouter,
  usePathname,
} from 'next/navigation';
import React, { useState, useEffect, type ReactNode } from 'react';
import Layout from './Layout';
import SettingsButton from './Settings/SettingsButton';
import AccessControlDialog from './Settings/AccessControlDialog';
import LoginDialog from './Auth/LoginDialog';
import AuthGateScreen from './Auth/AuthGateScreen';
import { useTranslation } from '@/lib/i18n';
import { useChat } from '@/lib/hooks/useChat';
import { getEnableArtifactsBeta } from '@/lib/config/clientRegistry';
import VaneLogo from './VaneLogo';
import { toast } from 'sonner';
import QueueTrigger from './Queue/QueueTrigger';

const VerticalIconContainer = ({ children }: { children: ReactNode }) => {
  return (
    <div className="flex flex-col items-center w-full space-y-2">
      {children}
    </div>
  );
};

const Sidebar = ({
  children,
  initialAuthRequired = false,
  initialInstanceMode = 'single',
  initialHasAdminPassword = false,
  initialHasEnvApiKey = false,
}: {
  children: React.ReactNode;
  initialAuthRequired?: boolean;
  initialInstanceMode?: 'single' | 'multi';
  initialHasAdminPassword?: boolean;
  initialHasEnvApiKey?: boolean;
}) => {
  const segments = useSelectedLayoutSegments();
  const pathname = usePathname();
  const { t } = useTranslation();
  const { resetChat } = useChat();
  const router = useRouter();

  const [isAccessControlOpen, setIsAccessControlOpen] = useState(false);
  const [accessControlTab, setAccessControlTab] = useState<
    'users' | 'models' | 'limits' | 'security'
  >('users');
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [instanceMode, setInstanceMode] = useState<'single' | 'multi'>(
    initialInstanceMode,
  );
  const [hasAdminPassword, setHasAdminPassword] = useState(
    initialHasAdminPassword,
  );
  const [hasEnvApiKey, setHasEnvApiKey] = useState(initialHasEnvApiKey);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [authRequired, setAuthRequired] = useState(initialAuthRequired);
  const [artifactsBetaEnabled, setArtifactsBetaEnabled] = useState(false);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    username: string;
    role: string;
    displayName?: string | null;
  } | null>(null);

  useEffect(() => {
    const handleOpenAccessControl = (e: Event) => {
      const customEvent = e as CustomEvent<{
        tab?: 'users' | 'models' | 'limits' | 'security';
      }>;
      if (customEvent.detail?.tab) {
        setAccessControlTab(customEvent.detail.tab);
      } else {
        setAccessControlTab('users');
      }
      setIsAccessControlOpen(true);
    };

    const handleOpenSettings = (e: Event) => {
      const customEvent = e as CustomEvent<{ section?: string }>;
      if (customEvent.detail?.section === 'limits') {
        setAccessControlTab('limits');
        setIsAccessControlOpen(true);
      }
    };

    const handleOpenLogin = () => {
      setIsLoginOpen(true);
    };

    window.addEventListener('open-access-control', handleOpenAccessControl);
    window.addEventListener('open-settings', handleOpenSettings);
    window.addEventListener('open-login-dialog', handleOpenLogin);
    return () => {
      window.removeEventListener(
        'open-access-control',
        handleOpenAccessControl,
      );
      window.removeEventListener('open-settings', handleOpenSettings);
      window.removeEventListener('open-login-dialog', handleOpenLogin);
    };
  }, []);

  const fetchCurrentUser = async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        const mode = data.instanceMode === 'multi' ? 'multi' : 'single';
        const userObj = data.user || null;
        setCurrentUser(userObj);
        setInstanceMode(mode);
        if (typeof data.hasAdminPassword === 'boolean') {
          setHasAdminPassword(data.hasAdminPassword);
        }
        if (typeof data.hasEnvApiKey === 'boolean') {
          setHasEnvApiKey(data.hasEnvApiKey);
        }
        setAuthRequired(
          typeof data.authRequired === 'boolean'
            ? data.authRequired
            : mode === 'multi' && !userObj,
        );
      } else {
        setCurrentUser(null);
      }
    } catch {
      setCurrentUser(null);
    } finally {
      setAuthLoaded(true);
    }
  };

  useEffect(() => {
    fetchCurrentUser();
    const syncArtifactsBeta = () => {
      setArtifactsBetaEnabled(getEnableArtifactsBeta());
    };
    syncArtifactsBeta();
    window.addEventListener('client-config-changed', syncArtifactsBeta);
    window.addEventListener('storage', syncArtifactsBeta);
    window.addEventListener('auth-changed', fetchCurrentUser);
    return () => {
      window.removeEventListener('client-config-changed', syncArtifactsBeta);
      window.removeEventListener('storage', syncArtifactsBeta);
      window.removeEventListener('auth-changed', fetchCurrentUser);
    };
  }, []);

  const isSoloMode = instanceMode === 'single';
  const isGuestUser =
    authLoaded && instanceMode === 'multi' && currentUser?.role === 'guest';
  const isAuthenticatedAccount =
    (isSoloMode && !authRequired) ||
    Boolean(currentUser && currentUser.role !== 'guest');
  const isAdmin =
    currentUser?.role === 'admin' ||
    (isSoloMode && !authRequired && !currentUser);
  const canViewQueue =
    authLoaded && !authRequired && (isSoloMode || Boolean(currentUser));
  const isHomeActive = segments.length === 0 || segments.includes('c');

  useEffect(() => {
    if (authLoaded && authRequired && pathname && pathname !== '/') {
      router.replace('/');
    }
  }, [authLoaded, authRequired, pathname, router]);

  const handleStartNewChat = () => {
    resetChat();
    if (pathname !== '/') {
      router.push('/');
    }
  };

  const navLinks: Array<{
    icon: React.ComponentType<any>;
    href: string;
    active: boolean;
    label: string;
    badge?: string;
  }> = authRequired
    ? []
    : [
        ...(artifactsBetaEnabled && isAuthenticatedAccount
          ? [
              {
                icon: Files,
                href: '/artifacts',
                active: segments.includes('artifacts'),
                label: t('navigation.artifacts') || 'Artifacts',
                badge: t('common.beta') || 'BETA',
              },
            ]
          : []),
        {
          icon: Compass,
          href: '/discover',
          active: segments.includes('discover'),
          label: t('navigation.discover'),
        },
        {
          icon: Waypoints,
          href: '/waypoints',
          active: segments.includes('waypoints'),
          label: t('navigation.waypoints') || 'Waypoints',
        },
        ...(isAuthenticatedAccount
          ? [
              {
                icon: NotebookPen,
                href: '/scratchpad',
                active: segments.includes('scratchpad'),
                label: t('navigation.scratchpad') || 'Scratchpad',
              },
              {
                icon: Layers,
                href: '/batch-search',
                active: segments.includes('batch-search'),
                label: t('navigation.batchSearch') || 'Batch Search',
              },
              {
                icon: KeyRound,
                href: '/api-access',
                active: segments.includes('api-access'),
                label: t('navigation.apiAccess') || 'API Access',
              },
            ]
          : []),
        ...(isAdmin
          ? [
              {
                icon: LayoutGrid,
                href: '/statistics',
                active: segments.includes('statistics'),
                label: t('navigation.stats'),
              },
            ]
          : []),
        {
          icon: Folder,
          href: '/library',
          active: segments.includes('library'),
          label: t('navigation.library'),
        },
      ];

  return (
    <div>
      {/* Desktop Sidebar Rail */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:z-50 lg:flex lg:w-[72px] lg:flex-col border-r border-light-200 dark:border-[#221c16] bg-light-secondary dark:bg-[#090807] shadow-sm shadow-light-200/10 dark:shadow-black/40">
        {/* Top: Vane Logo & Brand (Fixed) */}
        <div className="shrink-0 flex flex-col items-center w-full pt-4 pb-2 px-2">
          <Link
            href="/"
            onClick={handleStartNewChat}
            title="Vane - Community"
            className="flex flex-col items-center justify-center p-1.5 rounded-xl hover:scale-105 transition-transform duration-200 text-center w-full group"
          >
            <VaneLogo size={28} />
            <span className="text-[10px] font-bold text-black dark:text-stone-100 mt-1 leading-tight tracking-tight">
              Vane
            </span>
            <span className="text-[7.5px] font-medium text-[#b8864d] tracking-wider uppercase -mt-0.5">
              Community
            </span>
          </Link>
        </div>

        {/* Scrollable Navigation Rail */}
        <div className="flex-1 w-full overflow-y-auto overflow-x-hidden px-2 py-1 min-h-0 space-y-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {!authRequired && (
            <>
              {/* New query button - also acts as Home */}
              <Link
                href="/"
                onClick={handleStartNewChat}
                title={
                  t('navigation.newQuery') ||
                  t('chat.startNewChat') ||
                  'New Query'
                }
                className={cn(
                  'flex flex-col items-center justify-center w-full py-2 px-1 rounded-xl transition duration-200 group shadow-sm active:scale-95',
                  isHomeActive
                    ? 'bg-gradient-to-b from-[#b8864d]/30 to-[#b8864d]/15 border border-[#b8864d]/70 text-black dark:text-[#f3d5ab] shadow-sm shadow-[#b8864d]/10'
                    : 'bg-gradient-to-b from-[#b8864d]/25 to-[#b8864d]/10 hover:from-[#b8864d]/35 hover:to-[#b8864d]/20 border border-[#b8864d]/40 hover:border-[#b8864d]/70 text-black dark:text-[#f3d5ab]',
                )}
              >
                <Plus
                  size={19}
                  className="group-hover:scale-110 transition-transform duration-200 text-[#b8864d]"
                />
                <span className="text-[9px] font-medium tracking-tight mt-1 text-center leading-tight">
                  {t('navigation.newQuery') ||
                    t('chat.startNewChat') ||
                    'New Query'}
                </span>
              </Link>

              {/* Navigation Links */}
              <VerticalIconContainer>
                {navLinks.map((link, i) => (
                  <Link
                    key={i}
                    href={link.href}
                    onClick={() => {
                      if (link.href === '/') {
                        handleStartNewChat();
                      }
                    }}
                    title={link.label}
                    className={cn(
                      'group relative flex flex-col items-center justify-center cursor-pointer w-full py-2 px-1 rounded-xl transition duration-200',
                      link.active
                        ? 'text-black dark:text-[#f3d5ab] bg-light-200 dark:bg-[#221c15] border border-transparent dark:border-[#382d20]'
                        : 'text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310]',
                    )}
                  >
                    <link.icon
                      size={20}
                      className={cn(
                        !link.active && 'group-hover:scale-110',
                        'transition-transform duration-200',
                      )}
                    />
                    {link.badge && (
                      <span className="absolute top-1 right-1 text-[7px] px-1 py-[1px] rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase leading-none">
                        {link.badge}
                      </span>
                    )}
                    <span className="text-[9px] font-medium tracking-tight mt-1 opacity-75 group-hover:opacity-100 transition-opacity text-center leading-tight">
                      {link.label}
                    </span>
                  </Link>
                ))}

                {/* Settings Item in rail */}
                {isAdmin ? (
                  <SettingsButton className="group relative flex flex-col items-center justify-center cursor-pointer w-full py-2 px-1 rounded-xl text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310] transition duration-200">
                    <Settings
                      size={20}
                      className="group-hover:scale-110 group-hover:rotate-45 transition-transform duration-200"
                    />
                    <span className="text-[9px] font-medium tracking-tight mt-1 opacity-75 group-hover:opacity-100 transition-opacity text-center leading-tight">
                      {t('navigation.settings')}
                    </span>
                  </SettingsButton>
                ) : !isGuestUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      toast.error(
                        t('auth.loginRequiredAdmin') ||
                          'Admin login required to access settings.',
                      );
                      setIsLoginOpen(true);
                    }}
                    title={t('navigation.settings')}
                    className="group relative flex flex-col items-center justify-center cursor-pointer w-full py-2 px-1 rounded-xl text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310] transition duration-200"
                  >
                    <Settings
                      size={20}
                      className="group-hover:scale-110 group-hover:rotate-45 transition-transform duration-200 opacity-60"
                    />
                    <span className="text-[9px] font-medium tracking-tight mt-1 opacity-75 group-hover:opacity-100 transition-opacity text-center leading-tight">
                      {t('navigation.settings')}
                    </span>
                  </button>
                ) : null}

                {/* Access Control Item in rail */}
                {isAdmin && (
                  <button
                    onClick={() => setIsAccessControlOpen(true)}
                    title={t('accessControl.title') || 'Access Control'}
                    className="group relative flex flex-col items-center justify-center cursor-pointer w-full py-2 px-1 rounded-xl text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310] transition duration-200"
                  >
                    <ShieldCheck
                      size={20}
                      className="group-hover:scale-110 text-[#b8864d] transition-transform duration-200"
                    />
                    <span className="text-[8.5px] font-medium tracking-tight mt-1 opacity-75 group-hover:opacity-100 transition-opacity text-center leading-tight">
                      {t('accessControl.navAccess') || 'Access'}
                    </span>
                  </button>
                )}

                {/* Queue Drawer Button in Rail */}
                {canViewQueue && (
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(new CustomEvent('open-queue-drawer'))
                    }
                    title={t('queue.title') || 'Model Task Queue'}
                    className="group relative flex flex-col items-center justify-center cursor-pointer w-full py-2 px-1 rounded-xl text-black/60 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310] transition duration-200"
                  >
                    <Layers
                      size={20}
                      className="group-hover:scale-110 transition-transform duration-200"
                    />
                    <span className="text-[9px] font-medium tracking-tight mt-1 opacity-75 group-hover:opacity-100 transition-opacity text-center leading-tight">
                      {t('queue.tabQueue') || 'Queue'}
                    </span>
                  </button>
                )}
              </VerticalIconContainer>
            </>
          )}
        </div>

        {/* User Profile / Auth button at bottom of rail (Fixed & Non-scrollable) */}
        <div className="shrink-0 flex flex-col items-center space-y-1.5 w-full py-3 px-2 border-t border-light-200/40 dark:border-[#1e1914]">
          <a
            href="https://github.com/akowynia/vane-community"
            target="_blank"
            rel="noopener noreferrer"
            title={t('common.githubReportIssue')}
            aria-label={t('common.githubReportIssue')}
            className="p-2 rounded-xl text-black/45 dark:text-stone-500 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310] transition"
          >
            <svg
              viewBox="0 0 24 24"
              width="17"
              height="17"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
            </svg>
          </a>
          <button
            onClick={() => setIsLoginOpen(true)}
            title={
              currentUser
                ? `${t('auth.loggedInAs') || 'Logged in as'}: ${currentUser.username} (${currentUser.role})`
                : t('auth.login') || 'Log in'
            }
            className="p-2 rounded-xl text-black/50 dark:text-stone-400 hover:text-black dark:hover:text-stone-100 hover:bg-light-200/60 dark:hover:bg-[#161310] transition"
          >
            <User size={18} className={currentUser ? 'text-[#b8864d]' : ''} />
          </button>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!authRequired && (
        <div className="fixed bottom-0 w-full z-50 flex flex-row items-center justify-around gap-x-2 bg-light-secondary/95 dark:bg-[#0c0a09]/95 backdrop-blur-lg border-t border-light-200 dark:border-[#221c16] px-3 py-3 shadow-sm lg:hidden overflow-x-auto">
          <Link
            href="/"
            onClick={handleStartNewChat}
            className={cn(
              'relative flex flex-col items-center space-y-1 text-center py-1 px-2 rounded-lg flex-1 min-w-[54px]',
              isHomeActive
                ? 'text-black dark:text-[#f3d5ab]'
                : 'text-black/60 dark:text-stone-400',
            )}
          >
            {isHomeActive && (
              <div className="absolute top-0 -mt-3 h-0.5 w-8 rounded-full bg-black dark:bg-[#b8864d]" />
            )}
            <Plus size={20} />
            <p className="text-[10px] font-medium leading-tight truncate">
              {t('navigation.newQuery') || 'New query'}
            </p>
          </Link>

          {navLinks.map((link, i) => (
            <Link
              href={link.href}
              key={i}
              className={cn(
                'relative flex flex-col items-center space-y-1 text-center py-1 px-2 rounded-lg flex-1 min-w-[54px]',
                link.active
                  ? 'text-black dark:text-[#f3d5ab]'
                  : 'text-black/60 dark:text-stone-400',
              )}
            >
              {link.active && (
                <div className="absolute top-0 -mt-3 h-0.5 w-8 rounded-full bg-black dark:bg-[#b8864d]" />
              )}
              <link.icon size={20} />
              {link.badge && (
                <span className="absolute top-0.5 right-1 text-[7px] px-1 py-[1px] rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold uppercase leading-none">
                  {link.badge}
                </span>
              )}
              <p className="text-[10px] font-medium leading-tight truncate">
                {link.label}
              </p>
            </Link>
          ))}

          {canViewQueue && (
            <button
              onClick={() =>
                window.dispatchEvent(new CustomEvent('open-queue-drawer'))
              }
              className="relative flex flex-col items-center space-y-1 text-center py-1 px-2 rounded-lg flex-1 min-w-[54px] text-black/60 dark:text-stone-400"
            >
              <Layers size={20} />
              <p className="text-[10px] font-medium leading-tight truncate">
                {t('queue.tabQueue') || 'Queue'}
              </p>
            </button>
          )}

          {isAdmin && (
            <button
              onClick={() => setIsAccessControlOpen(true)}
              className="relative flex flex-col items-center space-y-1 text-center py-1 px-2 rounded-lg flex-1 min-w-[54px] text-black/60 dark:text-stone-400"
            >
              <ShieldCheck size={20} className="text-[#b8864d]" />
              <p className="text-[10px] font-medium leading-tight truncate">
                {t('accessControl.navAccess') || 'Access'}
              </p>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsLoginOpen(true)}
            title={
              currentUser
                ? `${t('auth.loggedInAs') || 'Logged in as'}: ${currentUser.username} (${currentUser.role})`
                : t('auth.login') || 'Log in'
            }
            className="relative flex flex-col items-center space-y-1 text-center py-1 px-2 rounded-lg flex-1 min-w-[54px] text-black/60 dark:text-stone-400"
          >
            <User size={20} className={currentUser ? 'text-[#b8864d]' : ''} />
            <p className="text-[10px] font-medium leading-tight truncate">
              {currentUser ? currentUser.username : t('auth.login') || 'Log in'}
            </p>
          </button>
        </div>
      )}

      <Layout>
        {authRequired ? (
          <AuthGateScreen
            onLoginSuccess={fetchCurrentUser}
            hasAdminPassword={hasAdminPassword}
            hasEnvApiKey={hasEnvApiKey}
            instanceMode={instanceMode}
          />
        ) : (
          children
        )}
      </Layout>

      {canViewQueue && <QueueTrigger />}

      <AccessControlDialog
        isOpen={isAccessControlOpen}
        setIsOpen={setIsAccessControlOpen}
        initialTab={accessControlTab}
      />
      <LoginDialog
        isOpen={isLoginOpen}
        setIsOpen={setIsLoginOpen}
        currentUser={currentUser}
        onAuthChange={fetchCurrentUser}
        hasAdminPassword={hasAdminPassword}
        hasEnvApiKey={hasEnvApiKey}
        instanceMode={instanceMode}
      />
    </div>
  );
};

export default Sidebar;
