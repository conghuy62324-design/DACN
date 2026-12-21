import { useCallback, useEffect, useState } from 'react';
import { BadAnswerApi, type BadAnswer, type RepeatedAskBack } from '../../components/hugo-local-ai/client';

const REASON: Record<string, string> = { sai: 'Sai', khong_dung_cau_hoi: 'Không đúng câu hỏi', thieu: 'Thiếu', cham: 'Chậm', khac: 'Khác' };

export default function AdminBadAnswersPage() {
  const [fixed, setFixed] = useState(false);
  const [items, setItems] = useState<BadAnswer[] | null>(null);
  const [error, setError] = useState('');
  const [repeated, setRepeated] = useState<RepeatedAskBack[]>([]);
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setItems(null); setError('');
    try { const d = await BadAnswerApi.list(fixed, 50); setItems(d.items ?? []); setRepeated(d.repeatedAskBack ?? []); }
    catch { setError('Không tải được danh sách. Thử lại nhé.'); setItems([]); }
  }, [fixed]);
  useEffect(() => { void load(); }, [load]);

  const act = async (id: number, run: (id: number) => Promise<unknown>) => {
    if (busyId !== null) return;
    setBusyId(id); setError(''); setNotice('');
    try { const r = await run(id) as { alreadyAdded?: boolean } | undefined; if (r?.alreadyAdded) setNotice('Đã có trong bộ kiểm'); await load(); }
    catch { setError('Thao tác chưa thực hiện được. Thử lại nhé.'); }
    finally { setBusyId(null); }
  };

  return (
    <main className="hg-p-admin space-y-4 p-4">
      <h1 className="text-2xl font-bold">Câu trả lời bị chê</h1>
      <p className="text-sm text-slate-600">Những câu trả lời của HuGo mà khách bấm 👎. Sửa xong thì đánh dấu, hoặc đưa vào bộ kiểm để theo dõi về sau.</p>
      <div role="group" aria-label="Lọc" className="flex gap-2">
        {([[false, 'Chưa sửa'], [true, 'Đã sửa']] as const).map(([value, label]) => (
          <button key={label} type="button" aria-pressed={fixed === value} onClick={() => setFixed(value)}
            className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${fixed === value ? 'border-[#083B63] bg-[#083B63] text-white' : 'border-slate-300 text-slate-700 hover:border-[#F25C05]'}`}>{label}</button>
        ))}
      </div>
      {notice && <p role="status" className="rounded-lg bg-orange-50 border border-orange-200 p-3 text-sm text-[#9A3412]">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {items === null ? <p role="status" className="text-sm text-slate-500">Đang tải…</p>
        : items.length === 0 ? (!error && <p className="text-sm text-slate-500">Không có câu nào.</p>)
        : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="p-3">Thời gian</th><th className="p-3">Câu hỏi</th><th className="p-3">Trả lời</th><th className="p-3">Lý do</th><th className="p-3">Ghi chú</th><th className="p-3">Thao tác</th></tr>
              </thead>
              <tbody>
                {items.map(r => (
                  <tr key={r.id} className="border-t border-slate-100 align-top">
                    <td className="whitespace-nowrap p-3 text-xs text-slate-500">{new Date(r.createdAt).toLocaleString('vi-VN')}</td>
                    <td className="max-w-[220px] p-3 break-words">{r.question}</td>
                    <td className="max-w-[320px] p-3"><div className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-xs text-slate-700">{r.answer}</div>
                      {r.intent && <span className="mt-1 inline-block text-[11px] text-slate-400">{r.intent}{r.lang ? ` · ${r.lang}` : ''}{r.askedBack ? ' · hỏi lại' : ''}</span>}</td>
                    <td className="p-3">{r.reason ? (REASON[r.reason] ?? r.reason) : '—'}</td>
                    <td className="max-w-[200px] p-3 break-words text-xs">{r.note || '—'}</td>
                    <td className="p-3">
                      <div className="flex flex-col gap-1.5">
                        {!r.fixed && <button type="button" disabled={busyId !== null} onClick={() => void act(r.id, BadAnswerApi.markFixed)}
                          className="min-h-9 rounded-lg bg-[#F25C05] hover:bg-[#D94E04] px-3 text-xs font-semibold text-white disabled:bg-slate-300">Đã sửa</button>}
                        {r.inTestset ? <span className="text-xs text-slate-500">Đã trong bộ kiểm</span>
                          : <button type="button" disabled={busyId !== null} onClick={() => void act(r.id, BadAnswerApi.toTestset)}
                            className="min-h-9 rounded-lg border border-[#083B63]/40 px-3 text-xs font-semibold text-[#083B63] hover:bg-slate-50 disabled:opacity-50">Đưa vào bộ kiểm</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {repeated.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">Câu bị hỏi lại nhiều lần</h2>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
            {repeated.map((r, i) => {
              const text = typeof r === 'string' ? r : r.question ?? r.cau_hoi ?? JSON.stringify(r);
              const n = typeof r === 'string' ? null : r.count ?? r.n ?? r.times ?? null;
              return <li key={i} className="flex gap-3 p-3"><span className="min-w-0 flex-1 break-words">{text}</span>{n != null && <span className="shrink-0 text-xs text-slate-500">{n} lần</span>}</li>;
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
