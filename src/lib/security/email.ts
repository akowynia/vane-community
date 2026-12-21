import nodemailer from 'nodemailer';
import configManager from '@/lib/config';
import vault from './vault';
import { validateSmtpHost } from './ssrf';

export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendEmailResult {
  sent: boolean;
  error?: string;
}

export interface SmtpSettings {
  host?: string;
  port?: number;
  encryption?: 'none' | 'starttls' | 'tls';
  allowSelfSigned?: boolean;
  username?: string;
  password?: string;
  fromAddress?: string;
}

/**
 * Whether a usable SMTP relay is configured (host + port + sender address).
 */
export function isSmtpConfigured(): boolean {
  const smtp = configManager.getConfig('smtp', {}) as SmtpSettings;
  return Boolean(
    smtp &&
    smtp.host &&
    smtp.host.trim() !== '' &&
    smtp.port &&
    smtp.fromAddress &&
    smtp.fromAddress.trim() !== '',
  );
}

/**
 * Build a nodemailer transport from the stored SMTP configuration.
 * The stored password stays encrypted (enc:v1:...) at rest and is decrypted only here.
 */
function buildTransport() {
  const smtp = configManager.getConfig('smtp', {}) as SmtpSettings;
  const host = (smtp.host || '').trim();
  const port = Number(smtp.port) || 25;
  const encryption = smtp.encryption || 'starttls';
  const allowSelfSigned = Boolean(smtp.allowSelfSigned);

  const hostCheck = validateSmtpHost(host);
  if (!hostCheck.valid) {
    throw new Error(`SSRF Protection: ${hostCheck.reason}`);
  }

  const username = (smtp.username || '').trim();
  const passwordEncrypted = smtp.password || '';
  const password = vault.isEncrypted(passwordEncrypted)
    ? vault.decrypt(passwordEncrypted)
    : passwordEncrypted;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: encryption === 'tls',
    requireTLS: encryption === 'starttls',
    ignoreTLS: encryption === 'none',
    tls:
      encryption !== 'none' && allowSelfSigned
        ? { rejectUnauthorized: false }
        : undefined,
    auth: username && password ? { user: username, pass: password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return { transporter, from: (smtp.fromAddress || '').trim() };
}

/**
 * Send an email through the configured SMTP relay.
 * Returns a structured result instead of throwing so API routes can respond cleanly.
 */
export async function sendEmail(
  options: SendEmailOptions,
): Promise<SendEmailResult> {
  if (!isSmtpConfigured()) {
    return {
      sent: false,
      error: 'SMTP is not configured. Set it up in Access Control first.',
    };
  }

  try {
    const { transporter, from } = buildTransport();
    await transporter.sendMail({
      from,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
    transporter.close();
    return { sent: true };
  } catch (err: any) {
    console.error('Failed to send email:', err?.message || err);
    return {
      sent: false,
      error: err?.message || 'Failed to send the email.',
    };
  }
}
