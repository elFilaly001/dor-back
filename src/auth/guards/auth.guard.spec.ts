import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { TokenService } from '../services/token.service';
import { AuthGuard } from './auth.guard';

process.env.ACCESS_JWT_SECRET = 'test-secret';
const jwt = new JwtService();
const guard = new AuthGuard(new TokenService(jwt));

const contextFor = (request: object) =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

const signed = (payload: object) =>
  jwt.sign(payload, { secret: 'test-secret' });

describe('AuthGuard', () => {
  const user = { sub: 'u', businessId: 'b', role: 'DIR' };

  it('puts the token payload on the request', () => {
    const request = { cookies: { accessToken: signed(user) }, user: undefined };

    expect(guard.canActivate(contextFor(request))).toBe(true);
    expect(request.user).toMatchObject(user);
  });

  it('refuses a missing, forged or incomplete token', () => {
    const forged = jwt.sign(user, { secret: 'other' });

    for (const accessToken of [undefined, forged, signed({ sub: 'u' })]) {
      const context = contextFor({ cookies: { accessToken } });
      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    }
  });
});
