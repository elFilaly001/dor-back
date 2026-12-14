import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { translate } from '../../common/translate';
import { PrismaService } from '../../prisma/services/prisma.service';
import { AccountMailService } from './account-mail.service';
import { RegisterUserAndBusinessDto } from '../DTO/Register.dto';
import { EmailVerificationService } from './email-verification.service';
import { AttemptLimiter } from '../utils/attempt-limiter';
import { emailKey } from '../utils/email-domain';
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
        const { id: businessId } = await tx.business.create({
          data: {
            name: business.name,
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
}
