import {
  Body,
  Controller,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { translate } from '../common/translate';
import {
  clearAuthCookies,
  setAccessCookie,
  setAuthCookies,
} from './auth-cookies';
import {
  RequestForgotPasswordDto,
  ResetPasswordDto,
} from './DTO/ForgotPassword.dto';
import { LoginUserDto } from './DTO/Login.dto';
import { RegisterUserAndBusinessDto } from './DTO/Register.dto';
import { VerifyEmailDto } from './DTO/VerifyEmail.dto';
import { EmailVerificationService } from './services/email-verification.service';
import { AuthGuard } from './guards/auth.guard';
import { PasswordService } from './services/password.service';
import { RegistrationService } from './services/registration.service';
import { SessionService } from './services/session.service';
import { TokenService } from './services/token.service';
import type { AuthRequest } from './utils/token-payload';

// HTTP only: reads the request, calls one service, writes the cookies.
@Controller('Auth')
export class AuthController {
  constructor(
    private readonly registration: RegistrationService,
    private readonly verification: EmailVerificationService,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  @Throttle({ default: { limit: 5, ttl: 60 * 60 * 1000 } }) // 5 per hour
  @Post('Register')
  register(@Body() dto: RegisterUserAndBusinessDto) {
    return this.registration.register(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 15 * 60 * 1000 } }) // 5 per 15 minutes
  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.verification.verify(dto.token);
  }

  @Throttle({ default: { limit: 5, ttl: 60 * 1000 } }) // 5 per minute
  @Post('Login')
  async login(
    @Body() dto: LoginUserDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { accessToken, refreshToken, ...body } = await this.sessions.login(
      dto,
      request.ip ?? '',
    );

    setAuthCookies(response, accessToken, refreshToken);
    return body;
  }

  @Post('Refresh')
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = request.cookies?.refreshToken;
    const payload = this.readRefreshToken(refreshToken);
    if (!payload) {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }

    const result = await this.sessions.refresh(
      payload.sub,
      payload.sid,
      refreshToken,
    );

    if ('refreshToken' in result) {
      setAuthCookies(
        response,
        result.accessToken,
        result.refreshToken,
        result.refreshMaxAge,
      );
    } else {
      setAccessCookie(response, result.accessToken);
    }

    return { message: result.message };
  }

  @UseGuards(AuthGuard)
  @Post('Logout')
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    // Without a usable refresh token, that session cannot be refreshed anyway.
    const sid = this.readRefreshToken(request.cookies?.refreshToken)?.sid;

    const result = await this.sessions.logout(request.user.sub, sid);
    clearAuthCookies(response);
    return result;
  }

  @Throttle({ default: { limit: 3, ttl: 60 * 60 * 1000 } }) // 3 per hour
  @Post('forgot-password')
  forgotPassword(@Body() dto: RequestForgotPasswordDto) {
    return this.passwords.forgot(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 15 * 60 * 1000 } }) // 5 per 15 minutes
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.passwords.reset(dto);
  }

  @UseGuards(AuthGuard)
  @Post('me')
  me(@Req() request: AuthRequest) {
    return this.sessions.profile(request.user.sub);
  }

  private readRefreshToken(token: string | undefined) {
    if (!token) return undefined;
    try {
      return this.tokens.verifyRefreshToken(token);
    } catch {
      return undefined;
    }
  }
}
