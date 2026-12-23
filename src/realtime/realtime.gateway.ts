import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { isAllowedOrigin } from './allowed-origin';
import { ConnectionService } from './services/connection.service';

@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL, credentials: true },
  // CORS does not stop a websocket upgrade, so the origin is checked here too.
  allowRequest: (
    request: { headers: { origin?: string } },
    callback: (error: string | null, success: boolean) => void,
  ) => callback(null, isAllowedOrigin(request.headers.origin)),
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  constructor(private readonly connections: ConnectionService) {}

  afterInit(server: Server) {
    this.connections.setServer(server);
  }

  async handleConnection(socket: Socket) {
    await this.connections.register(socket);
  }

  handleDisconnect(socket: Socket) {
    this.connections.unregister(socket);
  }
}
