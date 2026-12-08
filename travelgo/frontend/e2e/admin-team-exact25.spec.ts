import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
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
const mailFile = (email: string, purpose: string) => path.join(outbox,
  createHash('sha256').update(`${email}:${purpose}`).digest('hex') + '.txt');
const operative = [
  'MANAGE_CUSTOMERS', 'MANAGE_PARTNERS', 'MANAGE_HOTELS', 'APPROVE_HOTELS',
  'MANAGE_BOOKINGS', 'MANAGE_REVIEWS', 'MANAGE_WEBSITE_CONTENT', 'VIEW_ANALYTICS',
];

test('Group B synthetic Owner and delegated Admin', async ({ page }, info) => {
  test.setTimeout(300_000);
  const dir = path.join(evidenceDir, info.project.name, 'admin-team');
  mkdirSync(dir, { recursive: true });
  const results: Array<{ case: string; status: 'PASS' }> = [];
  const record = (name: string) => {
    results.push({ case: name, status: 'PASS' });
    writeFileSync(path.join(dir, 'cases.json'), JSON.stringify(results, null, 2));
  };
  const network: Array<{ method: string; path: string; status: number }> = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/')) network.push({ method: response.request().method(), path: url.pathname, status: response.status() });
  });
  page.on('dialog', dialog => void dialog.accept());
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:18550/') || url.startsWith('data:') || url.startsWith('blob:'))
      return route.continue();
    return route.abort('blockedbyclient');
  });
  const codeFrom = async (file: string, sixDigits: boolean) => {
    await expect.poll(() => existsSync(file), { timeout: 10000 }).toBe(true);
    const value = readFileSync(file, 'utf8');
    if (sixDigits) expect(value).toMatch(/^\d{6}$/);
    else expect(value.length).toBeGreaterThan(20);
    return value;
  };
  const login = async (email: string) => {
    const file = mailFile(email, 'login');
    if (existsSync(file)) rmSync(file);
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(fixture.password);
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('#travelgo-otp')).toBeVisible();
    await page.locator('#travelgo-otp').fill(await codeFrom(file, true));
    await page.locator('form button[type="submit"]').click();
    await expect.poll(() => page.evaluate(() => !!localStorage.getItem('travelgo_token'))).toBe(true);
    return page.evaluate(() => localStorage.getItem('travelgo_token'));
  };
  const call = async (route: string, method = 'GET', body?: unknown) => page.evaluate(async ({ route, method, body }) => {
    const token = localStorage.getItem('travelgo_token');
    const response = await fetch('/api' + route, { method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, json: await response.json() };
  }, { route, method, body });
  const stale = async (token: string | null) => page.evaluate(async value =>
    (await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${value}` } })).status, token);

  await login(fixture.ownerEmail);
  await page.goto('/admin/team');
  await expect(page.locator('main form input[type="checkbox"]:not([disabled])')).toHaveCount(8);
  await expect(page.locator('main form input[type="checkbox"][disabled]')).toHaveCount(2);
  expect((await call('/admin-team')).status).toBe(200);
  record('owner-login-team-eight-operative-two-deferred');

  const invitationFile = mailFile(fixture.adminEmail, 'invite');
  if (existsSync(invitationFile)) rmSync(invitationFile);
  await page.locator('main form input[type="email"]').fill(fixture.adminEmail);
  for (const box of await page.locator('main form input[type="checkbox"]:not([disabled])').all()) await box.check();
  await page.locator('main form button').click();
  const inviteToken = await codeFrom(invitationFile, false);
  await expect(page.locator('main')).toContainText(fixture.adminEmail);
  record('owner-invitation-eight-permissions');

  await page.evaluate(() => localStorage.clear());
  const beforeAccept = await login(fixture.adminEmail);
  expect((await call('/admin-team')).status).toBe(403);
  await page.goto('/admin-invite#invite=' + encodeURIComponent(inviteToken));
  await page.getByRole('button', { name: /Nhận lời mời/ }).click();
  await expect(page.getByRole('status')).toBeVisible();
  expect(await stale(beforeAccept)).toBe(401);
  record('invitation-accept-owner-only-denial-old-session-invalid');

  await page.evaluate(() => localStorage.clear());
  const delegatedToken = await login(fixture.adminEmail);
  const permissions = await call('/admin-team/my-permissions');
  expect(permissions.status).toBe(200);
  expect(permissions.json.data.slice().sort()).toEqual(operative.slice().sort());
  expect((await call('/admin-team')).status).toBe(403);
  await page.goto('/admin');
  await expect(page.locator('body')).toContainText(/khách sạn|đối tác|đặt phòng/i);
  record('delegated-eight-permissions-sidebar-and-owner-route-denial');

  await page.evaluate(() => localStorage.clear());
  await login(fixture.ownerEmail);
  const team = await call('/admin-team');
  expect(team.status).toBe(200);
  const admin = team.json.data.members.find((member: { email: string }) => member.email === fixture.adminEmail);
  expect(admin?.id).toBeTruthy();
  expect((await call(`/admin-team/members/${admin.id}/permissions`, 'PATCH',
    { permissions: ['VIEW_ANALYTICS'] })).status).toBe(200);
  expect(await stale(delegatedToken)).toBe(401);
  record('permission-replacement-invalidates-old-session');

  await page.evaluate(() => localStorage.clear());
  const replacedToken = await login(fixture.adminEmail);
  expect((await call('/admin-team/my-permissions')).json.data).toEqual(['VIEW_ANALYTICS']);
  expect((await call('/admin/hotels')).status).toBe(403);
  record('replacement-restricts-hotel-access');

  await page.evaluate(() => localStorage.clear());
  await login(fixture.ownerEmail);
  expect((await call('/admin-team/invitations', 'POST',
    { email: fixture.wrongEmail, permissions: ['VIEW_AUDIT_LOGS'] })).status).toBe(400);
  expect((await call(`/admin-team/members/${admin.id}/revoke`, 'POST')).status).toBe(200);
  expect(await stale(replacedToken)).toBe(401);
  const owner = (await call('/admin-team')).json.data.members.find((member: { isOwner: boolean }) => member.isOwner);
  expect((await call(`/admin-team/members/${owner.id}/revoke`, 'POST')).status).toBe(403);
  record('deferred-denial-admin-revoke-owner-protection');

  await page.goto('/admin/team');
  await page.screenshot({ path: path.join(dir, 'final-team.png'), fullPage: true });
  writeFileSync(path.join(dir, 'sanitized-network.json'), JSON.stringify(network, null, 2));
});
