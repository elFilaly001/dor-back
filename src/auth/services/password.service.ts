import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { translate } from '../../common/translate';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ConnectionService } from '../../realtime/services/connection.service';
import { AccountMailService } from './account-mail.service';
import {
  RequestForgotPasswordDto,
  ResetPasswordDto,
} from '../DTO/ForgotPassword.dto';
import { EmailVerificationService } from './email-verification.service';
import { AttemptLimiter } from '../utils/attempt-limiter';
import { normalizeEmail } from '../utils/normalize';
import { decodeResetToken, encodeResetToken } from '../utils/reset-token.util';

const RESET_TTL_MS = 10 * 60 * 1000; // 10 minutes
const INVITE_TTL_MS = 30 * 60 * 1000; // 30 minutes, after that the director sets a password

// 'reset' is for forgot password, 'invite' for a newly created employee.
type PasswordLink = 'reset' | 'invite';

// Choosing a new password through a single-use link.
@Injectable()
export class PasswordService {
  private readonly resetMails = new AttemptLimiter(3, 60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: EmailVerificationService,
    private readonly mails: AccountMailService,
    private readonly connections: ConnectionService,
  ) {}

  async forgot(data: RequestForgotPasswordDto) {
    const generic = { message: translate('messages.RESET_REQUESTED') };

    const user = await this.prisma.user.findFirst({
      where: {
        email: normalizeEmail(data.email),
        role: 'DIR',
        isActive: true,
        deletedAt: null,
        business: {
          is: { name: data.BusinessName, phone: data.Businessphone },
        },
      },
      select: { id: true, email: true },
    });

    // Over the limit looks the same as success.
    if (!user || !this.resetMails.hit(user.email)) return generic;

    this.sendLink(user, 'reset');

    return generic;
  }

  // Does not make the caller wait.
  sendLink(user: { id: string; email: string }, kind: PasswordLink): void {
    this.mails.logFailure(kind, this.issueLink(user, kind));
  }

  private async issueLink(
    user: { id: string; email: string },
    kind: PasswordLink,
  ) {
    const secret = randomBytes(32).toString('base64url');
    const tokenHash = await argon2.hash(secret);
    const ttl = kind === 'invite' ? INVITE_TTL_MS : RESET_TTL_MS;
    const expiresAt = new Date(Date.now() + ttl);

    // The mail is sent inside, so a failed mail leaves the old link in place.
    await this.prisma.$transaction(
      async (tx) => {
        const row = await tx.passwordResetToken.upsert({
          where: { userId: user.id },
          create: { userId: user.id, tokenHash, expiresAt },
          update: { tokenHash, expiresAt, createdAt: new Date() },
        });

        const token = encodeResetToken(row.id, secret);
        const path = `/reset-password?token=${encodeURIComponent(token)}`;
        await this.mails.send(user.email, path, kind);
      },
      { maxWait: 5000, timeout: 20000 },
    );
  }

  async reset(dto: ResetPasswordDto) {
    const invalid = () =>
      new UnauthorizedException(translate('errors.RESET_LINK_INVALID'));

    const parsed = decodeResetToken(dto.token);
    if (!parsed) throw invalid();

    const row = await this.prisma.passwordResetToken.findUnique({
      where: { id: parsed.id },
      include: { user: true },
    });

    if (!row || row.expiresAt < new Date()) throw invalid();

    const secretMatches = await argon2
      .verify(row.tokenHash, parsed.secret)
      .catch(() => false);

    // No role check: only directors can request a reset, and employees only
    // get a link when a director creates their account.
    if (!secretMatches || !row.user.isActive || row.user.deletedAt) {
      throw invalid();
    }

    const passwordHash = await argon2.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      // Single use: only one request can delete the row.
      const { count } = await tx.passwordResetToken.deleteMany({
        where: { id: row.id },
      });
      if (count === 0) throw invalid();

      await tx.user.update({
        where: { id: row.userId },
        data: { passwordHash },
      });

      if (row.user.role === 'DIR') {
        await this.verification.confirm(tx, row.user);
      }

      // Close every session of this user.
      await tx.refreshToken.deleteMany({ where: { userId: row.userId } });
    });
    this.connections.disconnectUser(row.userId);

    return { message: translate('messages.PASSWORD_UPDATED') };
  }
}
