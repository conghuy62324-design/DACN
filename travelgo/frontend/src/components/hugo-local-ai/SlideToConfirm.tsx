/**
 * Vuốt giữ ~1 giây để xác nhận (T025). Cảm ứng và chuột: kéo núm tới cuối rồi giữ đủ 1 s.
 * Trợ năng: giữ phím Enter hoặc Space 1 s trên núm cũng xác nhận. Thả sớm thì về đầu.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronsRight } from 'lucide-react';
import { HOLD_MS, holdProgress } from './emergencyLogic';

export function SlideToConfirm({ label, hint, disabled, onConfirm }: { label: string; hint?: string; disabled?: boolean; onConfirm(): void }) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; t: number; w: number } | null>(null);
  const keyStart = useRef<number | null>(null);
  const raf = useRef(0);
  const fired = useRef(false);
  const [dist, setDist] = useState(0);
  const [prog, setProg] = useState(0);

  const reset = () => { start.current = null; keyStart.current = null; cancelAnimationFrame(raf.current); setDist(0); setProg(0); };
  const fire = () => { if (fired.current) return; fired.current = true; reset(); onConfirm(); setTimeout(() => { fired.current = false; }, 600); };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // dist đổi khi kéo; vòng lặp đọc dist qua ref để không dựng lại mỗi khung hình.
  const distRef = useRef(0); distRef.current = dist;
  const loop = () => {
    const now = performance.now();
    if (keyStart.current != null) {
      const p = Math.min(1, (now - keyStart.current) / HOLD_MS);
      setDist(p); setProg(p);
      if (p >= 1) return fire();
    } else if (start.current) {
      const p = holdProgress(distRef.current, now - start.current.t);
      setProg(p);
      if (p >= 1) return fire();
    } else return;
    raf.current = requestAnimationFrame(loop);
  };

  const onDown = (e: React.PointerEvent) => {
    if (disabled) return;
    const w = (track.current?.clientWidth ?? 280) - 56;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    start.current = { x: e.clientX, t: performance.now(), w: Math.max(1, w) };
    cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(loop);
  };
  const onMove = (e: React.PointerEvent) => { if (start.current) setDist(Math.min(1, Math.max(0, (e.clientX - start.current.x) / start.current.w))); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (keyStart.current != null) return;
    keyStart.current = performance.now(); cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(loop);
  };
  const onKeyUp = (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') reset(); };

  const left = `calc(${dist} * (100% - 56px))`;
  return (
    <div className="select-none" data-testid="slide-confirm">
      <div ref={track} className={`relative h-14 overflow-hidden rounded-full ${disabled ? 'bg-slate-300' : 'bg-red-100'} border-2 border-red-700`}>
        <div className="absolute inset-y-0 left-0 bg-red-300" style={{ width: `${Math.round(prog * 100)}%` }} aria-hidden="true" />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center pl-12 pr-3 text-center text-sm font-extrabold leading-tight text-red-900">{label}</span>
        <button type="button" disabled={disabled} aria-label={`${label}${hint ? ` — ${hint}` : ''}`}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={reset} onPointerCancel={reset} onLostPointerCapture={reset}
          onKeyDown={onKeyDown} onKeyUp={onKeyUp} onBlur={reset}
          style={{ left, touchAction: 'none' }}
          className="absolute top-1 flex h-[44px] w-[52px] items-center justify-center rounded-full bg-red-700 text-white disabled:bg-slate-500">
          <ChevronsRight size={26} aria-hidden="true" />
        </button>
      </div>
      {hint && <p className="mt-1 text-center text-[11px] text-slate-600">{hint}</p>}
    </div>
  );
}
