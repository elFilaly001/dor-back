import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { translate } from '../../common/translate';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ConnectionService } from '../../realtime/services/connection.service';
import { SESSION_TTL_MS } from '../auth.constants';
import { LoginUserDto } from '../DTO/Login.dto';
import { EmailVerificationService } from './email-verification.service';
import { TokenService } from './token.service';
import { isAccountActive } from '../utils/account';
import { AttemptLimiter } from '../utils/attempt-limiter';
import { normalizeEmail } from '../utils/normalize';
import { toTokenPayload, type TokenPayload } from '../utils/token-payload';

const MAX_SESSIONS = 4; // per user
const ROTATION_GRACE_MS = 10 * 1000; // for requests sent at the same moment

// Login, refresh and logout: everything about the RefreshToken table.
@Injectable()
export class SessionService {
  // Used so a login for an unknown email still pays the cost of one argon2 check.
  private readonly dummyHash = argon2.hash('not-a-real-password');
  // Per email and address, so one stranger cannot lock the owner out. The much
  // higher limit per email slows guessing spread over many addresses.
  private readonly loginAttempts = new AttemptLimiter(10, 15 * 60 * 1000);
  private readonly loginCeiling = new AttemptLimiter(100, 15 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly verification: EmailVerificationService,
    private readonly connections: ConnectionService,
  ) {}

  async login(dto: LoginUserDto, ip: string) {
    const user = await this.checkCredentials(dto, ip);
    // Both tokens name their session, so the id is needed before the row exists.
    const [{ id: sid }] = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT gen_random_uuid() AS id`;
    const payload = toTokenPayload(user, sid);
    const refreshToken = await this.openSession(payload);

    return {
      message: translate('messages.LOGGED_IN'),
      accessToken: this.tokens.createAccessToken(payload),
      refreshToken,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
      business: user.business,
    };
  }

  // The user, or an error that does not reveal whether the account exists.
  private async checkCredentials(dto: LoginUserDto, ip: string) {
    const email = normalizeEmail(dto.email);
    const attemptKey = `${email}|${ip}`;
    const invalid = () =>
      new UnauthorizedException(translate('errors.INVALID_CREDENTIALS'));

    // Counted for unknown emails too, so the limit reveals nothing.
    if (!this.loginAttempts.hit(attemptKey) || !this.loginCeiling.hit(email)) {
      throw new HttpException(
        translate('errors.TOO_MANY_REQUESTS'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { business: true },
    });

    // Always run one argon2 check, even for unknown emails (similar response time).
    const hash = user?.passwordHash ?? (await this.dummyHash);
    const isPasswordValid = await argon2.verify(hash, dto.password);

    if (!user || !isPasswordValid || !isAccountActive(user)) throw invalid();

    // Same answer as a wrong password: otherwise registering then logging in
    // would reveal whether an email was already taken.
    if (user.role === 'DIR' && !user.emailVerifiedAt) {
      this.verification.sendLink(user.id, email);
      throw invalid();
    }

    this.loginAttempts.clear(attemptKey);

    // Safe to say: they have the password and have verified the mailbox.
    if (!user.business.approvedAt) {
      throw new ForbiddenException(translate('errors.BUSINESS_PENDING'));
    }

    return user;
  }

  // Creates the session row and returns its refresh token.
  private async openSession(payload: TokenPayload): Promise<string> {
    const { sub: userId, sid } = payload;
    const refreshToken = this.tokens.createRefreshToken(
      payload,
      SESSION_TTL_MS / 1000,
    );

    // Slow work is done before the transaction, so the transaction stays short.
    const tokenHash = await argon2.hash(refreshToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    const evicted = await this.prisma.$transaction(async (tx) => {
      // Logins of the same user wait here, so two cannot both pass the cap.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;

      await tx.refreshToken.deleteMany({
        where: { userId, expiresAt: { lte: new Date() } },
      });

      // Make room for the new session: keep the most recently used ones.
      const extra = await tx.refreshToken.findMany({
        where: { userId },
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
        data: { id: sid, userId, tokenHash, expiresAt },
      });
      return extra;
    });
    for (const { id } of evicted) this.connections.disconnectSession(id);

    return refreshToken;
  }

  async refresh(userId: string, sid: string, refreshToken: string) {
    const invalid = () =>
      new UnauthorizedException(translate('errors.SESSION_EXPIRED'));

    // Without a sid, Prisma would drop the filter and pick any session.
    if (!refreshToken || !sid) throw invalid();

    const session = await this.prisma.refreshToken.findFirst({
      where: { id: sid, userId, expiresAt: { gt: new Date() } },
      include: { user: { include: { business: true } } },
    });

    if (!session) throw invalid();

    const { user } = session;
    if (!isAccountActive(user) || !user.business.approvedAt) throw invalid();

    const matches = (hash: string) =>
      argon2.verify(hash, refreshToken).catch(() => false);

    const payload = toTokenPayload(user, sid);
    const result = () => ({
      message: translate('messages.TOKEN_REFRESHED'),
      accessToken: this.tokens.createAccessToken(payload),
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
      this.connections.disconnectSession(sid);
      throw invalid();
    }

    // Rotation does not extend the session: it still ends 7 days after login.
    const refreshMaxAge = session.expiresAt.getTime() - Date.now();
    const nextToken = this.tokens.createRefreshToken(
      payload,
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

  // Ends this device's session only.
  async logout(userId: string, sid: string) {
    await this.prisma.refreshToken.deleteMany({ where: { id: sid, userId } });
    this.connections.disconnectSession(sid);
    return { message: translate('messages.LOGGED_OUT') };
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

    if (!user) {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }
    return user;
  }
}
