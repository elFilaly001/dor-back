import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { TokenService } from '../services/token.service';
import { translate } from '../../common/translate';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request = context.switchToHttp().getRequest();

    const accessToken = request.cookies?.accessToken;

    if (!accessToken) {
      throw new UnauthorizedException(translate('errors.UNAUTHORIZED'));
    }

    try {
      request.user = this.tokens.verifyAccessToken(accessToken);
      return true;
    } catch {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }
  }
}
