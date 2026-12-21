/**
 * Giọng nói chạy trong máy (T017, giai đoạn 2): chuyển âm thanh và văn bản sang dịch vụ ở 127.0.0.1:8011.
 * Trình duyệt chỉ nói chuyện với backend; âm thanh không ghi xuống đĩa và không rời máy.
 */
import express, { NextFunction, Request, Response, Router } from 'express';
import http from 'node:http';
import { HttpError } from '../utils/httpError.js';

const port = () => Number(process.env.HUGO_VOICE_PORT || 8011);
const LANGS = new Set(['vi', 'en', 'ko', 'zh', 'ja']);
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = Number(process.env.HUGO_VOICE_RATE_PER_MINUTE || 30);
const hits = new Map<string, { count: number; reset: number }>();

function limit(req: Request): void {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  const key = String(req.socket.remoteAddress);
  const entry = hits.get(key);
  if (!entry || entry.reset <= now) { hits.set(key, { count: 1, reset: now + WINDOW_MS }); return; }
  if (++entry.count > MAX_PER_WINDOW) throw new HttpError(429, 'Bạn nói hơi nhanh. Đợi một phút rồi nói tiếp nhé.', 'VOICE_RATE_LIMIT');
}

function forward(path: string, contentType: string, body: Buffer, res: Response, next: NextFunction): void {
  const upstream = http.request({
    host: '127.0.0.1', port: port(), path, method: 'POST', timeout: 60_000,
    headers: { 'Content-Type': contentType, 'Content-Length': body.length },
  }, reply => {
    res.status(reply.statusCode === 200 ? 200 : 502);
    res.setHeader('Content-Type', reply.headers['content-type'] || 'application/json');
    reply.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => next(new HttpError(503, 'Giọng nói trong máy chưa chạy. Bạn gõ chữ hoặc tắt chế độ riêng tư nhé.', 'VOICE_DOWN')));
  upstream.end(body);
}

const router = Router();
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

router.post('/stt', express.raw({ type: () => true, limit: '3mb' }), (req: Request, res, next) => {
  try {
    limit(req);
    const lang = String(req.query.lang || 'vi');
    if (!LANGS.has(lang)) throw new HttpError(400, 'Ngôn ngữ không hỗ trợ.', 'VOICE_LANG');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Không có âm thanh.', 'VOICE_EMPTY');
    forward(`/stt?lang=${lang}`, 'application/octet-stream', req.body, res, next);
  } catch (error) { next(error); }
});

router.post('/tts', (req: Request, res, next) => {
  try {
    limit(req);
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 1000) throw new HttpError(400, 'Câu cần đọc từ 1 đến 1000 ký tự.', 'VOICE_TEXT');
    forward('/tts', 'application/json', Buffer.from(JSON.stringify({ text }), 'utf8'), res, next);
  } catch (error) { next(error); }
});

export default router;
