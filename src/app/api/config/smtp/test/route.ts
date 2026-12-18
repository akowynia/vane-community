export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/security/rbac';
import { sendEmail } from '@/lib/security/email';

const TestEmailSchema = z.object({
  to: z.string().min(3).max(255),
});

export const POST = async (req: NextRequest) => {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) {
    return adminCheck;
  }

  try {
    const rawBody = await req.json().catch(() => ({}));
    const parsed = TestEmailSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { message: 'A recipient email address is required.' },
        { status: 400 },
      );
    }

    const result = await sendEmail({
      to: parsed.data.to.trim(),
      subject: 'Vane SMTP test',
      text: 'This is a test email from your Vane instance. SMTP is configured correctly.',
    });

    if (!result.sent) {
      return NextResponse.json(
        { message: result.error || 'Failed to send the test email.' },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { message: 'Test email sent successfully.' },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error sending test email:', err);
    return NextResponse.json(
      { message: 'Failed to send the test email.' },
      { status: 500 },
    );
  }
};
