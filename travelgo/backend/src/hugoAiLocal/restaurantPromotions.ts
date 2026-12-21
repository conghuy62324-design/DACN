import { randomUUID } from 'node:crypto';
import { NextFunction, Response, Router } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest, requireAdminPermission, requireRoles } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const admin = [authenticate, requireAdminPermission('MANAGE_BOOKINGS')];
const partner = [authenticate, requireRoles('PARTNER')];
const base = '/admin/restaurant-promotions';
const partnerBase = '/partner/promotions';
const query = (sql: string, bind: unknown[] = []) => sequelize.query<any>(sql, { bind, type: QueryTypes.SELECT });
const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const bad = (message: string) => new HttpError(400, message, 'PROMOTION_INVALID');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = `r.id, r.place_id AS "placeId", p.name AS "placeName", p.city, p.category, r.title, r.percent_off::float8 AS "percentOff", r.min_spend_vnd::float8 AS "minSpendVnd", r.starts_at AS "startsAt", r.ends_at AS "endsAt", r.active`;
const publicPlace = `p.category='restaurant' AND p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE')`;
export function parseRestaurantPromotion(body: any) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Dữ liệu không hợp lệ.');
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!uuid.test(body.placeId || '') || !title || title.length > 160) throw bad('Nhà hàng hoặc tên khuyến mãi không hợp lệ.');
  if (typeof body.percentOff !== 'number' || !Number.isFinite(body.percentOff) || body.percentOff <= 0 || body.percentOff > 100 || Math.abs(body.percentOff * 100 - Math.round(body.percentOff * 100)) > 1e-8) throw bad('Giảm giá phải trên 0 đến 100%, tối đa hai chữ số thập phân.');
  const min = body.minSpendVnd ?? null;
  if (min !== null && (!Number.isSafeInteger(min) || min < 0)) throw bad('Chi tiêu tối thiểu không hợp lệ.');
  const parseTime = (x: unknown) => typeof x === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(x) ? new Date(x) : new Date(NaN);
  const starts = parseTime(body.startsAt), ends = parseTime(body.endsAt);
  if (!Number.isFinite(starts.getTime()) || !Number.isFinite(ends.getTime()) || ends <= starts) throw bad('Thời gian cần có múi giờ và kết thúc sau bắt đầu.');
  return { placeId: body.placeId as string, title, percentOff: body.percentOff as number, min, starts, ends };
}

// Công khai: danh sách ưu đãi đang chạy để hiện badge trên thẻ dịch vụ
router.get('/promotions/active', handle(async (_req, res) => {
  const data = await query(
    `SELECT ${fields}
     FROM hugo_web.restaurant_promotions r
     JOIN places p ON p.id = r.place_id
     LEFT JOIN businesses b ON b.id = p.business_id
     WHERE r.active = true AND r.starts_at <= NOW() AND r.ends_at >= NOW()
       AND p.status = 'APPROVED' AND (p.business_id IS NULL OR b.status = 'ACTIVE')
     ORDER BY r.percent_off DESC, r.created_at DESC LIMIT 200`
  );
  res.json({ success: true, data });
}));

