// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('./prisma', () => ({ prisma: {} }));

import { generateTokenPair, hashPassword, revokeToken, verifyPassword, verifyToken } from './auth';
import { __resetTokenBlacklistForTest } from './tokenBlacklist';

afterEach(() => {
  __resetTokenBlacklistForTest();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test('sign-ins during the same second get independent access and refresh credentials', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-17T08:00:00Z'));
  vi.stubEnv('JWT_SECRET', 'auth-unit-test-secret');
  const first = generateTokenPair('same-user');
  const second = generateTokenPair('same-user');
  expect(first.accessToken).not.toBe(second.accessToken);
  expect(first.refreshToken).not.toBe(second.refreshToken);

  expect(await revokeToken(first.accessToken)).toBe(true);
  expect(await revokeToken(first.refreshToken)).toBe(true);
  expect(verifyToken(first.accessToken)).toBeNull();
  expect(verifyToken(first.refreshToken)).toBeNull();
  expect(verifyToken(second.accessToken)).toEqual({ userId: 'same-user', type: 'access' });
  expect(verifyToken(second.refreshToken)).toEqual({ userId: 'same-user', type: 'refresh' });
});

test('verifyPassword rejects plaintext passwords and accepts bcrypt hashes', async () => {
  expect(await verifyPassword('123456', '123456')).toBe(false);
  expect(await verifyPassword('', '')).toBe(false);
  const hashed = await hashPassword('StrongPass!123');
  expect(hashed.startsWith('$2')).toBe(true);
  expect(await verifyPassword('StrongPass!123', hashed)).toBe(true);
  expect(await verifyPassword('WrongPass!123', hashed)).toBe(false);
});

test('revokeToken ignores malformed or wrongly-signed tokens without polluting the blacklist', async () => {
  vi.stubEnv('JWT_SECRET', 'auth-unit-test-secret');
  expect(await revokeToken('')).toBe(false);
  expect(await revokeToken('not-a-jwt')).toBe(false);
  expect(await revokeToken('eyJhbGciOiJub25lIn0.eyJ1c2VySWQiOiJ4In0.')).toBe(false);
});
