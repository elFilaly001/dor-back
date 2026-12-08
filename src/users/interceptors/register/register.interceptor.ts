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

  let phone = value.replace(/[^\d+]/g, ''); // keep digits and +
  phone = phone.replace(/(?!^)\+/g, ''); // + only allowed at the start

  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`; // 00212... -> +212...

  if (phone.startsWith('+2120')) phone = `+212${phone.slice(5)}`; // +212 (0)6... -> +2126...
  else if (/^0\d{9}$/.test(phone)) phone = `+212${phone.slice(1)}`; // 0612345678
  else if (/^212\d{9}$/.test(phone)) phone = `+${phone}`; // 212612345678

  return phone;
};

type Obj = Record<string, unknown>;

const isObject = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null;

@Injectable()
export class RegisterInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const body: unknown = context.switchToHttp().getRequest<Request>().body;

    if (isObject(body)) {
      // Register: { user: {...}, business: { name, phone, ... } }
      if (isObject(body.business)) {
        if ('name' in body.business) {
          body.business.name = normalizeName(body.business.name);
        }
        if ('phone' in body.business) {
          body.business.phone = normalizePhone(body.business.phone);
        }
      }

      // Forgot password: { email, BusinessName, Businessphone }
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