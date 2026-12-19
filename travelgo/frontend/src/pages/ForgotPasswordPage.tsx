import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/account/AuthLayout';
import { OtpChallengeForm, type OtpView } from '../components/account/OtpChallengeForm';
import { friendlyError } from '../components/account/accountErrors';
import { AuthService } from '../services/authService';

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState(''), [challenge, setChallenge] = useState<OtpView | null>(null);
  const [grant, setGrant] = useState<{ grantId: string; resetAuthorization: string } | null>(null);
  const [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const request = async () => {
    setBusy(true); setError(''); try {
      const response = await AuthService.forgotPassword(email);
      setChallenge({ challengeId: response.challengeId, purpose: 'password_reset',
        expiresAt: new Date(Date.now() + 300_000).toISOString(), resendAfterSeconds: 60 });
    } catch (e) { setError(friendlyError(e, 'Chưa xử lý được yêu cầu.')); } finally { setBusy(false); }
  };
  return <div className="hg-p-misc hg-p-auth"><AuthLayout title="Đặt lại mật khẩu" lead="Nếu email có tài khoản hợp lệ, TravelGo sẽ gửi mã xác minh."
    photoId="hoi-an" photoTitle="Bảo vệ tài khoản của bạn" photoText="Mã xác minh chỉ dùng một lần và có thời hạn."
    footer={<Link to="/login">Quay lại đăng nhập</Link>}>
    {!challenge ? <form className="hg-auth__form" onSubmit={e => { e.preventDefault(); void request(); }}>
      <label htmlFor="reset-email">Email</label><input id="reset-email" type="email" autoComplete="email" required
        value={email} onChange={e => setEmail(e.target.value)} className="hg-acc-field__input" disabled={busy}/>
      <button className="hg-acc-btn hg-acc-btn--cta hg-acc-btn--lg hg-acc-btn--block" disabled={busy}>{busy ? 'Đang xử lý…' : 'Gửi mã đặt lại'}</button>
      {error && <p role="alert">{error}</p>}
    </form> : !grant ? <OtpChallengeForm challenge={challenge} onVerify={async code => {
      setGrant(await AuthService.verifyPasswordReset(challenge.challengeId, code));
    }} onResend={async () => {
      const next = await AuthService.forgotPassword(email);
      setChallenge({ challengeId: next.challengeId, purpose: 'password_reset',
        expiresAt: new Date(Date.now() + 300_000).toISOString(), resendAfterSeconds: 60 });
    }} /> : <form className="hg-auth__form" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError(''); try {
        await AuthService.resetPassword(grant.grantId, grant.resetAuthorization, password);
        setPassword(''); setGrant(null); navigate('/login', { replace: true });
      } catch (err) { setError(friendlyError(err, 'Chưa đặt lại được mật khẩu.')); } finally { setBusy(false); }
    }}>
      <label htmlFor="reset-password">Mật khẩu mới</label><input id="reset-password" type="password" autoComplete="new-password"
        minLength={12} maxLength={200} required value={password} onChange={e => setPassword(e.target.value)} className="hg-acc-field__input" disabled={busy}/>
      <p>Ít nhất 12 ký tự, gồm chữ và số. Sau khi đặt lại, hãy đăng nhập bằng mật khẩu mới và mã đăng nhập.</p>
      {error && <p role="alert">{error}</p>}
      <button className="hg-acc-btn hg-acc-btn--cta hg-acc-btn--lg hg-acc-btn--block" disabled={busy}>{busy ? 'Đang đặt lại…' : 'Đặt lại mật khẩu'}</button>
    </form>}
  </AuthLayout></div>;
}
