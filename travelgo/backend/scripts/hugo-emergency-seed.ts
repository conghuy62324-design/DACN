/**
 * T025: tạo 8 cơ sở y tế THỬ + 4 đội cứu hộ THỬ (kèm tài khoản đối tác thử) và điểm ảo để trình bày.
 * Chạy lại được (idempotent). Gỡ ra: `npx tsx scripts/hugo-emergency-seed.ts --remove`.
 * Mật khẩu: ngẫu nhiên, băm bằng hashPassword của app; bản rõ chỉ ghi vào C:\DACN-local-secrets\hugo-ai-co-so-thu.json.
 * Tọa độ y tế lấy từ osm.poi (benh_vien / phong_kham); đội cứu hộ không có trong OSM nên dùng điểm PCCC thật (Đà Nẵng) hoặc tâm khu (ghi ở `toaDo`).
 */
import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../src/config/database.js';
import { hashPassword } from '../src/services/passwordService.js';

const SECRET_FILE = 'C:\\DACN-local-secrets\\hugo-ai-co-so-thu.json';
const q = <T = any>(sql: string, bind: unknown[] = []) => sequelize.query(sql, { bind, type: QueryTypes.SELECT }) as Promise<T[]>;
const run = (sql: string, bind: unknown[] = []) => sequelize.query(sql, { bind });

