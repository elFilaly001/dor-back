import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import type { TokenPayload } from './utils/token-payload';

@Injectable()
export class AuthService {
  constructor(private readonly jwtService: JwtService) {}

  createAccessToken(payload: TokenPayload): string {
    return this.jwtService.sign(payload, {
      secret: process.env.ACCESS_JWT_SECRET,
      expiresIn: '15m',
    });
  }

  // sid names the session row. The random jwtid keeps two tokens signed in the
  // same second different, so a replaced one really stops matching.
  createRefreshToken(payload: TokenPayload, sid: string, expiresInSeconds: number): string {
    return this.jwtService.sign({ ...payload, sid }, {
      secret: process.env.REFRESH_JWT_SECRET,
      expiresIn: expiresInSeconds,
      jwtid: randomUUID(),
    });
  }

  setAuthCookies(
    response: Response,
    accessToken: string,
    refreshToken: string,
    refreshMaxAge = 7 * 24 * 60 * 60 * 1000,
  ): void {
    const base = {
      httpOnly: true,
      secure: process.env.APP_FAZE === 'PROD',
      sameSite: 'strict' as const,
    };

    response.cookie('accessToken', accessToken, {
      ...base,
      path: '/',
      maxAge: 15 * 60 * 1000,
    });

    response.cookie('refreshToken', refreshToken, {
      ...base,
      path: '/',
      maxAge: refreshMaxAge,
    });
  }

  SetAccessTokenCookie(response: Response, accessToken: string): void {
    response.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: process.env.APP_FAZE === 'PROD',
      sameSite: 'strict',
    });
  }

  clearAuthCookies(response: Response): void {
    response.clearCookie('accessToken', {
      httpOnly: true,
      secure: process.env.APP_FAZE === 'PROD',
      sameSite: 'strict',
      path: '/',
    });

    response.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.APP_FAZE === 'PROD',
      sameSite: 'strict',
      path: '/',
    });

  }

  // Signed with its own key, so it can never be used as an access token.
  private emailSecret(): string {
    const secret = process.env.ACCESS_JWT_SECRET;
    if (!secret) throw new Error('ACCESS_JWT_SECRET is missing');
    return `${secret}:verify-email`;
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

  verifyRefreshToken(refreshToken: string): { sub: string; sid: string } {
    return this.jwtService.verify(refreshToken, {
      secret: process.env.REFRESH_JWT_SECRET,
    });
  }
}