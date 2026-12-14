import { isUUID } from 'class-validator';

export function encodeResetToken(id: string, secret: string): string {
  return Buffer.from(`${id}.${secret}`).toString('base64url');
}

export function decodeResetToken(
  token: string,
): { id: string; secret: string } | null {
  const decoded = Buffer.from(token, 'base64url').toString('utf8');
  const dot = decoded.indexOf('.');
  if (dot < 1) return null;

  const id = decoded.slice(0, dot);
  const secret = decoded.slice(dot + 1);
  if (!isUUID(id) || !secret) return null;

  return { id, secret };
}
