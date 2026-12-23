import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import cookieParser from 'cookie-parser';
import { ValidationPipe } from '@nestjs/common';
import { validationException } from './common/validation-exception';

// Without them the API would start and fail at the first login, and one secret
// for both would let a refresh token pass as an access token.
function checkJwtSecrets() {
  const { ACCESS_JWT_SECRET, REFRESH_JWT_SECRET } = process.env;
  if (!ACCESS_JWT_SECRET || !REFRESH_JWT_SECRET) {
    throw new Error('ACCESS_JWT_SECRET and REFRESH_JWT_SECRET must be set');
  }
  if (ACCESS_JWT_SECRET === REFRESH_JWT_SECRET) {
    throw new Error('ACCESS_JWT_SECRET and REFRESH_JWT_SECRET must differ');
  }
}

async function bootstrap() {
  checkJwtSecrets();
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
