import { NextRequest } from 'next/server';
import configManager from '@/lib/config';
import { getTrustedClientIp } from '@/lib/security/clientIp';
import { AuthUser, resolveRequestUser } from '@/lib/security/rbac';

export interface DiscoverActor {
  user: AuthUser | null;
  persistentUserId: string | null;
  canPersist: boolean;
  rateLimitKey: string;
}

export const resolveDiscoverActor = async (
  req: NextRequest | Request,
): Promise<DiscoverActor> => {
  const user = await resolveRequestUser(req);
  const instanceMode = configManager.getConfig('instanceMode', 'single');

  const canPersist =
    instanceMode === 'single' || Boolean(user && user.role !== 'guest');

  const persistentUserId = canPersist ? user?.id || 'admin' : null;
  const trustedProxies = configManager.getConfig('network.trustedProxies', []);
  const clientIp =
    getTrustedClientIp(req, Array.isArray(trustedProxies) ? trustedProxies : [])
      .ip || 'anonymous';
  const rateLimitKey = persistentUserId || `anon:${clientIp}`;

  return {
    user,
    persistentUserId,
    canPersist,
    rateLimitKey,
  };
};
