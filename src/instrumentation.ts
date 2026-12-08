export const register = async () => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { installSocketIpCapture } = await import('./lib/security/clientIp');
    installSocketIpCapture();

    try {
      console.log('Running database migrations...');
      await import('./lib/db/migrate');
      console.log('Database migrations completed successfully');
    } catch (error) {
      console.error('Failed to run database migrations:', error);
    }

    await import('./lib/config/index');

    const { ensureSetupTokenLogged } =
      await import('./lib/security/setupToken');
    ensureSetupTokenLogged();

    const { ensureNetworkUnlockTokenLogged } =
      await import('./lib/security/networkUnlockToken');
    ensureNetworkUnlockTokenLogged();

    try {
      const { startCronScheduler } = await import('./lib/cron/scheduler');
      startCronScheduler();
    } catch (cronErr) {
      console.error('Failed to start cron scheduler:', cronErr);
    }
  }
};
