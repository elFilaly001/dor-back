import type { PasswordService } from '../../auth/services/password.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { ConnectionService } from '../../realtime/services/connection.service';
import { DirectorsService } from './directors.service';

jest.mock('../../common/translate', () => ({
  translate: (key: string) => key,
}));

const setup = () => {
  const disconnected: string[] = [];
  const db = { fails: false };
  const prisma = {
    user: { findFirst: () => Promise.resolve({ email: 'a@shop.test' }) },
    $transaction: () =>
      db.fails ? Promise.reject(new Error('db')) : Promise.resolve({}),
  } as unknown as PrismaService;
  const connections = {
    disconnectUser: (id: string) => disconnected.push(id),
  } as unknown as ConnectionService;
  const service = new DirectorsService(
    prisma,
    {} as PasswordService,
    connections,
  );
  return { service, disconnected, db };
};

describe('DirectorsService', () => {
  it('limits email changes, not an unchanged address', async () => {
    const { service } = setup();
    const change = (email: string) =>
      service.updateBusinessUser('b', 'u', { email });

    for (let i = 0; i < 10; i++) await change(`new${i}@shop.test`);

    await expect(change('one-more@shop.test')).rejects.toThrow(
      'errors.TOO_MANY_REQUESTS',
    );
    await expect(change(' A@Shop.test ')).resolves.toBeDefined();
  });

  it('disconnects the employee once the change is saved', async () => {
    const { service, disconnected, db } = setup();

    await service.updateBusinessUser('b', 'renamed', { fullName: 'A' });
    await service.updateBusinessUser('b', 'off', { isActive: false });
    await service.deleteBusinessUser('b', 'deleted');
    db.fails = true;
    await expect(service.deleteBusinessUser('b', 'failed')).rejects.toThrow();

    expect(disconnected).toEqual(['off', 'deleted']);
  });
});