interface Fac { email: string; ten: string; type: 'medical' | 'rescue'; city: string; lat: number; lon: number; toaDo: string; address: string }
const FACS: Fac[] = [
  { email: 'thu-yte-01@hugo.test', ten: '[THỬ] Bệnh viện Đà Nẵng', type: 'medical', city: 'Đà Nẵng', lat: 16.0726877, lon: 108.215515, toaDo: 'OSM benh_vien', address: 'Hải Châu, Đà Nẵng (dữ liệu thử)' },
  { email: 'thu-yte-02@hugo.test', ten: '[THỬ] Bệnh viện Hoàn Mỹ Đà Nẵng', type: 'medical', city: 'Đà Nẵng', lat: 16.059401, lon: 108.2098753, toaDo: 'OSM benh_vien', address: 'Hải Châu, Đà Nẵng (dữ liệu thử)' },
  { email: 'thu-yte-03@hugo.test', ten: '[THỬ] Trung tâm Y tế khu vực Hội An', type: 'medical', city: 'Hội An', lat: 15.8804005, lon: 108.3326361, toaDo: 'OSM benh_vien', address: 'Hội An, Quảng Nam (dữ liệu thử)' },
  { email: 'thu-yte-04@hugo.test', ten: '[THỬ] Pacific Hospital Hội An', type: 'medical', city: 'Hội An', lat: 15.8843233, lon: 108.3280358, toaDo: 'OSM benh_vien', address: 'Hội An, Quảng Nam (dữ liệu thử)' },
  { email: 'thu-yte-05@hugo.test', ten: '[THỬ] Phòng khám nội tổng hợp Sa Pa', type: 'medical', city: 'Sa Pa', lat: 22.3401322, lon: 103.8468088, toaDo: 'OSM phong_kham', address: 'Sa Pa, Lào Cai (dữ liệu thử)' },
  { email: 'thu-yte-06@hugo.test', ten: '[THỬ] Bệnh viện Đa khoa Sa Pa', type: 'medical', city: 'Sa Pa', lat: 22.3479577, lon: 103.8571012, toaDo: 'OSM benh_vien (Bệnh viện Đa khoa số 4 tỉnh Lào Cai)', address: 'Sa Pa, Lào Cai (dữ liệu thử)' },
  { email: 'thu-yte-07@hugo.test', ten: '[THỬ] Bệnh viện Quốc tế Huế', type: 'medical', city: 'Huế', lat: 16.4607076, lon: 107.5865284, toaDo: 'OSM benh_vien', address: 'Huế (dữ liệu thử)' },
  { email: 'thu-yte-08@hugo.test', ten: '[THỬ] Bệnh viện Đa khoa Khánh Hòa', type: 'medical', city: 'Nha Trang', lat: 12.248624, lon: 109.1919864, toaDo: 'OSM benh_vien', address: 'Nha Trang, Khánh Hòa (dữ liệu thử)' },
  { email: 'thu-cuuho-01@hugo.test', ten: '[THỬ] Đội cứu hộ Đà Nẵng', type: 'rescue', city: 'Đà Nẵng', lat: 16.1046141, lon: 108.2544211, toaDo: 'OSM cong_an "PCCC" (điểm PCCC thật; không có điểm cứu hộ trong OSM)', address: 'Sơn Trà, Đà Nẵng (dữ liệu thử)' },
  { email: 'thu-cuuho-02@hugo.test', ten: '[THỬ] Đội cứu hộ Hội An', type: 'rescue', city: 'Hội An', lat: 15.8771291, lon: 108.3286631, toaDo: 'Tâm khu: OSM moc "Phố cổ Hội An" (không có điểm cứu hộ trong OSM)', address: 'Phố cổ Hội An (dữ liệu thử)' },
  { email: 'thu-cuuho-03@hugo.test', ten: '[THỬ] Đội cứu hộ Bản Cát Cát', type: 'rescue', city: 'Sa Pa', lat: 22.3321552, lon: 103.8361403, toaDo: 'Tâm khu: OSM duong "Cát Cát" (không có điểm cứu hộ trong OSM)', address: 'Bản Cát Cát, Sa Pa (dữ liệu thử)' },
  { email: 'thu-cuuho-04@hugo.test', ten: '[THỬ] Đội cứu hộ Nha Trang', type: 'rescue', city: 'Nha Trang', lat: 12.247185, lon: 109.1892066, toaDo: 'Tâm khu: OSM moc "Nha Trang" (không có điểm cứu hộ trong OSM)', address: 'Nha Trang, Khánh Hòa (dữ liệu thử)' },
];
// Điểm ảo phụ (không phải đối tác): quanh ba khu trình bày.
const EXTRA: { ten: string; loai: 'cuu_ho' | 'quan_nuoc' | 'quan_an'; lat: number; lon: number }[] = [
  { ten: '[THỬ] Điểm cứu hộ Cầu Rồng', loai: 'cuu_ho', lat: 16.0611, lon: 108.2278 },
  { ten: '[THỬ] Quán nước Bờ Sông Hàn', loai: 'quan_nuoc', lat: 16.0675, lon: 108.2238 },
  { ten: '[THỬ] Quán ăn Mỳ Quảng Đà Nẵng', loai: 'quan_an', lat: 16.0630, lon: 108.2195 },
  { ten: '[THỬ] Điểm cứu hộ Bãi biển Mỹ Khê', loai: 'cuu_ho', lat: 16.0545, lon: 108.2475 },
  { ten: '[THỬ] Điểm cứu hộ Biển An Bàng', loai: 'cuu_ho', lat: 15.9145, lon: 108.3495 },
  { ten: '[THỬ] Quán nước Phố cổ Hội An', loai: 'quan_nuoc', lat: 15.8775, lon: 108.3270 },
  { ten: '[THỬ] Quán ăn Cao lầu Hội An', loai: 'quan_an', lat: 15.8790, lon: 108.3300 },
  { ten: '[THỬ] Điểm cứu hộ Bản Cát Cát', loai: 'cuu_ho', lat: 22.3330, lon: 103.8370 },
  { ten: '[THỬ] Quán nước Cát Cát', loai: 'quan_nuoc', lat: 22.3318, lon: 103.8352 },
  { ten: '[THỬ] Quán ăn Cát Cát', loai: 'quan_an', lat: 22.3326, lon: 103.8346 },
];

function newPassword(): string {
  const raw = randomBytes(18).toString('base64url');
  return `Hg!${raw}9a`; // đủ hoa/thường/số/ký tự đặc biệt
}
function readSecrets(): { accounts: Record<string, { ten: string; loai: string; matKhau: string }> } {
  if (existsSync(SECRET_FILE)) { try { const j = JSON.parse(readFileSync(SECRET_FILE, 'utf8')); if (j?.accounts) return j; } catch { /* tạo mới */ } }
  return { accounts: {} };
}
function writeSecrets(data: object) {
  mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
  writeFileSync(SECRET_FILE, JSON.stringify({ ghiChu: 'Tài khoản cơ sở y tế / đội cứu hộ THỬ của HuGo (T025). Chỉ dùng khi trình bày, KHÔNG phải dữ liệu thật.', ...data }, null, 2), 'utf8');
}

