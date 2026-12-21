/**
 * Thẻ sơ cứu (T025): đọc được ngoài nắng (chữ lớn, tương phản cao), có đọc to và ô "đã làm" cho từng bước.
 * Nội dung lấy nguyên từ thẻ đã kiểm duyệt do AI trả về, giao diện không tự thêm bước nào.
 */
import React, { useEffect, useRef, useState } from 'react';
import { OctagonX, PhoneCall, Square, Volume2 } from 'lucide-react';
import { useT, LangContext } from './i18n';
import { pickVoice, speechLocale } from './emergencyLogic';
import type { SoCuu } from './client';

/** Đọc to bằng giọng trình duyệt, đúng ngôn ngữ; trả về bật/tắt. */
export function useReadAloud(lang: string) {
  const [on, setOn] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const stop = () => { try { window.speechSynthesis?.cancel(); } catch { /* không có giọng */ } setOn(false); };
  const start = (text: string) => {
    if (!supported || !text.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechLocale(lang);
    const v = pickVoice(window.speechSynthesis.getVoices(), lang);
    if (v) u.voice = v;
    u.rate = 0.95;
    u.onend = () => setOn(false);
    u.onerror = () => setOn(false);
    setOn(true);
    window.speechSynthesis.speak(u);
  };
  useEffect(() => () => { try { window.speechSynthesis?.cancel(); } catch { /* bỏ qua */ } }, []);
  return { on, supported, start, stop };
}

export function FirstAidCard({ card, onDoneChange }: { card: SoCuu; onDoneChange?(done: string[]): void }) {
  const t = useT();
  const lang = React.useContext(LangContext);
  const speech = useReadAloud(lang);
  const [done, setDone] = useState<Set<number>>(new Set());
  const last = useRef('');
  useEffect(() => {
    const list = card.buoc.filter((_, i) => done.has(i));
    const key = list.join('|');
    if (key !== last.current) { last.current = key; onDoneChange?.(list); }
  }, [done, card.buoc, onDoneChange]);
  const toggle = (i: number) => setDone(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  return (
    <article className="mt-3 rounded-xl border-2 border-slate-900 bg-white p-3 text-slate-950" data-testid="first-aid-card" aria-label={card.ten}>
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-xl font-extrabold leading-tight">{card.ten}</h3>
        {speech.supported && (
          <button type="button" onClick={() => (speech.on ? speech.stop() : speech.start(card.doc_to))}
            aria-pressed={speech.on} data-testid="first-aid-speak"
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-sm font-bold text-white">
            {speech.on ? <Square size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
            {speech.on ? t('Dừng đọc') : t('Đọc to')}
          </button>
        )}
      </div>

      {card.dau_hieu.length > 0 && (
        <section className="mt-2">
          <h4 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">{t('Dấu hiệu')}</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-base leading-snug">{card.dau_hieu.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      )}

      <section className="mt-3">
        <h4 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">{t('Làm ngay')}</h4>
        <ol className="mt-1 space-y-2">
          {card.buoc.map((x, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-lg font-extrabold text-white" aria-hidden="true">{i + 1}</span>
              <span className={`min-w-0 flex-1 pt-0.5 text-lg font-semibold leading-snug ${done.has(i) ? 'text-slate-500 line-through' : ''}`}>{x}</span>
              <label className="flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={done.has(i)} onChange={() => toggle(i)} className="h-5 w-5" />{t('Đã làm')}
              </label>
            </li>
          ))}
        </ol>
      </section>

      {card.khong_lam.length > 0 && (
        <section className="mt-3 rounded-xl border-2 border-red-700 bg-red-50 p-2.5" data-testid="first-aid-dont">
          <h4 className="flex items-center gap-1.5 text-base font-extrabold text-red-800"><OctagonX size={20} aria-hidden="true" />{t('KHÔNG làm')}</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-base font-semibold leading-snug text-red-900">{card.khong_lam.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      )}

      {card.khi_nao_goi_115 && (
        <section className="mt-3 rounded-xl bg-red-700 p-2.5 text-white">
          <h4 className="flex items-center gap-1.5 text-base font-extrabold"><PhoneCall size={20} aria-hidden="true" />{t('Khi nào gọi 115')}</h4>
          <p className="mt-1 text-base font-semibold leading-snug">{card.khi_nao_goi_115}</p>
        </section>
      )}

      {card.nguon.length > 0 && <p className="mt-2 text-[11px] leading-tight text-slate-600">{t('Nguồn')}: {card.nguon.join('; ')}</p>}
      <p className="mt-1 text-[11px] leading-tight text-slate-600">{t('Hướng dẫn chung, không thay nhân viên y tế. Làm theo lời nhân viên 115.')}</p>
    </article>
  );
}
