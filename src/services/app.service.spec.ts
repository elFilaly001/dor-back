import { ServiceUnavailableException } from '@nestjs/common';
import { AppService } from './app.service';
import type { PrismaService } from '../prisma/services/prisma.service';

const serviceWith = (query: () => Promise<unknown>) =>
  new AppService({ $queryRaw: query } as unknown as PrismaService);

describe('AppService health', () => {
  beforeAll(() => {
    process.env.DATABASE_URL ??= 'postgresql://test';
  });

  it('is ok when the database answers', async () => {
    await expect(serviceWith(async () => 1).health()).resolves.toMatchObject({
      status: 'ok',
    });
  });

  it('is unavailable when the database does not', async () => {
    const down = serviceWith(() => Promise.reject(new Error('down')));
    await expect(down.health()).rejects.toThrow(ServiceUnavailableException);
  });
});
