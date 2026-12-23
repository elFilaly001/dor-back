import { RegistrationService } from './registration.service';
import { EMAIL_TOKEN_TTL_MS } from '../auth.constants';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { AccountMailService } from './account-mail.service';
import type { EmailVerificationService } from './email-verification.service';

const dto = {
  user: { fullName: 'Ali', email: 'ali@gmail.com', password: 'password123' },
  business: { name: 'Cafe', address: 'Rabat', phone: '0612', openingHours: {} },
};

async function register(counts: { users: number; queues: number }) {
  const calls: string[] = [];
  const tx = {
    user: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'old-user',
        businessId: 'old-business',
        business: { _count: counts },
      }),
      deleteMany: jest.fn(async () => {
        calls.push('delete user');
        return { count: 1 };
      }),
      create: jest.fn(async () => ({ id: 'new-user' })),
    },
    business: {
      delete: jest.fn(async () => calls.push('delete business')),
      create: jest.fn(async () => ({ id: 'new-business' })),
    },
  };
  const service = new RegistrationService(
    {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    } as unknown as PrismaService,
    { sendLink: jest.fn() } as unknown as EmailVerificationService,
    {} as AccountMailService,
  );

  const result = await service.register(dto);
  return { result, calls, tx };
}

describe('RegistrationService stale registrations', () => {
  it('removes an old unverified one before creating', async () => {
    const { calls, tx } = await register({ users: 1, queues: 0 });

    expect(calls).toEqual(['delete user', 'delete business']);
    expect(tx.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          emailKey: 'ali@gmail.com',
          emailVerifiedAt: null,
        }),
      }),
    );
    // Only rows older than the email link are touched.
    const [[{ where }]] = tx.user.findFirst.mock.calls as any;
    const age = Date.now() - where.createdAt.lt.getTime();
    expect(Math.abs(age - EMAIL_TOKEN_TTL_MS)).toBeLessThan(5000);
  });

  it.each([
    { users: 2, queues: 0 },
    { users: 1, queues: 1 },
  ])('keeps a business in use: %j', async (counts) => {
    const { calls, result } = await register(counts);

    expect(calls).toEqual([]);
    expect(result).toEqual({ message: 'messages.REGISTERED' });
  });
});
