import express, { Router, Response, NextFunction } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { StorageService } from '../services/storageService.js';

const router = Router();

router.post(
  '/image',
  authenticate,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'], limit: '8mb' }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const purpose = String(req.query.purpose || req.body?.purpose || 'general').trim() || 'general';
      let result;
      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        result = await StorageService.saveImageBuffer(req.user!.id, req.body, purpose);
      } else if (typeof req.body?.dataUrl === 'string') {
        result = await StorageService.saveBase64DataUrl(req.user!.id, req.body.dataUrl, purpose);
      } else {
        res.status(400).json({ success: false, message: 'Vui lòng gửi tệp ảnh hoặc dataUrl hợp lệ.' });
        return;
      }
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/my', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const items = await sequelize.query<any>(
      `SELECT id, driver, public_url "url", mime_type "mimeType", size_bytes::bigint "sizeBytes", purpose, created_at "createdAt"
       FROM uploaded_media
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      { bind: [req.user!.id], type: QueryTypes.SELECT }
    );
    res.json({ success: true, data: items.map((x) => ({ ...x, sizeBytes: Number(x.sizeBytes) })) });
  } catch (err) {
    next(err);
  }
});

export default router;
