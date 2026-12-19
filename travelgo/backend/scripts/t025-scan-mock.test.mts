import assert from 'node:assert/strict';
import os from 'node:os';
process.chdir(os.tmpdir());
process.env.NODE_ENV = 'test';
const { sequelize } = await import('../src/config/database.js');
const { scanOnce } = await import('../src/hugoAiLocal/safetyTimer.js');
const due = new Date('2030-01-01T00:00:00Z');
const trip: any = { id: 'trip', user_id: 'customer', user_name: 'Khách thử', di_dau: 'Núi thử', ve_truoc: due, wait_hours: 1, status: 'ACTIVE', reminder_count: 0, relative_token: 'a'.repeat(32) };
let writes: { sql: string, bind: any[] }[] = [];
(sequelize as any).transaction = async (fn: any) => fn({});
(sequelize as any).query = async (sql: string, opts: any = {}) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('SELECT pg_try_advisory')) return [{ ok: true }];
  if (s.startsWith('SELECT id FROM hugo_web.safety_trips')) return ['ACTIVE', 'OVERDUE_ASKED'].includes(trip.status) && opts.bind[0] >= due ? [{ id: trip.id }] : [];
  if (s.startsWith('SELECT s.*')) return [{ ...trip }];
  if (s.startsWith('SELECT ten, sdt')) return [{ ten: 'Người thử', sdt: '0900000000' }];
  if (s.startsWith('SELECT user_id FROM hugo_web.personal_cards') || s.startsWith('SELECT id FROM public.users')) return [];
  if (s.startsWith('INSERT ') || s.startsWith('UPDATE ')) {
    writes.push({ sql: s, bind: opts.bind });
    if (s.includes("status = 'OVERDUE_ASKED'")) { trip.status = 'OVERDUE_ASKED'; trip.reminder_count = 1; }
    if (s.includes('SET reminder_count = $2')) trip.reminder_count = opts.bind[1];
    if (s.includes("status = 'NOTIFIED_RELATIVES'")) trip.status = 'NOTIFIED_RELATIVES';
    return [];
  }
  throw new Error('Unexpected SQL: ' + s);
};
const at = (ms: number) => new Date(due.getTime() + ms);
assert.deepEqual(await scanOnce(at(-1), 3600000), { asked: 0, reminded: 0, notified: 0 });
assert.deepEqual(await scanOnce(at(0), 3600000), { asked: 1, reminded: 0, notified: 0 });
assert.equal(writes.some(w => w.sql.includes('sms_gia_lap')), false);
assert.equal((await scanOnce(at(1800000), 3600000)).reminded, 1);
assert.equal(writes.some(w => w.sql.includes('sms_gia_lap')), false);
assert.deepEqual(await scanOnce(at(3600000), 3600000), { asked: 0, reminded: 0, notified: 1 });
assert.equal(writes.filter(w => w.sql.includes('INSERT INTO hugo_web.sms_gia_lap')).length, 1);
assert.equal(writes.some(w => w.sql.includes('INSERT INTO hugo_web.emergency_requests')), false);
assert.equal(trip.status, 'NOTIFIED_RELATIVES');
assert.deepEqual(await scanOnce(at(7200000), 3600000), { asked: 0, reminded: 0, notified: 0 });
assert.equal(writes.filter(w => w.sql.includes('INSERT INTO hugo_web.sms_gia_lap')).length, 1);
console.log('T025 safety scanner mock: 11 assertions passed');
