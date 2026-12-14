import type { Request } from 'express';
import type { UserRole } from '../../generated/prisma/enums';

// What every access and refresh token carries. Login and refresh both build it
// here, so they cannot drift apart.
export type TokenPayload = {
  sub: string;
  businessId: string;
  role: UserRole;
};

// A request that AuthGuard has let through.
export type AuthRequest = Request & { user: TokenPayload };

export function toTokenPayload(user: {
  id: string;
  businessId: string;
  role: UserRole;
}): TokenPayload {
  return { sub: user.id, businessId: user.businessId, role: user.role };
}

// A valid signature does not prove the fields are there.
export function isTokenPayload(value: unknown): value is TokenPayload {
  const payload = value as Partial<TokenPayload> | null;
  return (
    typeof payload?.sub === 'string' &&
    typeof payload.businessId === 'string' &&
    (payload.role === 'DIR' || payload.role === 'EMP')
  );
}
