import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RealtimeGateway } from './realtime.gateway';
import { ConnectionService } from './services/connection.service';

describe('RealtimeGateway handshake', () => {
  const before = process.env.FRONTEND_URL;
  const connections = { setServer: jest.fn() };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    process.env.FRONTEND_URL = 'http://localhost:3001';
    const module = await Test.createTestingModule({
      providers: [
        RealtimeGateway,
        { provide: ConnectionService, useValue: connections },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/socket.io/?EIO=4&transport=polling`;
  });

  afterAll(async () => {
    await app.close();
    process.env.FRONTEND_URL = before;
  });

  const status = async (headers: Record<string, string>) =>
    (await fetch(url, { headers })).status;

  it('gets the server, and accepts only the frontend or no Origin', async () => {
    expect(connections.setServer).toHaveBeenCalled();
    expect(await status({ origin: 'http://localhost:3001' })).toBe(200);
    expect(await status({})).toBe(200);
    expect(await status({ origin: 'http://evil.test' })).toBe(403);
  });
});
