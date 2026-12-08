import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';

@Injectable()
export class ResetPasswordInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const token = context.switchToHttp().getRequest().param.token;
    const {data} = context.switchToHttp().getRequest().body;
    if (!token || !data) {
      throw new Error('Token or data is missing');
    }

    if (data.password !== data.confirmPassword) {
      throw new Error('Password and confirm password do not match');
    }

    return next.handle();
  }
}
