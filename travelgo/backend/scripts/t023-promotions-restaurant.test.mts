/** Isolated restaurant router checks: no real database, credentials or running service. */
import assert from 'node:assert/strict';
import os from 'node:os';
import express from 'express';
process.chdir(os.tmpdir());
process.env.NODE_ENV = 'test';
const { sequelize } = await import('../src/config/database.js');
const { default: router } = await import('../src/hugoAiLocal/restaurantPromotions.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
// Only the disposable router instance bypasses authentication and authorization.
for (const layer of (router as any).stack) {
  const handlers = layer.route?.stack;
  if (handlers) for (const h of handlers.slice(0, 2)) h.handle = (_req: any, _res: any, next: any) => next();
}
const placeId = '11111111-1111-4111-8111-111111111111';
let rows: any[] = [];
(sequelize as any).query = async (sql: string, options: any = {}) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (s.startsWith('WITH inserted AS')) {
    const [id, place, title, percentOff, minSpendVnd, startsAt, endsAt] = options.bind;
    if (place !== placeId) return [];
    const row = { id, placeId: place, placeName: 'Synthetic restaurant', city: 'Synthetic', title, percentOff, minSpendVnd, startsAt, endsAt, active: true };
    rows.push(row); return [row];
  }
  if (s.startsWith('WITH changed AS')) {
    const row = rows.find(x => x.id === options.bind[0]);
    if (!row) return [];
    row.active = false; return [row];
  }
  if (s.startsWith('SELECT r.id')) return rows;
  throw new Error('Unexpected query: ' + s.slice(0, 100));
};
const app = express(); app.use(express.json()); app.use(router); app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const address = server.address(); if (!address || typeof address === 'string') throw new Error('No local address');
const base = `http://127.0.0.1:${address.port}/admin/restaurant-promotions`;
const post = (path: string, body: any) => fetch(base + path, { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(body) });
try {
  const offer = {placeId, title:'Synthetic 20%', percentOff:20, minSpendVnd:100000, startsAt:'2030-01-01T00:00:00Z', endsAt:'2030-01-02T00:00:00Z'};
  let res = await post('', offer); assert.equal(res.status, 201);
  const created: any = (await res.json()).data;
  assert.equal(created.title, offer.title); assert.equal(created.percentOff,20); assert.equal(created.minSpendVnd,100000);
  assert.equal(new Date(created.startsAt).toISOString(), '2030-01-01T00:00:00.000Z');
  assert.equal(new Date(created.endsAt).toISOString(), '2030-01-02T00:00:00.000Z');
  res = await fetch(base); assert.equal((await res.json() as any).data.length, 1);
  res = await post('/' + created.id + '/end', {}); assert.equal(res.status, 200); assert.equal((await res.json() as any).data.active, false);
  res = await post('', {...offer, endsAt: offer.startsAt}); assert.equal(res.status, 400);
  res = await post('', {...offer, placeId:'22222222-2222-4222-8222-222222222222'}); assert.equal(res.status, 400);
  assert.equal(rows.length, 1);
  console.log('T023 isolated restaurant router: 11 assertions passed');
} finally { await new Promise<void>(resolve => server.close(() => resolve())); }
