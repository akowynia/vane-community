export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import configManager from '@/lib/config';
import { requireAdmin } from '@/lib/security/rbac';
import { validateSmtpHost } from '@/lib/security/ssrf';
import { isSmtpConfigured } from '@/lib/security/email';

const SmtpSettingsSchema = z.object({
  host: z.string().max(255).default(''),
  port: z.coerce.number().int().min(1).max(65535).default(587),
  encryption: z.enum(['none', 'starttls', 'tls']).default('starttls'),
  allowSelfSigned: z.boolean().optional().default(false),
  username: z.string().max(255).default(''),
  password: z.string().max(512).optional(),
  fromAddress: z.string().max(255).default(''),
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const GET = async (req: NextRequest) => {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) {
    return adminCheck;
  }

  try {
    const smtp = configManager.getConfig('smtp', {}) || {};

    return NextResponse.json(
      {
        smtp: {
          host: smtp.host || '',
          port: smtp.port || 587,
          encryption: smtp.encryption || 'starttls',
          allowSelfSigned: Boolean(smtp.allowSelfSigned),
          username: smtp.username || '',
          fromAddress: smtp.fromAddress || '',
          hasPassword: Boolean(smtp.password),
        },
        configured: isSmtpConfigured(),
      },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error fetching SMTP settings:', err);
    return NextResponse.json(
      { message: 'Failed to fetch SMTP settings.' },
      { status: 500 },
    );
  }
};

export const POST = async (req: NextRequest) => {
  const adminCheck = await requireAdmin(req);
  if (adminCheck instanceof NextResponse) {
    return adminCheck;
  }

  try {
    const rawBody = await req.json().catch(() => ({}));
    const parsed = SmtpSettingsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { message: 'Invalid SMTP settings payload.' },
        { status: 400 },
      );
    }

    const {
      host,
      port,
      encryption,
      allowSelfSigned,
      username,
      password,
      fromAddress,
    } = parsed.data;

    const trimmedHost = host.trim();
    const trimmedFrom = fromAddress.trim();

    if (!trimmedHost) {
      // Empty host clears the SMTP configuration entirely
      configManager.setSmtpSettings({
        host: '',
        port,
        encryption,
        username,
        fromAddress: '',
      });
      return NextResponse.json(
        { message: 'SMTP settings cleared.', configured: false },
        { status: 200 },
      );
    }

    const hostCheck = validateSmtpHost(trimmedHost);
    if (!hostCheck.valid) {
      return NextResponse.json(
        { message: `SSRF Protection: ${hostCheck.reason}` },
        { status: 400 },
      );
    }

    if (!trimmedFrom || !EMAIL_PATTERN.test(trimmedFrom)) {
      return NextResponse.json(
        { message: 'A valid sender email address is required.' },
        { status: 400 },
      );
    }

    configManager.setSmtpSettings({
      host: trimmedHost,
      port,
      encryption,
      allowSelfSigned,
      username,
      password: password || '',
      fromAddress: trimmedFrom,
    });

    return NextResponse.json(
      { message: 'SMTP settings saved.', configured: isSmtpConfigured() },
      { status: 200 },
    );
  } catch (err: any) {
    console.error('Error saving SMTP settings:', err);
    return NextResponse.json(
      { message: err.message || 'Failed to save SMTP settings.' },
      { status: 500 },
    );
  }
};
