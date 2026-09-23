import { expect, type Page } from '@playwright/test';

// The seed writes these; keeping one copy here stops the flows from drifting apart.
export const ACCOUNTS = {
  ownerA: { email: 'gates-a@test.local', password: 'gates-pw-a', name: 'Gates A' },
  editorB: { email: 'gates-b@test.local', password: 'gates-pw-b', name: 'Gates B' },
  viewerC: { email: 'gates-c@test.local', password: 'gates-pw-c', name: 'Gates C' },
} as const;

export const DEMO_PROJECT = { id: 'seed-project-demo', name: '门禁演示项目' };

/**
 * Signs in through the real dialog.
 *
 * Selectors are roles, visible text and placeholders only: no test ids are added to
 * product code for the sake of the tests. The e-mail and password labels are plain
 * <label> elements with no htmlFor, so the inputs have no accessible name and the
 * placeholder is the only user-visible handle. That is an accessibility gap, recorded
 * in this requirement's ACCEPTANCE notes.
 */
export async function signIn(page: Page, account = ACCOUNTS.ownerA): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByPlaceholder('you@example.com').fill(account.email);
  await page.getByPlaceholder('输入密码').fill(account.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 15_000 });
}
