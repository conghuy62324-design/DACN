import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../../styles/hg-photo-cycle.css';

/** Ảnh thẻ dịch vụ tự chuyển (mờ dần) giữa 2–3 ảnh của cùng một nơi.
 *  - Chỉ chạy khi thẻ đang nằm trong màn hình và tab đang mở; rê chuột vào thẻ thì dừng.
 *  - Các thẻ lệch nhịp nhau (theo `order`) để cả lưới không đổi ảnh cùng lúc.
 *  - Chỉ đổi độ trong (không di chuyển) nên vẫn chạy khi máy bật "giảm chuyển động".
 *  - Cả thẻ "hiện dần" (mờ → rõ, nhích lên nhẹ) khi cuộn tới, các thẻ lệch nhịp nhau.
 *  - Ảnh lỗi thì bỏ khỏi vòng; lỗi hết thì gắn class `hg-cat-imgfail` cho khung cha như cũ. */
export function CardPhotoCycle({
  images,
  alt = '',
  order = 0,
  intervalMs = 3600,
  max = 3,
  className,
}: {
  images: Array<string | null | undefined>;
  alt?: string;
  order?: number;
  intervalMs?: number;
  max?: number;
  className?: string;
}) {
  const list = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const src of images) {
      if (!src || seen.has(src)) continue;
      seen.add(src);
      out.push(src);
      if (out.length >= max) break;
    }
    return out;
  }, [images, max]);

  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const shown = list.filter(src => !failed.has(src));
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  // Theo dõi thẻ có đang trong màn hình không
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    // Thẻ chứa ảnh: gắn hiệu ứng hiện dần (chỉ khi JS chạy, nên lỗi JS thì thẻ vẫn hiện bình thường)
    const card = el.closest('.hg-cat-card, .hg-stay, .hg-preview-card') as HTMLElement | null;
    if (card && !card.classList.contains('is-in')) {
      card.classList.add('hg-reveal');
      card.style.setProperty('--rv-delay', `${(order % 4) * 110}ms`);
    }
    const io = new IntersectionObserver(([e]) => {
      setVisible(e.isIntersecting);
      if (e.isIntersecting) card?.classList.add('is-in');
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Rê chuột lên cả thẻ (không chỉ vùng ảnh) cũng dừng
  useEffect(() => {
    const card = ref.current?.closest('.hg-cat-card, .hg-stay, .hg-preview-card') as HTMLElement | null;
    if (!card) return;
    const on = () => setHover(true);
    const off = () => setHover(false);
    card.addEventListener('mouseenter', on);
    card.addEventListener('mouseleave', off);
    return () => { card.removeEventListener('mouseenter', on); card.removeEventListener('mouseleave', off); };
  }, []);

  const count = shown.length;
  const running = visible && !hover && count > 1;
  useEffect(() => {
    if (!running) return;
    let timer = 0;
    // lệch nhịp theo vị trí thẻ: 0 / 0,9 / 1,8 / 2,7 giây
    const first = window.setTimeout(() => {
      const tick = () => { if (!document.hidden) setIndex(i => (i + 1) % count); };
      tick();
      timer = window.setInterval(tick, intervalMs);
    }, intervalMs + (order % 4) * 900);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [running, count, intervalMs, order]);

  useEffect(() => {
    if (count === 0) ref.current?.parentElement?.classList.add('hg-cat-imgfail');
  }, [count]);

  if (count === 0) return null;
  const active = index % count;
  const fail = (src: string) => setFailed(prev => new Set(prev).add(src));

  return (
    <span ref={ref} className={'hg-pc' + (className ? ' ' + className : '')}>
      {shown.map((src, i) => (
        <img
          key={src}
          src={src}
          alt={i === 0 ? alt : ''}
          aria-hidden={i === 0 ? undefined : true}
          loading="lazy"
          decoding="async"
          className={i === active ? 'is-on' : undefined}
          onError={() => fail(src)}
        />
      ))}
      {count > 1 && (
        <span className="hg-pc-dots" aria-hidden="true">
          {shown.map((src, i) => <i key={src} className={i === active ? 'is-on' : undefined} />)}
        </span>
      )}
    </span>
  );
}
