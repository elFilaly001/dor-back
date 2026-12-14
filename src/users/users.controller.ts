import {
  Controller,
  Body,
  Post,
  Res,
  Req,
  UseGuards,
  UnauthorizedException,
  UseInterceptors,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from './users.service';
import { AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RegisterUserAndBusinessDto } from './DTO/Register.dto';
import { LoginUserDto } from './DTO/Login.dto';
import { VerifyEmailDto } from './DTO/VerifyEmail.dto';
import {
  RequestForgotPasswordDto,
  ResetPasswordDto,
} from './DTO/ForgotPassword.dto';
import { translate } from '../common/translate';
import { RegisterInterceptor } from './interceptors/register/register.interceptor';
import { ForgetPasswordInterceptor } from './interceptors/forget-password/forget-password.interceptor';

@Controller('Auth')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  @Throttle({ default: { limit: 5, ttl: 60 * 60 * 1000 } }) // 5 per hour
  @Post('Register')
  @UseInterceptors(RegisterInterceptor)
  registerUser(@Body() dto: RegisterUserAndBusinessDto) {
    return this.usersService.RegisterUser(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 15 * 60 * 1000 } }) // 5 per 15 minutes
  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.usersService.verifyEmail(dto.token);
  }

  @Throttle({ default: { limit: 5, ttl: 60 * 1000 } }) // 5 per minute
  @Post('Login')
  async loginUser(
    @Body() dto: LoginUserDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { accessToken, refreshToken, ...responseBody } =
      await this.usersService.loginUser(dto, request.ip ?? '');

    this.authService.setAuthCookies(response, accessToken, refreshToken);
    return responseBody;
  }

  @Post('Refresh')
  async refreshToken(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = request.cookies?.refreshToken;

    if (!refreshToken) {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }

    let payload: { sub: string; sid: string };
    try {
      payload = this.authService.verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }

    const result = await this.usersService.refreshToken(
      payload.sub,
      payload.sid,
      refreshToken,
    );

    if ('refreshToken' in result) {
      this.authService.setAuthCookies(
        response,
        result.accessToken,
        result.refreshToken,
        result.refreshMaxAge,
      );
    } else {
      this.authService.SetAccessTokenCookie(response, result.accessToken);
    }

    return { message: result.message };
  }

  @UseGuards(AuthGuard)
  @Post('Logout')
  async logoutUser(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const userId = (request as Request & { user?: { sub?: string } }).user?.sub;

    if (!userId) {
      throw new UnauthorizedException(translate('errors.UNAUTHORIZED'));
    }

    let sid: string | undefined;
    try {
      sid = this.authService.verifyRefreshToken(request.cookies?.refreshToken).sid;
    } catch {
      // No usable refresh token: that session can no longer be refreshed anyway.
    }

    const result = await this.usersService.logoutUser(userId, sid);
    this.authService.clearAuthCookies(response);
    return result;
  }

  @Throttle({ default: { limit: 3, ttl: 60 * 60 * 1000 } }) // 3 per hour
  @Post('forgot-password')
  @UseInterceptors(ForgetPasswordInterceptor)
  forgotPassword(@Body() dto: RequestForgotPasswordDto) {
    return this.usersService.SendforgotPassword(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 15 * 60 * 1000 } }) // 5 per 15 minutes
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.usersService.resetPassword(dto);
  }

  @Post('me')
  @UseGuards(AuthGuard)
  async getProfile(@Req() request: Request) {
    const userId = (request as Request & { user?: { sub?: string } }).user?.sub;

    if (!userId) {
      throw new UnauthorizedException(translate('errors.UNAUTHORIZED'));
    }

    return await this.usersService.profile(userId);


  }
}