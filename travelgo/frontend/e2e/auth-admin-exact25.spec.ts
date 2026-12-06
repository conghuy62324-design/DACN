import { test, expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const fixtureFile = process.env.AUTHC_BROWSER_FIXTURE;
const evidenceDir = process.env.AUTHC_BROWSER_EVIDENCE;
if (!fixtureFile || !evidenceDir || !fixtureFile.endsWith('browser-fixture.json'))
  throw Error('AUTHC_BROWSER_PRIVATE_FIXTURE_REQUIRED');
const fixture = JSON.parse(readFileSync(fixtureFile, 'utf8')) as {
  ownerEmail: string; adminEmail: string; wrongEmail: string; password: string;
};
const outbox = path.dirname(fixtureFile);
mkdirSync(evidenceDir, { recursive: true });
const otpFile = (email: string, purpose: string) => path.join(outbox,
  createHash('sha256').update(`${email}:${purpose}`).digest('hex') + '.txt');
const resetFile = (email: string) => path.join(outbox, createHash('sha256').update(email).digest('hex') + '.txt');
async function codeFrom(file: string) {
  await expect.poll(() => existsSync(file), { timeout: 10000 }).toBe(true);
  const code = readFileSync(file, 'utf8');
  expect(code).toMatch(/^\d{6}$/);
  return code;
}

test('real exact25 Auth and Admin browser path', async ({ page }, info) => {
  const safeTrace: Array<{ method: string; path: string; status: number }> = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/')) safeTrace.push({ method: response.request().method(), path: url.pathname, status: response.status() });
  });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:18550/') || url.startsWith('data:') || url.startsWith('blob:'))
      return route.continue();
    return route.abort('blockedbyclient');
  });
  await page.goto('/login');
  const ownerCodeFile = otpFile(fixture.ownerEmail, 'login');
  if (existsSync(ownerCodeFile)) rmSync(ownerCodeFile);
  await page.locator('#login-email').fill(fixture.ownerEmail);
  await page.locator('#login-password').fill(fixture.password);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('#travelgo-otp')).toBeVisible();
  await page.locator('#travelgo-otp').fill(await codeFrom(ownerCodeFile));
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/admin(?:\/)?$/);
  await page.goto('/admin/team');
  await expect(page.locator('body')).toContainText(/Admin|quyền|Thành viên/i);
  const ownerApi = await page.evaluate(async () => (await fetch('/api/admin-team')).status);
  expect(ownerApi).toBe(200);

  const out = path.join(evidenceDir, info.project.name);
  mkdirSync(out, { recursive: true });
  await page.screenshot({ path: path.join(out, 'admin-team.png'), fullPage: true });
  await page.evaluate(() => localStorage.clear());
  const email = `browser.${info.project.name}.${randomUUID().slice(0, 8)}@travelgo.test`;
  const newPassword = fixture.password + '7';
  await page.goto('/register');
  await page.locator('#register-name').fill('Synthetic Browser User');
  await page.locator('#register-email').fill(email);
  await page.locator('#register-phone').fill('0901234567');
  await page.locator('#register-password').fill(fixture.password);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('#travelgo-otp')).toBeVisible();
  await page.locator('#travelgo-otp').fill(await codeFrom(otpFile(email, 'registration')));
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/login$/);

  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(fixture.password);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('#travelgo-otp')).toBeVisible();
  await page.locator('#travelgo-otp').fill('000000');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.locator('#travelgo-otp').fill(await codeFrom(otpFile(email, 'login')));
  await page.locator('form button[type="submit"]').click();
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('travelgo_token'))).toBe(true);
  const oldToken = await page.evaluate(() => localStorage.getItem('travelgo_token'));
  await page.goto('/forgot-password');
  await page.locator('#reset-email').fill(email);
  await page.locator('.hg-auth__form button').click();
  await expect(page.locator('#travelgo-otp')).toBeVisible();
  await expect(page.getByText(/Nếu địa chỉ đủ điều kiện/)).toBeVisible();
  await page.locator('#travelgo-otp').fill(await codeFrom(resetFile(email)));
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('#reset-password')).toBeVisible();
  await page.locator('#reset-password').fill(newPassword);
  await page.locator('.hg-auth__form button').click();
  await expect(page).toHaveURL(/\/login$/);
  const oldSession = await page.evaluate(async token => (await fetch('/api/auth/me',
    { headers: { Authorization: `Bearer ${token}` } })).status, oldToken);
  expect(oldSession).toBe(401);

  writeFileSync(path.join(out, 'sanitized-network.json'), JSON.stringify(safeTrace, null, 2));
});
