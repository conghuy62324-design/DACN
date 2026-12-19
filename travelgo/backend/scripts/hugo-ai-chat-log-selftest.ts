import 'dotenv/config';
import express from 'express';
import { sequelize } from '../src/config/database.js';
import feedback, { redact, writeChatLog } from '../src/hugoAiLocal/feedback.js';
const assert = (c: any, m: string) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const app = express(); app.use(express.json()); app.use('/api/ai-local', feedback);
app.use((e: any, _q: any, r: any, _n: any) => r.status(e.statusCode || e.status || 500).json({ success: false, code: e.code }));
const srv = app.listen(0, async () => {
  const port = (srv.address() as any).port, base = `http://127.0.0.1:${port}/api/ai-local/feedback`;
  const post = async (b: any, h: any = {}) => { const r = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
  let id: number | null = null;
  try {
    const red = redact('Gọi 0901 234 567 hoặc a.b@mail.com, thẻ 4111 1111 1111 1111, CCCD 012345678901, giá 10.000.000 đ, ngày 2026-12-17, hộ chiếu B1234567');
    console.log(red);
    assert(!/0901|mail\.com|4111|0123456|B1234567/.test(red) && red.includes('10.000.000') && red.includes('2026-12-17'), 'redact');
    const sk = 'selftest_session_key_0001';
    id = await writeChatLog({ userId: null, sessionKey: sk, question: 'sdt 0901234567 có phòng không', lang: 'vi', result: { answer: 'ok', intent: 'tim_noi', params: { category: 'hotel' }, n_rows: 3, seconds: 1.2, hoi_lai: { x: 1 } } });
    assert(id, 'insert log');
    assert((await post({ log_id: id, rating: 'down', reason: 'sai', note: 'sai gia, goi 0912345678' }, { 'x-ai-session': sk })).j.success, 'feedback own session');
    assert((await post({ log_id: id, rating: 'down' }, { 'x-ai-session': 'other_session_key_000001' })).s === 404, 'feedback other session blocked');
    assert((await post({ log_id: id, rating: 'down', reason: 'xyz' }, { 'x-ai-session': sk })).s === 400, 'bad reason');
    const [row] = await sequelize.query('SELECT * FROM hugo_web.ai_chat_log WHERE id=$1', { bind: [id], type: 'SELECT' as any }) as any[];
    console.log(row.question, '|', row.note, '|', row.source, row.asked_back, row.rating, row.reason);
    assert(row.rating === -1 && row.reason === 'sai' && row.asked_back && !/0912/.test(row.note) && !/0901/.test(row.question), 'row state');
  } finally {
    if (id) await sequelize.query('DELETE FROM hugo_web.ai_chat_log WHERE id=$1', { bind: [id] });
    srv.close(); await sequelize.close();
  }
});
