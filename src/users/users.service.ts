import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  Logger,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { toTokenPayload } from '../auth/utils/token-payload';
import { AttemptLimiter } from '../auth/utils/attempt-limiter';
import { emailKey, isPublicEmail } from '../auth/utils/email-domain';
import type { Prisma } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { RegisterUserAndBusinessDto } from './DTO/Register.dto';
import { LoginUserDto } from './DTO/Login.dto';
import {
  RequestForgotPasswordDto,
  ResetPasswordDto,
} from './DTO/ForgotPassword.dto';
import { encodeResetToken, decodeResetToken } from './utils/reset-token.util';
import { I18nContext,I18nService } from 'nestjs-i18n';

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const RESET_TTL_MS = 10 * 60 * 1000; // 10 minutes
const INVITE_TTL_MS = 30 * 60 * 1000; // 30 minutes, after that the director sets a password
const MAX_SESSIONS = 4; // per user
const ROTATION_GRACE_MS = 10 * 1000; // for requests sent at the same moment


@Injectable()
export class UsersService {
  // Used so a login for an unknown email still pays the cost of one argon2 check.
  private readonly dummyHash = argon2.hash('not-a-real-password');
  private readonly logger = new Logger(UsersService.name);
  // Per email and address, so one stranger cannot lock the owner out. The much
  // higher limit per email slows guessing spread over many addresses.
  private readonly loginAttempts = new AttemptLimiter(10, 15 * 60 * 1000);
  private readonly loginCeiling = new AttemptLimiter(100, 15 * 60 * 1000);
  private readonly resetMails = new AttemptLimiter(3, 60 * 60 * 1000);
  private readonly existsMails = new AttemptLimiter(3, 60 * 60 * 1000);
  private readonly verifyMails = new AttemptLimiter(3, 60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly mailService: MailService,
    private readonly i18n: I18nService,
  ) {}


  private message(key: string): string {
    return this.i18n.t(`messages.${key}`, {
      lang: I18nContext.current()?.lang,
    }) as string;
  }

  private error(key: string): string {
    return this.i18n.t(`errors.${key}`, {
      lang: I18nContext.current()?.lang,
    }) as string;
  }


  private emails(key: string): string {
    return this.i18n.t(`emails.${key}`, {
      lang: I18nContext.current()?.lang,
    }) as string;
  }



  // ───────────────────────── Register ─────────────────────────

