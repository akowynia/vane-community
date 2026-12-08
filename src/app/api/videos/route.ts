import handleVideoSearch from '@/lib/agents/media/video';
import ModelRegistry from '@/lib/models/registry';
import { ModelWithProvider } from '@/lib/models/types';
import { NextRequest } from 'next/server';
import configManager from '@/lib/config';
import {
  resolveRequestUser,
  canAccessProvider,
  canAccessModel,
  enforceTokenQuota,
} from '@/lib/security/rbac';

interface VideoSearchBody {
  query: string;
  chatHistory: any[];
  chatModel: ModelWithProvider;
}

export const POST = async (req: Request) => {
  try {
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !user) {
      return Response.json(
        { message: 'Authentication required.', videos: [] },
        { status: 401 },
      );
    }

    const body: VideoSearchBody = await req.json();
    if (!body.chatModel?.key || !body.chatModel?.providerId) {
      return Response.json({ videos: [] }, { status: 200 });
    }

    if (user && user.role !== 'admin') {
      if (!canAccessProvider(user, body.chatModel.providerId)) {
        return Response.json(
          { message: 'You do not have permission to use this AI provider.' },
          { status: 403 },
        );
      }
      if (!canAccessModel(user, body.chatModel.key)) {
        return Response.json(
          { message: 'You do not have permission to use this AI model.' },
          { status: 403 },
        );
      }
      const quotaError = await enforceTokenQuota(user, body.chatModel.key);
      if (quotaError) {
        return quotaError;
      }
    }

    const registry = new ModelRegistry();

    const llm = await registry.loadChatModel(
      body.chatModel.providerId,
      body.chatModel.key,
    );

    const videos = await handleVideoSearch(
      {
        chatHistory: body.chatHistory.map(([role, content]) => ({
          role: role === 'human' ? 'user' : 'assistant',
          content,
        })),
        query: body.query,
      },
      llm,
    );

    return Response.json({ videos }, { status: 200 });
  } catch (err) {
    console.error('[Videos API] Error occurred while searching videos:', err);
    return Response.json(
      { message: 'An error occurred while searching videos', videos: [] },
      { status: 500 },
    );
  }
};
