import * as argon2 from 'argon2';
import { UnauthorizedException } from '@nestjs/common';
import { EmailVerificationService } from './email-verification.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { AccountMailService } from './account-mail.service';
import type { TokenService } from './token.service';

async function serviceWithPassword(password: string) {
  const $transaction = jest.fn();
  const service = new EmailVerificationService(
    {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'user',
          email: 'ali@gmail.com',
          businessId: 'business',
          passwordHash: await argon2.hash(password),
        }),
      },
      business: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction,
    } as unknown as PrismaService,
    {
      verifyEmailToken: () => ({ sub: 'user', email: 'ali@gmail.com' }),
    } as unknown as TokenService,
    {} as AccountMailService,
  );
  return { service, $transaction };
}

describe('EmailVerificationService.verify', () => {
  it('does not confirm with a wrong password', async () => {
    const { service, $transaction } = await serviceWithPassword('password123');

    await expect(service.verify('token', 'wrong-password')).rejects.toThrow(
      UnauthorizedException,
    );
    expect($transaction).not.toHaveBeenCalled();
  });

  it('confirms with the account password', async () => {
    const { service, $transaction } = await serviceWithPassword('password123');

    await service.verify('token', 'password123');
    expect($transaction).toHaveBeenCalledTimes(1);
  });
});
