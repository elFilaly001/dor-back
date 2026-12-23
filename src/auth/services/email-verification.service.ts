import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { translate } from '../../common/translate';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { AccountMailService } from './account-mail.service';
import { TokenService } from './token.service';
import { AttemptLimiter } from '../utils/attempt-limiter';
import { isPublicEmail } from '../utils/email-domain';

// Proving that a director owns their mailbox.
@Injectable()
export class EmailVerificationService {
  private readonly verifyMails = new AttemptLimiter(3, 60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly mails: AccountMailService,
  ) {}

  sendLink(userId: string, email: string): void {
    if (!this.verifyMails.hit(email)) return;

    const token = this.tokens.createEmailToken(userId, email);
    this.mails.sendInBackground(
      email,
      `/verify-email?token=${encodeURIComponent(token)}`,
      'verify',
    );
  }

  async verify(token: string, password: string) {
    const invalid = () =>
      new UnauthorizedException(translate('errors.VERIFICATION_LINK_INVALID'));

    let payload: { sub: string; email: string };
    try {
      payload = this.tokens.verifyEmailToken(token);
    } catch {
      throw invalid();
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: payload.sub,
        email: payload.email,
        role: 'DIR',
        // A link works once: after that the email is already verified.
        emailVerifiedAt: null,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true, email: true, businessId: true, passwordHash: true },
    });
    if (!user) throw invalid();

    // The mailbox owner must also know the password, or someone could register
    // with their email and have them confirm an account they do not control.
    if (!(await argon2.verify(user.passwordHash, password))) {
      throw new UnauthorizedException(
        translate('errors.VERIFICATION_PASSWORD_INVALID'),
      );
    }

    await this.prisma.$transaction((tx) => this.confirm(tx, user));

    const business = await this.prisma.business.findUnique({
      where: { id: user.businessId },
      select: { approvedAt: true },
    });
    const approved = Boolean(business?.approvedAt);

    return {
      approved,
      message: translate(
        approved
          ? 'messages.EMAIL_VERIFIED'
          : 'messages.EMAIL_VERIFIED_PENDING',
      ),
    };
  }

  // The director has proved they own the mailbox.
  async confirm(
    tx: Prisma.TransactionClient,
    user: { id: string; email: string; businessId: string },
  ): Promise<void> {
    const { count } = await tx.user.updateMany({
      where: { id: user.id, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });

    // Only the first time, so an old link cannot undo an approval removed by hand.
    if (count === 1 && isPublicEmail(user.email)) {
      await tx.business.updateMany({
        where: { id: user.businessId, approvedAt: null },
        data: { approvedAt: new Date() },
      });
    }
  }
}