async function remove() {
  const emails = FACS.map(f => f.email);
  await run(`DELETE FROM hugo_web.demo_pois WHERE ten LIKE '[THỬ]%'`);
  await run(`DELETE FROM businesses WHERE email = ANY($1::text[]) AND name LIKE '[THỬ]%'`, [emails]);
  await run(`DELETE FROM users WHERE email = ANY($1::text[])`, [emails]);
  const s = readSecrets();
  for (const e of emails) delete s.accounts[e];
  writeSecrets(s);
  console.log('Đã gỡ cơ sở thử, tài khoản thử và điểm ảo.');
}

async function seed() {
  const secrets = readSecrets();
  for (const f of FACS) {
    const pw = secrets.accounts[f.email]?.matKhau ?? newPassword();
    secrets.accounts[f.email] = { ten: f.ten, loai: f.type, matKhau: pw };
    const hash = await hashPassword(pw);
    let u = (await q('SELECT id FROM users WHERE email = $1', [f.email]))[0];
    if (!u) u = (await q(`INSERT INTO users (id, full_name, email, password_hash, role, email_verified_at) VALUES ($1,$2,$3,$4,'partner', now()) RETURNING id`,
      [randomUUID(), `Tài khoản thử – ${f.ten}`.slice(0, 120), f.email, hash]))[0];
    else await run(`UPDATE users SET password_hash = $2, role = 'partner', email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`, [u.id, hash]);
    for (const role of ['CUSTOMER', 'PARTNER']) {
      await run(`INSERT INTO user_roles (user_id, role) SELECT $1::uuid, $2::varchar WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = $1::uuid AND role = $2::varchar)`, [u.id, role]);
    }
    const phone = `0900000${String(FACS.indexOf(f) + 1).padStart(3, '0')}`;
    let b = (await q('SELECT id FROM businesses WHERE email = $1 AND name = $2', [f.email, f.ten]))[0];
    if (!b) b = (await q(`INSERT INTO businesses (id, name, type, email, phone, address, city, latitude, longitude, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ACTIVE') RETURNING id`,
      [randomUUID(), f.ten, f.type, f.email, phone, f.address, f.city, f.lat, f.lon]))[0];
    else await run(`UPDATE businesses SET type = $2, latitude = $3, longitude = $4, status = 'ACTIVE', city = $5, address = $6 WHERE id = $1`, [b.id, f.type, f.lat, f.lon, f.city, f.address]);
    await run(`INSERT INTO business_members (business_id, user_id) VALUES ($1,$2) ON CONFLICT (business_id, user_id) DO NOTHING`, [b.id, u.id]);
    await run(`INSERT INTO hugo_web.demo_pois (ten, loai, lat, lon, is_demo, business_id) VALUES ($1,$2,$3,$4,true,$5)
               ON CONFLICT (ten) DO UPDATE SET loai = excluded.loai, lat = excluded.lat, lon = excluded.lon, business_id = excluded.business_id, is_demo = true`,
      [f.ten, f.type === 'medical' ? 'co_so_y_te' : 'cuu_ho', f.lat, f.lon, b.id]);
  }
  for (const p of EXTRA) {
    await run(`INSERT INTO hugo_web.demo_pois (ten, loai, lat, lon, is_demo) VALUES ($1,$2,$3,$4,true)
               ON CONFLICT (ten) DO UPDATE SET loai = excluded.loai, lat = excluded.lat, lon = excluded.lon, is_demo = true`, [p.ten, p.loai, p.lat, p.lon]);
  }
  writeSecrets(secrets);
  console.log(`Đã tạo/cập nhật ${FACS.length} cơ sở thử + ${EXTRA.length} điểm ảo phụ. Mật khẩu ghi tại ${SECRET_FILE} (không in ra đây).`);
  for (const f of FACS) console.log(`${f.email}\t${f.ten}\t${f.toaDo}`);
}

(process.argv.includes('--remove') ? remove() : seed())
  .catch(e => { console.error('Lỗi seed:', e.message); process.exitCode = 1; })
  .finally(() => sequelize.close());
