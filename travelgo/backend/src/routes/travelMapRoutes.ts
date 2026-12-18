import { Router, Response, NextFunction } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest } from '../middlewares/authMiddleware.js';

const router = Router();

let mapSchemaReady = false;
async function ensureTravelMapSchema() {
  if (mapSchemaReady) return;
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS user_travel_maps (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      visited_provinces JSONB NOT NULL DEFAULT '[]'::jsonb,
      wishlist_provinces JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes JSONB NOT NULL DEFAULT '{}'::jsonb,
      map_color VARCHAR(20) NOT NULL DEFAULT '#f97316',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  mapSchemaReady = true;
}

router.get('/', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await ensureTravelMapSchema();
    const [row] = await sequelize.query<any>(
      `SELECT visited_provinces, wishlist_provinces, notes, map_color, updated_at
       FROM user_travel_maps WHERE user_id = $1`,
      { bind: [req.user!.id], type: QueryTypes.SELECT }
    );
    res.json({
      success: true,
      data: {
        visitedProvinces: Array.isArray(row?.visited_provinces) ? row.visited_provinces : [],
        wishlistProvinces: Array.isArray(row?.wishlist_provinces) ? row.wishlist_provinces : [],
        notes: row?.notes && typeof row.notes === 'object' ? row.notes : {},
        mapColor: typeof row?.map_color === 'string' ? row.map_color : '#f97316',
        updatedAt: row?.updated_at || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await ensureTravelMapSchema();
    const visitedProvinces = Array.isArray(req.body?.visitedProvinces)
      ? [...new Set(req.body.visitedProvinces.filter((x: unknown) => typeof x === 'string' && x.length <= 24))]
      : [];
    const wishlistProvinces = Array.isArray(req.body?.wishlistProvinces)
      ? [...new Set(req.body.wishlistProvinces.filter((x: unknown) => typeof x === 'string' && x.length <= 24))]
      : [];
    const notes = req.body?.notes && typeof req.body.notes === 'object' && !Array.isArray(req.body.notes) ? req.body.notes : {};
    const rawColor = String(req.body?.mapColor || '#f97316').trim();
    const mapColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#f97316';

    const [row] = await sequelize.query<any>(
      `INSERT INTO user_travel_maps(user_id, visited_provinces, wishlist_provinces, notes, map_color, updated_at)
       VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         visited_provinces = EXCLUDED.visited_provinces,
         wishlist_provinces = EXCLUDED.wishlist_provinces,
         notes = EXCLUDED.notes,
         map_color = EXCLUDED.map_color,
         updated_at = NOW()
       RETURNING visited_provinces, wishlist_provinces, notes, map_color, updated_at`,
      {
        bind: [
          req.user!.id,
          JSON.stringify(visitedProvinces),
          JSON.stringify(wishlistProvinces),
          JSON.stringify(notes),
          mapColor,
        ],
        type: QueryTypes.SELECT,
      }
    );

    res.json({
      success: true,
      message: 'Đã lưu My Travel Map của bạn!',
      data: {
        visitedProvinces: row.visited_provinces || [],
        wishlistProvinces: row.wishlist_provinces || [],
        notes: row.notes || {},
        mapColor: row.map_color || '#f97316',
        updatedAt: row.updated_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
