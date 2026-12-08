import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { constantTimeCompare, getExpectedApiKey } from './clientIp';

const PHASE_PRODUCTION_BUILD = 'phase-production-build';

const globalForNetworkUnlock = globalThis as typeof globalThis & {
  __vaneNetworkUnlockToken?: string;
  __vaneNetworkUnlockTokenLogged?: boolean;
};

function getNetworkUnlockTokenPath(): string {
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  return path.join(path.resolve(dataDir), 'network-unlock.token');
}

function getConfigStateFromDisk(): {
  setupComplete: boolean;
  instanceMode: 'single' | 'multi';
  exposeToNetwork: boolean;
} {
  try {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
    const configPath = path.join(path.resolve(dataDir), 'config.json');
    if (!fs.existsSync(configPath)) {
      return {
        setupComplete: false,
        instanceMode: 'single',
        exposeToNetwork: false,
      };
    }
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    return {
      setupComplete: Boolean(parsed?.setupComplete),
      instanceMode: parsed?.instanceMode === 'multi' ? 'multi' : 'single',
      exposeToNetwork: Boolean(parsed?.network?.exposeToNetwork),
    };
  } catch {
    return {
      setupComplete: false,
      instanceMode: 'single',
      exposeToNetwork: false,
    };
  }
}

function isNetworkUnlockApplicable(): boolean {
  const state = getConfigStateFromDisk();
  return (
    state.setupComplete &&
    state.instanceMode === 'single' &&
    !state.exposeToNetwork
  );
}

/**
 * Get or lazily generate the one-time network recovery unlock token for
 * single-user instances where setup is complete but network exposure is off.
 */
export function getOrCreateNetworkUnlockToken(): string | null {
  if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) {
    return null;
  }

  const envToken = process.env.NETWORK_UNLOCK_TOKEN?.trim();
  if (envToken) {
    return envToken;
  }

  if (!isNetworkUnlockApplicable()) {
    return null;
  }

  if (globalForNetworkUnlock.__vaneNetworkUnlockToken) {
    return globalForNetworkUnlock.__vaneNetworkUnlockToken;
  }

  const tokenPath = getNetworkUnlockTokenPath();
  const dir = path.dirname(tokenPath);
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // Ignore directory creation failure and fall back to memory
    }
  }

  if (fs.existsSync(tokenPath)) {
    try {
      const existing = fs.readFileSync(tokenPath, 'utf-8').trim();
      if (existing.length >= 16) {
        globalForNetworkUnlock.__vaneNetworkUnlockToken = existing;
        return existing;
      }
    } catch {
      // Regenerate if unreadable
    }
  }

  const generated = crypto.randomBytes(16).toString('hex');
  try {
    fs.writeFileSync(tokenPath, generated, { mode: 0o600 });
    try {
      fs.chmodSync(tokenPath, 0o600);
    } catch {
      // Ignore on platforms without POSIX chmod
    }
  } catch (err) {
    console.warn(
      '[SECURITY] Failed to persist network unlock token file:',
      err,
    );
  }

  globalForNetworkUnlock.__vaneNetworkUnlockToken = generated;
  return generated;
}

/**
 * Log the one-time network unlock token once when running a single-user
 * instance with network exposure disabled and no global API_KEY configured.
 */
export function ensureNetworkUnlockTokenLogged(): void {
  if (
    process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD ||
    globalForNetworkUnlock.__vaneNetworkUnlockTokenLogged ||
    !isNetworkUnlockApplicable() ||
    getExpectedApiKey()
  ) {
    return;
  }

  const token = getOrCreateNetworkUnlockToken();
  if (token) {
    globalForNetworkUnlock.__vaneNetworkUnlockTokenLogged = true;
    console.log(
      `\n[SECURITY] Network exposure is disabled in Single-User mode. Non-loopback access (including Docker bridge or reverse proxies) requires unlocking with API_KEY or NETWORK_UNLOCK_TOKEN:\n[SECURITY] NETWORK_UNLOCK_TOKEN=${token}\n`,
    );
  }
}

/**
 * Verify a candidate unlock token against the global API key or active network unlock token.
 */
export function verifyNetworkUnlockSecret(candidate: string): boolean {
  const trimmed = (candidate || '').trim();
  if (!trimmed) return false;

  const expectedApiKey = getExpectedApiKey();
  if (expectedApiKey && constantTimeCompare(trimmed, expectedApiKey)) {
    return true;
  }

  const unlockToken = getOrCreateNetworkUnlockToken();
  if (unlockToken && constantTimeCompare(trimmed, unlockToken)) {
    return true;
  }

  return false;
}

/**
 * Remove the persisted one-time network unlock token after exposure is enabled.
 */
export function clearNetworkUnlockToken(): void {
  globalForNetworkUnlock.__vaneNetworkUnlockToken = undefined;
  globalForNetworkUnlock.__vaneNetworkUnlockTokenLogged = false;
  try {
    const tokenPath = getNetworkUnlockTokenPath();
    if (fs.existsSync(tokenPath)) {
      fs.unlinkSync(tokenPath);
    }
  } catch {
    // Best-effort cleanup
  }
}
