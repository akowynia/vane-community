export const dynamic = 'force-dynamic';

import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import './globals.css';
import { cn } from '@/lib/utils';
import Sidebar from '@/components/Sidebar';
import { Toaster } from 'sonner';
import ThemeProvider from '@/components/theme/Provider';
import configManager from '@/lib/config';
import { verifySessionToken } from '@/lib/security/token';
import { isSetupRequestAuthorized } from '@/lib/security/setupToken';
import {
  getExpectedApiKey,
  getTrustedClientIp,
  isApiKeyAuthorized,
  isLoopbackIp,
} from '@/lib/security/clientIp';
import { ensureNetworkUnlockTokenLogged } from '@/lib/security/networkUnlockToken';
import SetupWizard from '@/components/Setup/SetupWizard';
import NetworkLockGate from '@/components/Auth/NetworkLockGate';
import { ChatProvider } from '@/lib/hooks/useChat';
import { I18nProvider } from '@/lib/i18n';
import { BatchSearchProvider } from '@/lib/batch-search/context';
import { BatchFloatingStatus } from '@/components/BatchSearch/BatchFloatingStatus';
import BatchSearchModal from '@/components/BatchSearch/BatchSearchModal';

export const metadata: Metadata = {
  title: 'Vane-Community - Direct your curiosity',
  description: 'Vane-Community is an AI powered answering engine.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const setupComplete = configManager.isSetupComplete();

  let initialSetupAuthorized = true;
  let initialAuthRequired = false;
  let isNetworkLocked = false;
  let hasAdminPassword = false;
  let hasEnvApiKey = false;

  if (!setupComplete) {
    const reqHeaders = await headers();
    const trustedProxies = configManager.getConfig(
      'network.trustedProxies',
      [],
    );
    initialSetupAuthorized = isSetupRequestAuthorized(
      reqHeaders,
      Array.isArray(trustedProxies) ? trustedProxies : [],
    );
  } else {
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    const exposeToNetwork = configManager.getConfig(
      'network.exposeToNetwork',
      false,
    );
    const allowGuestAccess = configManager.getConfig(
      'guestSettings.allowGuestAccess',
      false,
    );

    if (instanceMode === 'single') {
      const reqHeaders = await headers();
      const trustedProxies = configManager.getConfig(
        'network.trustedProxies',
        [],
      );
      const clientInfo = getTrustedClientIp(
        reqHeaders,
        Array.isArray(trustedProxies) ? trustedProxies : [],
      );
      const isLocal = !clientInfo.isTrustedProxy && isLoopbackIp(clientInfo.ip);

      if (!isLocal) {
        if (!exposeToNetwork) {
          isNetworkLocked = true;
          hasAdminPassword = Boolean(
            configManager.getConfig('auth.adminPasswordHash'),
          );
          hasEnvApiKey = Boolean(getExpectedApiKey());
          ensureNetworkUnlockTokenLogged();
        } else {
          const cookieStore = await cookies();
          const token = cookieStore.get('vane_session')?.value;
          const payload = token ? await verifySessionToken(token) : null;
          const expectedKey = getExpectedApiKey();
          const hasAuthorizedApiKey = expectedKey
            ? isApiKeyAuthorized(reqHeaders, expectedKey)
            : false;
          if (
            (!payload?.userId || payload.role !== 'admin') &&
            !hasAuthorizedApiKey
          ) {
            initialAuthRequired = true;
          }
        }
      }
    } else if (instanceMode === 'multi' && !allowGuestAccess) {
      const cookieStore = await cookies();
      const token = cookieStore.get('vane_session')?.value;
      const payload = token ? await verifySessionToken(token) : null;
      if (!payload?.userId) {
        initialAuthRequired = true;
      }
    }
  }

  return (
    <html className="h-full" lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Montserrat:wght@300;400;500;700&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var t = localStorage.getItem('theme') || 'dark';
                  var isLight = t === 'light' || t === 'vintage-paper';
                  var el = document.documentElement;
                  if (isLight) {
                    el.classList.remove('dark');
                    el.classList.add('light');
                  } else {
                    el.classList.add('dark');
                    el.classList.remove('light');
                  }
                  el.classList.add(t);
                  el.setAttribute('data-theme', t);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body
        className={cn(
          'h-full antialiased bg-light-primary dark:bg-dark-primary text-black dark:text-white transition-colors duration-200 font-sans',
        )}
      >
        <ThemeProvider>
          <I18nProvider>
            {!setupComplete ? (
              <SetupWizard
                configSections={configManager.getUIConfigSections()}
                initialSetupAuthorized={initialSetupAuthorized}
              />
            ) : isNetworkLocked ? (
              <NetworkLockGate
                hasAdminPassword={hasAdminPassword}
                hasEnvApiKey={hasEnvApiKey}
              />
            ) : (
              <ChatProvider>
                <BatchSearchProvider>
                  <Sidebar initialAuthRequired={initialAuthRequired}>
                    {children}
                  </Sidebar>
                  <BatchFloatingStatus />
                  <BatchSearchModal />
                </BatchSearchProvider>
              </ChatProvider>
            )}
            <Toaster
              toastOptions={{
                unstyled: true,
                classNames: {
                  toast:
                    'bg-light-secondary dark:bg-dark-secondary dark:text-white/70 text-black-70 rounded-lg p-4 flex flex-row items-center space-x-2',
                },
              }}
            />
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
