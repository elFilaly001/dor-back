import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { ACCESS_TTL_MS } from '../auth.constants';
import { isTokenPayload, type TokenPayload } from '../utils/token-payload';

// Signs and reads every JWT. No other file needs to know which key does what.
@Injectable()
export class TokenService {
  constructor(private readonly jwtService: JwtService) {}

  createAccessToken(payload: TokenPayload): string {
    return this.jwtService.sign(payload, {
      secret: process.env.ACCESS_JWT_SECRET,
      expiresIn: ACCESS_TTL_MS / 1000,
    });
  }

  // sid names the session row. The random jwtid keeps two tokens signed in the
  // same second different, so a replaced one really stops matching.
  // Throws when the signature or expiry is wrong, or a field is missing.
  verifyAccessToken(accessToken: string): TokenPayload {
    const payload: unknown = this.jwtService.verify(accessToken, {
      secret: process.env.ACCESS_JWT_SECRET,
    });
    if (!isTokenPayload(payload)) throw new Error('Incomplete token payload');
    return payload;
  }

  createRefreshToken(
    payload: TokenPayload,
    sid: string,
    expiresInSeconds: number,
  ): string {
    return this.jwtService.sign(
      { ...payload, sid },
      {
        secret: process.env.REFRESH_JWT_SECRET,
        expiresIn: expiresInSeconds,
        jwtid: randomUUID(),
      },
    );
  }

  verifyRefreshToken(refreshToken: string): { sub: string; sid: string } {
    return this.jwtService.verify(refreshToken, {
      secret: process.env.REFRESH_JWT_SECRET,
    });
  }

  createEmailToken(userId: string, email: string): string {
    return this.jwtService.sign(
      { sub: userId, email },
      { secret: this.emailSecret(), expiresIn: '24h' },
    );
  }

  verifyEmailToken(token: string): { sub: string; email: string } {
    return this.jwtService.verify(token, { secret: this.emailSecret() });
  }

  // Signed with its own key, so it can never be used as an access token.
  private emailSecret(): string {
    const secret = process.env.ACCESS_JWT_SECRET;
    if (!secret) throw new Error('ACCESS_JWT_SECRET is missing');
    return `${secret}:verify-email`;
  }
}
