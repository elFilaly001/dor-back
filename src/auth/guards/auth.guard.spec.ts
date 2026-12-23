import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../../prisma/services/prisma.service';
import { TokenService } from '../services/token.service';
import { AuthGuard } from './auth.guard';

process.env.ACCESS_JWT_SECRET = 'test-secret';
const jwt = new JwtService();

const on = { isActive: true, deletedAt: null as Date | null };
let account: object | null;
const findSession = jest.fn(() =>
  Promise.resolve(account && { user: account }),
);
const prisma = {
  refreshToken: {
    findFirst: findSession,
  },
} as unknown as PrismaService;
const guard = new AuthGuard(new TokenService(jwt), prisma);

const contextFor = (request: object) =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

const signed = (payload: object) =>
  jwt.sign(payload, { secret: 'test-secret' });

describe('AuthGuard', () => {
  const user = { sub: 'u', businessId: 'b', role: 'DIR', sid: 's' };

  beforeEach(() => {
    account = { ...on, business: on };
  });

  it('puts the token payload on the request', async () => {
    const request = { cookies: { accessToken: signed(user) }, user: undefined };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user).toMatchObject(user);
  });

  it('refuses a missing, forged or incomplete token', async () => {
    const forged = jwt.sign(user, { secret: 'other' });

    for (const accessToken of [undefined, forged, signed({ sub: 'u' })]) {
      const context = contextFor({ cookies: { accessToken } });
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    }
  });

  it('refuses a good token once the session or account is gone or off', async () => {
    const off = { ...on, isActive: false };
    const deleted = { ...on, deletedAt: new Date() };

    for (const state of [
      null,
      { ...off, business: on },
      { ...deleted, business: on },
      { ...on, business: off },
      { ...on, business: deleted },
    ]) {
      account = state;
      const context = contextFor({ cookies: { accessToken: signed(user) } });
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    }
  });

  it('asks for the session named in the token, of that user', async () => {
    const request = { cookies: { accessToken: signed(user) } };
    await guard.canActivate(contextFor(request));

    expect(findSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 's', userId: 'u' }),
      }),
    );
  });
});
