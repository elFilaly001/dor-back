import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/services/prisma.service';

const REQUIRED_ENV = ['DATABASE_URL'];

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(private readonly prisma: PrismaService) {}

  async health() {
    const envLoaded = REQUIRED_ENV.every((key) => !!process.env[key]);

    let dbUp = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbUp = true;
    } catch (error) {
      this.logger.error('Database health check failed', error);
    }

    const body = {
      status: envLoaded && dbUp ? 'ok' : 'error',
      app: 'up',
      env: envLoaded ? 'loaded' : 'missing',
      database: dbUp ? 'up' : 'down',
    };

    if (body.status !== 'ok') {
      throw new ServiceUnavailableException(body);
    }
    return body;
  }
}
