/**
 * SMTP email service for sending registration / password-reset verification codes.
 *
 * Transport selection:
 * - When SMTP env vars are configured (SMTP_HOST + SMTP_USER + SMTP_PASS), a real
 *   nodemailer transport is used.
 * - Otherwise a console/mock transport is used: the email (recipient, subject, code)
 *   is logged to the server console instead of being sent. This lets the app run
 *   locally with zero SMTP configuration.
 *
 * All SMTP credentials are read from environment variables — nothing is hardcoded.
 *   SMTP_HOST  - SMTP server host (e.g. smtp.example.com)
 *   SMTP_PORT  - SMTP server port (default 465)
 *   SMTP_USER  - SMTP auth username
 *   SMTP_PASS  - SMTP auth password
 *   SMTP_FROM  - sender address (defaults to SMTP_USER)
 */

import { getLogger } from '@/lib/log/app-logger';
import nodemailer from 'nodemailer';

const APP_NAME = process.env.APP_NAME || 'Data Canvas';

/**
 * Whether real SMTP is configured. When false, the mock transport is used.
 */
export function isSmtpConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getSmtpConfig() {
  const port = Number.parseInt(process.env.SMTP_PORT || '465', 10);
  return {
    host: process.env.SMTP_HOST || '',
    port,
    secure: port === 465, // implicit TLS for 465, STARTTLS otherwise
    auth: {
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },
  };
}

function getSenderAddress(): string {
  return process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@example.com';
}

// Singleton transporter (connection pool reuse).
let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport(getSmtpConfig());
  }
  return transporter;
}

/**
 * Verification code email HTML template.
 */
function buildVerificationEmailHtml(code: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
    <tr>
      <td style="height:4px;background:linear-gradient(to right,#3b82f6,#06b6d4,#10b981);"></td>
    </tr>
    <tr>
      <td style="padding:32px 32px 24px;">
        <h2 style="margin:0 0 8px;font-size:20px;color:#1e293b;">邮箱验证码</h2>
        <p style="margin:0 0 24px;font-size:14px;color:#64748b;">请使用以下验证码完成验证：</p>
        <div style="text-align:center;padding:20px;background:#f8fafc;border-radius:8px;margin-bottom:24px;">
          <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#0891b2;">${code}</span>
        </div>
        <p style="margin:0;font-size:13px;color:#94a3b8;">验证码 5 分钟内有效，请勿转发给他人。</p>
        <p style="margin:8px 0 0;font-size:13px;color:#94a3b8;">如非本人操作，请忽略此邮件。</p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #f1f5f9;">
        <p style="margin:0;font-size:12px;color:#cbd5e1;text-align:center;">${APP_NAME}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildSubject(code: string): string {
  return `${APP_NAME} 验证码：${code}`;
}

/**
 * Mock "send": log the email + code to the server console instead of sending.
 * Used when SMTP env is not configured so the app runs locally with no real SMTP.
 */
function mockSend(to: string, code: string): boolean {
  getLogger().info(
    `[EmailService][MOCK] SMTP not configured — verification email NOT sent.\n` +
      `  to:      ${to}\n` +
      `  subject: ${buildSubject(code)}\n` +
      `  code:    ${code}\n` +
      `  (Set SMTP_HOST / SMTP_USER / SMTP_PASS to enable real delivery.)`,
  );
  return true;
}

/**
 * Send a verification code email.
 * @returns true on success, false on failure.
 *
 * When SMTP is not configured, falls back to the mock transport (always succeeds
 * and logs the code to the server console).
 */
export async function sendVerificationEmail(to: string, code: string): Promise<boolean> {
  if (!isSmtpConfigured()) {
    return mockSend(to, code);
  }

  const mailOptions = {
    from: getSenderAddress(),
    to,
    subject: buildSubject(code),
    html: buildVerificationEmailHtml(code),
  };

  try {
    await getTransporter().sendMail(mailOptions);
    return true;
  } catch (error) {
    getLogger().error('[EmailService] Failed to send email:', error);
    // Retry once with a fresh transporter in case the connection dropped.
    try {
      transporter = null;
      await getTransporter().sendMail(mailOptions);
      return true;
    } catch (retryError) {
      getLogger().error('[EmailService] Retry failed:', retryError);
      return false;
    }
  }
}
