import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** Constant-time comparison. Hashing first makes both sides the same length. */
export function safeEqual(a: string, b: string): boolean {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Session token: "<expiry in ms>.<signature>". Signed with a key derived from the app password,
 * so changing the password logs every device out. Nothing is stored on the server.
 */
export function createToken(password: string, expiresAt: number): string {
  return `${expiresAt}.${sign(password, String(expiresAt))}`;
}

export function isValidToken(
  password: string,
  token: string | undefined,
  now = Date.now(),
): boolean {
  const [expiresAt, signature, ...rest] = token?.split('.') ?? [];
  if (!expiresAt || !signature || rest.length > 0) return false;
  return safeEqual(signature, sign(password, expiresAt)) && Number(expiresAt) > now;
}

function sign(password: string, value: string): string {
  return createHmac('sha256', password).update(`vocab-coach-session:${value}`).digest('base64url');
}
