import nodemailer from 'nodemailer';

export type OtpPurpose = 'registration' | 'login' | 'password_reset';
export type OtpMailTransport = (to: string, purpose: OtpPurpose, code: string) => Promise<void>;

const titles: Record<OtpPurpose, string> = {
  registration: 'Xác minh email đăng ký TravelGo',
  login: 'Xác thực đăng nhập TravelGo',
  password_reset: 'Đặt lại mật khẩu TravelGo',
};
const descriptions: Record<OtpPurpose, string> = {
  registration: 'Dùng mã này để xác minh email và hoàn tất đăng ký.',
  login: 'Dùng mã này để hoàn tất đăng nhập.',
  password_reset: 'Dùng mã này để xác nhận yêu cầu đặt lại mật khẩu.',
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
    const text = `TravelGo\n\n${description}\n\nMã xác thực: ${code}\nMã hết hạn sau 5 phút. Không chia sẻ mã này với bất kỳ ai. Nếu bạn không yêu cầu, hãy bỏ qua email này.`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#183153"><h1 style="color:#ea580c">TravelGo</h1><p>${description}</p><p style="font-size:30px;font-weight:bold;letter-spacing:8px">${code}</p><p>Mã hết hạn sau 5 phút. Không chia sẻ mã này với bất kỳ ai.</p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p></div>`;
    await transporter.sendMail({ from: env.MAIL_FROM!, to, subject, text, html });
  };
}
