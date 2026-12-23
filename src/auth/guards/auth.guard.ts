import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { TokenService } from '../services/token.service';
import { translate } from '../../common/translate';
import { PrismaService } from '../../prisma/services/prisma.service';
import type { TokenPayload } from '../utils/token-payload';
import { isSessionActive } from '../utils/account';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const accessToken = request.cookies?.accessToken;

    if (!accessToken) {
      throw new UnauthorizedException(translate('errors.UNAUTHORIZED'));
    }

    let payload: TokenPayload;
    try {
      payload = this.tokens.verifyAccessToken(accessToken);
    } catch {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }

    // The token outlives a logout or deactivation, so ask the database.
    if (!(await isSessionActive(this.prisma, payload))) {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }

    request.user = payload;
    return true;
  }
}
