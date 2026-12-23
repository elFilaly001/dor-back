import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AccountMailService } from './services/account-mail.service';
import { AuthController } from './auth.controller';
import { EmailVerificationService } from './services/email-verification.service';
import { PasswordService } from './services/password.service';
import { RegistrationService } from './services/registration.service';
import { SessionService } from './services/session.service';
import { TokenService } from './services/token.service';

@Module({
  imports: [MailModule, RealtimeModule],
  controllers: [AuthController],
  providers: [
    AccountMailService,
    EmailVerificationService,
    PasswordService,
    RegistrationService,
    SessionService,
    TokenService,
  ],
  // Directors send invite links. AuthGuard needs TokenService wherever it is used.
  exports: [PasswordService, TokenService],
})
export class AuthModule {}
