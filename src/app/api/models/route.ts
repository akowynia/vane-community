import ModelRegistry from '@/lib/models/registry';
import { NextRequest } from 'next/server';
import configManager from '@/lib/config';
import {
  resolveRequestUser,
  canAccessProvider,
  canAccessModel,
} from '@/lib/security/rbac';

export const dynamic = 'force-dynamic';

export const GET = async (req: NextRequest) => {
  try {
    const user = await resolveRequestUser(req);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (configManager.isSetupComplete() && instanceMode === 'multi' && !user) {
      return Response.json(
        {
          message: 'Authentication required.',
          providers: [],
          chatModelProviders: {},
          embeddingModelProviders: {},
        },
        { status: 401 },
      );
    }

    const registry = new ModelRegistry();
    const activeProviders = await registry.getActiveProviders();

    let filteredProviders = (activeProviders || []).filter((p) => {
      return (
        p &&
        Array.isArray(p.chatModels) &&
        !p.chatModels.some((m) => m && m.key === 'error')
      );
    });

    const disabledModels: string[] =
      configManager.getConfig('disabledModels', []) || [];
    if (disabledModels.length > 0) {
      filteredProviders = filteredProviders
        .map((p) => ({
          ...p,
          chatModels: (p.chatModels || []).filter(
            (m) => !disabledModels.includes(m.key),
          ),
          embeddingModels: (p.embeddingModels || []).filter(
            (m) => !disabledModels.includes(m.key),
          ),
        }))
        .filter((p) => p.chatModels.length > 0 || p.embeddingModels.length > 0);
    }

    if (user && user.role !== 'admin') {
      filteredProviders = filteredProviders
        .filter(
          (p) =>
            canAccessProvider(user, p.id) ||
            (p.type ? canAccessProvider(user, p.type) : false),
        )
        .map((p) => ({
          ...p,
          chatModels: (p.chatModels || []).filter((m) =>
            canAccessModel(user, m.key),
          ),
          embeddingModels: (p.embeddingModels || []).filter((m) =>
            canAccessModel(user, m.key),
          ),
        }))
        .filter((p) => p.chatModels.length > 0 || p.embeddingModels.length > 0);
    }

    const chatModelProviders: Record<string, Record<string, string>> = {};
    const embeddingModelProviders: Record<string, Record<string, string>> = {};

    for (const provider of filteredProviders) {
      const providerKey = provider.type || provider.name.toLowerCase();

      if (!chatModelProviders[providerKey]) {
        chatModelProviders[providerKey] = {};
      }
      for (const model of provider.chatModels) {
        chatModelProviders[providerKey][model.key] = model.name;
      }

      if (!embeddingModelProviders[providerKey]) {
        embeddingModelProviders[providerKey] = {};
      }
      for (const model of provider.embeddingModels) {
        embeddingModelProviders[providerKey][model.key] = model.name;
      }
    }

    return Response.json(
      {
        providers: filteredProviders,
        chatModelProviders,
        embeddingModelProviders,
      },
      {
        status: 200,
      },
    );
  } catch (err: any) {
    console.error('An error occurred in /api/models route:', err);
    return Response.json(
      {
        message: err?.message || 'Failed to fetch models.',
        chatModelProviders: {},
        embeddingModelProviders: {},
      },
      {
        status: 500,
      },
    );
  }
};
