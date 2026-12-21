/**
 * Đổi tên tỉnh cũ trong bảng places sang 34 tỉnh, thành hiện hành.
 * Chạy sau khi seed: npm run db:provinces. Chạy lại nhiều lần vẫn cho cùng kết quả.
 */
import { Client } from 'pg';
import { ENV } from '../config/env.js';
import { currentAddress, currentProvince } from '../utils/currentAddress.js';

async function main() {
  const client = new Client({ host: ENV.DB_HOST, port: Number(ENV.DB_PORT), user: ENV.DB_USER, password: ENV.DB_PASSWORD, database: ENV.DB_NAME });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT id, province, address FROM places');
    const changed = rows.map((r) => ({ id: r.id, province: r.province && currentProvince(r.province), address: r.address && currentAddress(r.address), before: r }))
      .filter((r) => r.province !== r.before.province || r.address !== r.before.address).map(({ id, province, address }) => ({ id, province, address }));
    await client.query('BEGIN');
    const done = await client.query(
      `UPDATE places p SET province = r.province, address = r.address
       FROM jsonb_to_recordset($1::jsonb) AS r(id uuid, province text, address text) WHERE p.id = r.id`, [JSON.stringify(changed)]);
    await client.query('COMMIT');
    console.log(JSON.stringify({ database: ENV.DB_NAME, places: rows.length, updated: done.rowCount }));
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { await client.end(); }
}
main().catch((error) => { console.error('Không đổi được tên tỉnh:', error.message); process.exit(1); });
