import { type Locator, type Page, expect } from '@playwright/test';

// The seed writes these; keeping one copy here stops the flows from drifting apart.
export const ACCOUNTS = {
  ownerA: { email: 'gates-a@test.local', password: 'gates-pw-a', name: 'Gates A' },
  editorB: { email: 'gates-b@test.local', password: 'gates-pw-b', name: 'Gates B' },
  viewerC: { email: 'gates-c@test.local', password: 'gates-pw-c', name: 'Gates C' },
} as const;

export const DEMO_PROJECT = { id: 'seed-project-demo', name: '门禁演示项目' };

/** Every flow owns one seeded project so parallel workers never share rows. */
export type Flow = 'edit' | 'import' | 'review' | 'viz' | 'collab' | 'defects';
export const flowProject = (flow: Flow) => ({ id: `seed-project-${flow}`, name: `门禁-${flow}` });

/**
 * Signs in through the real dialog.
 *
 * Selectors are roles, visible text and placeholders only: no test ids are added to
 * product code for the sake of the tests. The e-mail and password labels are plain
 * <label> elements with no htmlFor, so the placeholders are the only handle; that
 * accessibility gap is recorded in this requirement's ACCEPTANCE notes.
 */
export async function signIn(page: Page, account: (typeof ACCOUNTS)[keyof typeof ACCOUNTS] = ACCOUNTS.ownerA) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByPlaceholder('you@example.com').fill(account.email);
  await page.getByPlaceholder('输入密码').fill(account.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 15_000 });
  // Home redirects signed-in users with projects from / to /:projectId; wait for that
  // navigation to settle so subsequent clicks are not detached mid-transition.
  await page.waitForURL((url) => url.pathname !== '/', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: '账号菜单' })).toBeVisible({ timeout: 15_000 });
}

/** Opens a project by URL and waits for its name in the breadcrumb. */
export async function openProject(page: Page, project: { id: string; name: string }) {
  await page.goto(`/${project.id}`);
  await expect(page.getByText(project.name, { exact: true }).first()).toBeVisible({ timeout: 15_000 });
}

/** The table cell showing `text`; react-data-grid names grid cells by their content. */
export const cell = (page: Page, text: string) => page.getByRole('gridcell', { name: text, exact: true });

/**
 * Opens the editor on a text cell the way 00's baseline measured it: select the cell,
 * press Enter (which also takes the cell lock over the WebSocket), and wait for the
 * editor to have focus.
 */
export async function openEditor(page: Page, text: string) {
  await cell(page, text).click();
  await page.keyboard.press('Enter');
  const editor = page.locator('textarea:focus');
  await expect(editor).toBeVisible({ timeout: 10_000 });
  return editor;
}

/** Edits a text cell, commits with Enter and waits for the write to reach the server. */
export async function editCell(page: Page, from: string, to: string) {
  const editor = await openEditor(page, from);
  await editor.fill(to);
  const saved = page.waitForResponse(
    (res) => /\/api\/projects\/[^/]+\/(cells|rows|data)/.test(res.url()) && res.request().method() !== 'GET',
    { timeout: 15_000 },
  );
  await editor.press('Enter');
  const res = await saved;
  expect(res.ok(), `saving the cell returned ${res.status()}`).toBeTruthy();
  await expect(cell(page, to)).toBeVisible();
}

/** Activates a control from the keyboard, the path a pointer-overlap defect cannot block. */
export async function activate(control: Locator) {
  await control.focus();
  await control.press('Enter');
}

// --- Visualize helpers ------------------------------------------------------

export async function addWidget(page: Page, kind: string) {
  await page.getByRole('button', { name: '添加图表' }).click();
  await page.getByRole('menuitem', { name: kind }).click();
  // Adding a widget opens its configuration panel.
  await expect(page.getByText('配置图表')).toBeVisible();
}

/** Picks an option in the config panel's select that shows `placeholder`. */
export async function choose(page: Page, placeholder: string, option: string) {
  await page.getByRole('combobox').filter({ hasText: placeholder }).first().click();
  // Some option lists read like "状态 (select)": the field name followed by its type.
  await page
    .getByRole('option', { name: new RegExp(`^${option}`) })
    .first()
    .click();
  await expect(page.getByRole('combobox').filter({ hasText: option }).first()).toBeVisible();
}

export async function openAnalysis(page: Page, flow: Flow) {
  await signIn(page);
  await openProject(page, flowProject(flow));
  // Keyboard activation: see B1 in known-defects.spec.ts.
  await activate(page.getByRole('button', { name: '分析', exact: true }));
  await expect(page.getByRole('button', { name: '添加图表' })).toBeVisible();
  // Start from an empty board so repeated runs do not stack widgets.
  const reset = page.getByRole('button', { name: '重置', exact: true });
  if (await reset.isEnabled()) await reset.click();
}
