// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('./prisma', () => ({ prisma: {} }));

import { generateTokenPair, revokeToken, verifyToken } from './auth';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test('sign-ins during the same second get independent access and refresh credentials', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-17T08:00:00Z'));
  vi.stubEnv('JWT_SECRET', 'auth-unit-test-secret');
  const first = generateTokenPair('same-user');
  const second = generateTokenPair('same-user');
  expect(first.accessToken).not.toBe(second.accessToken);
  expect(first.refreshToken).not.toBe(second.refreshToken);

  revokeToken(first.accessToken);
  revokeToken(first.refreshToken);
  expect(verifyToken(first.accessToken)).toBeNull();
  expect(verifyToken(first.refreshToken)).toBeNull();
  expect(verifyToken(second.accessToken)).toEqual({ userId: 'same-user', type: 'access' });
  expect(verifyToken(second.refreshToken)).toEqual({ userId: 'same-user', type: 'refresh' });
});
