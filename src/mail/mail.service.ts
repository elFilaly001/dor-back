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

  // An email with one button that opens the choose-a-password page.
  async sendTemplatedMail(
    to: string,
    token: string,
    content: {
      subject: string;
      title: string;
      body: string;
      button: string;
      fallback: string;
      textPrefix: string;
      lang?: string;
    },
  ): Promise<void> {
    const link = `${this.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

    const safeTitle = this.escapeHtml(content.title);
    const safeMessage = this.escapeHtml(content.body).replace(/\n/g, '<br>');
    const safeButton = this.escapeHtml(content.button);
    const safeFallback = this.escapeHtml(content.fallback);
    const safeLink = this.escapeHtml(link);

    // The language can come from the request, so only known values are used.
    const code = content.lang?.slice(0, 2);
    const lang = code === 'ar' || code === 'fr' ? code : 'en';
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const align = lang === 'ar' ? 'right' : 'left';

    // Mail clients ignore much of CSS, hence the tables and inline styles.
    // Colors match the frontend theme.
    const font = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
    const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4ec;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeMessage}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4ec">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="${dir}"
                 style="max-width:480px;background-color:#ffffff;border:1px solid #e3e3d5;border-radius:16px;">
            <tr>
              <td align="${align}" bgcolor="#234c3c" style="padding:22px 32px;border-radius:15px 15px 0 0;">
                <span dir="ltr" style="${font}font-size:28px;font-weight:700;letter-spacing:-1.5px;color:#ffffff;">dor</span>
              </td>
            </tr>
            <tr>
              <td align="${align}" style="padding:32px;${font}text-align:${align};">
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.35;color:#17251d;">${safeTitle}</h1>
                <p style="margin:0 0 28px;font-size:15px;line-height:1.65;color:#4d5c53;">${safeMessage}</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td bgcolor="#234c3c" style="border-radius:10px;">
                      <a href="${safeLink}" target="_blank"
                         style="display:inline-block;padding:14px 28px;${font}font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${safeButton}</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="${align}" style="padding:20px 32px 26px;border-top:1px solid #ecece0;${font}text-align:${align};">
                <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#728077;">${safeFallback}</p>
                <p dir="ltr" style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;text-align:${align};">
                  <a href="${safeLink}" style="color:#2f6b4f;">${safeLink}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

    const text = `${content.title}\n\n${content.body}\n\n${content.textPrefix} ${link}`;

    await this.sendMail(to, content.subject, html, text);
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