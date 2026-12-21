import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CardApi, type PersonalCard } from './client';
import { useT } from './i18n';
import { EmergencyApi, type ConsentShare, type EmergencyContact } from './safetyClient';

const input = 'mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-teal-600 sm:text-sm';
const label = 'block text-sm font-semibold text-slate-700';

export function PersonalCardPanel({ defaultName, defaultPhone }: { defaultName: string; defaultPhone: string }) {
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const invited = (location.state as { moiDienThe?: boolean } | null)?.moiDienThe === true;
  const empty: PersonalCard = { fullName: defaultName, phone: defaultPhone, email: null, partySize: 1, notes: '', shareConsent: false };
  const [form, setForm] = useState<PersonalCard>(empty);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [exists, setExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [consent, setConsent] = useState<ConsentShare>({ enabled: false, ageOrConditions: '' });
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [emergencyReady, setEmergencyReady] = useState(false);

  useEffect(() => {
    let active = true;
    CardApi.get().then(card => {
      if (!active) return;
      if (card) { setForm(card); setExists(true); }
      setState('ready');
    }).catch(() => { if (active) setState('unavailable'); });
    // Mục khẩn cấp (T025): lỗi hoặc chưa đăng nhập thì ẩn mục, không chặn thẻ cá nhân.
    EmergencyApi.me().then(me => {
      if (!active) return;
      setConsent({ enabled: !!me.consentShare?.enabled, ageOrConditions: me.consentShare?.ageOrConditions ?? '' });
      setContacts(me.contacts ?? []);
      setEmergencyReady(true);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const setContact = (i: number, patch: Partial<EmergencyContact>) => { setContacts(cs => cs.map((c, j) => (j === i ? { ...c, ...patch } : c))); setMessage(null); };

  const set = <K extends keyof PersonalCard>(key: K, value: PersonalCard[K]) => { setForm(f => ({ ...f, [key]: value })); setMessage(null); };
  const fail = (error: any, fallback: string) => setMessage({ kind: 'error', text: error?.error?.message || error?.message || fallback });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMessage(null);
    try {
      setForm(await CardApi.save(form));
      setExists(true);
      if (emergencyReady) {
        const kept = contacts.filter(c => c.ten.trim() && c.sdt.trim());
        await EmergencyApi.saveProfile({ enabled: consent.enabled, ageOrConditions: consent.enabled ? (consent.ageOrConditions ?? '').trim().slice(0, 200) : '' }, kept);
        setContacts(kept);
      }
      setMessage({ kind: 'ok', text: 'Đã lưu thẻ cá nhân.' });
    } catch (error) { fail(error, 'Chưa lưu được thẻ. Thử lại nhé.'); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    setBusy(true); setMessage(null);
    try {
      await CardApi.remove();
      setForm(empty); setExists(false); setConfirmDelete(false);
      setMessage({ kind: 'ok', text: 'Đã xóa thẻ cá nhân.' });
    } catch (error) { fail(error, 'Chưa xóa được thẻ. Thử lại nhé.'); }
    finally { setBusy(false); }
  };

  return (
    <section id="the-ca-nhan" aria-labelledby="the-ca-nhan-title" className="hg-acc-card">
      <h2 id="the-ca-nhan-title" className="text-lg font-bold text-slate-900">Thẻ cá nhân cho trợ lý HuGo</h2>
      <p className="mt-1 text-sm text-slate-600">Trợ lý dùng số người đi và ghi chú để gợi ý hợp với bạn. Họ tên, số điện thoại và email chỉ dùng khi bạn nhờ đặt chỗ.</p>
      {invited && !exists && state === 'ready' && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-teal-50 p-3 text-sm text-teal-900">
          <span className="min-w-0 flex-1">Tài khoản đã tạo xong. Điền thẻ luôn để trợ lý gợi ý đúng ý bạn?</span>
          <button type="button" onClick={() => navigate('/', { replace: true })} className="min-h-11 rounded-xl px-3 font-semibold hover:bg-teal-100">Bỏ qua</button>
        </div>
      )}
      {state === 'loading' && <p role="status" className="mt-4 text-sm text-slate-500">Đang tải thẻ…</p>}
      {state === 'unavailable' && <p role="alert" className="mt-4 text-sm text-rose-700">Chưa tải được thẻ cá nhân. Tải lại trang để thử lại.</p>}
      {state === 'ready' && (
        <form onSubmit={save} className="mt-4 space-y-4">
          <label className={label}>Họ và tên
            <input className={input} value={form.fullName} onChange={e => set('fullName', e.target.value)} autoComplete="name" maxLength={120} required />
          </label>
          <label className={label}>Số điện thoại
            <input className={input} value={form.phone} onChange={e => set('phone', e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="0912345678" required />
          </label>
          <label className={label}>Email (không bắt buộc)
            <input className={input} value={form.email ?? ''} onChange={e => set('email', e.target.value || null)} type="email" autoComplete="email" maxLength={254} />
          </label>
          <label className={label}>Thường đi mấy người
            <input className={input} value={form.partySize} onChange={e => set('partySize', Math.trunc(Number(e.target.value)) || 1)} type="number" min={1} max={50} />
          </label>
          <label className={label}>Ghi chú
            <textarea className={input} value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} maxLength={500} placeholder="Ăn chay, dị ứng hải sản, cần phòng tầng thấp…" />
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-teal-700" checked={form.shareConsent} onChange={e => set('shareConsent', e.target.checked)} />
            <span><strong>Đồng ý gửi thông tin này cho nơi tôi đặt.</strong> Không tích thì trợ lý không đặt chỗ hộ bạn được.</span>
          </label>
          {emergencyReady && (
            <>
              <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-sm font-bold text-slate-800">{t('Chia sẻ khi khẩn cấp')}</legend>
                <label className="flex min-h-11 items-start gap-3 text-sm text-slate-700">
                  <input type="checkbox" className="mt-1 h-5 w-5 accent-teal-700" checked={consent.enabled} onChange={e => { setConsent(c => ({ ...c, enabled: e.target.checked })); setMessage(null); }} />
                  <span>{t('Đồng ý gửi tuổi và bệnh nền (nếu có) cho cơ sở y tế hoặc đội cứu hộ khi tôi gửi yêu cầu khẩn cấp.')}</span>
                </label>
                {consent.enabled && (
                  <label className={label}>{t('Tuổi, bệnh nền (không bắt buộc)')}
                    <input className={input} value={consent.ageOrConditions ?? ''} onChange={e => setConsent(c => ({ ...c, ageOrConditions: e.target.value }))} maxLength={200} placeholder={t('Ví dụ: 45 tuổi, tiểu đường')} />
                  </label>
                )}
              </fieldset>
              <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-sm font-bold text-slate-800">{t('Người liên hệ khẩn cấp')}</legend>
                {contacts.map((c, i) => (
                  <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3">
                    <input className={input} placeholder={t('Tên')} aria-label={t('Tên')} value={c.ten} onChange={e => setContact(i, { ten: e.target.value })} maxLength={80} />
                    <input className={input} placeholder={t('Số điện thoại')} aria-label={t('Số điện thoại')} type="tel" inputMode="tel" value={c.sdt} onChange={e => setContact(i, { sdt: e.target.value })} />
                    <input className={input} placeholder={t('Quan hệ (mẹ, bạn…)')} aria-label={t('Quan hệ')} value={c.quanHe} onChange={e => setContact(i, { quanHe: e.target.value })} maxLength={40} />
                    <label className="flex min-h-11 items-start gap-3 text-sm text-slate-700">
                      <input type="checkbox" className="mt-1 h-5 w-5 accent-teal-700" checked={c.dongY} onChange={e => setContact(i, { dongY: e.target.checked })} />
                      <span>{t('Người này đồng ý để HuGo báo khi tôi gặp khẩn cấp.')}</span>
                    </label>
                    <button type="button" onClick={() => setContacts(cs => cs.filter((_, j) => j !== i))} className="min-h-11 text-sm font-semibold text-rose-700">{t('Bỏ người này')}</button>
                  </div>
                ))}
                {contacts.length < 5 && <button type="button" onClick={() => setContacts(cs => [...cs, { ten: '', sdt: '', quanHe: '', dongY: false }])} className="min-h-11 text-sm font-semibold text-teal-800">+ {t('Thêm người liên hệ')}</button>}
              </fieldset>
            </>
          )}
          {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={`text-sm ${message.kind === 'error' ? 'text-rose-700' : 'text-teal-800'}`}>{message.text}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:bg-slate-300">{exists ? 'Lưu thay đổi' : 'Lưu thẻ'}</button>
            {exists && <button type="button" disabled={busy} onClick={remove} className="min-h-11 rounded-xl border border-rose-300 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50">{confirmDelete ? 'Bấm lần nữa để xóa thẻ' : 'Xóa thẻ'}</button>}
          </div>
        </form>
      )}
    </section>
  );
}
