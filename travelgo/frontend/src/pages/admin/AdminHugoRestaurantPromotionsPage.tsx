import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';

type Place = { id: string; name: string; city: string | null };
type Promotion = { id: string; placeId: string; placeName: string; city: string | null; title: string; percentOff: number; minSpendVnd: number | null; startsAt: string; endsAt: string; active: boolean };
type Result<T> = { success: boolean; data: T };
const base = '/ai-local/admin/restaurant-promotions';
const message = (e: unknown) => (e as { message?: string })?.message || 'Không thực hiện được. Hãy thử lại.';
const date = (s: string) => new Date(s).toLocaleString('vi-VN');
const field = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3';

export default function AdminHugoRestaurantPromotionsPage() {
  const [places, setPlaces] = useState<Place[]>([]);
  const [items, setItems] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [placeId, setPlaceId] = useState('');
  const [title, setTitle] = useState('');
  const [percent, setPercent] = useState('');
  const [minimum, setMinimum] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [p, offers] = await Promise.all([api.get(`${base}/places`), api.get(base)]) as unknown as [Result<Place[]>, Result<Promotion[]>];
      setPlaces(p.data); setItems(offers.data);
    } catch (e) { setError(message(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setNotice(''); setError('');
    const pct = Number(percent), min = minimum === '' ? null : Number(minimum);
    const from = new Date(start), until = new Date(end);
    // Báo lỗi cụ thể từng ô (form dùng noValidate nên thông báo luôn hiện rõ trong trang).
    const problem = !places.some(p => String(p.id) === placeId) ? 'Chọn nhà hàng.'
      : !title.trim() ? 'Nhập tên khuyến mãi.'
      : percent.trim() === '' || !Number.isFinite(pct) || pct <= 0 || pct > 100 ? 'Mức giảm phải lớn hơn 0 và không quá 100%.'
      : min !== null && (!Number.isSafeInteger(min) || min < 0) ? 'Đơn tối thiểu phải là số nguyên không âm (đồng).'
      : !Number.isFinite(from.getTime()) ? 'Chọn thời gian bắt đầu.'
      : !Number.isFinite(until.getTime()) ? 'Chọn thời gian kết thúc.'
      : until <= from ? 'Thời gian kết thúc phải sau thời gian bắt đầu.' : '';
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      await api.post(base, { placeId, title: title.trim(), percentOff: pct, minSpendVnd: min, startsAt: from.toISOString(), endsAt: until.toISOString() });
      setTitle(''); setPercent(''); setMinimum(''); setStart(''); setEnd(''); setNotice('Đã tạo khuyến mãi.'); await load();
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const finish = async (id: string) => {
    const promo = items.find(p => String(p.id) === id);
    if (!window.confirm(`Kết thúc khuyến mãi “${promo?.title ?? id}” ngay? Không mở lại được.`)) return;
    setBusy(true); setError(''); setNotice('');
    try { await api.post(`${base}/${encodeURIComponent(id)}/end`); setNotice('Đã kết thúc khuyến mãi.'); await load(); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  };

  return <main className="hg-p-admin mx-auto max-w-4xl space-y-5 p-4 text-slate-900">
    <header><h1 className="text-2xl font-bold">Khuyến mãi nhà hàng HuGo</h1><p className="mt-1 text-sm text-slate-600">Chọn nhà hàng đã duyệt và nhập điều kiện khuyến mãi.</p></header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
    <form noValidate onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
      <label className="sm:col-span-2">Nhà hàng<select required value={placeId} onChange={e => setPlaceId(e.target.value)} className={field}><option value="">Chọn nhà hàng</option>{places.map(p => <option key={p.id} value={p.id}>{p.name}{p.city ? ` · ${p.city}` : ''} · {p.id}</option>)}</select></label>
      <label className="sm:col-span-2">Tên khuyến mãi<input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} className={field} /></label>
      <label>Giảm (%)<input required type="number" min="0.01" max="100" step="0.01" value={percent} onChange={e => setPercent(e.target.value)} className={field} /></label>
      <label>Đơn tối thiểu (đ, không bắt buộc)<input type="number" min="0" step="1" value={minimum} onChange={e => setMinimum(e.target.value)} className={field} /></label>
      <label>Bắt đầu<input required type="datetime-local" value={start} onChange={e => setStart(e.target.value)} className={field} /></label>
      <label>Kết thúc<input required type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} className={field} /></label>
      <button disabled={busy || loading || places.length === 0} className="min-h-11 rounded-lg bg-[#F25C05] hover:bg-[#D94E04] px-4 font-bold text-white disabled:bg-slate-400 sm:col-span-2">Tạo khuyến mãi</button>
      {!loading && places.length === 0 && <p className="text-sm text-slate-600 sm:col-span-2">Không có nhà hàng đủ điều kiện.</p>}
    </form>
    <section><h2 className="mb-2 text-lg font-bold">Danh sách khuyến mãi</h2>
      {loading ? <p role="status">Đang tải…</p> : items.length === 0 ? <p>Chưa có khuyến mãi.</p> : <ul className="space-y-2">{items.map(p => <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 break-words"><h3 className="font-bold">{p.title}</h3><p>{p.placeName}{p.city ? ` · ${p.city}` : ''}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{!p.active ? 'Đã kết thúc' : Date.now() < Date.parse(p.startsAt) ? 'Sắp bắt đầu' : Date.now() >= Date.parse(p.endsAt) ? 'Hết hạn' : 'Đang áp dụng'}</span></div>
        <p className="mt-2 text-sm">Giảm {p.percentOff}%{p.minSpendVnd != null ? ` · Đơn tối thiểu ${Number(p.minSpendVnd).toLocaleString('vi-VN')} đ` : ''}</p>
        <p className="text-sm">{date(p.startsAt)} → {date(p.endsAt)}</p>
        {p.active && <button type="button" disabled={busy} onClick={() => void finish(String(p.id))} className="mt-3 min-h-11 rounded-lg border border-red-700 px-4 font-semibold text-red-700 disabled:opacity-50">Kết thúc khuyến mãi</button>}
      </li>)}</ul>}
    </section>
  </main>;
}
