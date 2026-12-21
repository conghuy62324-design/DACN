import React, { useEffect, useRef } from 'react';
import { useT } from './i18n';
import { ARE_YOU_OK_TIMEOUT_MS, resolveAreYouOk, type AreYouOkAnswer } from './safetyLogic';

const SPEECH_LANG: Record<string, string> = { vi: 'vi-VN', en: 'en-US', ko: 'ko-KR', zh: 'zh-CN', ja: 'ja-JP' };

/**
 * Hộp to "Bạn ổn không?" (T025 mục G). Chỉ [Tôi an toàn] mới tắt báo động.
 * [Cần giúp] hoặc 5 phút không bấm → onKeep(): giữ báo động, tiếp tục ping khi có mạng.
 */
export function AreYouOkDialog({ open, speak = false, lang = 'vi', onSafe, onKeep }: {
  open: boolean; speak?: boolean; lang?: string; onSafe(): void; onKeep(reason: 'help' | 'timeout'): void;
}) {
  const t = useT();
  const done = useRef(false);

  const answer = (a: AreYouOkAnswer) => {
    if (done.current) return;
    done.current = true;
    const out = resolveAreYouOk(a);
    if (out.sendSafe) onSafe(); else onKeep(a === 'help' ? 'help' : 'timeout');
  };

  useEffect(() => {
    if (!open) return;
    done.current = false;
    const timer = setTimeout(() => answer('timeout'), ARE_YOU_OK_TIMEOUT_MS);
    if (speak && 'speechSynthesis' in window) {
      try {
        const u = new SpeechSynthesisUtterance(t('Bạn ổn không? Bấm Tôi an toàn nếu bạn ổn, hoặc Cần giúp.'));
        u.lang = SPEECH_LANG[lang] ?? 'vi-VN';
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch { /* trình duyệt không đọc được thì thôi */ }
    }
    return () => { clearTimeout(timer); try { window.speechSynthesis?.cancel(); } catch { /* bỏ qua */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="ayo-title" className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/60 p-3 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <h2 id="ayo-title" className="text-2xl font-extrabold text-rose-700">{t('Bạn ổn không?')}</h2>
        <p className="mt-2 text-base text-slate-700">{t('Chuyến đi của bạn đã quá giờ hẹn. Báo động chỉ tắt khi bạn bấm “Tôi an toàn”.')}</p>
        <div className="mt-4 grid gap-3">
          <button type="button" onClick={() => answer('safe')} className="min-h-14 rounded-xl bg-emerald-600 text-lg font-extrabold text-white hover:bg-emerald-700">{t('Tôi an toàn')}</button>
          <button type="button" onClick={() => answer('help')} className="min-h-14 rounded-xl bg-rose-600 text-lg font-extrabold text-white hover:bg-rose-700">{t('Cần giúp')}</button>
          <a href="tel:112" className="flex min-h-12 items-center justify-center rounded-xl border-2 border-rose-600 text-base font-bold text-rose-700">{t('Gọi 112')}</a>
        </div>
      </div>
    </div>
  );
}
