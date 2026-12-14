import type { CookieOptions, Response } from 'express';
import { ACCESS_TTL_MS, SESSION_TTL_MS } from './auth.constants';

const cookieOptions = (maxAge?: number): CookieOptions => ({
  httpOnly: true,
  secure: process.env.APP_FAZE === 'PROD',
  sameSite: 'strict',
  path: '/',
  maxAge,
});

// Without a maxAge the cookie lasts until the browser closes.
export function setAccessCookie(
  response: Response,
  accessToken: string,
  maxAge?: number,
): void {
  response.cookie('accessToken', accessToken, cookieOptions(maxAge));
}

export function setAuthCookies(
  response: Response,
  accessToken: string,
  refreshToken: string,
  refreshMaxAge = SESSION_TTL_MS,
): void {
  setAccessCookie(response, accessToken, ACCESS_TTL_MS);
  response.cookie('refreshToken', refreshToken, cookieOptions(refreshMaxAge));
}

export function clearAuthCookies(response: Response): void {
  response.clearCookie('accessToken', cookieOptions());
  response.clearCookie('refreshToken', cookieOptions());
}
