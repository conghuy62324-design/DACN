import { useEffect, useState } from 'react';
import { friendlyError } from './accountErrors';

export type OtpView = { challengeId: string; purpose: 'registration' | 'login' | 'password_reset'; expiresAt: string; resendAfterSeconds: number };
export function OtpChallengeForm({ challenge, onVerify, onResend }: {
  challenge: OtpView;
  onVerify: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
}) {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [clock, setClock] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  useEffect(() => { setCode(''); setError(''); }, [challenge.challengeId]);
  const remaining = Math.max(0, Math.ceil((Date.parse(challenge.expiresAt) - clock) / 1000));
  const resendAt = Date.parse(challenge.expiresAt) - 300_000 + challenge.resendAfterSeconds * 1000;
  const cooldown = Math.max(0, Math.ceil((resendAt - clock) / 1000));
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); }
    catch (e) { setError(friendlyError(e, 'Không xử lý được mã. Vui lòng thử lại.')); } finally { setBusy(false); } };
  return <form className="hg-auth__form" onSubmit={e => { e.preventDefault(); if (/^\d{6}$/.test(code) && remaining > 0) void run(() => onVerify(code)); }}>
    <p>{challenge.purpose === 'password_reset'
      ? 'Nếu địa chỉ đủ điều kiện, mã xác minh sẽ được gửi tới email. Quá trình gửi có thể mất một lúc. Mã chỉ dùng một lần và hết hạn sau 5 phút.'
      : 'Nhập mã 6 chữ số đã gửi tới email của bạn. Mã chỉ dùng một lần và hết hạn sau 5 phút.'}</p>
    <label htmlFor="travelgo-otp">Mã xác thực</label>
    <input id="travelgo-otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
      value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="hg-acc-field__input" disabled={busy} required />
    <p role="status">{remaining > 0 ? `Còn ${remaining} giây` : 'Mã đã hết hạn. Vui lòng bắt đầu lại để xác thực tài khoản.'}</p>
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="hg-acc-btn hg-acc-btn--cta hg-acc-btn--lg hg-acc-btn--block" disabled={busy || remaining <= 0 || code.length !== 6}>
      {busy ? 'Đang xác minh…' : 'Xác minh mã'}</button>
    <button type="button" className="underline" disabled={busy || remaining > 0 && cooldown > 0}
      onClick={() => remaining > 0 ? void run(onResend) : window.location.reload()}>
      {remaining <= 0 ? 'Bắt đầu lại' : cooldown > 0 ? `Gửi lại sau ${cooldown} giây` :
        challenge.purpose === 'password_reset' ? 'Yêu cầu mã mới' : 'Gửi lại mã'}</button>
  </form>;
}
