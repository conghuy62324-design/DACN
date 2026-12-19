// Áp dụng migration T025 vào DB dev theo .env của backend. Không in mật khẩu.
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Client } = require('pg');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'hugo_ai_local', '20261218_32_hugo_emergency.sql'), 'utf8');
  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
  await c.connect();
  console.log('Áp dụng vào database:', process.env.DB_NAME);
  try { await c.query(sql); console.log('Xong migration 20261218_32_hugo_emergency.sql'); }
  catch (e) { console.error('Lỗi migration:', e.message); process.exitCode = 1; }
  finally { await c.end(); }
})();
