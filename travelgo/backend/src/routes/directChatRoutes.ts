import { Router, Response, NextFunction } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { RealtimeChatHub } from '../services/realtimeChatHub.js';

const router = Router();

async function getUserBusinessIds(userId: string): Promise<string[]> {
  const rows = await sequelize.query<{ business_id: string }>(
    `SELECT business_id FROM business_members WHERE user_id = $1`,
    { bind: [userId], type: QueryTypes.SELECT }
  );
  return rows.map((r) => r.business_id);
}

// List conversations (for Customer or Partner)
router.get('/conversations', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const mode = String(req.query.mode || 'customer').toLowerCase();
    if (mode === 'partner') {
      const bizIds = await getUserBusinessIds(req.user!.id);
      if (!bizIds.length) {
        res.json({ success: true, data: [] });
        return;
      }
      const rows = await sequelize.query<any>(
        `SELECT dc.id, dc.customer_id "customerId", dc.business_id "businessId", dc.place_id "placeId", dc.tour_id "tourId",
                dc.subject, dc.last_message_at "lastMessageAt", dc.created_at "createdAt",
                u.full_name "customerName", u.email "customerEmail",
                b.name "businessName", b.type "businessType",
                (SELECT dm.body FROM direct_messages dm WHERE dm.conversation_id = dc.id ORDER BY dm.created_at DESC LIMIT 1) AS "lastMessage",
                (SELECT count(*)::int FROM direct_messages dm WHERE dm.conversation_id = dc.id AND dm.sender_role = 'CUSTOMER' AND dm.read_at IS NULL) AS "unreadCount"
         FROM direct_conversations dc
         JOIN users u ON u.id = dc.customer_id
         JOIN businesses b ON b.id = dc.business_id
         WHERE dc.business_id = ANY($1::uuid[])
         ORDER BY dc.last_message_at DESC
         LIMIT 100`,
        { bind: [bizIds], type: QueryTypes.SELECT }
      );
      res.json({ success: true, data: rows });
      return;
    }

    const rows = await sequelize.query<any>(
      `SELECT dc.id, dc.customer_id "customerId", dc.business_id "businessId", dc.place_id "placeId", dc.tour_id "tourId",
              dc.subject, dc.last_message_at "lastMessageAt", dc.created_at "createdAt",
              b.name "businessName", b.type "businessType", b.city "businessCity",
              (SELECT dm.body FROM direct_messages dm WHERE dm.conversation_id = dc.id ORDER BY dm.created_at DESC LIMIT 1) AS "lastMessage",
              (SELECT count(*)::int FROM direct_messages dm WHERE dm.conversation_id = dc.id AND dm.sender_role = 'PARTNER' AND dm.read_at IS NULL) AS "unreadCount"
       FROM direct_conversations dc
       JOIN businesses b ON b.id = dc.business_id
       WHERE dc.customer_id = $1
       ORDER BY dc.last_message_at DESC
       LIMIT 100`,
      { bind: [req.user!.id], type: QueryTypes.SELECT }
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// Start or retrieve conversation between Customer and Partner Business
router.post('/conversations', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    let businessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    const placeId = typeof req.body?.placeId === 'string' ? req.body.placeId.trim() : null;
    const tourId = typeof req.body?.tourId === 'string' ? req.body.tourId.trim() : null;
    let subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';

    if (!businessId && placeId) {
      const [p] = await sequelize.query<any>(`SELECT business_id, name FROM places WHERE id = $1`, { bind: [placeId], type: QueryTypes.SELECT });
      if (p?.business_id) {
        businessId = p.business_id;
        if (!subject) subject = `Tư vấn về ${p.name}`;
      }
    }
    if (!businessId && tourId) {
      const [t] = await sequelize.query<any>(`SELECT business_id, title FROM tours WHERE id = $1`, { bind: [tourId], type: QueryTypes.SELECT });
      if (t?.business_id) {
        businessId = t.business_id;
        if (!subject) subject = `Tư vấn tour ${t.title}`;
      }
    }
    if (!businessId) {
      const [defaultBiz] = await sequelize.query<any>(`SELECT id, name FROM businesses WHERE status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`, { type: QueryTypes.SELECT });
      if (!defaultBiz) throw new HttpError(404, 'Không tìm thấy cơ sở đối tác để nhắn tin.', 'BUSINESS_NOT_FOUND');
      businessId = defaultBiz.id;
      if (!subject) subject = `Trao đổi với ${defaultBiz.name}`;
    }

    const [conv] = await sequelize.query<any>(
      `INSERT INTO direct_conversations (customer_id, business_id, place_id, tour_id, subject, last_message_at)
       VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (customer_id, business_id) DO UPDATE
         SET subject = CASE WHEN EXCLUDED.subject <> '' THEN EXCLUDED.subject ELSE direct_conversations.subject END,
             place_id = COALESCE(EXCLUDED.place_id, direct_conversations.place_id),
             tour_id = COALESCE(EXCLUDED.tour_id, direct_conversations.tour_id),
             last_message_at = NOW()
       RETURNING id, customer_id "customerId", business_id "businessId", place_id "placeId", tour_id "tourId", subject, last_message_at "lastMessageAt"`,
      { bind: [req.user!.id, businessId, placeId, tourId, (subject || 'Hỗ trợ đặt dịch vụ').slice(0, 240)], type: QueryTypes.SELECT }
    );

    const [biz] = await sequelize.query<any>(`SELECT name, type, city FROM businesses WHERE id = $1`, { bind: [businessId], type: QueryTypes.SELECT });
    res.status(201).json({
      success: true,
      data: { ...conv, businessName: biz?.name || 'Đối tác HuGo', businessType: biz?.type, businessCity: biz?.city },
    });
  } catch (err) {
    next(err);
  }
});

