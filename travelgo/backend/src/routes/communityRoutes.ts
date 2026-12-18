import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, optionalAuthenticate, requireRoles, AuthenticatedRequest } from '../middlewares/authMiddleware.js';

const router = Router();

// Tables community_posts and community_post_comments are managed via formal SQL migration (20261216_26_production_features.sql).
async function ensureCommunitySchema() {
  // No runtime DDL; schema is migrated cleanly at deploy/migration time.
}

const mapPost = (r: any) => ({
  id: r.id,
  userId: r.user_id,
  authorName: r.author_name,
  authorAvatar: r.author_avatar || '/images/avatars/av-01.jpg',
  postType: r.post_type,
  title: r.title,
  excerpt: r.excerpt || '',
  content: r.content,
  destinationName: r.destination_name,
  startDate: r.start_date || '',
  tripDuration: r.trip_duration || '',
  costEstimate: r.cost_estimate || '',
  images: Array.isArray(r.images) ? r.images : [],
  tags: Array.isArray(r.tags) ? r.tags : [],
  likesCount: Number(r.likes_count || 0),
  commentsCount: Number(r.comments_count || 0),
  createdAt: r.created_at,
});

const mapComment = (r: any) => ({
  id: r.id,
  postId: r.post_id,
  userId: r.user_id,
  authorName: r.author_name,
  authorAvatar: r.author_avatar || '/images/avatars/av-02.jpg',
  comment: r.comment,
  imageUrl: r.image_url || null,
  createdAt: r.created_at,
});

