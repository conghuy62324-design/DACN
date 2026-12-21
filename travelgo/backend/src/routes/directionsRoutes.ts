import { Router } from 'express';
import { findMinutes, findRoute } from '../services/directionsService.js';
import { HttpError } from '../utils/httpError.js';

const WINDOW_MS = 60_000, LIMIT = 240;
const hits = new Map<string, { count: number; until: number }>();
function allow(key: string, now = Date.now()) {
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
  const row = hits.get(key);
  if (!row || row.until <= now) { hits.set(key, { count: 1, until: now + WINDOW_MS }); return true; }
  return ++row.count <= LIMIT;
}

/** Chỉ đường dùng được khi chưa đăng nhập, như trang lập lịch. */
const router = Router();
for (const [path, run] of [['/route', findRoute], ['/matrix', findMinutes]] as const) router.post(path, async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!allow(req.ip || 'unknown')) throw new HttpError(429, 'Bạn tìm đường quá nhanh, vui lòng thử lại sau ít phút.', 'ROUTE_RATE_LIMITED');
    res.json({ success: true, data: await run(req.body) });
  } catch (error) { next(error); }
});
export default router;
