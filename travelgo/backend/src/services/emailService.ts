import nodemailer from 'nodemailer';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export interface EmailSendParams {
  to: string;
  subject: string;
  template: string;
  html: string;
  text: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}

const fmtVnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;

function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function wrapHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8" /><title>${title}</title></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 20px rgba(15,23,42,.06);">
    <div style="background:linear-gradient(135deg,#0f294a,#1e3a5f);padding:20px 28px;color:#ffffff;">
      <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;">HuGo Travel</div>
      <div style="font-size:12px;color:#bae6fd;margin-top:4px;">Nền tảng du lịch thông minh &amp; đặt phòng trực tuyến</div>
    </div>
    <div style="padding:24px 28px;line-height:1.65;font-size:14px;">
      <h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">${title}</h2>
      ${bodyHtml}
    </div>
    <div style="background:#f8fafc;padding:16px 28px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
      Email tự động từ hệ thống <strong>HuGo Travel</strong> · Hotline hỗ trợ 24/7: 1900 1234.
    </div>
  </div>
</body>
</html>`;
}

export class EmailService {
  static async send(params: EmailSendParams): Promise<{ id: string; status: 'SENT' | 'LOGGED' | 'FAILED'; provider: string }> {
    let status: 'SENT' | 'LOGGED' | 'FAILED' = 'LOGGED';
    let provider = 'LOCAL_OUTBOX';
    let errorMessage: string | null = null;

    if (smtpConfigured()) {
      provider = `SMTP:${process.env.SMTP_HOST}`;
      try {
        const transporter = createTransporter();
        await transporter.sendMail({
          from: process.env.SMTP_FROM || `"HuGo Travel" <${process.env.SMTP_USER}>`,
          to: params.to,
          subject: params.subject,
          text: params.text,
          html: params.html,
        });
        status = 'SENT';
      } catch (err: any) {
        status = 'FAILED';
        errorMessage = String(err?.message || 'SMTP send failed').slice(0, 500);
        console.warn('[EmailService] SMTP delivery failed (logged to outbox):', errorMessage);
      }
    }

    const [row] = await sequelize.query<{ id: string }>(
      `INSERT INTO email_outbox (
         to_email, subject, template, html_body, text_body, status, provider, error_message, related_entity_type, related_entity_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id`,
      {
        bind: [
          params.to,
          params.subject.slice(0, 300),
          params.template,
          params.html,
          params.text,
          status,
          provider,
          errorMessage,
          params.relatedEntityType || null,
          params.relatedEntityId || null,
        ],
        type: QueryTypes.SELECT,
      }
    );

    return { id: row.id, status, provider };
  }

  static async sendBookingConfirmation(p: {
    to: string;
    customerName: string;
    bookingCode: string;
    serviceName: string;
    bookingDate: string;
    totalAmount: number;
    expiresAt?: string | null;
    bookingId: string;
  }) {
    const subject = `[HuGo Travel] Xác nhận tiếp nhận đơn đặt chỗ ${p.bookingCode}`;
    const body = `
      <p>Xin chào <strong>${p.customerName}</strong>,</p>
      <p>HuGo Travel đã tiếp nhận yêu cầu đặt dịch vụ của bạn:</p>
      <table style="width:100%;border-collapse:collapse;margin:14px 0;background:#f8fafc;border-radius:10px;overflow:hidden;">
        <tr><td style="padding:10px 14px;color:#64748b;">Mã đặt chỗ</td><td style="padding:10px 14px;font-weight:700;">${p.bookingCode}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;">Dịch vụ</td><td style="padding:10px 14px;font-weight:600;">${p.serviceName}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;">Ngày sử dụng</td><td style="padding:10px 14px;">${p.bookingDate}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;">Tổng thanh toán</td><td style="padding:10px 14px;font-weight:800;color:#ea580c;">${fmtVnd(p.totalAmount)}</td></tr>
      </table>
      ${p.expiresAt ? `<p style="color:#b45309;font-weight:600;">⏱ Vui lòng hoàn tất thanh toán qua VNPay/MoMo trong vòng 15 phút (trước ${new Date(p.expiresAt).toLocaleTimeString('vi-VN')}) để giữ chỗ.</p>` : ''}
      <p>Cảm ơn bạn đã tin tưởng đồng hành cùng <strong>HuGo Travel</strong>!</p>
    `;
    return this.send({
      to: p.to,
      subject,
      template: 'BOOKING_CONFIRMATION',
      html: wrapHtml('Xác nhận đơn đặt chỗ', body),
      text: `Xác nhận đơn ${p.bookingCode} - ${p.serviceName} (${fmtVnd(p.totalAmount)}).`,
      relatedEntityType: 'booking',
      relatedEntityId: p.bookingId,
    });
  }

  static async sendPaymentReceipt(p: {
    to: string;
    customerName: string;
    bookingCode: string;
    serviceName: string;
    amountVnd: number;
    provider: string;
    transactionRef: string;
    paidAt: string;
    bookingId: string;
  }) {
    const subject = `[HuGo Travel] Biên lai thanh toán thành công · ${p.bookingCode}`;
    const body = `
      <p>Xin chào <strong>${p.customerName}</strong>,</p>
      <p>Giao dịch thanh toán của bạn qua <strong>${p.provider}</strong> đã được xác nhận thành công!</p>
      <table style="width:100%;border-collapse:collapse;margin:14px 0;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;">
        <tr><td style="padding:10px 14px;color:#065f46;">Mã đặt chỗ</td><td style="padding:10px 14px;font-weight:700;">${p.bookingCode}</td></tr>
        <tr><td style="padding:10px 14px;color:#065f46;">Mã giao dịch</td><td style="padding:10px 14px;font-family:monospace;">${p.transactionRef}</td></tr>
        <tr><td style="padding:10px 14px;color:#065f46;">Dịch vụ</td><td style="padding:10px 14px;">${p.serviceName}</td></tr>
        <tr><td style="padding:10px 14px;color:#065f46;">Số tiền đã thanh toán</td><td style="padding:10px 14px;font-weight:800;color:#047857;">${fmtVnd(p.amountVnd)}</td></tr>
        <tr><td style="padding:10px 14px;color:#065f46;">Thời gian</td><td style="padding:10px 14px;">${new Date(p.paidAt).toLocaleString('vi-VN')}</td></tr>
      </table>
      <p>Bạn có thể in hóa đơn PDF bất cứ lúc nào trong mục <strong>Đơn đặt chỗ của tôi</strong>.</p>
    `;
    return this.send({
      to: p.to,
      subject,
      template: 'PAYMENT_RECEIPT',
      html: wrapHtml('Biên lai thanh toán thành công', body),
      text: `Thanh toán thành công ${fmtVnd(p.amountVnd)} cho đơn ${p.bookingCode} qua ${p.provider} (${p.transactionRef}).`,
      relatedEntityType: 'booking',
      relatedEntityId: p.bookingId,
    });
  }

  static async sendBookingExpired(p: {
    to: string;
    customerName: string;
    bookingCode: string;
    serviceName: string;
    bookingId: string;
  }) {
    const subject = `[HuGo Travel] Đơn đặt chỗ ${p.bookingCode} đã tự động hủy do quá hạn thanh toán`;
    const body = `
      <p>Xin chào <strong>${p.customerName}</strong>,</p>
      <p>Đơn đặt chỗ <strong>${p.bookingCode}</strong> (${p.serviceName}) đã quá thời hạn giữ chỗ 15 phút mà chưa ghi nhận thanh toán nên hệ thống đã tự động hủy và hoàn trả phòng/chỗ về quỹ mở bán.</p>
      <p>Bạn hoàn toàn có thể đặt lại bất cứ lúc nào trên website <strong>HuGo Travel</strong>.</p>
    `;
    return this.send({
      to: p.to,
      subject,
      template: 'BOOKING_EXPIRED',
      html: wrapHtml('Thông báo hủy đơn tự động', body),
      text: `Đơn ${p.bookingCode} (${p.serviceName}) đã tự động hủy do quá hạn thanh toán 15 phút.`,
      relatedEntityType: 'booking',
      relatedEntityId: p.bookingId,
    });
  }

  static async sendOtpEmail(to: string, otpCode: string, purpose: string) {
    const subject = `[HuGo Travel] Mã xác thực OTP của bạn: ${otpCode}`;
    const body = `
      <p>Xin chào,</p>
      <p>Mã xác thực OTP cho yêu cầu <strong>${purpose}</strong> tại HuGo Travel là:</p>
      <div style="margin:16px 0;padding:16px;text-align:center;font-size:28px;font-weight:800;letter-spacing:8px;background:#fff7ed;border:1px dashed #fb923c;border-radius:12px;color:#c2410c;">${otpCode}</div>
      <p style="font-size:13px;color:#64748b;">Mã có hiệu lực trong vòng 10 phút. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.</p>
    `;
    return this.send({
      to,
      subject,
      template: 'AUTH_OTP',
      html: wrapHtml('Mã xác thực tài khoản (OTP)', body),
      text: `Mã OTP HuGo Travel của bạn là ${otpCode} (hiệu lực 10 phút).`,
      relatedEntityType: 'auth_otp',
    });
  }

  static async listOutbox(limit = 50) {
    const safeLimit = Math.min(200, Math.max(1, limit));
    return sequelize.query<any>(
      `SELECT id, to_email "toEmail", subject, template, status, provider, error_message "errorMessage",
              related_entity_type "relatedEntityType", related_entity_id "relatedEntityId", created_at "createdAt"
       FROM email_outbox
       ORDER BY created_at DESC
       LIMIT $1`,
      { bind: [safeLimit], type: QueryTypes.SELECT }
    );
  }
}
