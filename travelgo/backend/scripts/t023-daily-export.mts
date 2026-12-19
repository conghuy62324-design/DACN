/** Offline T023 export. Never include account IDs, answers, notes, or raw session keys. */
import { createHash, randomBytes } from 'node:crypto';
import { writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../src/config/database.js';
import { safeLogText } from '../src/hugoAiLocal/feedback.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 24);
const salt = randomBytes(32).toString('hex');
const filename = path.resolve('C:/HUGO-AI/eval/T023/tu-nguoi-dung-daily.json');
const folded = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
type LogRow = { id: string, created_at: Date, session_key: string | null, question: string, fixed: boolean,
    rating: number | null, reason: string | null, asked_back: boolean, seconds: number | null, intent: string | null };
async function run() {
  if (!['127.0.0.1', 'localhost', '::1'].includes(sequelize.config.host ?? '') ||
      sequelize.getDatabaseName() !== 'travelgo_dev') throw new Error('Chỉ chạy với travelgo_dev cục bộ');
  const rows = await sequelize.query<LogRow>(
    "SELECT id, created_at, session_key, question, fixed, rating, reason, asked_back, seconds, intent " +
    "FROM hugo_web.ai_chat_log WHERE (session_key IS NOT NULL OR user_id IS NOT NULL) " +
    "AND (rating = -1 OR fixed OR created_at >= now() - interval '7 days') " +
    "AND intent NOT IN ('dat_cho','khan_cap','cap_cuu') ORDER BY created_at, id",
    { type: QueryTypes.SELECT, logging: false });
  const records = [];
  for (const row of rows) {
    const question = safeLogText(row.question, 1000);
    if (!question || question.includes('[đã ẩn]') || question !== row.question ||
        /(?:https?:|www\.|@|[0-9][0-9 .-]{5,}|pass(?:word)?|mat khau|ma otp|ma dat|ma don|token)/i.test(folded(question) + ' ' + question)) continue;
    const seconds = row.seconds == null ? null : Number(row.seconds);
    records.push({ id: hash('hugo:log:' + row.id), session_id: row.session_key ? hash(salt + row.session_key) : null,
      created_at: new Date(row.created_at).toISOString(), question, fixed: row.fixed === true,
      rating: row.rating, reason: row.reason, asked_back: row.asked_back === true,
      seconds: Number.isFinite(seconds) ? seconds : null,
      regression_approved: false, expected: null });
  }
  const tmp = filename + '.' + process.pid + '.tmp';
  await writeFile(tmp, JSON.stringify({ records }), { encoding: 'utf8', flag: 'wx' });
  await rename(tmp, filename);
  console.log('T023 · Số mục sau lọc', records.length);
}
try { await run(); }
catch { console.error('Không xuất được dữ liệu T023. Kiểm tra kết nối và tên DB cục bộ.'); process.exitCode = 1; }
finally { await sequelize.close(); }