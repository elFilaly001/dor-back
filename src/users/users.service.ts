import { Injectable, ConflictException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { RegisterUserAndBusinessDto } from './DTO/Register.dto';
import { LoginUserDto } from './DTO/Login.dto';
import * as argon2 from 'argon2'; 



@Injectable()
export class UsersService {
  private readonly dummyHash = argon2.hash('not-a-real-password');

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async RegisterUser(data: RegisterUserAndBusinessDto) {
    const hashedPassword = await argon2.hash(data.user.password);

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const business = await tx.business.create({
          data: {
            name: data.business.name,
            address: data.business.address,
            phone: data.business.phone,
            openingHours: data.business.openingHours,
          },
        });

        const user = await tx.user.create({
          data: {
            businessId: business.id,
            fullName: data.user.fullName,
            email: data.user.email,
            passwordHash: hashedPassword,
            role: 'DIR',
          },
          select: {
            id: true,
            businessId: true,
            fullName: true,
            email: true,
            role: true,
          },
        });

        return { business, user };
      });

      return {
        message: 'User registered successfully',
        business: result.business,
        user: result.user,
      };
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException('Email already used');
      }
      throw error;
    }
  }

  async loginUser(dto: LoginUserDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { business: true },
    });

    const hashToCheck = existingUser?.passwordHash ?? (await this.dummyHash);
    const isPasswordValid = await argon2.verify(hashToCheck, dto.password);

    if (!existingUser || !isPasswordValid && existingUser.isActive && !existingUser.deletedAt) {
      throw new UnauthorizedException('Invalid credentials'); // 401, not 400 (#4)
    }
    
    const userHasActiveToken = await this.prisma.refreshToken.findFirst({
      where: { userId: existingUser.id, expiresAt: { gt: new Date() } },
    });
    if (userHasActiveToken) {
      throw new ConflictException('User already has an active session. Please log out first.');
    }

    const payload = { sub: existingUser.id, email: existingUser.email, role: existingUser.role };
    const accessToken = this.authService.createAccessToken(payload);
    const refreshToken = this.authService.createRefreshToken(payload);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        userId: existingUser.id,
        tokenHash: await argon2.hash(refreshToken),
        expiresAt,
      },
    });

    return {
      message: 'User logged in successfully',
      accessToken,
      refreshToken,
      user: {
        id: existingUser.id,
        fullName: existingUser.fullName,
        email: existingUser.email,
        role: existingUser.role,
      },
      business: existingUser.business,
    };
  }

  async refreshToken(userId: string, refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is missing');
    }

    const existingToken = await this.prisma.refreshToken.findFirst({
      where: {
        userId,
        expiresAt: { gt: new Date() },
        revokedAt: null,
      },
    });

    if (!existingToken) {
      throw new UnauthorizedException('Refresh token is invalid or expired');
    }

    let isTokenValid = false;

    try {
      isTokenValid = await argon2.verify(
        existingToken.tokenHash,
        refreshToken,
      );
    } catch {
      isTokenValid = false;
    }

    if (!isTokenValid) {
      throw new UnauthorizedException('Refresh token is invalid');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { business: true },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('User account is unavailable');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    return {
      message: 'Token refreshed successfully',
      accessToken: this.authService.createAccessToken(payload),
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
      business: user.business,
    };
  }

  async logoutUser(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        expiresAt: new Date(),
      },
    });

    return { message: 'User logged out successfully' };
  }

}