import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PasswordService } from '../../auth/services/password.service';
import { AttemptLimiter } from '../../auth/utils/attempt-limiter';
import { normalizeEmail } from '../../auth/utils/normalize';
import { translate } from '../../common/translate';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  AddBusinessUserDto,
  UpdateBusinessUserDto,
} from '../DTO/BusinessUsers.dto';

// What the API returns about an employee. Never the password hash.
const EMPLOYEE_FIELDS = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  isActive: true,
  createdAt: true,
} as const;

// Every query goes through this: one business, employees only, not deleted.
// businessId must come from the verified token, never from the request.
const employeeOf = (businessId: string) =>
  ({ businessId, role: 'EMP', deletedAt: null }) as const;

@Injectable()
export class DirectorsService {
  // Each create sends a mail, so a business is limited whatever its address.
  private readonly invites = new AttemptLimiter(10, 60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  // Turns Prisma errors into HTTP errors.
  private toHttpError(error: any): unknown {
    if (error?.code === 'P2002') {
      return new ConflictException(translate('errors.USER_ALREADY_EXISTS'));
    }
    if (error?.code === 'P2025') {
      return new NotFoundException(translate('errors.USER_NOT_FOUND'));
    }
    return error;
  }

  async addBusinessUser(businessId: string, data: AddBusinessUserDto) {
    if (!this.invites.hit(businessId)) {
      throw new HttpException(
        translate('errors.TOO_MANY_REQUESTS'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const passwordHash = await argon2.hash(data.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          businessId,
          fullName: data.fullName,
          email: normalizeEmail(data.email),
          phone: data.phone,
          passwordHash,
          role: 'EMP',
        },
        select: EMPLOYEE_FIELDS,
      });

      // The director knows the first password, so the employee gets a link
      // to choose their own.
      this.passwords.sendLink(user, 'invite');

      return { message: translate('messages.USER_CREATED_SUCCESSFULLY'), user };
    } catch (error) {
      throw this.toHttpError(error);
    }
  }

  getAllBusinessUser(businessId: string) {
    return this.prisma.user.findMany({
      where: employeeOf(businessId),
      select: EMPLOYEE_FIELDS,
      orderBy: { createdAt: 'asc' },
    });
  }

  async getBusinessUser(businessId: string, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, ...employeeOf(businessId) },
      select: EMPLOYEE_FIELDS,
    });

    // Same answer for "does not exist" and "belongs to another business".
    if (!user) throw new NotFoundException(translate('errors.USER_NOT_FOUND'));
    return user;
  }

  async updateBusinessUser(
    businessId: string,
    id: string,
    data: UpdateBusinessUserDto,
  ) {
    const passwordHash = data.password
      ? await argon2.hash(data.password)
      : undefined;

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id, ...employeeOf(businessId) },
          data: {
            fullName: data.fullName,
            email: data.email && normalizeEmail(data.email),
            phone: data.phone,
            isActive: data.isActive,
            passwordHash,
          },
          select: EMPLOYEE_FIELDS,
        });

        // A link already sent must not survive a change of address or password,
        // or a deactivation.
        if (data.email || passwordHash || data.isActive === false) {
          await tx.passwordResetToken.deleteMany({ where: { userId: id } });
        }

        // A new password or a deactivation closes the employee's session.
        if (passwordHash || data.isActive === false) {
          await tx.refreshToken.deleteMany({ where: { userId: id } });
        }

        return updated;
      });

      return { message: translate('messages.USER_UPDATED_SUCCESSFULLY'), user };
    } catch (error) {
      throw this.toHttpError(error);
    }
  }

  // Soft delete: the row stays, because tickets point to it.
  async deleteBusinessUser(businessId: string, id: string) {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id, ...employeeOf(businessId) },
          data: { deletedAt: new Date(), isActive: false },
        });
        await tx.refreshToken.deleteMany({ where: { userId: id } });
        await tx.passwordResetToken.deleteMany({ where: { userId: id } });
      });

      return { message: translate('messages.USER_DELETED_SUCCESSFULLY') };
    } catch (error) {
      throw this.toHttpError(error);
    }
  }
}
