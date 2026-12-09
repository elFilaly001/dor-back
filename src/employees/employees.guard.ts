import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Observable } from 'rxjs';

@Injectable()
export class DirectorsGuard implements CanActivate {
  
  constructor(private readonly jwtService: JwtService) {}
  
  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {

    const request = context.switchToHttp().getRequest();

    const accessToken = request.cookies?.accessToken;

      if (!accessToken) {
      throw new UnauthorizedException('Access token is missing');
    }

    try {
      const payload = this.jwtService.verify(accessToken, {
        secret: process.env.ACCESS_JWT_SECRET,
      });

      if (payload.role !== 'EMP') {
        throw new UnauthorizedException('Access denied: Not a director');
      }

      request.user = payload;
    } catch (error) {
      throw new UnauthorizedException('Access token is invalid or expired');
    }

    return true;
  }
}
