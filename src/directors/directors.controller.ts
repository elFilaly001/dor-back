import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthRequest } from '../auth/utils/token-payload';
import { translate } from '../common/translate';
import { DirectorsService } from './services/directors.service';
import {
  AddBusinessUserDto,
  UpdateBusinessUserDto,
} from './DTO/BusinessUsers.dto';
import { CreateQueueDto } from './DTO/queue.dto';

const uuid = new ParseUUIDPipe({
  exceptionFactory: () =>
    new BadRequestException(translate('errors.VALIDATION_ERROR')),
});

@Controller('directors')
@UseGuards(AuthGuard, RolesGuard)
@Roles('DIR')
// The global limit (5 per minute) is too low for a dashboard.
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class DirectorsController {
  constructor(private readonly directorsService: DirectorsService) {}

  // Each create sends an email to any address given, so it is limited harder.
  @Throttle({ default: { limit: 10, ttl: 60 * 60 * 1000 } }) // 10 per hour
  @Post('/employees')
  create(@Req() { user }: AuthRequest, @Body() dto: AddBusinessUserDto) {
    return this.directorsService.addBusinessUser(user.businessId, dto);
  }

  @Get('/employees')
  findAll(@Req() { user }: AuthRequest) {
    return this.directorsService.getAllBusinessUser(user.businessId);
  }

  @Get('/employees/:id')
  findOne(@Req() { user }: AuthRequest, @Param('id', uuid) id: string) {
    return this.directorsService.getBusinessUser(user.businessId, id);
  }

  @Patch('/employees/:id')
  update(
    @Req() { user }: AuthRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateBusinessUserDto,
  ) {
    return this.directorsService.updateBusinessUser(user.businessId, id, dto);
  }

  @Delete('/employees/:id')
  remove(@Req() { user }: AuthRequest, @Param('id', uuid) id: string) {
    return this.directorsService.deleteBusinessUser(user.businessId, id);
  }

  @Post('/queues')
  createQueue(@Req() { user }: AuthRequest, @Body() dto: CreateQueueDto) {
    return this.directorsService.createQueue(user.businessId, dto);
  }

  @Patch('/queues/:id/toggle')
  toggleQueue(@Req() { user }: AuthRequest, @Param('id', uuid) id: string) {
    return this.directorsService.toggleQueue(user.businessId, id);
  }
}
