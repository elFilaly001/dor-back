import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import cookieParser from 'cookie-parser';
import { ValidationPipe } from '@nestjs/common';
import { validationException } from './common/validation-exception';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Next.js (and later Nginx) calls the API for the browser. Believe the address
  // they forward, but only from these hops, so rate limits are per user.
  app.set('trust proxy', process.env.TRUST_PROXY ?? 'loopback');

  app.use(cookieParser());
  app.enableCors({ origin: process.env.FRONTEND_URL, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationException,
    }),
  );
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
