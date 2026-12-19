/**
 * T025: tạo (idempotent) tài khoản KHÁCH THỬ để trình bày: khach-thu@hugo.test.
 * Mật khẩu ngẫu nhiên, băm bằng hashPassword; bản rõ CHỈ ghi vào C:\DACN-local-secrets\hugo-ai-khach-trinh-bay.json.
 * Với `--login-page <thư mục>`: ghi thêm file HTML tạm đặt token vào localStorage (dùng cho trình duyệt tự động; XÓA sau khi dùng).
 * Chạy: npx tsx scripts/hugo-emergency-demo-user.ts [--login-page ../frontend/public]
 */
await import('dotenv/config');
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';

const { sequelize } = await import('../src/config/database.js');
const { signAccessToken } = await import('../src/services/tokenService.js');
const { hashPassword } = await import('../src/services/passwordService.js');

const email = 'khach-thu@hugo.test';
const fullName = '[THỬ] Khách trình bày';
const secretsFile = 'C:\\DACN-local-secrets\\hugo-ai-khach-trinh-bay.json';
fs.mkdirSync(path.dirname(secretsFile), { recursive: true });
let secret: { email?: string; matKhau?: string } = {};
try { secret = JSON.parse(fs.readFileSync(secretsFile, 'utf8')); } catch { /* chưa có */ }
const matKhau = secret.matKhau ?? randomBytes(15).toString('base64url');

const rows = await sequelize.query(`SELECT id FROM users WHERE email = $1`, { bind: [email], type: QueryTypes.SELECT }) as any[];
let id: string;
if (rows[0]) {
  id = rows[0].id;
  await sequelize.query(`UPDATE users SET password_hash = $2, full_name = $3 WHERE id = $1`, { bind: [id, await hashPassword(matKhau), fullName] });
} else {
  id = randomUUID();
  await sequelize.query(`INSERT INTO users (id, full_name, email, password_hash, role) VALUES ($1,$2,$3,$4,'user')`, { bind: [id, fullName, email, await hashPassword(matKhau)] });
  await sequelize.query(`INSERT INTO user_roles (user_id, role) VALUES ($1,'CUSTOMER') ON CONFLICT DO NOTHING`, { bind: [id] });
}
fs.writeFileSync(secretsFile, JSON.stringify({ email, matKhau, ghiChu: 'Tài khoản thử để trình bày T025; chỉ dùng cục bộ.' }, null, 2));

const i = process.argv.indexOf('--login-page');
if (i > 0 && process.argv[i + 1]) {
  const token = signAccessToken({ id, email, fullName, roles: ['CUSTOMER'] });
  const user = { id, email, fullName, full_name: fullName, role: 'user', roles: ['CUSTOMER'] };
  const html = `<!doctype html><meta charset="utf-8"><script>localStorage.setItem('travelgo_token',${JSON.stringify(token)});localStorage.setItem('travelgo_user',${JSON.stringify(JSON.stringify(user))});location.replace('/');</script>`;
  fs.writeFileSync(path.join(process.argv[i + 1], '_demo-login.html'), html);
  console.log('đã ghi _demo-login.html (nhớ xóa sau khi dùng)');
}
console.log(`ok: ${email} (mật khẩu ở ${secretsFile})`);
// --as <email>: ghi trang đăng nhập tạm cho MỘT tài khoản đã có (vd đối tác thử) — không đụng mật khẩu.
const a = process.argv.indexOf('--as');
if (a > 0 && process.argv[a + 1] && i > 0) {
  const em = process.argv[a + 1];
  const u = (await sequelize.query(`SELECT id, full_name FROM users WHERE email = $1`, { bind: [em], type: QueryTypes.SELECT }) as any[])[0];
  if (!u) { console.log('không có tài khoản', em); process.exit(1); }
  const roles = (await sequelize.query(`SELECT role FROM user_roles WHERE user_id = $1`, { bind: [u.id], type: QueryTypes.SELECT }) as any[]).map(r => r.role);
  const tk = signAccessToken({ id: u.id, email: em, fullName: u.full_name, roles });
  const us = { id: u.id, email: em, fullName: u.full_name, full_name: u.full_name, role: 'user', roles };
  fs.writeFileSync(path.join(process.argv[i + 1], '_demo-login-doitac.html'), `<!doctype html><meta charset="utf-8"><script>localStorage.setItem('travelgo_token',${JSON.stringify(tk)});localStorage.setItem('travelgo_user',${JSON.stringify(JSON.stringify(us))});location.replace('/partner/emergency');</script>`);
  console.log('đã ghi _demo-login-doitac.html cho', em, roles.join(','));
}
await sequelize.close();
