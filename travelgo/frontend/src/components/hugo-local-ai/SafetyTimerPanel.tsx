import React, { useEffect, useState } from 'react';
import { useT } from './i18n';
import { EmergencyApi, SafetyApi, getPosition, type SafetyTrip, type TripContact } from './safetyClient';
import { SafetyTripCard } from './SafetyTripCard';
import { DEFAULT_WAIT_HOURS, WAIT_HOURS, isClosed, shouldSuggestShorterWait, type RiskLevel, type WaitHours } from './safetyLogic';

const input = 'mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 outline-none transition focus:border-[#083B63] focus:ring-2 focus:ring-[#083B63]/15 sm:text-sm';
const label = 'block text-sm font-bold text-[#083B63]';

const toLocalInput = (d: Date) => { const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const emptyContact = (): TripContact => ({ ten: '', sdt: '', dongY: false });

/**
 * Hẹn giờ an toàn (T025). CHỈ bật khi khách tự chọn: có chuyến đang chạy thì hiện thẻ chuyến, chưa có thì hiện nút mở form.
 * Gắn vào chat bằng <SafetyTimerPanel /> (người ghép ChatWidget chọn chỗ).
 */
export function SafetyTimerPanel({ speak = false, initialRisk = 'nui_bien_dao', defaultOpen = false }: { speak?: boolean; initialRisk?: RiskLevel; defaultOpen?: boolean }) {
  const t = useT();
  const [trip, setTrip] = useState<SafetyTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(defaultOpen);
  const [diDau, setDiDau] = useState('');
  const [loTrinh, setLoTrinh] = useState('');
  const [veTruoc, setVeTruoc] = useState(() => toLocalInput(new Date(Date.now() + 6 * 3600_000)));
  const [risk, setRisk] = useState<RiskLevel>(initialRisk);
  const [wait, setWait] = useState<WaitHours>(DEFAULT_WAIT_HOURS);
  const [contacts, setContacts] = useState<TripContact[]>([emptyContact()]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    SafetyApi.mine().then(r => { if (alive) setTrip(r.trips.find(x => !isClosed(x.trangThai)) ?? null); }).catch(() => {}).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  // Tự điền người thân từ thẻ cá nhân (đã đồng ý); sửa được cho từng chuyến. Chưa có thì giữ 1 dòng trống để nhập ngay.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    EmergencyApi.me().then(me => {
      if (!alive) return;
      const filled = me.contacts.filter(c => c.dongY && c.sdt).map(c => ({ ten: c.ten, sdt: c.sdt, dongY: true }));
      if (filled.length) setContacts(filled);
    }).catch(() => {});
    return () => { alive = false; };
  }, [open]);

  const setContact = (i: number, patch: Partial<TripContact>) => setContacts(cs => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const valid = contacts.filter(c => c.ten.trim() && c.sdt.trim());
    if (!diDau.trim()) return setErr(t('Nhập nơi bạn đi.'));
    if (!valid.length) return setErr(t('Nhập ít nhất một người thân để HuGo báo khi bạn quá giờ.'));
    if (!valid.every(c => c.dongY)) return setErr(t('Cần người thân đồng ý nhận tin (tích ô đồng ý).'));
    const deadline = new Date(veTruoc);
    if (Number.isNaN(deadline.getTime()) || deadline.getTime() <= Date.now()) return setErr(t('Giờ về phải sau bây giờ.'));
    setBusy(true); setErr(null);
    try {
      const lastPos = await getPosition(5000);
      const r = await SafetyApi.create({ diDau: diDau.trim(), loTrinh: loTrinh.trim(), veTruoc: deadline.toISOString(), mucRuiRo: risk, thoiGianCho: wait, contacts: valid, ...(lastPos ? { lastPos } : {}) });
      setTrip({ id: r.id, token: r.token, diDau: diDau.trim(), loTrinh: loTrinh.trim(), veTruoc: deadline.toISOString(), mucRuiRo: risk, thoiGianCho: wait, trangThai: 'ACTIVE' });
      setOpen(false);
    } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };

  if (loading) return null;
  if (trip) return <SafetyTripCard trip={trip} speak={speak} onChange={setTrip} />;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 w-full rounded-xl border border-[#083B63] bg-white px-4 text-sm font-bold text-[#083B63] transition hover:bg-[#083B63]/5">{t('Hẹn giờ an toàn cho chuyến đi')}</button>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm sm:p-6" aria-label={t('Hẹn giờ an toàn')}>
      <div className="border-b border-slate-100 pb-3">
        <h3 className="text-lg font-extrabold text-[#083B63]">{t('Thiết lập lịch hẹn giờ an toàn')}</h3>
        <p className="mt-1 text-slate-600">{t('Chỉ bật khi bạn chọn. Quá giờ hẹn mà bạn không báo, HuGo sẽ nhắc bạn, rồi báo người thân kèm vị trí cuối. HuGo không tự gọi cứu hộ.')}</p>
      </div>
      <label className={label}>{t('Đi đâu')}
        <input className={input} value={diDau} onChange={e => setDiDau(e.target.value)} maxLength={120} required />
      </label>
      <label className={label}>{t('Lộ trình')}
        <textarea className={input} value={loTrinh} onChange={e => setLoTrinh(e.target.value)} rows={2} maxLength={500} />
      </label>
      <label className={label}>{t('Về trước lúc')}
        <input className={input} type="datetime-local" value={veTruoc} onChange={e => setVeTruoc(e.target.value)} required />
      </label>
      <fieldset>
        <legend className={label}>{t('Mức rủi ro')}</legend>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {([['pho', 'Đi phố'], ['nui_bien_dao', 'Leo núi, biển, đảo']] as const).map(([v, text]) => (
            <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 font-medium transition ${risk === v ? 'border-[#F25C05] bg-orange-50/70 text-[#083B63] font-bold shadow-2xs' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'}`}>
              <input type="radio" name="risk" checked={risk === v} onChange={() => setRisk(v)} className="accent-[#F25C05]" /> {t(text)}
            </label>
          ))}
        </div>
      </fieldset>
      {risk === 'nui_bien_dao' && (
        <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
          <p className="font-bold">{t('Trước khi đi')}</p>
          <ul className="ml-4 list-disc">
            <li>{t('Báo cho người thân lộ trình và giờ về.')}</li>
            <li>{t('Sạc đầy pin, mang sạc dự phòng.')}</li>
            <li>{t('Mang đủ nước.')}</li>
            <li>{t('Xem thời tiết theo mùa và dự báo trước khi đi.')}</li>
          </ul>
        </div>
      )}
      <label className={label}>{t('Thời gian chờ sau giờ hẹn rồi mới báo người thân')}
        <select className={input} value={wait} onChange={e => setWait(Number(e.target.value) as WaitHours)}>
          {WAIT_HOURS.map(h => <option key={h} value={h}>{h} {t('giờ')}{h === DEFAULT_WAIT_HOURS ? ` (${t('mặc định')})` : ''}</option>)}
        </select>
      </label>
      {shouldSuggestShorterWait(risk, wait) && <p className="text-xs font-semibold text-amber-800">{t('Chuyến rủi ro nên chọn thời gian ngắn hơn.')}</p>}

      <fieldset className="space-y-2">
        <legend className={label}>{t('Người thân nhận tin')}</legend>
        {contacts.map((c, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <input className={input} placeholder={t('Tên')} value={c.ten} onChange={e => setContact(i, { ten: e.target.value })} maxLength={80} aria-label={t('Tên')} />
            <input className={input} placeholder={t('Số điện thoại')} type="tel" inputMode="tel" value={c.sdt} onChange={e => setContact(i, { sdt: e.target.value })} aria-label={t('Số điện thoại')} />
            <label className="flex min-h-11 items-start gap-3">
              <input type="checkbox" className="mt-1 h-5 w-5 accent-[#F25C05]" checked={c.dongY} onChange={e => setContact(i, { dongY: e.target.checked })} />
              <span className="text-slate-700">{t('Người này đồng ý nhận tin từ HuGo khi tôi quá giờ hẹn.')}</span>
            </label>
            {contacts.length > 1 && <button type="button" onClick={() => setContacts(cs => cs.filter((_, j) => j !== i))} className="min-h-10 text-sm font-semibold text-rose-700 hover:underline">{t('Bỏ người này')}</button>}
          </div>
        ))}
        {contacts.length < 5 && <button type="button" onClick={() => setContacts(cs => [...cs, emptyContact()])} className="inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-bold text-[#083B63] hover:bg-[#083B63]/5">+ {t('Thêm người thân')}</button>}
      </fieldset>

      {err && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-700">{err}</p>}
      <div className="flex gap-2.5 pt-1">
        <button type="submit" disabled={busy} className="min-h-11 flex-1 rounded-xl bg-[#F25C05] px-5 font-bold text-white shadow-sm transition hover:bg-[#D94E00] disabled:bg-slate-300 cursor-pointer">{t('Bắt đầu hẹn giờ')}</button>
        {!defaultOpen && <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-xl border border-slate-300 px-4 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">{t('Hủy')}</button>}
      </div>
    </form>
  );
}
