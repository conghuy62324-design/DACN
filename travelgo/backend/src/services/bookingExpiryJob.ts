import crypto from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { EmailService } from './emailService.js';

let expiryTimer: NodeJS.Timeout | null = null;
let running = false;

/**
 * Automatically cancels PENDING + UNPAID bookings whose 15-minute payment hold (`payment_expires_at`) has elapsed,
 * releasing hotel_room_allocations (returning rooms to inventory) and restoring tour/ticket capacity.
 */
export async function runExpiredBookingsSweep(): Promise<{ cancelledCount: number; cancelledCodes: string[] }> {
  if (running) return { cancelledCount: 0, cancelledCodes: [] };
  running = true;
  const cancelledCodes: string[] = [];

  try {
    const expired = await sequelize.query<any>(
      `SELECT id, booking_code, user_id, service_type, tour_id, ticket_id, quantity,
              service_name, customer_name, customer_email
       FROM bookings
       WHERE booking_status = 'PENDING'
         AND payment_status = 'unpaid'
         AND payment_expires_at IS NOT NULL
         AND payment_expires_at < NOW()
       ORDER BY payment_expires_at ASC
       LIMIT 25`,
      { type: QueryTypes.SELECT }
    );

    for (const bk of expired) {
      try {
        await sequelize.transaction(async (t) => {
          const [locked] = await sequelize.query<any>(
            `SELECT id, booking_status, payment_status FROM bookings WHERE id = $1 FOR UPDATE`,
            { bind: [bk.id], transaction: t, type: QueryTypes.SELECT }
          );
          if (!locked || locked.booking_status !== 'PENDING' || locked.payment_status !== 'unpaid') return;

          await sequelize.query(
            `UPDATE bookings SET booking_status = 'CANCELLED', updated_at = NOW() WHERE id = $1`,
            { bind: [bk.id], transaction: t }
          );

          // Release active hotel room allocations (trigger hotel_allocate_inventory returns rooms to sellable inventory!)
          await sequelize.query(
            `UPDATE hotel_room_allocations a
             SET state = 'RELEASED', released_at = NOW(), release_reason = 'AUTO_EXPIRED_UNPAID_15M'
             FROM hotel_booking_items i
             WHERE i.id = a.booking_item_id AND i.booking_id = $1 AND a.state = 'ACTIVE'`,
            { bind: [bk.id], transaction: t }
          );

          // Restore Tour or Ticket seats if applicable
          if (bk.service_type === 'tour' && bk.tour_id) {
            await sequelize.query(
              `UPDATE tours SET available_capacity = LEAST(capacity, available_capacity + $2) WHERE id = $1`,
              { bind: [bk.tour_id, Number(bk.quantity || 1)], transaction: t }
            );
          } else if (bk.service_type === 'ticket' && bk.ticket_id) {
            await sequelize.query(
              `UPDATE tickets SET available_seats = LEAST(capacity, available_seats + $2) WHERE id = $1`,
              { bind: [bk.ticket_id, Number(bk.quantity || 1)], transaction: t }
            );
          }

          await sequelize.query(
            `UPDATE payment_transactions SET status = 'EXPIRED', updated_at = NOW() WHERE booking_id = $1 AND status = 'PENDING'`,
            { bind: [bk.id], transaction: t }
          );
        });

        await sequelize.query(
          `INSERT INTO web_notifications (id, user_id, type, title, body, href, event_key)
           VALUES ($1, $2, 'BOOKING', $3, $4, '/bookings', $5)
           ON CONFLICT (event_key) DO NOTHING`,
          {
            bind: [
              crypto.randomUUID(),
              bk.user_id,
              `Đơn ${bk.booking_code} đã tự động hủy`,
              `Đơn ${bk.service_name} quá hạn thanh toán 15 phút và đã được hoàn trả chỗ.`,
              `booking-expired-${bk.id}`,
            ],
          }
        ).catch(() => {});

        cancelledCodes.push(bk.booking_code);

        if (bk.customer_email) {
          void EmailService.sendBookingExpired({
            to: bk.customer_email,
            customerName: bk.customer_name || 'Quý khách',
            bookingCode: bk.booking_code,
            serviceName: bk.service_name,
            bookingId: bk.id,
          }).catch(() => {});
        }
      } catch (err: any) {
        console.warn('[BookingExpiryJob] Failed to expire booking', bk.booking_code, err?.message);
      }
    }

    if (cancelledCodes.length) {
      console.log(JSON.stringify({ event: 'BOOKING_AUTO_EXPIRED', count: cancelledCodes.length, codes: cancelledCodes }));
    }
    return { cancelledCount: cancelledCodes.length, cancelledCodes };
  } finally {
    running = false;
  }
}

export function startBookingExpiryWorker(intervalMs = 60_000) {
  if (expiryTimer || process.env.NODE_ENV === 'test') return;
  expiryTimer = setInterval(() => {
    void runExpiredBookingsSweep().catch(() => {});
  }, intervalMs);
  expiryTimer.unref();
}

export function stopBookingExpiryWorker() {
  if (expiryTimer) {
    clearInterval(expiryTimer);
    expiryTimer = null;
  }
}
