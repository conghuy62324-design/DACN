import crypto from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { HttpError } from '../utils/httpError.js';
import { EmailService } from './emailService.js';

export type PaymentProvider = 'VNPAY' | 'MOMO';

function hmacSecret(provider: PaymentProvider): string {
  if (provider === 'VNPAY') return process.env.VNPAY_HASH_SECRET || process.env.JWT_SECRET || 'hugo-vnpay-sandbox-2026';
  return process.env.MOMO_SECRET_KEY || process.env.JWT_SECRET || 'hugo-momo-sandbox-2026';
}

function signPayload(provider: PaymentProvider, ref: string, amountVnd: number, bookingId: string): string {
  return crypto
    .createHmac('sha256', hmacSecret(provider))
    .update(`${provider}|${ref}|${amountVnd}|${bookingId}`)
    .digest('hex');
}

export class PaymentService {
  static async createSession(userId: string, bookingId: string, provider: PaymentProvider, isAdmin = false) {
    if (!['VNPAY', 'MOMO'].includes(provider)) {
      throw new HttpError(400, 'Cổng thanh toán không hợp lệ (chọn VNPAY hoặc MOMO).', 'INVALID_PAYMENT_PROVIDER');
    }

    const [booking] = await sequelize.query<any>(
      `SELECT id, booking_code, user_id, business_id, service_name, customer_name, customer_email,
              total_amount, booking_status, payment_status, payment_expires_at, booking_date
       FROM bookings
       WHERE id = $1`,
      { bind: [bookingId], type: QueryTypes.SELECT }
    );

    if (!booking) throw new HttpError(404, 'Không tìm thấy đơn đặt chỗ.', 'BOOKING_NOT_FOUND');
    if (!isAdmin && booking.user_id !== userId) {
      throw new HttpError(403, 'Bạn không có quyền thanh toán cho đơn đặt chỗ này.', 'FORBIDDEN');
    }
    if (['CANCELLED', 'REJECTED'].includes(booking.booking_status)) {
      throw new HttpError(409, 'Đơn đặt chỗ đã hủy hoặc bị từ chối, không thể thanh toán.', 'BOOKING_CLOSED');
    }
    if (String(booking.payment_status).toLowerCase() === 'paid') {
      throw new HttpError(409, 'Đơn đặt chỗ này đã được thanh toán trước đó.', 'ALREADY_PAID');
    }

    const amountVnd = Math.max(0, Math.round(Number(booking.total_amount || 0)));
    const expiresAt = booking.payment_expires_at && new Date(booking.payment_expires_at).getTime() > Date.now()
      ? new Date(booking.payment_expires_at)
      : new Date(Date.now() + 15 * 60 * 1000);

    // Ensure 15-minute hold expiry is saved on booking
    await sequelize.query(
      `UPDATE bookings SET payment_expires_at = $2 WHERE id = $1 AND payment_status = 'unpaid'`,
      { bind: [bookingId, expiresAt.toISOString()] }
    );

    const txRef = `${provider === 'VNPAY' ? 'VNP' : 'MOMO'}${Date.now().toString().slice(-8)}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const signature = signPayload(provider, txRef, amountVnd, bookingId);
    const qrPayload =
      provider === 'VNPAY'
        ? `00020101021238570010A000000727012700069704360113HUGOTRAVELVN0208QRIBFTTA5303704540${amountVnd}5802VN62220818${booking.booking_code}6304${signature.slice(0, 4).toUpperCase()}`
        : `2|99|0901234567|HUGO TRAVEL||0|0|${amountVnd}|${booking.booking_code}|transfer_myqr`;

    const [tx] = await sequelize.query<any>(
      `INSERT INTO payment_transactions (
         booking_id, user_id, provider, transaction_ref, amount_vnd, currency, status, signature, qr_payload, bank_code, expires_at, metadata
       ) VALUES ($1,$2,$3,$4,$5,'VND','PENDING',$6,$7,$8,$9,$10::jsonb)
       RETURNING id, booking_id "bookingId", provider, transaction_ref "transactionRef", amount_vnd::bigint "amountVnd",
                 currency, status, signature, qr_payload "qrPayload", bank_code "bankCode", expires_at "expiresAt", created_at "createdAt"`,
      {
        bind: [
          bookingId,
          userId,
          provider,
          txRef,
          amountVnd,
          signature,
          qrPayload,
          provider === 'VNPAY' ? 'NCB_SANDBOX' : 'MOMO_WALLET_SANDBOX',
          expiresAt.toISOString(),
          JSON.stringify({
            bookingCode: booking.booking_code,
            serviceName: booking.service_name,
            mode: 'SANDBOX_HMAC_SHA256',
          }),
        ],
        type: QueryTypes.SELECT,
      }
    );

    return {
      ...tx,
      amountVnd: Number(tx.amountVnd),
      bookingCode: booking.booking_code,
      serviceName: booking.service_name,
    };
  }

  static async confirmSandboxPayment(userId: string, txId: string, providedSignature: string | undefined, isAdmin = false) {
    const result = await sequelize.transaction(async (t) => {
      const [tx] = await sequelize.query<any>(
        `SELECT pt.*, b.booking_code, b.service_name, b.customer_name, b.customer_email, b.user_id AS booking_user_id,
                b.business_id, b.booking_status, b.payment_status
         FROM payment_transactions pt
         JOIN bookings b ON b.id = pt.booking_id
         WHERE pt.id = $1
         FOR UPDATE OF pt, b`,
        { bind: [txId], transaction: t, type: QueryTypes.SELECT }
      );

      if (!tx) throw new HttpError(404, 'Không tìm thấy giao dịch thanh toán.', 'PAYMENT_NOT_FOUND');
      if (!isAdmin && tx.user_id !== userId && tx.booking_user_id !== userId) {
        throw new HttpError(403, 'Bạn không có quyền xác nhận giao dịch này.', 'FORBIDDEN');
      }
      if (tx.status === 'PAID') {
        return { alreadyPaid: true, tx };
      }
      if (tx.status !== 'PENDING') {
        throw new HttpError(409, 'Giao dịch không còn ở trạng thái chờ thanh toán.', 'PAYMENT_NOT_PENDING');
      }
      if (new Date(tx.expires_at).getTime() < Date.now()) {
        await sequelize.query(`UPDATE payment_transactions SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1`, {
          bind: [txId],
          transaction: t,
        });
        throw new HttpError(410, 'Phiên thanh toán đã hết hạn 15 phút. Vui lòng tạo giao dịch mới.', 'PAYMENT_EXPIRED');
      }

      const expectedSig = signPayload(tx.provider as PaymentProvider, tx.transaction_ref, Number(tx.amount_vnd), tx.booking_id);
      if (providedSignature && providedSignature !== expectedSig) {
        throw new HttpError(400, 'Chữ ký bảo mật giao dịch (HMAC-SHA256) không hợp lệ.', 'INVALID_SIGNATURE');
      }

      const paidAt = new Date().toISOString();
      await sequelize.query(
        `UPDATE payment_transactions SET status = 'PAID', paid_at = $2, updated_at = NOW() WHERE id = $1`,
        { bind: [txId, paidAt], transaction: t }
      );
      await sequelize.query(
        `UPDATE bookings SET payment_status = 'paid', payment_expires_at = NULL, updated_at = NOW() WHERE id = $1`,
        { bind: [tx.booking_id], transaction: t }
      );

      return { alreadyPaid: false, tx, paidAt };
    });

    if (!result.alreadyPaid) {
      await sequelize.query(
        `INSERT INTO web_notifications (id, user_id, type, title, body, href, event_key)
         VALUES ($1, $2, 'BOOKING', $3, $4, '/bookings', $5)
         ON CONFLICT (event_key) DO NOTHING`,
        {
          bind: [
            crypto.randomUUID(),
            result.tx.booking_user_id,
            `Thanh toán thành công đơn ${result.tx.booking_code}`,
            `Đã thanh toán ${Number(result.tx.amount_vnd).toLocaleString('vi-VN')} ₫ qua ${result.tx.provider} (${result.tx.transaction_ref}).`,
            `payment-paid-${result.tx.id}`,
          ],
        }
      ).catch((e) => console.warn('[PaymentService] notification error:', e?.message));
    }

    if (!result.alreadyPaid && result.tx.customer_email) {
      void EmailService.sendPaymentReceipt({
        to: result.tx.customer_email,
        customerName: result.tx.customer_name || 'Quý khách',
        bookingCode: result.tx.booking_code,
        serviceName: result.tx.service_name,
        amountVnd: Number(result.tx.amount_vnd),
        provider: result.tx.provider,
        transactionRef: result.tx.transaction_ref,
        paidAt: result.paidAt!,
        bookingId: result.tx.booking_id,
      }).catch((e) => console.warn('[EmailService] receipt error:', e?.message));
    }

    return {
      transactionId: result.tx.id,
      transactionRef: result.tx.transaction_ref,
      provider: result.tx.provider,
      bookingId: result.tx.booking_id,
      bookingCode: result.tx.booking_code,
      amountVnd: Number(result.tx.amount_vnd),
      paymentStatus: 'PAID',
      paidAt: result.paidAt || result.tx.paid_at,
    };
  }

  static async getBookingPayments(userId: string, bookingId: string, isAdmin = false) {
    const [booking] = await sequelize.query<any>(
      `SELECT id, user_id, payment_status, payment_expires_at, booking_status FROM bookings WHERE id = $1`,
      { bind: [bookingId], type: QueryTypes.SELECT }
    );
    if (!booking) throw new HttpError(404, 'Không tìm thấy đơn đặt chỗ.', 'BOOKING_NOT_FOUND');
    if (!isAdmin && booking.user_id !== userId) {
      throw new HttpError(403, 'Không có quyền xem giao dịch của đơn này.', 'FORBIDDEN');
    }
    const items = await sequelize.query<any>(
      `SELECT id, provider, transaction_ref "transactionRef", amount_vnd::bigint "amountVnd", status,
              bank_code "bankCode", paid_at "paidAt", expires_at "expiresAt", created_at "createdAt"
       FROM payment_transactions
       WHERE booking_id = $1
       ORDER BY created_at DESC`,
      { bind: [bookingId], type: QueryTypes.SELECT }
    );
    return {
      bookingId,
      paymentStatus: booking.payment_status,
      bookingStatus: booking.booking_status,
      paymentExpiresAt: booking.payment_expires_at,
      transactions: items.map((x) => ({ ...x, amountVnd: Number(x.amountVnd) })),
    };
  }
}
