import {
  Controller,
  Body,
  Post,
  Res,
  Req,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { UsersService } from './users.service';
import { AuthService } from '../auth/auth.service';
import { RegisterUserAndBusinessDto } from './DTO/Register.dto';
import { LoginUserDto } from './DTO/Login.dto';
import { AuthGuard } from '../auth/auth.guard';

@Controller('Auth')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  @Post('Register')
  registerUser(@Body() dto: RegisterUserAndBusinessDto) {
    return this.usersService.RegisterUser(dto);
  }

  @Post('Login')
  async loginUser(
    @Body() dto: LoginUserDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { accessToken, refreshToken, ...responseBody } =
      await this.usersService.loginUser(dto);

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
      throw new UnauthorizedException('Refresh token is missing');
    }

    const payload = this.authService.verifyRefreshToken(refreshToken);

    const result = await this.usersService.refreshToken(
      payload.sub,
      refreshToken,
    );

    response.cookie('accessToken', result.accessToken, {
      httpOnly: true,
      secure: process.env.APP_FAZE === 'PROD',
      sameSite: 'strict',
      path: '/',
      maxAge: 15 * 60 * 1000,
    });

    return result;
  }

  @UseGuards(AuthGuard)
  @Post('Logout')
  async logoutUser(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const userId = (request as Request & { user?: { sub?: string } }).user?.sub;

    if (!userId) {
      throw new Error('User ID not found in request');
    }

    await this.usersService.logoutUser(userId);
    const message = this.authService.clearAuthCookies(response);
    return { message };
  }
}
