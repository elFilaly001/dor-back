import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { DirectorsService } from './directors.service';
import { DirectorsController } from './directors.controller';

@Module({
  imports: [UsersModule],
  controllers: [DirectorsController],
  providers: [DirectorsService],
})
export class DirectorsModule {}
