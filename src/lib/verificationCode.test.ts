// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest';
import { VerificationStoreUnavailableError, createVerificationCode, deleteCode, verifyCode } from './verificationCode';

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await deleteCode('alice@example.com').catch(() => {});
  await deleteCode('bob@example.com').catch(() => {});
});

test('generates a 6-digit code, enforces cooldown, and invalidates after single use', async () => {
  const created = await createVerificationCode('Alice@Example.com');
  expect('code' in created).toBe(true);
  if (!('code' in created)) return;
  expect(created.code).toMatch(/^\d{6}$/);

  // Cooldown rejects immediate resend
  const second = await createVerificationCode('alice@example.com');
  expect('error' in second).toBe(true);

  // Wrong code increments attempts
  const wrong = await verifyCode('alice@example.com', '000000');
  expect(typeof wrong).toBe('string');

  // Correct code succeeds once and is consumed
  expect(await verifyCode('ALICE@example.com', created.code)).toBe(true);
  expect(typeof (await verifyCode('alice@example.com', created.code))).toBe('string');
});

test('locks out after 5 wrong attempts', async () => {
  const created = await createVerificationCode('bob@example.com');
  if (!('code' in created)) throw new Error('expected code');
  const bad = created.code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) {
    expect(typeof (await verifyCode('bob@example.com', bad))).toBe('string');
  }
  const sixth = await verifyCode('bob@example.com', created.code);
  expect(sixth).toContain('错误次数过多');
});

test('throws VerificationStoreUnavailableError when REDIS_URL points to unreachable Redis', async () => {
  vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:1');
  await expect(createVerificationCode('alice@example.com')).rejects.toBeInstanceOf(VerificationStoreUnavailableError);
});
