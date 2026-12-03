import { Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

@Injectable()
export class MailService {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly frontendUrl: string;

  constructor() {
    const port = Number(requiredEnv('SMTP_PORT'));
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SMTP_PORT must be a valid port number');
    }

    this.from = requiredEnv('MAIL_FROM');

    // Validated once at startup, so a missing value can never produce a link
    // starting with "undefined/".
    this.frontendUrl = requiredEnv('FRONTEND_URL').replace(/\/+$/, '');
    try {
      new URL(this.frontendUrl);
    } catch {
      throw new Error('FRONTEND_URL must be a valid URL');
    }

    this.transporter = createTransport({
      host: requiredEnv('SMTP_HOST'),
      port,
      secure: port === 465, // implicit TLS
      requireTLS: port === 587, // never fall back to sending credentials in clear text
      auth: {
        user: requiredEnv('SMTP_USER'),
        pass: requiredEnv('SMTP_PASS'),
      },
      // Must stay below the 20 s transaction timeout in UsersService.issueResetLink,
      // otherwise a mail could still be sent after the transaction rolled back.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }

  async sendMail(
    to: string,
    subject: string,
    html: string,
    text: string,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject,
      html,
      text,
    });
  }

  async sendTemplatedMail(
    to: string,
    subject: string,
    title: string,
    message: string,
    token: string,
  ): Promise<void> {
    const link = `${this.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

    const safeTitle = this.escapeHtml(title);
    const safeMessage = this.escapeHtml(message).replace(/\n/g, '<br>');
    const safeLink = this.escapeHtml(link);

    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
  </head>
  <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.5;">
    <div style="max-width: 600px; margin: 0 auto; padding: 24px;">
      <h1>${safeTitle}</h1>
      <p>${safeMessage}</p>
      <p style="margin-top: 24px;">
        <a href="${safeLink}"
           style="display: inline-block; padding: 12px 24px; background-color: #007BFF; color: #fff; text-decoration: none; border-radius: 4px;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 12px; color: #666;">
        If the button does not work, copy this link into your browser:<br>
        ${safeLink}
      </p>
    </div>
  </body>
</html>`;

    const text = `${title}\n\n${message}\n\nReset your password: ${link}`;

    await this.sendMail(to, subject, html, text);
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}