router.get('/posts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const type = String(req.query.type || '').trim().toUpperCase();
    const search = String(req.query.search || '').trim();
    const destination = String(req.query.destination || '').trim();
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = Math.min(60, Math.max(1, Number(req.query.limit || 10) || 10));
    const offset = (page - 1) * limit;

    const clauses: string[] = ['1=1'];
    const binds: any[] = [];
    if (type && ['EXPERIENCE', 'ALBUM', 'REVIEW', 'QA'].includes(type)) {
      binds.push(type);
      clauses.push(`p.post_type = $${binds.length}`);
    }
    if (destination) {
      binds.push(`%${destination}%`);
      clauses.push(`p.destination_name ILIKE $${binds.length}`);
    }
    if (search) {
      binds.push(`%${search}%`);
      clauses.push(`(p.title ILIKE $${binds.length} OR p.content ILIKE $${binds.length} OR COALESCE(p.excerpt,'') ILIKE $${binds.length} OR COALESCE(p.destination_name,'') ILIKE $${binds.length})`);
    }

    const [countRow] = await sequelize.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM community_posts p WHERE ${clauses.join(' AND ')}`,
      { bind: binds, type: QueryTypes.SELECT }
    );
    const total = Number(countRow?.total || 0);

    const rows = await sequelize.query<any>(
      `SELECT p.*,
              COALESCE((SELECT count(*)::int FROM community_post_comments c WHERE c.post_id = p.id), 0) AS comments_count
       FROM community_posts p
       WHERE ${clauses.join(' AND ')}
       ORDER BY p.created_at DESC
       LIMIT $${binds.length + 1} OFFSET $${binds.length + 2}`,
      { bind: [...binds, limit, offset], type: QueryTypes.SELECT }
    );

    const data = rows.map(mapPost);
    res.json({
      success: true,
      count: data.length,
      data,
      meta: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/posts/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const id = String(req.params.id);
    const [row] = await sequelize.query<any>(
      `SELECT p.*,
              COALESCE((SELECT count(*)::int FROM community_post_comments c WHERE c.post_id = p.id), 0) AS comments_count
       FROM community_posts p
       WHERE p.id = $1`,
      { bind: [id], type: QueryTypes.SELECT }
    );
    if (!row) {
      res.status(404).json({ success: false, message: 'Không tìm thấy bài chia sẻ.' });
      return;
    }
    const [comments, related] = await Promise.all([
      sequelize.query<any>(
        `SELECT * FROM community_post_comments WHERE post_id = $1 ORDER BY created_at DESC LIMIT 100`,
        { bind: [id], type: QueryTypes.SELECT }
      ),
      sequelize.query<any>(
        `SELECT p.*,
                COALESCE((SELECT count(*)::int FROM community_post_comments c WHERE c.post_id = p.id), 0) AS comments_count
         FROM community_posts p
         WHERE p.id <> $1
         ORDER BY (CASE WHEN p.destination_name = $2 THEN 0 ELSE 1 END), p.likes_count DESC
         LIMIT 4`,
        { bind: [id, row.destination_name || ''], type: QueryTypes.SELECT }
      ),
    ]);
    res.json({
      success: true,
      data: {
        post: mapPost(row),
        comments: comments.map(mapComment),
        related: related.map(mapPost),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/posts', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const authorName = String(req.body?.authorName || req.user?.fullName || '').trim();
    const authorAvatar = String(req.body?.authorAvatar || '').trim() || '/images/avatars/av-01.jpg';
    const title = String(req.body?.title || '').trim();
    const excerpt = String(req.body?.excerpt || '').trim() || null;
    const content = String(req.body?.content || '').trim();
    const destinationName = String(req.body?.destinationName || '').trim() || null;
    const startDate = String(req.body?.startDate || '').trim() || null;
    const tripDuration = String(req.body?.tripDuration || '').trim() || null;
    const costEstimate = String(req.body?.costEstimate || '').trim() || null;
    const rawType = String(req.body?.postType || 'EXPERIENCE').toUpperCase();
    const postType = ['EXPERIENCE', 'ALBUM', 'REVIEW', 'QA'].includes(rawType) ? rawType : 'EXPERIENCE';
    const images = Array.isArray(req.body?.images)
      ? req.body.images.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 8)
      : [];
    const tags = Array.isArray(req.body?.tags)
      ? req.body.tags.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 8)
      : [];

    if (authorName.length < 2) {
      res.status(400).json({ success: false, message: 'Vui lòng nhập tên hiển thị tối thiểu 2 ký tự.' });
      return;
    }
    if (title.length < 4 || content.length < 10) {
      res.status(400).json({ success: false, message: 'Vui lòng nhập tiêu đề (≥ 4 ký tự) và nội dung chia sẻ (≥ 10 ký tự).' });
      return;
    }

    const id = crypto.randomUUID();
    const [row] = await sequelize.query<any>(
      `INSERT INTO community_posts(
         id, user_id, author_name, author_avatar, post_type, title, excerpt, content,
         destination_name, start_date, trip_duration, cost_estimate, images, tags
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb)
       RETURNING *`,
      {
        bind: [
          id,
          req.user?.id || null,
          authorName.slice(0, 120),
          authorAvatar.slice(0, 1200000),
          postType,
          title.slice(0, 240),
          excerpt ? excerpt.slice(0, 600) : null,
          content.slice(0, 12000),
          destinationName,
          startDate ? startDate.slice(0, 30) : null,
          tripDuration ? tripDuration.slice(0, 60) : null,
          costEstimate ? costEstimate.slice(0, 80) : null,
          JSON.stringify(images),
          JSON.stringify(tags),
        ],
        type: QueryTypes.SELECT,
      }
    );

    res.status(201).json({
      success: true,
      message: 'Đã đăng bài chia sẻ lên cộng đồng!',
      data: mapPost({ ...row, comments_count: 0 }),
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/posts/:id', authenticate, requireRoles('SUPER_ADMIN', 'ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const id = String(req.params.id);
    const rows = await sequelize.query<{ id: string }>(
      `DELETE FROM community_posts WHERE id = $1 RETURNING id`,
      { bind: [id], type: QueryTypes.SELECT }
    );
    if (!rows.length) {
      res.status(404).json({ success: false, message: 'Không tìm thấy bài chia sẻ.' });
      return;
    }
    res.json({ success: true, message: 'Đã xóa bài chia sẻ khỏi cộng đồng.' });
  } catch (err) {
    next(err);
  }
});

router.post('/posts/:id/like', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const id = String(req.params.id);
    const [row] = await sequelize.query<{ likes_count: number }>(
      `UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = $1 RETURNING likes_count`,
      { bind: [id], type: QueryTypes.SELECT }
    );
    if (!row) {
      res.status(404).json({ success: false, message: 'Không tìm thấy bài viết.' });
      return;
    }
    res.json({ success: true, data: { likesCount: row.likes_count } });
  } catch (err) {
    next(err);
  }
});

router.get('/posts/:id/comments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const id = String(req.params.id);
    const rows = await sequelize.query<any>(
      `SELECT * FROM community_post_comments WHERE post_id = $1 ORDER BY created_at DESC LIMIT 100`,
      { bind: [id], type: QueryTypes.SELECT }
    );
    res.json({ success: true, data: rows.map(mapComment) });
  } catch (err) {
    next(err);
  }
});

router.post('/posts/:id/comments', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const postId = String(req.params.id);
    const authorName = String(req.body?.authorName || req.user?.fullName || '').trim();
    const authorAvatar = String(req.body?.authorAvatar || '').trim() || `/images/avatars/av-${String((authorName.length % 20) + 1).padStart(2, '0')}.jpg`;
    const comment = String(req.body?.comment || '').trim();
    const imageUrl = typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim() ? req.body.imageUrl.trim() : null;
    if (authorName.length < 2 || comment.length < 3) {
      res.status(400).json({ success: false, message: 'Vui lòng nhập họ tên và nội dung bình luận.' });
      return;
    }

    const id = crypto.randomUUID();
    const [row] = await sequelize.query<any>(
      `INSERT INTO community_post_comments(id, post_id, user_id, author_name, author_avatar, comment, image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      {
        bind: [
          id,
          postId,
          req.user?.id || null,
          authorName.slice(0, 120),
          authorAvatar.slice(0, 500000),
          comment.slice(0, 2000),
          imageUrl ? imageUrl.slice(0, 2500000) : null,
        ],
        type: QueryTypes.SELECT,
      }
    );

    res.status(201).json({ success: true, data: mapComment(row) });
  } catch (err) {
    next(err);
  }
});

