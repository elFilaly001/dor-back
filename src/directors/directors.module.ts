import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { DirectorsService } from './services/directors.service';
import { DirectorsController } from './directors.controller';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [DirectorsController],
  providers: [DirectorsService],
})
export class DirectorsModule {}
