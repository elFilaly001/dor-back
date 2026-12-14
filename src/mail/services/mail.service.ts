import { Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { renderActionEmail, type ActionEmail } from '../templates/action-email';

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
      // Must stay below the 20 s transaction timeout in PasswordService.issueLink,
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

  // An email with one button that opens a page of the frontend.
  async sendTemplatedMail(
    to: string,
    path: string,
    content: ActionEmail,
  ): Promise<void> {
    const link = `${this.frontendUrl}${path}`;
    const { html, text } = renderActionEmail(content, link);

    await this.sendMail(to, content.subject, html, text);
  }
}
