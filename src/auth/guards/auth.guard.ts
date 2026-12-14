import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Observable } from 'rxjs';
import { isTokenPayload } from '../utils/token-payload';
import { translate } from '../../common/translate';

@Injectable()
export class AuthGuard implements CanActivate {

  constructor(private readonly jwtService: JwtService) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request = context.switchToHttp().getRequest();

    const accessToken = request.cookies?.accessToken;

    if (!accessToken) {
      throw new UnauthorizedException(translate('errors.UNAUTHORIZED'));
    }

    try {
      const payload = this.jwtService.verify(accessToken, {
        secret: process.env.ACCESS_JWT_SECRET,
      });

      if (!isTokenPayload(payload)) {
        throw new UnauthorizedException();
      }

      request.user = payload;
      return true;
    } catch (error) {
      throw new UnauthorizedException(translate('errors.SESSION_EXPIRED'));
    }
  }
}
