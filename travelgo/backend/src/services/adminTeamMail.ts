import nodemailer from 'nodemailer';
import { smtpConfigured } from './authOtpMail.js';

export type AdminInviteMailTransport = (address: string, token: string, inviteUrl: string) => Promise<void>;
let customTransport: AdminInviteMailTransport | undefined;
export function setAdminInviteTransport(transport: AdminInviteMailTransport | undefined): void {
  customTransport = transport;
}

/** Server-side only. The invitation token is never returned to the owner UI. */
export async function sendAdminInvitation(address: string, token: string): Promise<void> {
  if (!smtpConfigured() || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw Error('ADMIN_INVITE_MAIL_NOT_READY');
  const base = process.env.ADMIN_INVITE_BASE_URL;
  let url: URL;
  try { url = new URL(base ?? ''); } catch { throw Error('ADMIN_INVITE_URL_INVALID'); }
  if (url.protocol !== 'https:' || url.pathname !== '/admin-invite' ||
      url.username || url.password || url.search || url.hash)
    throw Error('ADMIN_INVITE_URL_INVALID');
  // Fragment stays in the browser and is not sent to the gateway in HTTP requests.
  url.hash=`invite=${token}`;
  if (customTransport) {
    await customTransport(address, token, url.toString());
    return;
  }
  const port = Number(process.env.SMTP_PORT), host = process.env.SMTP_HOST!;
  const transport = nodemailer.createTransport({host,port,secure:port===465,requireTLS:port===587,
    tls:{rejectUnauthorized:true,servername:host},
    auth:{user:process.env.SMTP_USER!,pass:process.env.SMTP_APP_PASSWORD!},
    connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,logger:false,debug:false});
  await transport.sendMail({from:process.env.MAIL_FROM!,to:address,
    subject:'Lời mời quản trị TravelGo',
    text:`Bạn được mời tham gia nhóm quản trị TravelGo. Đăng ký hoặc đăng nhập và xác minh email của chính bạn trước khi mở liên kết này. Lời mời hết hạn sau 24 giờ: ${url.toString()}`});
}
