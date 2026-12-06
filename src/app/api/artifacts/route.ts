export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { resolveRequestUser } from '@/lib/security/rbac';
import configManager from '@/lib/config';
import { listArtifactsForUser } from '@/lib/artifacts/service';

export const GET = async (req: Request) => {
  try {
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');

    if (instanceMode === 'multi' && !user) {
      return Response.json({ message: 'Login required.' }, { status: 401 });
    }

    const url = new URL(req.url);
    const kind = url.searchParams.get('kind');
    const mode = url.searchParams.get('mode');
    const search = (url.searchParams.get('q') || '').trim().toLowerCase();
    const chatId = url.searchParams.get('chatId');

    let items = await listArtifactsForUser({ user, instanceMode });

    if (kind && kind !== 'all') {
      items = items.filter((item) => item.kind === kind);
    }
    if (mode && mode !== 'all') {
      items = items.filter((item) => (item.mode || 'general') === mode);
    }
    if (chatId) {
      items = items.filter((item) => item.chatId === chatId);
    }
    if (search) {
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(search) ||
          (item.chatTitle && item.chatTitle.toLowerCase().includes(search)) ||
          item.content.toLowerCase().includes(search),
      );
    }

    return Response.json({ artifacts: items }, { status: 200 });
  } catch (err: any) {
    console.error('Error listing artifacts:', err);
    return Response.json(
      { message: err?.message || 'Failed to load artifacts.', artifacts: [] },
      { status: 500 },
    );
  }
};
