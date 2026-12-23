import { Module } from '@nestjs/common';
import { TokenService } from '../auth/services/token.service';
import { RealtimeGateway } from './realtime.gateway';
import { ConnectionService } from './services/connection.service';

@Module({
  // TokenService holds no state. Importing AuthModule would make a cycle:
  // AuthModule needs ConnectionService.
  providers: [RealtimeGateway, ConnectionService, TokenService],
  exports: [ConnectionService],
})
export class RealtimeModule {}
