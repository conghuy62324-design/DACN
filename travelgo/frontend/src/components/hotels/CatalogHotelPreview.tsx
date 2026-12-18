import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, MessageSquare, Star } from 'lucide-react';
import { api } from '../../services/api';

type CatalogHotel = {
  id: string;
  name: string;
  city: string;
  address?: string;
  summary?: string;
  heroImage?: string;
  priceFrom?: number | null;
  rating: number | null;
  reviewCount: number | null;
  isDemo?: boolean;
};
type PublicReview = { id: string; rating: number; comment: string; userName: string };
type Preview = { hotel: CatalogHotel; reviews: PublicReview[]; publishedCount: number; publishedRating: number | null };

const fmtVnd = (n?: number | null) =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? `${new Intl.NumberFormat('vi-VN').format(n)} ₫` : null;

export function CatalogHotelPreview({ locationId, nameOrAddress }: { locationId: string; nameOrAddress: string }) {
  const [items, setItems] = useState<Preview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setItems([]);
    setLoading(true);
    setError(false);
    const params = new URLSearchParams({ category: 'hotel', limit: '24' });
    if (locationId) params.set('locationId', locationId);
    if (nameOrAddress) params.set('search', nameOrAddress);

    void api
      .get('/places?' + params)
      .then(async (response: any) => {
        const hotels = (Array.isArray(response.data) ? response.data : []) as CatalogHotel[];
        const total = Number(response.meta?.total || hotels.length);
        for (let page = 2; page <= Math.min(3, Math.ceil(total / 24)); page++) {
          const next = new URLSearchParams(params);
          next.set('page', String(page));
          const batch: any = await api.get('/places?' + next);
          if (Array.isArray(batch.data)) hotels.push(...batch.data);
        }
        const previews = await Promise.all(
          hotels.map(async (hotel) => {
            try {
              const result: any = await api.get('/places/' + encodeURIComponent(hotel.id) + '/reviews');
              const reviews = (Array.isArray(result.data) ? result.data : []) as PublicReview[];
              const positive = reviews.find((r) => r.rating >= 4);
              const critical = reviews.find((r) => r.rating <= 3 && r.id !== positive?.id);
              return {
                hotel,
                reviews: [positive, critical].filter(Boolean) as PublicReview[],
                publishedCount: reviews.length,
                publishedRating: reviews.length
                  ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
                  : null,
              };
            } catch {
              return { hotel, reviews: [], publishedCount: 0, publishedRating: null };
            }
          })
        );
        if (active) {
          setItems(previews);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setError(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [locationId, nameOrAddress]);

  if (loading) return <p role="status" className="mt-6 text-sm text-slate-600">Đang tải danh sách khách sạn và đánh giá…</p>;
  if (error) return <p role="alert" className="mt-6 text-sm text-red-700">Chưa tải được danh mục khách sạn tham khảo.</p>;
  if (!items.length) return null;

  return (
    <section aria-label="Khách sạn tham khảo từ danh mục" className="mt-6 space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900">Khách sạn nổi bật tại HuGo Travel ({items.length})</h2>
        <p className="text-sm text-slate-600">
          Các khách sạn có hình ảnh, địa chỉ và đánh giá thực tế từ cộng đồng. Bấm vào từng khách sạn để chọn ngày và đặt phòng.
        </p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {items.map(({ hotel, reviews, publishedCount, publishedRating }) => {
          const priceStr = fmtVnd(hotel.priceFrom);
          const displayRating = publishedCount && publishedRating ? publishedRating : hotel.rating;
          return (
            <article
              key={hotel.id}
              data-testid="catalog-hotel-preview"
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs hover:border-orange-300 hover:shadow-md transition-all"
            >
              <Link to={'/places/' + hotel.id} className="relative block h-48 w-full overflow-hidden bg-slate-100">
                <img
                  src={hotel.heroImage || '/images/travel/interior-modern-960.webp'}
                  alt={hotel.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                />
                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-slate-900/75 px-2.5 py-0.5 text-xs font-bold text-white backdrop-blur-xs">
                    {hotel.city}
                  </span>
                  {hotel.isDemo && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">DEMO</span>
                  )}
                </div>
                {priceStr && (
                  <span className="absolute bottom-3 right-3 rounded-xl bg-orange-600 px-3 py-1 text-xs font-extrabold text-white shadow">
                    Từ {priceStr} / đêm
                  </span>
                )}
              </Link>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                      <Link className="hover:text-orange-600 transition-colors" to={'/places/' + hotel.id}>
                        {hotel.name}
                      </Link>
                    </h3>
                    {displayRating !== null && displayRating > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {Number(displayRating).toFixed(1)}
                      </span>
                    )}
                  </div>

                  {hotel.address && (
                    <p className="mt-1 flex items-start gap-1 text-xs text-slate-500">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />
                      <span className="line-clamp-1">{hotel.address}</span>
                    </p>
                  )}

                  {hotel.summary && (
                    <p className="mt-2 text-sm text-slate-600 line-clamp-2">{hotel.summary}</p>
                  )}

                  {reviews.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {reviews.slice(0, 1).map((r) => (
                        <blockquote
                          key={r.id}
                          className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-700"
                        >
                          <div className="flex items-center gap-1.5 font-bold text-slate-800">
                            <MessageSquare className="h-3 w-3 text-orange-500" />
                            <span>{r.rating}/5 ★ · {hotel.isDemo ? 'Khách mô phỏng' : r.userName}</span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-slate-600">“{r.comment}”</p>
                        </blockquote>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                  <Link
                    className="font-semibold text-slate-600 hover:text-orange-600 underline"
                    to={'/places/' + hotel.id + '?tab=reviews'}
                  >
                    Xem tất cả bình luận ({publishedCount || hotel.reviewCount || 0})
                  </Link>
                  <Link
                    className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 font-bold text-white hover:bg-orange-700 transition-colors"
                    to={'/places/' + hotel.id}
                  >
                    Xem phòng &amp; ảnh <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
