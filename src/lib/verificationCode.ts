/**
 * Verification code management module.
 *
 * In-memory store with generate / verify / cooldown / auto-cleanup. Suitable for a
 * single-instance open-source deployment (no Redis / external infra required). For a
 * multi-instance deployment this should be swapped for a shared store (Redis, etc.).
 */

interface CodeEntry {
  code: string;
  expiresAt: number; // expiry timestamp (ms)
  attempts: number; // number of verification attempts so far
  createdAt: number; // creation timestamp (ms)
}

// In-memory store: email -> CodeEntry
const codeStore = new Map<string, CodeEntry>();

// Config
const CODE_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const CODE_COOLDOWN_MS = 60 * 1000; // 60 second cooldown between sends
const MAX_ATTEMPTS = 5; // max verification attempts

/**
 * Generate a 6-digit numeric verification code.
 */
function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Create a verification code for the given email.
 * @returns { code, cooldown } on success, or { error, retryAfter } if still in cooldown.
 */
export function createVerificationCode(
  email: string,
): { code: string; cooldown: number } | { error: string; retryAfter: number } {
  const normalizedEmail = email.toLowerCase().trim();
  const existing = codeStore.get(normalizedEmail);
  const now = Date.now();

  // Cooldown check
  if (existing && now - existing.createdAt < CODE_COOLDOWN_MS) {
    const retryAfter = Math.ceil((CODE_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
    return { error: '发送过于频繁，请稍后重试', retryAfter };
  }

  const code = generateCode();
  codeStore.set(normalizedEmail, {
    code,
    expiresAt: now + CODE_EXPIRY_MS,
    attempts: 0,
    createdAt: now,
  });

  return { code, cooldown: 60 };
}

/**
 * Verify a code for the given email.
 * @returns true if valid, otherwise an error message string.
 */
export function verifyCode(email: string, code: string): true | string {
  const normalizedEmail = email.toLowerCase().trim();
  const entry = codeStore.get(normalizedEmail);

  if (!entry) {
    return '验证码不存在或已过期，请重新获取';
  }

  // Expiry check
  if (Date.now() > entry.expiresAt) {
    codeStore.delete(normalizedEmail);
    return '验证码已过期，请重新获取';
  }

  // Attempt-count check
  if (entry.attempts >= MAX_ATTEMPTS) {
    codeStore.delete(normalizedEmail);
    return '验证码错误次数过多，请重新获取';
  }

  // Code match
  if (entry.code !== code.trim()) {
    entry.attempts++;
    return `验证码错误，还可尝试 ${MAX_ATTEMPTS - entry.attempts} 次`;
  }

  // Valid — delete (single use)
  codeStore.delete(normalizedEmail);
  return true;
}

/**
 * Delete the verification code for the given email.
 */
export function deleteCode(email: string): void {
  codeStore.delete(email.toLowerCase().trim());
}

// Periodically clean up expired codes (every 10 minutes).
if (typeof setInterval !== 'undefined') {
  setInterval(
    () => {
      const now = Date.now();
      for (const [email, entry] of codeStore.entries()) {
        if (now > entry.expiresAt) {
          codeStore.delete(email);
        }
      }
    },
    10 * 60 * 1000,
  );
}
