import nodemailer from 'nodemailer';

export type OtpPurpose = 'registration' | 'login' | 'password_reset';
export type OtpMailTransport = (to: string, purpose: OtpPurpose, code: string) => Promise<void>;

const titles: Record<OtpPurpose, string> = {
  registration: 'Xác minh email đăng ký HuGo Travel',
  login: 'Xác thực đăng nhập HuGo Travel',
  password_reset: 'Đặt lại mật khẩu HuGo Travel',
};
const descriptions: Record<OtpPurpose, string> = {
  registration: 'Dùng mã này để xác minh email và hoàn tất đăng ký tài khoản HuGo Travel.',
  login: 'Dùng mã này để hoàn tất đăng nhập vào HuGo Travel.',
  password_reset: 'Dùng mã này để xác nhận yêu cầu đặt lại mật khẩu HuGo Travel.',
};

export function smtpConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_APP_PASSWORD && env.MAIL_FROM &&
    [465, 587].includes(Number(env.SMTP_PORT)) && env.SMTP_REQUIRE_TLS === 'true');
}

export function createSmtpOtpTransport(env: NodeJS.ProcessEnv = process.env): OtpMailTransport {
  if (!smtpConfigured(env)) throw Error('AUTH_MAIL_UNCONFIGURED');
  const host = env.SMTP_HOST!, port = Number(env.SMTP_PORT);
  const transporter = nodemailer.createTransport({ host, port, secure: port === 465,
    requireTLS: port === 587, tls: { rejectUnauthorized: true, servername: host },
    auth: { user: env.SMTP_USER!, pass: env.SMTP_APP_PASSWORD! },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    logger: false, debug: false });
  return async (to, purpose, code) => {
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) || !/^\d{6}$/.test(code)) throw Error('AUTH_MAIL_INPUT_INVALID');
    const subject = titles[purpose], description = descriptions[purpose];
    if (!subject || !description) throw Error('AUTH_MAIL_PURPOSE_INVALID');
    const text = `HuGo Travel\n\n${description}\n\nMã xác thực: ${code}\nMã hết hạn sau 5 phút. Không chia sẻ mã này với bất kỳ ai. Nếu bạn không yêu cầu, hãy bỏ qua email này.`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#083B63;border:1px solid #e2e8f0;border-radius:16px;padding:24px"><h1 style="color:#F25C05;margin-top:0">HuGo Travel</h1><p style="font-size:15px;line-height:1.6">${description}</p><div style="background:#f8fafc;border:1px dashed #083B63;border-radius:12px;padding:16px;text-align:center;margin:20px 0"><span style="font-size:32px;font-weight:bold;letter-spacing:10px;color:#083B63">${code}</span></div><p style="font-size:13px;color:#475569">Mã hết hạn sau 5 phút. Không chia sẻ mã này với bất kỳ ai.</p><p style="font-size:13px;color:#64748b">Nếu bạn không yêu cầu, hãy bỏ qua email này.</p></div>`;
    await transporter.sendMail({ from: env.MAIL_FROM!, to, subject, text, html });
  };
}
