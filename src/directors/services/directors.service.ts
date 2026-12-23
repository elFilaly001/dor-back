import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { PasswordService } from '../../auth/services/password.service';
import { AttemptLimiter } from '../../auth/utils/attempt-limiter';
import { normalizeEmail } from '../../auth/utils/normalize';
import { translate } from '../../common/translate';
import { PrismaService } from '../../prisma/services/prisma.service';
import { ConnectionService } from '../../realtime/services/connection.service';
import {
  AddBusinessUserDto,
  UpdateBusinessUserDto,
} from '../DTO/BusinessUsers.dto';
import { CreateQueueDto } from '../DTO/queue.dto';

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

  // A changed address that is taken answers 409, which tells that it has an
  // account, so changes are limited like creates.
  private readonly emailChanges = new AttemptLimiter(10, 60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly connections: ConnectionService,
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

  private assertAllowed(limiter: AttemptLimiter, key: string): void {
    if (!limiter.hit(key)) {
      throw new HttpException(
        translate('errors.TOO_MANY_REQUESTS'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async addBusinessUser(businessId: string, data: AddBusinessUserDto) {
    this.assertAllowed(this.invites, businessId);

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
    if (data.email) {
      // Looked up in this business first, so another one's id is a 404. The
      // form may send the address back unchanged: that does not count.
      const { email } = await this.getBusinessUser(businessId, id);
      if (normalizeEmail(data.email) !== normalizeEmail(email)) {
        this.assertAllowed(this.emailChanges, businessId);
      }
    }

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

      // After the commit, so the ended sessions cannot reconnect.
      if (passwordHash || data.isActive === false) {
        this.connections.disconnectUser(id);
      }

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
      this.connections.disconnectUser(id);

      return { message: translate('messages.USER_DELETED_SUCCESSFULLY') };
    } catch (error) {
      throw this.toHttpError(error);
    }
  }

  // A queue is permanent: created once, then reused every day (QueueDay).
  // Its prefix is the business prefix + the machine number (AC1, AC2, ...),
  // unique per business, and never changes.
  async createQueue(businessId: string, dto: CreateQueueDto) {
    const business = await this.prisma.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { prefix: true },
    });
    if (!business) throw new NotFoundException(translate('errors.BAD_REQUEST'));

    // Two creates at once can pick the same number. The unique index
    // (businessId, prefix) rejects the second one (P2002): pick again.
    // Soft-deleted queues keep their number, so they are counted too.
    for (let attempt = 0; attempt < 3; attempt++) {
      const used = await this.prisma.queue.findMany({
        where: { businessId },
        select: { prefix: true },
      });
      const taken = new Set(used.map((q) => q.prefix));
      let n = 1;
      while (taken.has(`${business.prefix}${n}`)) n++;

      try {
        // The slug goes in the printed QR code: random, short, never reused.
        const queue = await this.prisma.queue.create({
          data: {
            businessId,
            name: dto.name,
            prefix: `${business.prefix}${n}`,
            slug: randomBytes(6).toString('base64url'),
          },
        });
        return {
          message: translate('messages.QUEUE_CREATED_SUCCESSFULLY'),
          queue,
        };
      } catch (error: any) {
        if (error?.code !== 'P2002') throw error;
      }
    }
    throw new ConflictException(translate('errors.BAD_REQUEST'));
  }

  // OPEN -> PAUSED, PAUSED -> OPEN, CLOSED -> error.
  async toggleQueue(businessId: string, id: string) {
    const queue = await this.prisma.queue.findFirst({
      where: { id, businessId, deletedAt: null },
    });
    if (!queue) {
      throw new NotFoundException(translate('errors.QUEUE_NOT_FOUND'));
    }
    if (queue.status === 'CLOSED') {
      throw new ConflictException(translate('errors.QUEUE_CLOSED'));
    }

    const pausing = queue.status === 'OPEN';
    const updated = await this.prisma.queue.update({
      where: { id: queue.id },
      data: { status: pausing ? 'PAUSED' : 'OPEN' },
    });

    return {
      message: translate(
        pausing ? 'messages.QUEUE_PAUSED' : 'messages.QUEUE_RESUMED',
      ),
      queue: updated,
    };
  }
}
