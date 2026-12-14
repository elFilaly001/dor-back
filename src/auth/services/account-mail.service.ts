import { Injectable, Logger } from '@nestjs/common';
import { I18nContext } from 'nestjs-i18n';
import { translate } from '../../common/translate';
import { MailService } from '../../mail/services/mail.service';

// Each kind has its own <kind>Subject, <kind>Title... keys in i18n/*/emails.json.
export type AccountMail = 'verify' | 'exists' | 'reset' | 'invite';

// The emails about an account, in the language of the current request.
@Injectable()
export class AccountMailService {
  private readonly logger = new Logger(AccountMailService.name);

  constructor(private readonly mailService: MailService) {}

  send(to: string, path: string, kind: AccountMail): Promise<void> {
    const text = (part: string) => translate(`emails.${kind}${part}`);

    return this.mailService.sendTemplatedMail(to, path, {
      subject: text('Subject'),
      title: text('Title'),
      body: text('Body'),
      button: text('Button'),
      fallback: translate('emails.resetFallback'),
      textPrefix: text('TextPrefix'),
      lang: I18nContext.current()?.lang,
    });
  }

  // The caller does not wait, so the response time says nothing about the mail.
  sendInBackground(to: string, path: string, kind: AccountMail): void {
    this.logFailure(kind, this.send(to, path, kind));
  }

  logFailure(kind: AccountMail, work: Promise<unknown>): void {
    void work.catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`${kind} email failed: ${message}`);
    });
  }
}
