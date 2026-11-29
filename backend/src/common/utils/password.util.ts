import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

const PREFIX = 'scrypt$';

/** Salted scrypt hash, stored as `scrypt$<salt>$<hash>` (both hex). */
export function hashPassword(plain: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(plain, salt, 64);
  return `${PREFIX}${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function isHashed(stored: string): boolean {
  return typeof stored === 'string' && stored.startsWith(PREFIX);
}

/**
 * Verifies against either a scrypt hash or a legacy plaintext value.
 * Existing demo/test accounts still hold plaintext passwords, so those keep
 * working; callers should re-hash on successful login (see `needsRehash`).
 */
export function verifyPassword(plain: string, stored: string): boolean {
  if (typeof plain !== 'string' || typeof stored !== 'string') return false;

  if (isHashed(stored)) {
    const [, saltHex, hashHex] = stored.split('$');
    if (!saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = scryptSync(plain, Buffer.from(saltHex, 'hex'), expected.length);
    return timingSafeEqual(actual, expected);
  }

  const a = Buffer.from(plain);
  const b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function needsRehash(stored: string): boolean {
  return !isHashed(stored);
}
