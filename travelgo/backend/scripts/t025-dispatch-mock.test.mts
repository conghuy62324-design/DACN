/** T025 isolated router checks: no database, credentials, or external service. */
import assert from 'node:assert/strict';
import os from 'node:os';
import express from 'express';
process.chdir(os.tmpdir()); // dotenv must not load the project's .env
process.env.HUGO_EMERGENCY_ROUTING = '0';
process.env.NODE_ENV = 'test';
const { sequelize } = await import('../src/config/database.js');
const { default: router } = await import('../src/hugoAiLocal/safetyTimer.js');
const { groupStatus } = await import('../src/hugoAiLocal/emergencyRequests.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const trip: any = { id: '00000000-0000-4000-8000-000000000001', created_at: new Date(), user_id: 'user', user_name: 'Khách thử', user_phone: '0900000000', di_dau: 'Núi', lo_trinh: 'Đường thử', ve_truoc: new Date(), status: 'NOTIFIED_RELATIVES', last_lat: null, last_lon: null, last_pos_at: new Date(), relative_token: 'a'.repeat(32) };
// This process uses a disposable Express router and no account or database.
for (const layer of (router as any).stack) for (const h of layer.route?.stack ?? []) {
  if (h.handle.name === 'authenticate') h.handle = (req: any, _res: any, next: any) => { req.user = { id: trip.user_id }; next(); };
}
let linkedOpen = false, linkedPosition: number[] = [];
let candidates = false, writes: string[] = [], rollback = 0;
(sequelize as any).transaction = async (fn: any) => { try { return await fn({}); } catch (e) { rollback++; throw e; } };
(sequelize as any).query = async (sql: string, options: any = {}) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('WITH linked AS')) {
    assert.equal(options.bind[0], trip.id);
    assert.equal(options.bind[4], trip.user_id);
    assert.match(s, /r.id = linked.emergency_request_id/);
    assert.match(s, /r.loai = 'cuu_ho'/);
    if (linkedOpen) linkedPosition = options.bind.slice(1, 3);
    return [];
  }
  if (s.startsWith('UPDATE hugo_web.safety_trips SET status = $2')) trip.status = options.bind[1];
  if (s.startsWith('UPDATE hugo_web.safety_rescue_requests')) return linkedOpen ? [{emergency_request_id: 'request'}] : [];
  if (s.startsWith('SELECT id, group_id FROM hugo_web.emergency_requests')) {
    assert.deepEqual(options.bind, ['request', trip.user_id]);
    return linkedOpen ? [{id: 'request', group_id: 'group'}] : [];
  }
  if (s.startsWith("UPDATE hugo_web.emergency_requests SET status = 'CANCELLED'")) {
    assert.equal(options.bind[0], 'request');
    linkedOpen = false;
  }
  if (s.startsWith('SELECT business_id FROM hugo_web.emergency_candidates')) return [{business_id:'business'}];
  if (s.startsWith('SELECT lat, lon') || s.startsWith('SELECT ten, sdt')) return [];
  if (s.startsWith('SELECT s.*')) return [{ ...trip }];
  if (s.startsWith('SELECT id FROM hugo_web.safety_rescue_requests')) return [];
  if (s.startsWith('SELECT b.id, b.name')) return candidates ? [{ id: 'business', name: '[THỬ] Cứu hộ', lat: 22.3, lon: 103.8 }] : [];
  if (s.startsWith('INSERT INTO hugo_web.emergency_requests')) return [{ id: 'request', group_id: options.bind[0], user_id: 'user', loai: 'cuu_ho', symptoms: 'thử', created_at: new Date(), status: 'PENDING' }];
  if (s.startsWith('SELECT c.*, b.name') && s.includes("c.status = 'QUEUED'")) return candidates ? [{ id: 'candidate', name: '[THỬ] Cứu hộ', business_id: 'business', distance_m: 10 }] : [];
  if (s.startsWith('SELECT user_id FROM business_members')) return [];
  if (s.startsWith('SELECT * FROM hugo_web.emergency_requests WHERE group_id')) return [{ id: 'request', group_id: 'group', user_id: 'user', loai: 'cuu_ho', symptoms: 'thử', created_at: new Date(), status: candidates ? 'PENDING' : 'NO_TAKER', done_steps: [] }];
  if (s.startsWith('SELECT c.*, b.name, b.phone')) return [];
  if (s.startsWith('SELECT created_at, text FROM hugo_web.emergency_events')) return [];
  if (s.startsWith('SELECT count(*)::int AS n FROM hugo_web.emergency_candidates')) return [{ n: 0 }];
  if (s.startsWith('SELECT status, (SELECT business_id')) return [{ status: candidates ? 'PENDING' : 'NO_TAKER', bid: candidates ? 'business' : null }];
  if (s.startsWith('INSERT INTO hugo_web.safety_rescue_requests')) { writes.push(s); return [{ id: 'rescue' }]; }
  if (s.startsWith('INSERT ') || s.startsWith('UPDATE ')) { writes.push(s); return []; }
  throw new Error('Unexpected SQL in mock: ' + s.slice(0, 100));
};
const app = express(); app.use(express.json()); app.use('/api/ai-local', router); app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const address = server.address(); if (!address || typeof address === 'string') throw new Error('No local address');
const url = `http://127.0.0.1:${address.port}/api/ai-local/safety/relative/${trip.relative_token}`;
let count = 0;
const check = (f: () => void) => { f(); count++; };
try {
  let res = await fetch(url); let body: any = await res.json();
  check(() => assert.equal(body.trangThai, 'NOTIFIED_RELATIVES'));
  check(() => assert.equal(body.viTriCuoi, null));
  res = await fetch(url + '/rescue', { method: 'POST' }); body = await res.json();
  check(() => assert.equal(res.status, 409));
  check(() => assert.equal(body.code, 'SAFETY_NO_LOCATION'));
  check(() => assert.equal(writes.some(s => s.startsWith('INSERT INTO hugo_web.safety_rescue_requests')), false));
  trip.last_lat = 22.3; trip.last_lon = 103.8;
  res = await fetch(url + '/rescue', { method: 'POST' }); body = await res.json();
  check(() => assert.equal(res.status, 409));
  check(() => assert.equal(body.code, 'SAFETY_NO_RESCUER'));
  check(() => assert.equal(writes.some(s => s.startsWith('INSERT INTO hugo_web.safety_rescue_requests')), false));
  candidates = true;
  res = await fetch(url + '/rescue', { method: 'POST' }); body = await res.json();
  check(() => assert.equal(res.status, 200));
  check(() => assert.equal(body.trangThai, 'RESCUE_SENT'));
  check(() => assert.equal(writes.filter(s => s.startsWith('INSERT INTO hugo_web.safety_rescue_requests')).length, 1));
  check(() => assert.equal(rollback, 2));
  check(() => assert.equal(groupStatus(['DONE', 'PENDING']), 'PENDING'));
  check(() => assert.equal(groupStatus(['FAKE', 'ACCEPTED']), 'ACCEPTED'));
  check(() => assert.equal(groupStatus(['FAKE', 'PENDING']), 'PENDING'));
  linkedOpen = true;
  trip.status = 'RESCUE_SENT';
  const mine = 'http://127.0.0.1:' + address.port + '/api/ai-local/safety/trips/' + trip.id;
  const post = async (path: string, data = {}) => {
    const resp = await fetch(path, {method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(data)});
    assert.equal(resp.status, 200);
    return await resp.json() as any;
  };
  const ping = await post(mine + '/ping', {lat: 22.31, lon: 103.82});
  check(() => assert.equal(ping.trangThai, 'RESCUE_SENT'));
  check(() => assert.equal(ping.canHoiAnToan, true));
  check(() => assert.deepEqual(linkedPosition, [22.31, 103.82]));
  check(() => assert.ok(linkedOpen));
  const safe = await post(mine + '/safe');
  check(() => assert.equal(safe.trangThai, 'SAFE'));
  check(() => assert.equal(linkedOpen, false));
  check(() => assert.ok(writes.some(s => s.includes("THEN 'SKIPPED' ELSE 'CANCELLED'"))));
  const late = await post(mine + '/ping', {lat: 22.32, lon: 103.83});
  check(() => assert.equal(late.canHoiAnToan, false));
  check(() => assert.deepEqual(linkedPosition, [22.31, 103.82]));
  trip.status = 'RESCUE_SENT'; linkedOpen = true;
  const byContact = await post(url + '/safe');
  check(() => assert.equal(byContact.trangThai, 'SAFE'));
  check(() => assert.equal(linkedOpen, false));
  trip.status = 'ACTIVE';
  await post(mine + '/complete');
  check(() => assert.equal(trip.status, 'COMPLETED'));
  console.log(`T025 mock: ${count} assertions passed`);
} finally { await new Promise<void>(resolve => server.close(() => resolve())); }
