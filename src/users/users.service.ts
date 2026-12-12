import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { toTokenPayload } from '../auth/utils/token-payload';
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


@Injectable()
export class UsersService {
  // Used so a login for an unknown email still pays the cost of one argon2 check.
  private readonly dummyHash = argon2.hash('not-a-real-password');
  private readonly logger = new Logger(UsersService.name);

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
      const result = await this.prisma.$transaction(async (tx) => {
        const business = await tx.business.create({
          data: {
            name: data.business.name,
            address: data.business.address,
            phone: data.business.phone,
            openingHours: data.business.openingHours,
          },
        });

        const user = await tx.user.create({
          data: {
            businessId: business.id,
            fullName: data.user.fullName,
            email,
            passwordHash: hashedPassword,
            role: 'DIR', 
          },
          select: {
            id: true,
            businessId: true,
            fullName: true,
            email: true,
            role: true,
          },
        });

        return { business, user };
      });

      return {
        message: this.message('REGISTERED'),
        business: result.business,
        user: result.user,
      };
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(this.error('EMAIL_ALREADY_USED'));
      }
      throw error;
    }
  }

  // ───────────────────────── Login ─────────────────────────

  async loginUser(dto: LoginUserDto) {
    const email = dto.email.trim().toLowerCase();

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
      existingUser.deletedAt
    ) {
      throw new UnauthorizedException(this.error('INVALID_CREDENTIALS'));
    }

    const payload = toTokenPayload(existingUser);
    const accessToken = this.authService.createAccessToken(payload);
    const refreshToken = this.authService.createRefreshToken(payload);

    // Slow work is done before the transaction, so the transaction stays short.
    const tokenHash = await argon2.hash(refreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

    try {
      await this.prisma.$transaction(async (tx) => {
        
        await tx.refreshToken.deleteMany({
          where: { userId: existingUser.id, expiresAt: { lte: new Date() } },
        });

        
        const active = await tx.refreshToken.findFirst({
          where: { userId: existingUser.id },
        });
        if (active) throw new ConflictException(this.error('ACTIVE_SESSION'));

        await tx.refreshToken.create({
          data: { userId: existingUser.id, tokenHash, expiresAt },
        });
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(this.error('ACTIVE_SESSION'));
      }
      throw error;
    }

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

  async refreshToken(userId: string, refreshToken: string) {
    const invalid = () => new UnauthorizedException(this.error('INVALID_SESSION'));

    if (!refreshToken) throw invalid();

    const existingToken = await this.prisma.refreshToken.findFirst({
      where: { userId, expiresAt: { gt: new Date() } },
      include: { user: true },
    });

    if (!existingToken) throw invalid();

    const isTokenValid = await argon2
      .verify(existingToken.tokenHash, refreshToken)
      .catch(() => false);

    const user = existingToken.user;

    if (!isTokenValid || !user.isActive || user.deletedAt) throw invalid();

    return {
      message: this.message('TOKEN_REFRESHED'),
      accessToken: this.authService.createAccessToken(toTokenPayload(user)),
    };
  }

  // ───────────────────────── Logout ─────────────────────────

  async logoutUser(userId: string) {
    await this.prisma.refreshToken.deleteMany({ where: { userId } });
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

    if (!user) return generic;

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

        await this.mailService.sendTemplatedMail(user.email, token, {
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
    const invalid = () => new UnauthorizedException('Invalid or expired link');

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

      // Close every session of this user.
      await tx.refreshToken.deleteMany({ where: { userId: row.userId } });
    });

    return { message: 'Password updated. Please log in.' };
  }

  async profile(userId: string) {
    try {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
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
    return user;
  }catch (error) {
    throw new Error('Failed to fetch user profile');
  }
  }



}