router.get('/recent-comments', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await ensureCommunitySchema();
    const rows = await sequelize.query<any>(
      `(SELECT c.id, c.author_name, c.author_avatar, c.comment, c.image_url, c.created_at, p.title AS target_title, 'community' AS source, p.id::text AS target_id
        FROM community_post_comments c
        JOIN community_posts p ON p.id = c.post_id
        ORDER BY c.created_at DESC LIMIT 8)
       UNION ALL
       (SELECT bc.id, bc.user_name AS author_name, COALESCE(bc.author_avatar, '/images/avatars/av-05.jpg') AS author_avatar, bc.comment, bc.image_url, bc.created_at, bp.title AS target_title, 'blog' AS source, bp.id::text AS target_id
        FROM blog_comments bc
        JOIN blog_posts bp ON bp.id = bc.blog_id
        ORDER BY bc.created_at DESC LIMIT 6)
       ORDER BY created_at DESC LIMIT 10`,
      { type: QueryTypes.SELECT }
    ).catch(async () => {
      // Fallback if blog_comments doesn't yet have author_avatar/image_url
      return sequelize.query<any>(
        `SELECT c.id, c.author_name, c.author_avatar, c.comment, c.image_url, c.created_at, p.title AS target_title, 'community' AS source, p.id::text AS target_id
         FROM community_post_comments c
         JOIN community_posts p ON p.id = c.post_id
         ORDER BY c.created_at DESC LIMIT 10`,
        { type: QueryTypes.SELECT }
      );
    });

    res.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        authorName: r.author_name,
        authorAvatar: r.author_avatar || '/images/avatars/av-03.jpg',
        comment: r.comment,
        imageUrl: r.image_url || null,
        targetTitle: r.target_title,
        source: r.source,
        targetId: r.target_id,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
