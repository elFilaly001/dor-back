import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { translate } from '../../common/translate';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { AccountMailService } from './account-mail.service';
import { EMAIL_TOKEN_TTL_MS } from '../auth.constants';
import { RegisterUserAndBusinessDto } from '../DTO/Register.dto';
import { EmailVerificationService } from './email-verification.service';
import { AttemptLimiter } from '../utils/attempt-limiter';
import { emailKey } from '../utils/email-domain';
import { businessPrefix } from '../utils/business-prefix';
import { normalizeEmail } from '../utils/normalize';

@Injectable()
export class RegistrationService {
  private readonly existsMails = new AttemptLimiter(3, 60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: EmailVerificationService,
    private readonly mails: AccountMailService,
  ) {}

  async register({ user, business }: RegisterUserAndBusinessDto) {
    const email = normalizeEmail(user.email);
    const passwordHash = await argon2.hash(user.password);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await this.removeStale(tx, emailKey(email));

        const { id: businessId } = await tx.business.create({
          data: {
            name: business.name,
            prefix: businessPrefix(business.name),
            address: business.address,
            phone: business.phone,
            openingHours: business.openingHours,
          },
        });

        return tx.user.create({
          data: {
            businessId,
            fullName: user.fullName,
            email,
            emailKey: emailKey(email),
            passwordHash,
            role: 'DIR',
          },
          select: { id: true },
        });
      });

      this.verification.sendLink(created.id, email);
    } catch (error: any) {
      if (error?.code !== 'P2002') throw error;
      if (this.existsMails.hit(email)) {
        this.mails.sendInBackground(email, '/login', 'exists');
      }
    }

    return { message: translate('messages.REGISTERED') };
  }

  // A registration never verified must not hold its email forever. It could not
  // log in, so there is nothing in its business to lose.
  private async removeStale(
    tx: Prisma.TransactionClient,
    key: string,
  ): Promise<void> {
    const stale = await tx.user.findFirst({
      where: {
        emailKey: key,
        role: 'DIR',
        emailVerifiedAt: null,
        isActive: true,
        deletedAt: null,
        createdAt: { lt: new Date(Date.now() - EMAIL_TOKEN_TTL_MS) },
      },
      select: {
        id: true,
        businessId: true,
        business: {
          select: { _count: { select: { users: true, queues: true } } },
        },
      },
    });
    if (!stale) return;

    const { users, queues } = stale.business._count;
    if (users !== 1 || queues !== 0) return;

    // Matches nothing if the email was verified in the meantime.
    const { count } = await tx.user.deleteMany({
      where: { id: stale.id, emailVerifiedAt: null },
    });
    if (count === 1) {
      await tx.business.delete({ where: { id: stale.businessId } });
    }
  }
}
