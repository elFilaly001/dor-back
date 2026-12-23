import { JwtService } from '@nestjs/jwt';
import type { Socket } from 'socket.io';
import { TokenService } from '../../auth/services/token.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import { ConnectionService } from './connection.service';

process.env.ACCESS_JWT_SECRET = 'test-secret';
const jwt = new JwtService();
const token = jwt.sign(
  { sub: 'u', businessId: 'b', role: 'EMP', sid: 'x' },
  { secret: 'test-secret' },
);

const connect = async (isActive: boolean) => {
  const state = { isActive: true, deletedAt: null };
  const prisma = {
    refreshToken: {
      findFirst: () =>
        Promise.resolve({ user: { ...state, isActive, business: state } }),
    },
  } as unknown as PrismaService;
  const rooms = new Set<string>();
  const socket = {
    id: 's',
    handshake: { headers: { cookie: `accessToken=${token}` } },
    join: (room: string | string[]) =>
      [room].flat().forEach((name) => rooms.add(name)),
    leave: (room: string) => rooms.delete(room),
  } as unknown as Socket;

  const service = new ConnectionService(new TokenService(jwt), prisma);
  await service.register(socket);
  return [...rooms];
};

describe('ConnectionService', () => {
  it('puts staff in their rooms', async () => {
    await expect(connect(true)).resolves.toEqual([
      'user:u',
      'session:x',
      'business:b',
    ]);
  });

  it('leaves a deactivated user a guest, whatever the token says', async () => {
    await expect(connect(false)).resolves.toEqual([]);
  });
});
