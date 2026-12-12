import { Injectable } from '@nestjs/common';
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

  createRefreshToken(payload: TokenPayload): string {
    return this.jwtService.sign(payload, {
      secret: process.env.REFRESH_JWT_SECRET,
      expiresIn: '7d',
    });
  }

  setAuthCookies(response: Response, accessToken: string, refreshToken: string): void {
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
      maxAge: 7 * 24 * 60 * 60 * 1000,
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

  verifyRefreshToken(refreshToken: string) {
    return this.jwtService.verify(refreshToken, {
      secret: process.env.REFRESH_JWT_SECRET,
    });
  }
}