  async RegisterUser(data: RegisterUserAndBusinessDto) {
    const email = data.user.email.trim().toLowerCase();
    const hashedPassword = await argon2.hash(data.user.password);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const business = await tx.business.create({
          data: {
            name: data.business.name,
            address: data.business.address,
            phone: data.business.phone,
            openingHours: data.business.openingHours,
          },
        });

        return tx.user.create({
          data: {
            businessId: business.id,
            fullName: data.user.fullName,
            email,
            emailKey: emailKey(email),
            passwordHash: hashedPassword,
            role: 'DIR',
          },
          select: { id: true },
        });
      });

      this.sendVerificationMail(user.id, email);
    } catch (error: any) {
      // A taken email gets the same answer as a new one. Only the owner of the
      // address learns about it, by mail.
      if (error?.code !== 'P2002') throw error;
      this.sendAccountExistsMail(email);
    }

    return { message: this.message('REGISTERED') };
  }

  private sendVerificationMail(userId: string, email: string): void {
    if (!this.verifyMails.hit(email)) return;

    const token = this.authService.createEmailToken(userId, email);
    void this.mailService
      .sendTemplatedMail(email, `/verify-email?token=${encodeURIComponent(token)}`, {
        subject: this.emails('verifySubject'),
        title: this.emails('verifyTitle'),
        body: this.emails('verifyBody'),
        button: this.emails('verifyButton'),
        fallback: this.emails('resetFallback'),
        textPrefix: this.emails('verifyTextPrefix'),
        lang: I18nContext.current()?.lang,
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Verification email failed: ${message}`);
      });
  }

  // ───────────────────────── Verify email ─────────────────────────

  async verifyEmail(token: string) {
    const invalid = () =>
      new UnauthorizedException(this.error('VERIFICATION_LINK_INVALID'));

    let payload: { sub: string; email: string };
    try {
      payload = this.authService.verifyEmailToken(token);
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
      select: { id: true, email: true, businessId: true },
    });
    if (!user) throw invalid();

    await this.prisma.$transaction((tx) => this.confirmEmail(tx, user));

    const business = await this.prisma.business.findUnique({
      where: { id: user.businessId },
      select: { approvedAt: true },
    });
    const approved = Boolean(business?.approvedAt);

    return {
      approved,
      message: this.message(approved ? 'EMAIL_VERIFIED' : 'EMAIL_VERIFIED_PENDING'),
    };
  }

  // The director has proved they own the mailbox.
  private async confirmEmail(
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

  private sendAccountExistsMail(email: string): void {
    if (!this.existsMails.hit(email)) return;

    void this.mailService
      .sendTemplatedMail(email, '/login', {
        subject: this.emails('existsSubject'),
        title: this.emails('existsTitle'),
        body: this.emails('existsBody'),
        button: this.emails('existsButton'),
        fallback: this.emails('resetFallback'),
        textPrefix: this.emails('existsTextPrefix'),
        lang: I18nContext.current()?.lang,
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Account exists email failed: ${message}`);
      });
  }

  // ───────────────────────── Login ─────────────────────────

  async loginUser(dto: LoginUserDto, ip: string) {
    const email = dto.email.trim().toLowerCase();
    const attemptKey = `${email}|${ip}`;

    // Counted for unknown emails too, so the limit reveals nothing.
    if (!this.loginAttempts.hit(attemptKey) || !this.loginCeiling.hit(email)) {
      throw new HttpException(
        this.error('TOO_MANY_REQUESTS'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: { business: true },
    });

    // Always run one argon2 check, even for unknown emails (similar response time).
    const hashToCheck = existingUser?.passwordHash ?? (await this.dummyHash);
    const isPasswordValid = await argon2.verify(hashToCheck, dto.password);

    if (
      !existingUser ||
      !isPasswordValid ||
      !existingUser.isActive ||
      existingUser.deletedAt ||
      !existingUser.business.isActive ||
      existingUser.business.deletedAt
    ) {
      throw new UnauthorizedException(this.error('INVALID_CREDENTIALS'));
    }

    // Same answer as a wrong password: otherwise registering then logging in
    // would reveal whether an email was already taken.
    if (existingUser.role === 'DIR' && !existingUser.emailVerifiedAt) {
      this.sendVerificationMail(existingUser.id, email);
      throw new UnauthorizedException(this.error('INVALID_CREDENTIALS'));
    }

    this.loginAttempts.clear(attemptKey);

    // Safe to say: they have the password and have verified the mailbox.
    if (!existingUser.business.approvedAt) {
      throw new ForbiddenException(this.error('BUSINESS_PENDING'));
    }

    const payload = toTokenPayload(existingUser);
    const accessToken = this.authService.createAccessToken(payload);
    // The token names its session, so the id is needed before the row exists.
    const [{ id: sid }] = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT gen_random_uuid() AS id`;
    const refreshToken = this.authService.createRefreshToken(payload, sid, REFRESH_TTL_MS / 1000);

    // Slow work is done before the transaction, so the transaction stays short.
    const tokenHash = await argon2.hash(refreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

    await this.prisma.$transaction(async (tx) => {
      // Logins of the same user wait here, so two cannot both pass the cap.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${existingUser.id}::uuid FOR UPDATE`;

      await tx.refreshToken.deleteMany({
        where: { userId: existingUser.id, expiresAt: { lte: new Date() } },
      });

      // Make room for the new session: keep the most recently used ones.
      const extra = await tx.refreshToken.findMany({
        where: { userId: existingUser.id },
        orderBy: { lastUsedAt: 'desc' },
        skip: MAX_SESSIONS - 1,
        select: { id: true },
      });
      if (extra.length > 0) {
        await tx.refreshToken.deleteMany({
          where: { id: { in: extra.map((session) => session.id) } },
        });
      }

      await tx.refreshToken.create({
        data: { id: sid, userId: existingUser.id, tokenHash, expiresAt },
      });
    });

    return {
      message: this.message('LOGGED_IN'),
      accessToken,
      refreshToken,
      user: {
        id: existingUser.id,
        fullName: existingUser.fullName,
        email: existingUser.email,
        role: existingUser.role,
      },
      business: existingUser.business,
    };
  }

  // ───────────────────────── Refresh ─────────────────────────

  async refreshToken(userId: string, sid: string, refreshToken: string) {
    const invalid = () => new UnauthorizedException(this.error('SESSION_EXPIRED'));

    // Without a sid, Prisma would drop the filter and pick any session.
    if (!refreshToken || !sid) throw invalid();

    const session = await this.prisma.refreshToken.findFirst({
      where: { id: sid, userId, expiresAt: { gt: new Date() } },
      include: { user: { include: { business: true } } },
    });

    if (!session) throw invalid();

    const user = session.user;

    if (
      !user.isActive ||
      user.deletedAt ||
      !user.business.isActive ||
      user.business.deletedAt ||
      !user.business.approvedAt
    ) {
      throw invalid();
    }

    const matches = (hash: string) =>
      argon2.verify(hash, refreshToken).catch(() => false);

    const payload = toTokenPayload(user);
    const result = () => ({
      message: this.message('TOKEN_REFRESHED'),
      accessToken: this.authService.createAccessToken(payload),
    });

    if (!(await matches(session.tokenHash))) {
      // Sent at the same moment as the request that replaced it (two tabs). The
      // browser already got the new refresh token from that one.
      const justReplaced =
        session.previousTokenHash !== null &&
        session.rotatedAt !== null &&
        Date.now() - session.rotatedAt.getTime() < ROTATION_GRACE_MS &&
        (await matches(session.previousTokenHash));
      if (justReplaced) return result();

      // An old token came back: someone kept a copy, so end this session.
      await this.prisma.refreshToken.deleteMany({ where: { id: sid } });
      throw invalid();
    }

    // Rotation does not extend the session: it still ends 7 days after login.
    const refreshMaxAge = session.expiresAt.getTime() - Date.now();
    const nextToken = this.authService.createRefreshToken(
      payload,
      sid,
      Math.ceil(refreshMaxAge / 1000),
    );

    // Matches only if no other request replaced the token in the meantime.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: sid, tokenHash: session.tokenHash },
      data: {
        tokenHash: await argon2.hash(nextToken),
        previousTokenHash: session.tokenHash,
        rotatedAt: new Date(),
        lastUsedAt: new Date(),
      },
    });
    if (count === 0) return result();

    return { ...result(), refreshToken: nextToken, refreshMaxAge };
  }

  // ───────────────────────── Logout ─────────────────────────

  // Ends this device's session only.
  async logoutUser(userId: string, sid?: string) {
    if (sid) {
      await this.prisma.refreshToken.deleteMany({ where: { id: sid, userId } });
    }
    return { message: this.message('LOGGED_OUT') };
  }

  // ───────────────────────── Forgot password ─────────────────────────

  async SendforgotPassword(data: RequestForgotPasswordDto) {
    const generic = {
      message:this.message('RESET_REQUESTED'),
    };

    const user = await this.prisma.user.findFirst({
      where: {
        email: data.email.trim().toLowerCase(),
        role: 'DIR',
        isActive: true,
        deletedAt: null,
        business: {
          is: {
            name: data.BusinessName,
            phone: data.Businessphone,
          },
        },
      },
      select: { id: true, email: true },
    });

    // Over the limit looks the same as success.
    if (!user || !this.resetMails.hit(user.email)) return generic;

    this.sendPasswordLink(user, 'reset');

    return generic;
  }

  // Sends a single-use link to choose a password, without making the caller wait.
  // 'reset' is for forgot password, 'invite' for a newly created employee.
  sendPasswordLink(
    user: { id: string; email: string },
    kind: 'reset' | 'invite',
  ): void {
    void this.issuePasswordLink(user, kind).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Password ${kind} email failed: ${message}`);
    });
  }

  private async issuePasswordLink(
    user: { id: string; email: string },
    kind: 'reset' | 'invite',
  ) {
    const secret = randomBytes(32).toString('base64url');
    const tokenHash = await argon2.hash(secret);
    const expiresAt = new Date(Date.now() + (kind === 'invite' ? INVITE_TTL_MS : RESET_TTL_MS));

    await this.prisma.$transaction(
      async (tx) => {
        const row = await tx.passwordResetToken.upsert({
          where: { userId: user.id },
          create: { userId: user.id, tokenHash, expiresAt },
          update: { tokenHash, expiresAt, createdAt: new Date() },
        });

        const token = encodeResetToken(row.id, secret);

        const path = `/reset-password?token=${encodeURIComponent(token)}`;
        await this.mailService.sendTemplatedMail(user.email, path, {
          subject: this.emails(`${kind}Subject`),
          title: this.emails(`${kind}Title`),
          body: this.emails(`${kind}Body`),
          button: this.emails(`${kind}Button`),
          fallback: this.emails('resetFallback'),
          textPrefix: this.emails(`${kind}TextPrefix`),
          lang: I18nContext.current()?.lang,
        });
      },
      { maxWait: 5000, timeout: 20000 },
    );
  }

  // ───────────────────────── Reset password ─────────────────────────

  async resetPassword(dto: ResetPasswordDto) {
    const invalid = () => new UnauthorizedException(this.error('RESET_LINK_INVALID'));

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


    const newHash = await argon2.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      // Single use: only one request can delete the row.
      const { count } = await tx.passwordResetToken.deleteMany({
        where: { id: row.id },
      });
      if (count === 0) throw invalid();

      await tx.user.update({
        where: { id: row.userId },
        data: { passwordHash: newHash },
      });

      if (row.user.role === 'DIR') await this.confirmEmail(tx, row.user);

      // Close every session of this user.
      await tx.refreshToken.deleteMany({ where: { userId: row.userId } });
    });

    return { message: this.message('PASSWORD_UPDATED') };
  }

  async profile(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        isActive: true,
        deletedAt: null,
        business: {
          is: { isActive: true, deletedAt: null, approvedAt: { not: null } },
        },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        business: {
          select: {
            id: true,
            name: true,
            address: true,
            phone: true,
            openingHours: true,
          },
        },
      },
    });

    if (!user) throw new UnauthorizedException(this.error('SESSION_EXPIRED'));
    return user;
  }
}