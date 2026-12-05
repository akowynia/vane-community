import configManager from '@/lib/config';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/security/rbac';

export const POST = async (req: NextRequest) => {
  try {
    if (configManager.isSetupComplete()) {
      const adminCheck = await requireAdmin(req);
      if (adminCheck instanceof NextResponse) {
        return adminCheck;
      }
    }

    configManager.markSetupComplete();

    return Response.json(
      {
        message: 'Setup marked as complete.',
      },
      {
        status: 200,
      },
    );
  } catch (err) {
    console.error('Error marking setup as complete: ', err);
    return Response.json(
      { message: 'An error has occurred.' },
      { status: 500 },
    );
  }
};