// Get messages of a conversation
router.get('/conversations/:id/messages', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const convId = String(req.params.id);
    const [conv] = await sequelize.query<any>(`SELECT * FROM direct_conversations WHERE id = $1`, { bind: [convId], type: QueryTypes.SELECT });
    if (!conv) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.', 'CONVERSATION_NOT_FOUND');

    const bizIds = await getUserBusinessIds(req.user!.id);
    const isCustomer = conv.customer_id === req.user!.id;
    const isPartner = bizIds.includes(conv.business_id);
    if (!isCustomer && !isPartner) {
      throw new HttpError(403, 'Bạn không có quyền truy cập cuộc trò chuyện này.', 'FORBIDDEN');
    }

    const otherRole = isPartner && !isCustomer ? 'CUSTOMER' : 'PARTNER';
    await sequelize.query(
      `UPDATE direct_messages SET read_at = NOW() WHERE conversation_id = $1 AND sender_role = $2 AND read_at IS NULL`,
      { bind: [convId, otherRole] }
    );

    const messages = await sequelize.query<any>(
      `SELECT id, conversation_id "conversationId", sender_id "senderId", sender_role "senderRole",
              sender_name "senderName", body, read_at "readAt", created_at "createdAt"
       FROM direct_messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC
       LIMIT 200`,
      { bind: [convId], type: QueryTypes.SELECT }
    );
    res.json({ success: true, data: messages });
  } catch (err) {
    next(err);
  }
});

// Send a realtime message
router.post('/conversations/:id/messages', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const convId = String(req.params.id);
    const body = String(req.body?.body || '').trim();
    const requestedMode = String(req.body?.mode || '').toLowerCase();
    if (!body || body.length > 2000) {
      throw new HttpError(400, 'Nội dung tin nhắn phải từ 1 đến 2000 ký tự.', 'INVALID_MESSAGE');
    }

    const [conv] = await sequelize.query<any>(`SELECT * FROM direct_conversations WHERE id = $1`, { bind: [convId], type: QueryTypes.SELECT });
    if (!conv) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.', 'CONVERSATION_NOT_FOUND');

    const bizIds = await getUserBusinessIds(req.user!.id);
    const isCustomer = conv.customer_id === req.user!.id;
    const isPartner = bizIds.includes(conv.business_id);
    if (!isCustomer && !isPartner) {
      throw new HttpError(403, 'Bạn không có quyền gửi tin nhắn trong cuộc trò chuyện này.', 'FORBIDDEN');
    }

    const senderRole: 'CUSTOMER' | 'PARTNER' =
      requestedMode === 'partner' && isPartner ? 'PARTNER' : isPartner && !isCustomer ? 'PARTNER' : 'CUSTOMER';

    const [msg] = await sequelize.query<any>(
      `INSERT INTO direct_messages (conversation_id, sender_id, sender_role, sender_name, body)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, conversation_id "conversationId", sender_id "senderId", sender_role "senderRole",
                 sender_name "senderName", body, read_at "readAt", created_at "createdAt"`,
      { bind: [convId, req.user!.id, senderRole, req.user!.fullName || 'Người dùng HuGo', body], type: QueryTypes.SELECT }
    );

    await sequelize.query(`UPDATE direct_conversations SET last_message_at = NOW() WHERE id = $1`, { bind: [convId] });

    // Broadcast instantly over WebSocket to BOTH Customer and Partner!
    RealtimeChatHub.broadcastToConversation(conv.customer_id, conv.business_id, {
      type: 'message',
      conversationId: convId,
      message: msg,
    });

    res.status(201).json({ success: true, data: msg });
  } catch (err) {
    next(err);
  }
});

// Helper: list active partner businesses for starting a new chat from /messages
router.get('/businesses', authenticate, async (_req, res, next) => {
  try {
    const rows = await sequelize.query<any>(
      `SELECT id, name, type, city FROM businesses WHERE status = 'ACTIVE' ORDER BY name ASC LIMIT 50`,
      { type: QueryTypes.SELECT }
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