// Đối tác: quản lý ưu đãi của cơ sở thuộc quyền mình
router.get(`${partnerBase}/places`, ...partner, handle(async (req, res) => {
  const data = await query(
    `SELECT p.id, p.name, p.city, p.category
     FROM places p
     JOIN business_members bm ON bm.business_id = p.business_id
     WHERE bm.user_id = $1 AND p.status = 'APPROVED' AND p.category IN ('restaurant', 'hotel')
     ORDER BY p.name LIMIT 200`,
    [req.user!.id]
  );
  res.json({ success: true, data });
}));
router.get(partnerBase, ...partner, handle(async (req, res) => {
  const data = await query(
    `SELECT ${fields}
     FROM hugo_web.restaurant_promotions r
     JOIN places p ON p.id = r.place_id
     JOIN business_members bm ON bm.business_id = p.business_id
     WHERE bm.user_id = $1
     ORDER BY r.created_at DESC LIMIT 200`,
    [req.user!.id]
  );
  res.json({ success: true, data });
}));
router.post(partnerBase, ...partner, handle(async (req, res) => {
  const v = parseRestaurantPromotion(req.body);
  const rows = await query(
    `WITH inserted AS (
       INSERT INTO hugo_web.restaurant_promotions(id, place_id, title, percent_off, min_spend_vnd, starts_at, ends_at)
       SELECT $1, p.id, $3, $4, $5, $6, $7
       FROM places p
       JOIN business_members bm ON bm.business_id = p.business_id
       WHERE p.id = $2 AND bm.user_id = $8 AND p.status = 'APPROVED' AND p.category IN ('restaurant', 'hotel')
       RETURNING *
     )
     SELECT ${fields} FROM inserted r JOIN places p ON p.id = r.place_id`,
    [randomUUID(), v.placeId, v.title, v.percentOff, v.min, v.starts, v.ends, req.user!.id]
  );
  if (!rows.length) throw bad('Không tìm thấy cơ sở thuộc quyền quản lý của bạn.');
  res.status(201).json({ success: true, data: rows[0] });
}));
router.post(`${partnerBase}/:id/end`, ...partner, handle(async (req, res) => {
  const id = String(req.params.id);
  if (!uuid.test(id)) throw new HttpError(404, 'Không tìm thấy khuyến mãi.', 'PROMOTION_NOT_FOUND');
  const rows = await query(
    `WITH changed AS (
       UPDATE hugo_web.restaurant_promotions r
       SET active = false
       FROM places p, business_members bm
       WHERE r.id = $1 AND r.place_id = p.id AND p.business_id = bm.business_id AND bm.user_id = $2
       RETURNING r.*
     )
     SELECT ${fields} FROM changed r JOIN places p ON p.id = r.place_id`,
    [id, req.user!.id]
  );
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy khuyến mãi.', 'PROMOTION_NOT_FOUND');
  res.json({ success: true, data: rows[0] });
}));

// Admin: quản lý khuyến mãi nhà hàng HuGo
router.get(`${base}/places`, ...admin, handle(async (_req,res) => {
  const data=await query(`SELECT p.id,p.name,p.city FROM places p LEFT JOIN businesses b ON b.id=p.business_id WHERE ${publicPlace} ORDER BY p.name LIMIT 1000`);
  res.json({ success:true,data });
}));
router.get(base, ...admin, handle(async (_req,res) => {
  const data=await query(`SELECT ${fields} FROM hugo_web.restaurant_promotions r JOIN places p ON p.id=r.place_id ORDER BY r.created_at DESC LIMIT 1000`);
  res.json({ success:true,data });
}));
router.post(base, ...admin, handle(async (req,res) => {
  const v=parseRestaurantPromotion(req.body);
  const rows=await query(`WITH inserted AS (INSERT INTO hugo_web.restaurant_promotions(id,place_id,title,percent_off,min_spend_vnd,starts_at,ends_at)
    SELECT $1,p.id,$3,$4,$5,$6,$7 FROM places p LEFT JOIN businesses b ON b.id=p.business_id WHERE p.id=$2 AND ${publicPlace} RETURNING *)
    SELECT ${fields} FROM inserted r JOIN places p ON p.id=r.place_id`, [randomUUID(),v.placeId,v.title,v.percentOff,v.min,v.starts,v.ends]);
  if (!rows.length) throw bad('Không tìm thấy nhà hàng công khai.');
  res.status(201).json({success:true,data:rows[0]});
}));
router.post(`${base}/:id/end`, ...admin, handle(async (req,res) => {
  const id=String(req.params.id); if (!uuid.test(id)) throw new HttpError(404,'Không tìm thấy khuyến mãi.','PROMOTION_NOT_FOUND');
  const rows=await query(`WITH changed AS (UPDATE hugo_web.restaurant_promotions SET active=false WHERE id=$1 RETURNING *) SELECT ${fields} FROM changed r JOIN places p ON p.id=r.place_id`,[id]);
  if (!rows.length) throw new HttpError(404,'Không tìm thấy khuyến mãi.','PROMOTION_NOT_FOUND');
  res.json({success:true,data:rows[0]});
}));
export default router;
