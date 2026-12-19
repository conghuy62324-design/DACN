/**
 * Khối "Gửi yêu cầu tới cơ sở y tế / đội cứu hộ gần nhất" (T025). Chỉ BỔ SUNG cho cuộc gọi 115.
 * Chưa đăng nhập, chưa xác minh SĐT, bị khóa, hết lượt: chỉ còn 115 + thẻ sơ cứu (nút 115 do thẻ khẩn cấp lo).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { LocateFixed, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useT, LangContext } from './i18n';
import { EmergencyApi } from './client';
import { SlideToConfirm } from './SlideToConfirm';
import { CREATED_EVENT } from './EmergencyStatus';
import { buildSendBody, deviceId, facilityKind, parseLatLon, senderState, validPos, type EmergencyMe, type GuiCoSo, type Pos } from './emergencyLogic';

const PHONE_KEY = 'hugo_emerg_phone';
const readPhone = () => { try { return localStorage.getItem(PHONE_KEY) ?? ''; } catch { return ''; } };

export function SendToFacility({ gui, text, done, loggedIn, manualPosition }: { gui: GuiCoSo; text: string; done: string[]; loggedIn: boolean; manualPosition?: Pos | null }) {
  const t = useT();
  const lang = React.useContext(LangContext);
  const [me, setMe] = useState<EmergencyMe | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [phone, setPhone] = useState(readPhone);
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const [gpsMsg, setGpsMsg] = useState('');
  const [manual, setManual] = useState('');
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);
  const [blocked, setBlocked] = useState<'account_locked' | 'locked' | 'over_limit' | null>(null);

  const reload = useCallback(() => {
    if (!loggedIn) return;
    EmergencyApi.me().then(m => { setMe(m); setLoadErr(false); }).catch(() => setLoadErr(true));
  }, [loggedIn]);
  useEffect(() => { reload(); }, [reload]);

  const state = sent ? 'open' : blocked ?? senderState(gui, loggedIn, me);
  const who = facilityKind(gui.loai);
  const title = who === 'cuu_ho' ? 'Gửi yêu cầu tới đội cứu hộ gần nhất' : who === 'ca_hai' ? 'Gửi yêu cầu tới cơ sở y tế và đội cứu hộ gần nhất' : 'Gửi yêu cầu tới cơ sở y tế gần nhất';

  const locate = () => {
    if (!navigator.geolocation) { setGpsMsg(t('Trình duyệt này không lấy được vị trí. Bạn chọn trên bản đồ nhé.')); return; }
    setGpsMsg(t('Đang lấy vị trí…'));
    navigator.geolocation.getCurrentPosition(
      p => { setPos({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }); setGpsMsg(''); },
      () => { setPos(null); setGpsMsg(t('Cần vị trí GPS để gửi. Hãy bật định vị rồi thử lại, hoặc nhập tay chỗ bạn đang đứng.')); },
      { enableHighAccuracy: true, timeout: 10000 });
  };
  useEffect(() => { if (state === 'ready' && !pos) locate(); /* xin vị trí ngay khi sẵn sàng gửi */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fail = (e: unknown, fallback: string) => setMsg((e as { message?: string })?.message || fallback);

  const startOtp = async () => {
    setBusy(true); setMsg('');
    try { const r = await EmergencyApi.startPhone(phone.trim()); setDevOtp(r.devOtp ?? ''); setOtpSent(true); try { localStorage.setItem(PHONE_KEY, phone.trim()); } catch { /* bỏ qua */ } }
    catch (e) { fail(e, t('Chưa gửi được mã, bạn thử lại nhé.')); }
    setBusy(false);
  };
  const confirmOtp = async () => {
    setBusy(true); setMsg('');
    try { await EmergencyApi.confirmPhone(phone.trim(), otp.trim()); setOtp(''); setDevOtp(''); reload(); }
    catch (e) { fail(e, t('Mã chưa đúng.')); }
    setBusy(false);
  };

  const submit = async () => {
    const usePos = pos ?? (validPos(manualPosition) ? manualPosition : null);
    const shareProfile = me?.consentShare?.enabled ? true : share;
    const body = buildSendBody({ gui, text, pos: usePos, phone, lang, share: shareProfile, device: deviceId(localStorage), done, swiped: true });
    if (!body) { setMsg(!usePos ? t('Cần vị trí GPS để gửi. Hãy bật định vị rồi thử lại, hoặc nhập tay chỗ bạn đang đứng.') : t('Nhập số điện thoại để cơ sở gọi lại.')); return; }
    setBusy(true); setMsg('');
    try {
      const r = await EmergencyApi.send(body);
      try { localStorage.setItem(PHONE_KEY, phone.trim()); } catch { /* bỏ qua */ }
      setSent(true);
      window.dispatchEvent(new CustomEvent(CREATED_EVENT, { detail: { id: r.id } }));
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'ACCOUNT_LOCKED' || code === 'account_locked') setBlocked('account_locked');
      else if (code === 'EMERGENCY_LOCKED' || code === 'locked') setBlocked('locked');
      else if (code === 'over_limit') setBlocked('over_limit');
      else fail(e, t('Chưa gửi được. Hãy gọi 115.'));
    }
    setBusy(false);
  };

  if (state === 'hidden') return null;
  const box = 'mt-3 rounded-xl border-2 border-slate-800 bg-white p-3 text-slate-950';
  const supplement = <p className="mt-1 rounded-lg bg-amber-100 px-2 py-1 text-sm font-extrabold text-amber-950">{t('Đây là BỔ SUNG, không thay cho gọi 115.')}</p>;

  return (
    <section className={box} data-testid="send-to-facility" data-state={state}>
      <h4 className="text-base font-extrabold">{t(title)}</h4>
      {supplement}

      {state === 'login' && loggedIn && !me && !loadErr && <p className="mt-2 text-sm font-semibold" role="status">{t('Đang kiểm tra tài khoản…')}</p>}
      {state === 'login' && !(loggedIn && !me && !loadErr) && (
        <p className="mt-2 text-sm font-semibold">{t('Đăng nhập và xác minh số điện thoại để gửi tới cơ sở.')}{' '}
          {loggedIn && loadErr ? <button type="button" className="underline" onClick={reload}>{t('Thử lại')}</button> : !loggedIn && <Link to="/login" className="font-extrabold text-teal-800 underline">{t('Đăng nhập')}</Link>}</p>
      )}
      {state === 'account_locked' && <p className="mt-2 text-sm font-bold text-red-800" role="alert">{t('Tài khoản đang bị khóa. Chỉ còn gọi 115.')}</p>}
      {state === 'locked' && <p className="mt-2 text-sm font-bold text-red-800" role="alert">{t('Chức năng cấp cứu của tài khoản đang bị khóa do có yêu cầu bị báo không đúng sự thật. Chỉ còn gọi 115.')}</p>}
      {state === 'over_limit' && <p className="mt-2 text-sm font-bold text-red-800" role="alert">{t('Hôm nay đã hết lượt gửi ({n}/{n}). Chỉ còn gọi 115.', { n: me?.maxPerDay ?? 3 })}</p>}
      {state === 'open' && <p className="mt-2 text-sm font-bold text-green-900" role="status">{sent ? t('Đã gửi. Theo dõi trạng thái ở khung đỏ phía trên.') : t('Bạn đang có một yêu cầu mở. Xem trạng thái ở khung đỏ phía trên.')}</p>}

      {state === 'verify' && (
        <div className="mt-2 space-y-2">
          <p className="rounded-lg bg-yellow-300 px-2 py-1 text-base font-extrabold text-black" data-testid="otp-fake-label">{t('OTP GIẢ LẬP – chỉ để phát triển')}</p>
          <label className="block text-sm font-semibold">{t('Số điện thoại')}
            <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" className="mt-1 h-12 w-full rounded-lg border-2 border-slate-700 px-3 text-lg" />
          </label>
          {!otpSent ? (
            <button type="button" disabled={busy || phone.trim().length < 8} onClick={startOtp} className="min-h-12 w-full rounded-xl bg-slate-900 px-3 text-base font-bold text-white disabled:bg-slate-400">{t('Gửi mã OTP')}</button>
          ) : (
            <>
              {devOtp && <p className="text-lg font-extrabold" data-testid="dev-otp">{t('Mã OTP giả lập: {otp}', { otp: devOtp })}</p>}
              <label className="block text-sm font-semibold">{t('Mã OTP')}
                <input value={otp} onChange={e => setOtp(e.target.value)} inputMode="numeric" maxLength={8} className="mt-1 h-12 w-full rounded-lg border-2 border-slate-700 px-3 text-lg tracking-widest" />
              </label>
              <button type="button" disabled={busy || otp.trim().length < 4} onClick={confirmOtp} className="min-h-12 w-full rounded-xl bg-slate-900 px-3 text-base font-bold text-white disabled:bg-slate-400">{t('Xác minh')}</button>
            </>
          )}
        </div>
      )}

      {state === 'ready' && (
        <div className="mt-2 space-y-2">
          <div className="rounded-lg bg-slate-100 p-2">
            {validPos(pos) ? <p className="text-sm font-bold text-green-900" data-testid="gps-ok">{t('Đã có vị trí GPS (±{m} m)', { m: Math.round(pos.accuracy ?? 0) })}</p> : (
              <>
                <button type="button" onClick={locate} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-teal-800 bg-white px-3 text-sm font-bold text-teal-900"><LocateFixed size={18} aria-hidden="true" />{t('Lấy vị trí của tôi')}</button>
                {gpsMsg && <p role="status" className="mt-1 text-xs font-semibold text-red-800">{gpsMsg}</p>}
                {validPos(manualPosition) && <button type="button" onClick={() => setPos(manualPosition)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-500 bg-white px-3 text-xs font-bold">{t('Dùng chỗ tôi đã chọn trên bản đồ')}</button>}
                <div className="mt-1 flex gap-1.5">
                  <input value={manual} onChange={e => setManual(e.target.value)} placeholder={t('Nhập tay: vĩ độ, kinh độ')} aria-label={t('Nhập tay: vĩ độ, kinh độ')} className="h-11 min-w-0 flex-1 rounded-lg border border-slate-500 px-2 text-sm" />
                  <button type="button" disabled={!parseLatLon(manual)} onClick={() => { const p = parseLatLon(manual); if (p) { setPos(p); setGpsMsg(''); } }} className="min-h-11 rounded-lg bg-slate-800 px-3 text-sm font-bold text-white disabled:bg-slate-400">{t('Dùng')}</button>
                </div>
              </>
            )}
          </div>
          <label className="block text-sm font-semibold">{t('Số điện thoại')}
            <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" className="mt-1 h-12 w-full rounded-lg border-2 border-slate-700 px-3 text-lg" />
          </label>
          {me && !me.consentShare?.enabled && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} className="h-6 w-6" />{t('Chia sẻ tuổi/bệnh nền lần này')}</label>
          )}
          <p className="flex items-start gap-1.5 rounded-lg bg-red-50 p-2 text-sm font-bold text-red-900" data-testid="legal-warning"><ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{t('Báo tin cấp cứu sai sự thật có thể bị xử phạt theo quy định.')}</p>
          <SlideToConfirm label={t('Vuốt giữ 1 giây để gửi')} hint={t('Bàn phím: giữ Enter hoặc Space 1 giây')} disabled={busy} onConfirm={submit} />
        </div>
      )}
      {msg && <p role="alert" className="mt-2 text-sm font-bold text-red-800">{msg}</p>}
    </section>
  );
}
