/**
 * Thay tọa độ ngẫu nhiên của dữ liệu mẫu bằng vị trí thật từ OpenStreetMap (© OpenStreetMap contributors, ODbL).
 * Chạy sau khi seed: npm run db:coordinates. Chạy lại nhiều lần vẫn cho cùng kết quả.
 * Chỉ sửa dòng khớp đúng thành phố + tên + địa chỉ trong src/data/placeCoordinates.json; không thêm, không xóa địa điểm.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { ENV } from '../config/env.js';
import { currentAddress } from '../utils/currentAddress.js';

interface Row { city: string; name: string; address: string; basis: string; lat?: number; lon?: number; ref?: string }

async function main() {
  const source: Row[] = JSON.parse(await fs.readFile(path.resolve(process.cwd(), 'src/data/placeCoordinates.json'), 'utf8'));
  // Khớp được cả trước và sau khi chạy db:provinces.
  const rows = source.flatMap((r) => { const now = currentAddress(r.address); return now === r.address ? [r] : [r, { ...r, address: now }]; });
  const client = new Client({ host: ENV.DB_HOST, port: Number(ENV.DB_PORT), user: ENV.DB_USER, password: ENV.DB_PASSWORD, database: ENV.DB_NAME });
  await client.connect();
  try {
    await client.query('BEGIN');
    const done = await client.query(
      `UPDATE places p SET
         latitude = COALESCE(r.lat, p.latitude), longitude = COALESCE(r.lon, p.longitude),
         location = CASE WHEN r.lat IS NULL THEN p.location ELSE ST_SetSRID(ST_MakePoint(r.lon, r.lat), 4326) END,
         catalog_metadata = (COALESCE(p.catalog_metadata, '{}'::jsonb) - 'mapRef')
           || jsonb_strip_nulls(jsonb_build_object('coordinateBasis', r.basis, 'mapRef', r.ref))
       FROM jsonb_to_recordset($1::jsonb) AS r(city text, name text, address text, basis text, lat float8, lon float8, ref text)
       WHERE p.city = r.city AND p.name = r.name AND p.address = r.address
         AND COALESCE(p.catalog_metadata->>'coordinateBasis', '') <> 'VERIFIED'
       RETURNING r.basis`, [JSON.stringify(rows)]);
    await client.query('COMMIT');
    const count: Record<string, number> = {};
    for (const { basis } of done.rows) count[basis] = (count[basis] || 0) + 1;
    console.log(JSON.stringify({ database: ENV.DB_NAME, updated: done.rowCount, ...count }));
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { await client.end(); }
}
main().catch(error => { console.error('Không cập nhật được tọa độ:', error.message); process.exit(1); });
