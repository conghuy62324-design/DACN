/**
 * Lịch trình từ trợ lý AI (T012): /lich-trinh là danh sách đã lưu của tôi, /lich-trinh/:token là bản chia sẻ chỉ đọc.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DayMaps, type TripPlan } from '../components/hugo-local-ai/TripCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { ItineraryExportButton } from '../components/itinerary/ItineraryExportButton';
import { docFromAiPlan } from '../utils/aiItineraryExport';

interface Saved { id: string; plan: TripPlan; shareToken: string | null; createdAt: string }

const SLOT = { sang: 'Sáng', trua: 'Trưa', chieu: 'Chiều', toi: 'Tối', dem: 'Tối' };
const money = (v: number) => `${Math.round(v).toLocaleString('vi-VN')}đ`;
const showDate = (iso: string) => iso.split('-').reverse().join('/');

function PlanView({ plan }: { plan: TripPlan }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-slate-600">
          {plan.so_ngay} ngày từ {showDate(plan.tu)}, {plan.so_nguoi} người{plan.khach_san?.ten ? `. Chỗ ở: ${plan.khach_san.ten}${plan.khach_san.phong ? ` (${plan.khach_san.phong})` : ''}` : ''}.
        </p>
        {plan.ngay.length > 0 && <ItineraryExportButton build={() => docFromAiPlan(plan)} />}
      </div>
      {plan.ngay.map(day => (
        <section key={day.so}>
          <h3 className="text-sm font-bold text-slate-900">Ngày {day.so} ({showDate(day.ngay)})</h3>
          <ul className="mt-1 space-y-1 text-sm text-slate-700">
            {day.muc.map((item, i) => (
              <li key={i}>
                <span className="text-slate-500">{SLOT[item.buoi]} {item.gio}:</span> {item.ten}{item.mon ? `, thử ${item.mon}` : ''}
                {item.tien > 0 && <span className="text-slate-500"> ({item.uoc ? 'ước tính ' : ''}{money(item.tien)})</span>}
                {item.ghi_chu && <span className="text-slate-500"> ({item.ghi_chu})</span>}
                {item.km != null && <span className="text-slate-400"> · {item.xe ? `${item.xe} ` : ''}{item.km.toLocaleString('vi-VN')} km, khoảng {item.phut} phút</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h3 className="text-sm font-bold text-slate-900">Chi phí dự kiến</h3>
        <table className="mt-1 w-full text-sm">
          <tbody>
            {plan.chi_phi.map((c, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="py-1 pr-2 text-slate-700">{c.muc}{c.uoc && <span className="text-slate-400"> (ước tính)</span>}</td>
                <td className="whitespace-nowrap py-1 text-right text-slate-900">{money(c.tien)}</td>
              </tr>
            ))}
            <tr>
              <td className="py-1 font-bold">Tổng{plan.ngan_sach != null ? ` / ngân sách ${money(plan.ngan_sach)}` : ''}</td>
              <td className={`whitespace-nowrap py-1 text-right font-bold ${plan.ngan_sach != null && plan.tong > plan.ngan_sach ? 'text-rose-700' : 'text-teal-800'}`}>{money(plan.tong)}</td>
            </tr>
          </tbody>
        </table>
        {plan.goi_y && plan.goi_y.length > 0 && (
          <div className="mt-2 text-xs text-slate-600">
            <p className="font-semibold">Nếu muốn nâng cấp (chưa tính vào tổng):</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">{plan.goi_y.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
        )}
        {plan.canh_bao.map((w, i) => <p key={i} className="mt-1 text-xs text-amber-800">Lưu ý: {w}</p>)}
      </section>
      <DayMaps plan={plan} />
    </div>
  );
}

function SharedPlan({ token }: { token: string }) {
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.get(`/ai-local/trip-plans/shared/${encodeURIComponent(token)}`)
      .then(r => setPlan((r as unknown as { data: TripPlan }).data), () => setFailed(true));
  }, [token]);
  if (failed) return <p className="text-sm text-slate-600">Không tìm thấy lịch trình này. Có thể link đã bị tắt.</p>;
  if (!plan) return <p className="text-sm text-slate-500" role="status">Đang tải…</p>;
  return (
    <>
      <h2 className="hg-tp-h2 mb-3">Lịch trình {plan.thanh_pho}</h2>
      <PlanView plan={plan} />
    </>
  );
}

function MyPlans() {
  const [items, setItems] = useState<Saved[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.get('/ai-local/trip-plans/mine')
    .then(r => setItems((r as unknown as { data: Saved[] }).data), () => setError('Chưa tải được danh sách. Bạn thử lại nhé.')), []);
  useEffect(() => { void load(); }, [load]);

  const act = async (work: () => Promise<unknown>) => {
    setError('');
    try { await work(); await load(); } catch { setError('Chưa làm được. Bạn thử lại nhé.'); }
  };
  return (
    <>
      <h2 className="hg-tp-h2 mb-3">Lịch trình của bạn</h2>
      {error && <p role="alert" className="mb-2 text-sm text-rose-700">{error}</p>}
      {items === null && !error && <p className="text-sm text-slate-500" role="status">Đang tải…</p>}
      {items?.length === 0 && <p className="text-sm text-slate-600">Bạn chưa lưu lịch nào. Mở trợ lý HuGo và thử: “Đi Đà Nẵng 3 ngày 2 người, 5 triệu, từ 24/12”.</p>}
      <ul className="space-y-3">
        {items?.map(item => (
          <li key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <details>
              <summary className="min-h-11 cursor-pointer text-sm font-semibold text-slate-900">
                {item.plan.thanh_pho}, {item.plan.so_ngay} ngày từ {showDate(item.plan.tu)} · {money(item.plan.tong)}
              </summary>
              <div className="mt-3"><PlanView plan={item.plan} /></div>
            </details>
            {item.shareToken && (
              <p className="mt-2 break-all text-xs text-slate-600">Link chỉ đọc: <Link className="text-teal-700 underline" to={`/lich-trinh/${item.shareToken}`}>{`${window.location.origin}/lich-trinh/${item.shareToken}`}</Link></p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {item.shareToken
                ? <button type="button" className="min-h-11 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700" onClick={() => void act(() => api.delete(`/ai-local/trip-plans/${item.id}/share`))}>Tắt link chia sẻ</button>
                : <button type="button" className="min-h-11 rounded-xl border border-teal-700 px-3 text-xs font-semibold text-teal-800" onClick={() => void act(() => api.post(`/ai-local/trip-plans/${item.id}/share`, {}))}>Tạo link chia sẻ</button>}
              <button type="button" className="min-h-11 rounded-xl border border-rose-300 px-3 text-xs font-semibold text-rose-700"
                onClick={() => { if (window.confirm(`Xóa lịch ${item.plan.thanh_pho} từ ${showDate(item.plan.tu)}?`)) void act(() => api.delete(`/ai-local/trip-plans/${item.id}`)); }}>Xóa</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function AiTripPlansPage() {
  const { token } = useParams();
  const { user } = useAuth();
  return (
    <div className="hg-tp hg-ltr">
      <header className="hg-tp-hero">
        <div className="hg-container hg-tp-hero__inner">
          <div className="hg-tp-hero__text">
            <p className="hg-tp-eyebrow">Trợ lý HuGo</p>
            <h1 className="hg-tp-h1">{token ? 'Lịch trình được chia sẻ' : 'Lịch trình AI đã lưu'}</h1>
            <p className="hg-tp-lead">Lịch HuGo lập theo ngân sách, xem lại và chia sẻ khi cần.</p>
          </div>
        </div>
      </header>
      <div className="hg-container hg-tp-main">
        {token ? <div className="hg-tp-card hg-ltr-card"><SharedPlan token={token} /></div>
          : user ? <div className="hg-tp-card hg-ltr-card"><MyPlans /></div>
          : (
            <div className="hg-tp-card hg-ltr-card hg-ltr-guest">
              <h2 className="hg-tp-h2">Đăng nhập để xem lịch trình</h2>
              <p className="hg-tp-hint">Lịch trình bạn lưu từ trợ lý HuGo sẽ nằm ở đây.</p>
              <Link to="/login" state={{ from: '/lich-trinh' }} className="hg-tp-btn hg-tp-btn--cta">Đăng nhập</Link>
            </div>
          )}
      </div>
    </div>
  );
}
