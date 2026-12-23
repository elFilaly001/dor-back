import { Injectable, Logger } from '@nestjs/common';
import { parseCookie } from 'cookie';
import type { Server, Socket } from 'socket.io';
import { isSessionActive } from '../../auth/utils/account';
import { TokenService } from '../../auth/services/token.service';
import type { TokenPayload } from '../../auth/utils/token-payload';
import { PrismaService } from '../../prisma/services/prisma.service';

export const businessRoom = (businessId: string) => `business:${businessId}`;
export const userRoom = (userId: string) => `user:${userId}`;
export const sessionRoom = (sid: string) => `session:${sid}`;

// Knows who is connected. Staff are identified by the accessToken cookie sent
// with the handshake; a customer has no account and stays anonymous.
// In memory: separate per API instance (step 5 deals with that).
@Injectable()
export class ConnectionService {
  private readonly logger = new Logger(ConnectionService.name);
  private readonly staff = new Map<string, TokenPayload>(); // socket id -> user

  private server?: Server;

  constructor(
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  // The gateway hands over the server once Socket.io is up.
  setServer(server: Server): void {
    this.server = server;
  }

  // Closes every tab of a person. Their client does not reconnect by itself.
  disconnectUser(userId: string): void {
    this.server?.in(userRoom(userId)).disconnectSockets(true);
  }

  // Closes the tabs of one login, on one device.
  disconnectSession(sid: string): void {
    this.server?.in(sessionRoom(sid)).disconnectSockets(true);
  }

  // Call once per new socket. Never throws: a bad token means a guest.
  async register(socket: Socket): Promise<TokenPayload | null> {
    const user = await this.joinStaff(socket);
    this.logger.debug(`connected ${socket.id} (${user ? user.role : 'guest'})`);
    return user;
  }

  // One room per business keeps tenants apart; one per user and per session
  // lets us reach their tabs.
  private async joinStaff(socket: Socket): Promise<TokenPayload | null> {
    const user = this.readUser(socket);
    if (!user) return null;

    // Joined before the check: a logout or deactivation that commits during
    // the check then still finds this socket.
    const own = [userRoom(user.sub), sessionRoom(user.sid)];
    await socket.join(own);
    const active = await isSessionActive(this.prisma, user).catch((error) => {
      this.logger.error(`account check failed: ${error}`);
      return false;
    });
    if (!active || socket.disconnected) {
      for (const room of own) await socket.leave(room);
      return null;
    }

    this.staff.set(socket.id, user);
    await socket.join(businessRoom(user.businessId));
    return user;
  }

  unregister(socket: Socket): void {
    this.staff.delete(socket.id);
    this.logger.debug(`disconnected ${socket.id}`);
  }

  getUser(socketId: string): TokenPayload | undefined {
    return this.staff.get(socketId);
  }

  // Staff sockets only, for tests and the dashboard's "who is online".
  countStaff(businessId: string): number {
    let total = 0;
    for (const user of this.staff.values()) {
      if (user.businessId === businessId) total++;
    }
    return total;
  }

  // The token is only checked here, at the handshake. It lives 15 minutes, so
  // a long-lived socket can outlive it: the client reconnects after a refresh.
  private readUser(socket: Socket): TokenPayload | null {
    const header = socket.handshake.headers.cookie;
    if (!header) return null;
    const token = parseCookie(header).accessToken;
    if (!token) return null;
    try {
      return this.tokens.verifyAccessToken(token);
    } catch {
      return null;
    }
  }
}
