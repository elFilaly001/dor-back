import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';


const normalizeName = (value: unknown): unknown =>
  typeof value === 'string'
    ? value.normalize('NFC').replace(/\s+/g, ' ').trim()
    : value;


const normalizePhone = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;

  let phone = value.replace(/[^\d+]/g, ''); 
  phone = phone.replace(/(?!^)\+/g, '');

  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`; 
  if (phone.startsWith('+2120')) phone = `+212${phone.slice(5)}`; 
  else if (/^0\d{9}$/.test(phone)) phone = `+212${phone.slice(1)}`; 
  else if (/^212\d{9}$/.test(phone)) phone = `+${phone}`; 

  return phone;
};

type Obj = Record<string, unknown>;

const isObject = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null;

@Injectable()
export class ForgetPasswordInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const body: unknown = context.switchToHttp().getRequest<Request>().body;

    if (isObject(body)) {
      if ('BusinessName' in body) {
        body.BusinessName = normalizeName(body.BusinessName);
      }
      if ('Businessphone' in body) {
        body.Businessphone = normalizePhone(body.Businessphone);
      }
    }

    return next.handle();
  }
}