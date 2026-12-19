/** Isolated router test. Authentication and every SQL call are mocks; no external service. */
import assert from 'node:assert/strict';
import os from 'node:os';
import express from 'express';
process.chdir(os.tmpdir());
process.env.HUGO_EMERGENCY_ROUTING = '0';
process.env.NODE_ENV = 'test';
process.env.WEB_ACCOUNT_SECURITY_ENABLED = 'false';
const { sequelize } = await import('../src/config/database.js');
const { default: router } = await import('../src/hugoAiLocal/emergencyRequests.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
// Exercise real route handlers while replacing authentication with synthetic users.
for (const layer of (router as any).stack) for (const h of layer.route?.stack ?? []) {
  if (h.handle.name === 'authenticate') h.handle = (req: any, _res: any, next: any) => { req.user = { id: String(req.headers['x-test-user']), roles: [] }; next(); };
}
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const groups = [id(10), id(20)];
const issued: string[] = [];
const rows: any[] = [
  { id: id(1), group_id: groups[0], loai: 'y_te', status: 'PENDING', cid: id(101), cstatus: 'SENT', partner: 'medical' },
  { id: id(2), group_id: groups[0], loai: 'cuu_ho', status: 'PENDING', cid: id(102), cstatus: 'SENT', partner: 'rescue' },
  { id: id(3), group_id: groups[1], loai: 'y_te', status: 'PENDING', cid: id(103), cstatus: 'SENT', partner: 'medical' },
].map(r => ({ ...r, user_id: 'customer', business_id: r.partner, bname: '[THỬ]', symptoms: 'thử', created_at: new Date(), done_steps: [], lat: 16, lon: 108 }));
const eu: any = { phone_verified_at: new Date(), fake_count: 0, phone: '0900000000', emergency_locked_at: null, account_locked_at: null };
const blocks: string[] = [];
(sequelize as any).transaction = async (f: any) => f({});
(sequelize as any).query = async (raw: string, opt: any = {}) => {
  const s = raw.replace(/\s+/g, ' ').trim(), b = opt.bind ?? [];
  if (s.startsWith('SELECT group_id FROM hugo_web.emergency_requests WHERE user_id')) return [];
  if (s.startsWith('SELECT count(*)::int AS n FROM (SELECT group_id')) return [{ n: 0 }];
  if (s.startsWith('SELECT b.id, b.name')) return [{ id: b[0], name: '[THỬ]', lat: 16, lon: 108 }];
  if (s.startsWith('INSERT INTO hugo_web.emergency_requests')) {
    const r = rows.find(x => x.loai === b[2]);
    assert.equal(b[1], 'customer');
    assert.equal(b[10], false);
    assert.equal(b[11], '');
    r.group_id = b[0]; r.cstatus = 'QUEUED';
    return [{ ...r }];
  }
  if (s.startsWith('INSERT INTO hugo_web.emergency_candidates')) {
    const r = rows.find(x => x.id === b[0]);
    assert.equal(b[2], r.partner);
    issued.push(b[2]);
    return [];
  }
  if (s.startsWith('SELECT c.*, b.name FROM hugo_web.emergency_candidates')) {
    return rows.filter(x => x.id === b[0] && x.cstatus === 'QUEUED').map(x => ({id: x.cid, name: x.bname, business_id: x.partner}));
  }
  if (s.startsWith('SELECT user_id FROM business_members')) return [];
  if (s.startsWith('SELECT group_id FROM hugo_web.emergency_requests WHERE id =')) return rows.filter(r => r.id === b[0]).map(r => ({ group_id: r.group_id }));
  if (s.startsWith('SELECT pg_advisory')) return [];
  if (s.startsWith('SELECT r.*, c.id AS cid')) return rows.filter(r => r.id === b[0] && r.partner === b[1] && b[2].includes(r.cstatus)).map(r => ({ ...r }));
  if (s.startsWith('SELECT 1 FROM hugo_web.emergency_candidates c')) return rows.filter(r => r.id === b[1] && r.partner === b[0]).map(() => ({ one: 1 }));
  if (s.startsWith('UPDATE hugo_web.emergency_candidates SET status =')) {
    const r = rows.find(x => x.cid === b[0]);
    if (r && s.includes("status = 'SENT'")) r.cstatus = 'SENT';
    if (r && s.includes("status = 'ACCEPTED'")) r.cstatus = 'ACCEPTED';
    if (r && s.includes("status = 'FAKE'")) r.cstatus = 'FAKE';
    return [];
  }
  if (s.startsWith('UPDATE hugo_web.emergency_requests SET status =')) {
    const r = rows.find(x => x.id === b[0]);
    if (r && s.includes("status = 'ACCEPTED'")) r.status = 'ACCEPTED';
    if (r && s.includes("status = 'FAKE'")) r.status = 'FAKE';
    return [];
  }
  if (s.startsWith('SELECT 1 FROM hugo_web.emergency_requests WHERE group_id')) return rows.some(r => r.group_id === b[0] && r.id !== b[1] && r.status === 'FAKE') ? [{ one: 1 }] : [];
  if (s.startsWith('INSERT INTO hugo_web.emergency_users')) return [];
  if (s.startsWith('SELECT * FROM hugo_web.emergency_users')) return [eu];
  if (s.startsWith('UPDATE hugo_web.emergency_users SET fake_count')) { eu.fake_count++; eu.emergency_locked_at = new Date(); return [{ fake_count: eu.fake_count }]; }
  if (s.startsWith('UPDATE hugo_web.emergency_users SET account_locked_at')) { eu.account_locked_at = new Date(); return []; }
  if (s.startsWith('INSERT INTO hugo_web.emergency_blocks')) { blocks.push(s.includes("'ACCOUNT'") ? 'ACCOUNT' : 'EMERGENCY'); return []; }
  if (s.startsWith('SELECT * FROM hugo_web.emergency_requests WHERE group_id')) return rows.filter(r => r.group_id === b[0]).map(r => ({ ...r }));
  if (s.startsWith('SELECT c.*, b.name, b.phone')) return [];
  if (s.startsWith('SELECT created_at, text FROM hugo_web.emergency_events')) return [];
  if (s.startsWith('SELECT count(*)::int AS n FROM hugo_web.emergency_candidates')) return [{ n: 0 }];
  if (s.startsWith('SELECT status FROM hugo_web.emergency_requests WHERE id')) return rows.filter(r => r.id === b[0]).map(r => ({ status: r.status }));
  if (s.startsWith('INSERT INTO hugo_web.emergency_events') || s.startsWith('INSERT INTO web_notifications') || s.startsWith('INSERT INTO hugo_web.emergency_incidents')) return [];
  throw new Error('Unexpected SQL: ' + s);
};
const app = express(); app.use(express.json()); app.use(router); app.use(errorHandler);
const server = app.listen(0, '127.0.0.1'); await new Promise<void>(r => server.once('listening', r));
const addr = server.address(); if (!addr || typeof addr === 'string') throw new Error('No address');
const base = `http://127.0.0.1:${addr.port}`;
async function decision(n: number, who: string, action: string) {
  const r = await fetch(`${base}/partner/emergency-requests/${id(n)}/decision`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': who }, body: JSON.stringify({ action }) });
  return { status: r.status, body: await r.json() as any };
}
try {
  const create = await fetch(base + '/emergency/requests', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': 'customer' },
    body: JSON.stringify({ loai: 'ca_hai', lat: 16, lon: 108, xacNhanVuot: true, shareProfile: true }),
  });
  const group: any = await create.json();
  assert.equal(create.status, 201);
  assert.deepEqual(issued, ['medical', 'rescue']);
  assert.deepEqual(group.targets.map((x: any) => x.loai), ['y_te', 'cuu_ho']);
  assert.deepEqual(rows.slice(0, 2).map(x => x.cstatus), ['SENT', 'SENT']);
  assert.ok(rows.slice(0, 2).every(x => x.group_id === group.groupId));
  assert.equal((await decision(1, 'medical', 'accept')).status, 200);
  assert.equal((await decision(2, 'rescue', 'accept')).status, 200);
  assert.deepEqual(rows.slice(0, 2).map(r => r.status), ['ACCEPTED', 'ACCEPTED']);
  assert.equal((await decision(1, 'medical', 'fake')).status, 200);
  assert.equal(rows[1].status, 'ACCEPTED'); assert.equal(eu.fake_count, 1); assert.equal(eu.account_locked_at, null);
  assert.equal((await decision(2, 'rescue', 'fake')).status, 200);
  assert.equal(eu.fake_count, 1); assert.deepEqual(blocks, ['EMERGENCY']);
  const locked = await fetch(`${base}/emergency/requests`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': 'customer' }, body: '{}' });
  const lockedBody: any = await locked.json(); assert.equal(locked.status, 403); assert.equal(lockedBody.code, 'EMERGENCY_LOCKED'); assert.match(JSON.stringify(lockedBody), /115/);
  // A separate incident models a subsequent report after administrative unlock.
  eu.emergency_locked_at = null;
  assert.equal((await decision(3, 'medical', 'fake')).status, 200);
  assert.equal(eu.fake_count, 2); assert.ok(eu.account_locked_at); assert.deepEqual(blocks, ['EMERGENCY', 'EMERGENCY', 'ACCOUNT']);
  const account = await fetch(`${base}/emergency/requests`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': 'customer' }, body: '{}' });
  const accountBody: any = await account.json(); assert.equal(account.status, 403); assert.equal(accountBody.code, 'ACCOUNT_LOCKED'); assert.match(JSON.stringify(accountBody), /115/);
  console.log('T025 lock router mock: create both, accept independently, report once and lock passed');
} finally { await new Promise<void>(r => server.close(() => r())); }
