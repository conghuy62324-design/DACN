import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { HttpError } from '../utils/httpError.js';

export interface PersonalCard {
  fullName: string;
  phone: string;
  email: string | null;
  partySize: number;
  notes: string;
  shareConsent: boolean;
  consentedAt: string | null;
  updatedAt: string;
}

const COLUMNS = `full_name AS "fullName", phone, email, party_size AS "partySize", notes,
  share_consent AS "shareConsent", consented_at AS "consentedAt", updated_at AS "updatedAt"`;

const invalid = (message: string) => new HttpError(400, message, 'CARD_INVALID');

/** Đưa "+84 912 345 678", "0912.345.678"... về dạng 0912345678. */
export function normalizePhone(value: unknown): string {
  if (typeof value !== 'string') throw invalid('Vui lòng nhập số điện thoại.');
  let phone = value.replace(/[\s.()-]/g, '');
  if (phone.startsWith('+84')) phone = '0' + phone.slice(3);
  else if (/^84\d{9}$/.test(phone)) phone = '0' + phone.slice(2);
  if (!/^0(3|5|7|8|9)\d{8}$/.test(phone)) throw invalid('Số điện thoại chưa đúng. Ví dụ: 0912345678.');
  return phone;
}

export function parseCard(body: any) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Dữ liệu thẻ không hợp lệ.');
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  if (fullName.length < 2 || fullName.length > 120) throw invalid('Họ tên cần từ 2 đến 120 ký tự.');
  const phone = normalizePhone(body.phone);
  let email: string | null = null;
  if (body.email !== null && body.email !== undefined && body.email !== '') {
    if (typeof body.email !== 'string' || body.email.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(body.email.trim())) throw invalid('Email chưa đúng định dạng.');
    email = body.email.trim();
  }
  const partySize = body.partySize === undefined ? 1 : body.partySize;
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 50) throw invalid('Số người đi cần từ 1 đến 50.');
  const notes = body.notes === undefined || body.notes === null ? '' : body.notes;
  if (typeof notes !== 'string' || notes.length > 500) throw invalid('Ghi chú tối đa 500 ký tự.');
  if (body.shareConsent !== undefined && typeof body.shareConsent !== 'boolean') throw invalid('Ô đồng ý không hợp lệ.');
  return { fullName, phone, email, partySize, notes: notes.trim(), shareConsent: body.shareConsent === true };
}

export async function readCard(userId: string): Promise<PersonalCard | null> {
  const rows = await sequelize.query<PersonalCard>(`SELECT ${COLUMNS} FROM hugo_web.personal_cards WHERE user_id = $1`,
    { bind: [userId], type: QueryTypes.SELECT });
  return rows[0] ?? null;
}

export async function saveCard(userId: string, card: ReturnType<typeof parseCard>): Promise<PersonalCard> {
  const rows = await sequelize.query<PersonalCard>(
    `INSERT INTO hugo_web.personal_cards AS c (user_id, full_name, phone, email, party_size, notes, share_consent, consented_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::boolean, CASE WHEN $7::boolean THEN now() END)
     ON CONFLICT (user_id) DO UPDATE SET
       full_name = excluded.full_name, phone = excluded.phone, email = excluded.email,
       party_size = excluded.party_size, notes = excluded.notes, share_consent = excluded.share_consent,
       consented_at = CASE WHEN NOT excluded.share_consent THEN NULL ELSE coalesce(c.consented_at, now()) END,
       updated_at = now()
     RETURNING ${COLUMNS}`,
    { bind: [userId, card.fullName, card.phone, card.email, card.partySize, card.notes, card.shareConsent], type: QueryTypes.SELECT });
  return rows[0];
}

export async function deleteCard(userId: string): Promise<void> {
  await sequelize.query('DELETE FROM hugo_web.personal_cards WHERE user_id = $1', { bind: [userId] });
}
