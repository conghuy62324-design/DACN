import React from 'react';
import { Star } from 'lucide-react';

/** Các mảnh dùng chung cho trang chi tiết (địa điểm, tour, vé) — chỉ phần trình bày. */

export function DetailGallery({ images, title, viewRef }: { images: string[]; title: string; viewRef?: React.Ref<HTMLDivElement> }) {
  const list = images.slice(0, 3);
  return (
    <div ref={viewRef} className={'hg-dt-gallery hg-dt-gallery--' + Math.max(1, list.length)}>
      {list.length === 0 ? (
        <figure className="hg-cat-imgfail" aria-hidden="true" />
      ) : list.map((img, idx) => (
        <figure key={idx}>
          <img
            src={img}
            alt={idx === 0 ? title : `${title} – ảnh ${idx + 1}`}
            loading={idx === 0 ? 'eager' : 'lazy'}
            decoding="async"
            onError={(e) => e.currentTarget.parentElement?.classList.add('hg-cat-imgfail')}
          />
        </figure>
      ))}
    </div>
  );
}

/** Điểm đánh giá gọn: ★ 4.3 · 7 đánh giá (không hiện công thức). */
export function RatingInline({ rating, reviewCount }: { rating?: number | null; reviewCount?: number | null }) {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || !reviewCount || reviewCount <= 0) {
    return <span className="hg-dt-rating hg-dt-rating--none">Chưa có đánh giá</span>;
  }
  return (
    <span className="hg-dt-rating">
      <Star size={16} aria-hidden="true" />
      <b>{rating.toFixed(1)}</b>
      <span>· {reviewCount} đánh giá</span>
    </span>
  );
}

/** Thanh dính đáy màn hình (chỉ hiện ≤ 1023px): giá + nút hành động chính. */
export function DetailMobileBar({ label, price, unit, children }: { label?: string; price: React.ReactNode; unit?: string; children: React.ReactNode }) {
  return (
    <div className="hg-dt-mbar" role="region" aria-label="Đặt nhanh">
      <div className="hg-dt-mbar__price">
        {label && <span>{label}</span>}
        <b>{price}{unit && <small> {unit}</small>}</b>
      </div>
      {children}
    </div>
  );
}
