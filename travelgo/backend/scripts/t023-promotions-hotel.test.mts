/** Verify the partner promotion write service without starting a server or writing to a DB. */
import assert from 'node:assert/strict';
import os from 'node:os';

process.chdir(os.tmpdir());
process.env.NODE_ENV = 'test';
const { sequelize } = await import('../src/config/database.js');
const { saveEntity } = await import('../src/hotels/management.js');
const place = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const tx = {} as any;
const stored = new Map<string, any>();
(sequelize as any).query = async (sql: string, options: any) => {
  assert.equal(options.transaction, tx);
  const args = options.bind;
  if (sql.startsWith('SELECT * FROM hotel_promotions WHERE id=')) {
    const row = stored.get(args[0]);
    return row && args[1] === row.place_id ? [row] : [];
  }
  const insert = sql.match(/^INSERT INTO hotel_promotions\(([^)]+)\) VALUES/);
  assert.ok(insert);
  const fields = insert[1].split(',');
  assert.equal(fields.length, args.length);
  const row = Object.fromEntries(fields.map((k, i) => [k, args[i]]));
  if (stored.has(row.id)) assert.match(sql, /ON CONFLICT\(id\) DO UPDATE/);
  stored.set(row.id, row);
  return [];
};
const input = {
  name: '[THỬ] Hai đêm', roomTypeId: null, ratePlanId: null, currency: 'VND',
  kind: 'PERCENT_BPS', value: 1250, maxDiscountVnd: 300000,
  bookingStartsAt: '2030-01-01T00:00:00Z', bookingEndsAt: '2030-01-05T00:00:00Z',
  stayFrom: '2030-01-10', stayUntil: '2030-01-20', minNights: 2, status: 'ACTIVE',
};
await saveEntity(place, 'promotions', input, undefined, tx);
assert.equal(stored.size, 1);
const [id, row] = [...stored.entries()][0];
assert.equal(row.place_id, place);
assert.equal(row.min_nights, 2);
assert.equal(row.value, 1250);
assert.equal(row.booking_starts_at, input.bookingStartsAt);
assert.equal(row.booking_ends_at, input.bookingEndsAt);
await assert.rejects(saveEntity(place, 'promotions', {...input, bookingEndsAt: input.bookingStartsAt}, undefined, tx),
  (e: any) => e.code === 'HOTEL_PROMOTION_DATES');
await assert.rejects(saveEntity(other, 'promotions', input, id, tx),
  (e: any) => e.code === 'HOTEL_SCOPE_NOT_FOUND');
await saveEntity(place, 'promotions', {...input, status: 'ARCHIVED'}, id, tx);
assert.equal(stored.size, 1);
assert.equal(stored.get(id).status, 'ARCHIVED');
console.log('T023: hotel create, time constraints, ownership scope, archive passed');