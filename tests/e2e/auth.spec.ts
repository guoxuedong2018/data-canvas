import { expect, test } from '@playwright/test';
import { ACCOUNTS, DEMO_PROJECT, openProject, signIn } from './fixtures';

// Core flow 1 of 7: sign in and sign out.
test.describe('登录与登出', () => {
  test('用种子账号登录后能打开自己的项目', async ({ page }) => {
    await signIn(page, ACCOUNTS.ownerA);
    await openProject(page, DEMO_PROJECT);
  });

  test('密码错误时留在对话框里并给出提示', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByPlaceholder('you@example.com').fill(ACCOUNTS.ownerA.email);
    await page.getByPlaceholder('输入密码').fill('wrong-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText(/错误|失败/).first()).toBeVisible({ timeout: 10_000 });
  });

  test('刷新后会话仍然有效', async ({ page }) => {
    await signIn(page, ACCOUNTS.ownerA);
    await page.reload();
    await expect(page.getByRole('button', { name: '账号菜单' })).toBeVisible({ timeout: 15_000 });
  });

  test('退出登录后回到落地页，刷新也不会恢复会话', async ({ page }) => {
    await signIn(page, ACCOUNTS.ownerA);
    await page.getByRole('button', { name: '账号菜单' }).click();
    await page.getByText('退出登录', { exact: true }).click();

    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '账号菜单' })).toHaveCount(0);
  });
});
