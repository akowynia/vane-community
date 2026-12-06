import configManager from '@/lib/config';
import { NextRequest, NextResponse } from 'next/server';
import { requireSetupOrAdmin } from '@/lib/security/rbac';
import { SETUP_TOKEN_COOKIE } from '@/lib/security/setupToken';

export const POST = async (req: NextRequest) => {
  try {
    const authCheck = await requireSetupOrAdmin(req);
    if (authCheck instanceof NextResponse) {
      return authCheck;
    }

    configManager.markSetupComplete();

    const response = NextResponse.json(
      {
        message: 'Setup marked as complete.',
      },
      {
        status: 200,
      },
    );
    response.cookies.delete(SETUP_TOKEN_COOKIE);
    return response;
  } catch (err) {
    console.error('Error marking setup as complete: ', err);
    return Response.json(
      { message: 'An error has occurred.' },
      { status: 500 },
    );
  }
};
