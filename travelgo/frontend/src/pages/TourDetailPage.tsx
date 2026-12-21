import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  Clock,
  Sparkles,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Info,
  Compass,
  Plane,
  Download,
} from 'lucide-react';
import { ItineraryExportModal } from '../components/common/ItineraryExportModal';
import { fromTourPackage } from '../utils/itineraryExport';
import { TourService } from '../services/tourService';
import { PlaceService } from '../services/placeService';
import { TourPackage, Review, Place } from '../types';
import { useBooking } from '../context/BookingContext';
import { useTelemetry } from '../context/TelemetryContext';
import { useTelemetryView } from '../hooks/useTelemetryView';
import { useAuth } from '../context/AuthContext';
import { formatCurrencyVND } from '../utils/formatters';
import { TourItineraryMap } from '../components/tours/TourItineraryMap';
import { GodyItinerarySplitView } from '../components/tours/GodyItinerarySplitView';
import {CatalogBreadcrumb,CatalogState,catalogErrorText} from '../components/explore/CatalogPageFilters';
import '../styles/hg-catalog.css';

export const TourDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { openBooking } = useBooking();
  const { track } = useTelemetry();
  const { user } = useAuth();
  const [tour, setTour] = useState<TourPackage | null>(null);
  const [suggestedPlaces, setSuggestedPlaces] = useState<Place[]>([]);
  const [mapPlaces, setMapPlaces] = useState<Place[]>([]);
  const [placeTab, setPlaceTab] = useState<'all' | 'attraction' | 'restaurant' | 'hotel'>('all');
  const [selectedMapPlaceId, setSelectedMapPlaceId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');
  const [reviewErr, setReviewErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const viewRef = useTelemetryView(!loading ? tour?.id : undefined, 'tour', 'tour_detail');


  useEffect(() => {
    if (id) {
      fetchTour(id);
    }
  }, [id]);

  const fetchTour = async (tourId: string) => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await TourService.getTourById(tourId);
      setTour(data);
      const [revData, placesData] = await Promise.all([
        TourService.getReviews(data.id).catch(() => []),
        PlaceService.getPlaces({ city: data.destinationCity }).catch(() => []),
      ]);
      setReviews(revData);
      setSuggestedPlaces(placesData);
      // Đủ điểm tham quan và quán ăn của thành phố để đối chiếu tên với vị trí thật.
      Promise.all(['attraction', 'restaurant'].map((category) => PlaceService.getPlaces({ city: data.destinationCity, category, limit: 100 })))
        .then((lists) => setMapPlaces(lists.flat())).catch(() => setMapPlaces(placesData));
    } catch (err: any) {
      console.error('Failed to load tour details:', err);
      // 404 trả câu "Không tìm thấy…" → hiển thị trạng thái không tìm thấy; lỗi khác → trạng thái lỗi kết nối.
      if (!/không tìm thấy|không tồn tại/i.test(String(err?.message || ''))) {
        setLoadError(catalogErrorText(err, 'Chưa tải được chi tiết tour. Vui lòng thử lại sau ít phút.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const submitTourReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tour || !user || newComment.trim().length < 10) {
      setReviewErr('Vui lòng nhập nội dung đánh giá tối thiểu 10 ký tự.');
      return;
    }
    setSubmittingReview(true);
    setReviewErr('');
    setReviewMsg('');
    try {
      const created = await TourService.addReview(tour.id, { rating: newRating, comment: newComment.trim() });
      setReviews((prev) => [created, ...prev]);
      setNewComment('');
      setNewRating(5);
      setReviewMsg('Cảm ơn bạn đã gửi đánh giá cho tour!');
    } catch (err: any) {
      setReviewErr(err?.message || 'Chưa thể gửi đánh giá lúc này.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const crumbs = (title?: string) => <CatalogBreadcrumb items={[{label:'Trang chủ',to:'/'},{label:'Tour du lịch',to:'/tours'},{label:title||'Chi tiết tour'}]}/>;

  if (loading) {
    return (
      <div className="hg-cat">
        <div className="hg-container hg-cat-main">
          {crumbs()}
          <div role="status" aria-label="Đang tải chi tiết tour HuGo Travel">
            <div className="hg-cat-skelhead" aria-hidden="true">
              <span className="hg-cat-skel" />
              <span className="hg-cat-skel" />
            </div>
            <div className="hg-cat-gallery" aria-hidden="true">
              <figure><span className="hg-cat-skel hg-cat-skel--fill" /></figure>
              <figure><span className="hg-cat-skel hg-cat-skel--fill" /></figure>
              <figure><span className="hg-cat-skel hg-cat-skel--fill" /></figure>
            </div>
            <span className="hg-cat-sr">Đang tải chi tiết tour HuGo Travel…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!tour) {
    return (
      <div className="hg-cat">
        <div className="hg-container hg-cat-main">
          {crumbs()}
          {loadError ? (
            <CatalogState
              role="alert"
              tone="error"
              title="Chưa tải được chi tiết tour"
              text={loadError}
              actions={<>
                <button type="button" className="hg-cat-btn hg-cat-btn--outline" onClick={() => id && fetchTour(id)}>Thử lại</button>
                <Link to="/tours" className="hg-cat-btn hg-cat-btn--ghost">Xem tất cả tour</Link>
              </>}
            />
          ) : (
            <CatalogState
              role="status"
              icon={<Compass size={32} aria-hidden="true" />}
              title="Không tìm thấy tour du lịch"
              text="Tour này không tồn tại hoặc đã ngừng cung cấp."
              actions={<Link to="/tours" className="hg-cat-btn hg-cat-btn--outline">Xem tất cả tour</Link>}
            />
          )}
        </div>
      </div>
    );
  }

  const gallery = [tour.heroImage, ...tour.galleryImages.slice(0, 2)].filter(Boolean);

  return (
    <div className="hg-cat">
      <div className="hg-container hg-cat-main">
        {crumbs(tour.title)}

        <div ref={viewRef} className="hg-cat-detail-head">
          <div className="hg-cat-detail-head__text">
            <div className="hg-cat-card__tags">
              <span className="hg-cat-tag">{tour.durationDays} ngày {tour.durationNights} đêm</span>
              <span className="hg-cat-tag hg-cat-tag--muted"><MapPin size={14} aria-hidden="true" />{tour.destinationCity}</span>
            </div>
            <h1 className="hg-cat-h1">{tour.title}</h1>
            <div className="hg-cat-facts">
              <span><Plane size={16} aria-hidden="true" />Khởi hành: {tour.departureCity}</span>
              <span><Clock size={16} aria-hidden="true" />{tour.itineraryDays.length} ngày khám phá</span>
            </div>
          </div>
        </div>

        <div className={'hg-cat-gallery hg-cat-gallery--' + gallery.length}>
          {gallery.map((img, i) => (
            <figure key={i}>
              <img src={img} alt={i === 0 ? tour.title : `${tour.title} – ảnh ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" onError={(e) => e.currentTarget.parentElement?.classList.add('hg-cat-imgfail')} />
            </figure>
          ))}
        </div>

        {/* Full-Width Gody-Style Split View: Detailed Day-by-Day Timeline (Left) + Color-Coded Interactive Map (Right) */}
        <section style={{ margin: '24px 0 28px' }} aria-label="Lịch trình chi tiết và bản đồ lộ trình">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#0f172a' }}>
                Lịch trình chi tiết &amp; Bản đồ tuyến điểm ({tour.durationDays} ngày {tour.durationNights} đêm)
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 14, color: '#64748b' }}>
                Xem đầy đủ từng khung giờ Sáng · Trưa · Chiều · Tối bên trái và lộ trình di chuyển đánh số theo ngày trên bản đồ bên phải.
              </p>
            </div>
          </div>
          <GodyItinerarySplitView
            days={tour.itineraryDays as any}
            destinationCity={tour.destinationCity}
            suggestedPlaces={mapPlaces}
            onAddPlaceClick={() => navigate('/tour-planner', { state: { templateTour: tour } })}
            addPlaceLabel="Tùy biến lịch trình này"
          />
        </section>

        <div className="hg-cat-layout">
          <div className="hg-cat-stack">
            <section className="hg-cat-box hg-cat-box--muted" aria-label="Cách tính điểm đánh giá">
              <div className="hg-cat-box__head">
                <h2 className="hg-cat-box__title"><Sparkles size={18} aria-hidden="true" /> Điểm đánh giá Bayesian</h2>
                {tour.reviewCount > 0 ? (
                  <span className="hg-cat-tag hg-cat-tag--success">
                    {tour.bayesianScore.toFixed(2)} / 5 · {tour.reviewCount} đánh giá (điểm gốc {tour.rating})
                  </span>
                ) : (
                  <span className="hg-cat-tag hg-cat-tag--muted">Chưa có đánh giá</span>
                )}
              </div>
              <p className="hg-cat-note">
                Điểm được làm mượt theo công thức S = (v / (v + m)) × R + (m / (v + m)) × C, với hệ số tin cậy m = 10 và trung bình toàn hệ thống C = 4,20. Cách này giảm sai lệch khi một tour chỉ có 1–2 lượt đánh giá.
              </p>
            </section>

            <section className="hg-cat-box">
              <h2>Mô tả chương trình</h2>
              <p className="hg-cat-text">{tour.description}</p>
              {tour.highlights.length > 0 && (
                <>
                  <h3 className="hg-cat-box__sub">Điểm nhấn nổi bật</h3>
                  <ul className="hg-cat-checks">
                    {tour.highlights.map((h, i) => (
                      <li key={i}>
                        <CheckCircle2 size={16} aria-hidden="true" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section id="tour-map-section" className="hg-cat-box" aria-label="Gợi ý địa điểm đi, ăn, ở">
              <div className="hg-cat-box__head">
                <h2>Gợi ý thêm chỗ đi, ăn uống &amp; lưu trú tại {tour.destinationCity}</h2>
                <span className="hg-cat-count">{suggestedPlaces.length} địa điểm gợi ý</span>
              </div>
              <p className="hg-cat-note" style={{ marginBottom: 14 }}>
                Khám phá thêm các điểm tham quan, quán ăn đặc sản và khách sạn được đánh giá cao quanh khu vực {tour.destinationCity} để tham khảo kết hợp vào chuyến đi.
              </p>

              <TourItineraryMap
                destinationCity={tour.destinationCity}
                places={suggestedPlaces}
                selectedPlaceId={selectedMapPlaceId}
                onSelectPlace={(p) => setSelectedMapPlaceId(p.id)}
                height={360}
              />

              {suggestedPlaces.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                      Tất cả địa điểm gợi ý tham khảo ({suggestedPlaces.filter((p) => placeTab === 'all' || p.category === placeTab).length})
                    </h3>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {([
                        ['all', 'Tất cả'],
                        ['attraction', 'Điểm tham quan'],
                        ['restaurant', 'Nhà hàng & Ăn uống'],
                        ['hotel', 'Khách sạn & Lưu trú'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setPlaceTab(key)}
                          className="hg-cat-chip"
                          aria-pressed={placeTab === key}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                    {suggestedPlaces
                      .filter((p) => placeTab === 'all' || p.category === placeTab)
                      .map((place) => {
                        const active = selectedMapPlaceId === place.id;
                        const detailHref = place.category === 'hotel' ? `/places/${place.id}?hotel=1` : `/places/${place.id}`;
                        const catLabel = place.category === 'hotel' ? 'Khách sạn' : place.category === 'restaurant' ? 'Nhà hàng' : 'Điểm tham quan';
                        return (
                          <article
                            key={place.id}
                            style={{
                              border: active ? '2px solid #0f766e' : '1px solid #e2e8f0',
                              borderRadius: 12,
                              overflow: 'hidden',
                              background: '#fff',
                              display: 'flex',
                              flexDirection: 'column',
                            }}
                          >
                            <div style={{ position: 'relative', height: 132, background: '#f1f5f9' }}>
                              <img
                                src={place.heroImage}
                                alt={place.name}
                                loading="lazy"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                              <span
                                style={{
                                  position: 'absolute',
                                  top: 8,
                                  left: 8,
                                  padding: '3px 8px',
                                  borderRadius: 999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  background: place.category === 'hotel' ? '#4f46e5' : place.category === 'restaurant' ? '#d97706' : '#0f766e',
                                  color: '#fff',
                                }}
                              >
                                {catLabel}
                              </span>
                            </div>
                            <div style={{ padding: 12, flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <strong style={{ fontSize: 14, color: '#0f172a', lineHeight: 1.35 }}>{place.name}</strong>
                              <span style={{ fontSize: 12, color: '#475569' }}>
                                ★ {Number(place.rating || 4.5).toFixed(1)} ({place.reviewCount || 0} bình luận) · {place.priceFrom && Number(place.priceFrom) > 0 ? formatCurrencyVND(Number(place.priceFrom)) : 'Miễn phí / Tham khảo'}
                              </span>
                              <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                {place.summary}
                              </p>
                              <div style={{ marginTop: 'auto', paddingTop: 8, display: 'flex', gap: 8 }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedMapPlaceId(place.id);
                                    document.getElementById('tour-map-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                  }}
                                  className="hg-cat-btn hg-cat-btn--outline hg-cat-btn--sm"
                                  style={{ flex: 1, justifyContent: 'center' }}
                                >
                                  <MapPin size={13} /> Bản đồ
                                </button>
                                <Link
                                  to={detailHref}
                                  className="hg-cat-btn hg-cat-btn--primary hg-cat-btn--sm"
                                  style={{ flex: 1, justifyContent: 'center' }}
                                >
                                  Chi tiết
                                </Link>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                  </div>
                </div>
              )}
            </section>

            <section className="hg-cat-box">
              <h2>Dịch vụ bao gồm &amp; không bao gồm</h2>
              <div className="hg-cat-cols hg-cat-cols--spaced">
                <div>
                  <h3 className="hg-cat-box__sub hg-cat-box__sub--ok">Giá tour bao gồm</h3>
                  {tour.inclusions.length ? (
                    <ul className="hg-cat-checks hg-cat-checks--1">
                      {tour.inclusions.map((item, idx) => (
                        <li key={idx}><CheckCircle2 size={16} aria-hidden="true" /><span>{item}</span></li>
                      ))}
                    </ul>
                  ) : <p className="hg-cat-note">Nhà cung cấp chưa ghi rõ.</p>}
                </div>
                <div>
                  <h3 className="hg-cat-box__sub hg-cat-box__sub--no">Giá tour không bao gồm</h3>
                  {tour.exclusions.length ? (
                    <ul className="hg-cat-checks hg-cat-checks--1 hg-cat-checks--no">
                      {tour.exclusions.map((item, idx) => (
                        <li key={idx}><XCircle size={16} aria-hidden="true" /><span>{item}</span></li>
                      ))}
                    </ul>
                  ) : <p className="hg-cat-note">Nhà cung cấp chưa ghi rõ.</p>}
                </div>
              </div>
            </section>

            <section className="hg-cat-box" aria-label="Bình luận và đánh giá tham khảo">
              <div className="hg-cat-box__head">
                <h2>Bình luận &amp; Đánh giá tham khảo từ cộng đồng ({reviews.length})</h2>
                {reviews.length > 0 && (
                  <span className="hg-cat-tag hg-cat-tag--success">
                    {(reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length).toFixed(1)} / 5 ★
                  </span>
                )}
              </div>

              {user ? (
                <form onSubmit={submitTourReview} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, margin: '12px 0 18px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                    <strong style={{ fontSize: 14, color: '#0f172a' }}>Viết đánh giá của bạn</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button key={s} type="button" onClick={() => setNewRating(s)} aria-label={`${s} sao`} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 20, color: s <= newRating ? '#f59e0b' : '#cbd5e1', padding: '0 2px' }}>★</button>
                      ))}
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#334155', marginLeft: 4 }}>{newRating}/5</span>
                    </div>
                  </div>
                  <textarea rows={3} value={newComment} onChange={(e) => setNewComment(e.target.value)} maxLength={2000} placeholder="Chia sẻ trải nghiệm hành trình, hướng dẫn viên, lịch trình của tour (tối thiểu 10 ký tự)..." style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 14, marginBottom: 8 }} />
                  {reviewErr && <p role="alert" style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>{reviewErr}</p>}
                  {reviewMsg && <p role="status" style={{ color: '#047857', fontSize: 13, marginBottom: 8 }}>{reviewMsg}</p>}
                  <button type="submit" className="hg-cat-btn hg-cat-btn--cta" disabled={submittingReview}>{submittingReview ? 'Đang gửi…' : 'Gửi đánh giá'}</button>
                </form>
              ) : (
                <p className="hg-cat-note" style={{ margin: '8px 0 14px' }}>
                  <Link to="/login" style={{ textDecoration: 'underline', fontWeight: 600 }}>Đăng nhập</Link> để chia sẻ đánh giá cho tour này.
                </p>
              )}

              {reviews.length === 0 ? (
                <p className="hg-cat-note">Chưa có đánh giá công khai nào cho tour này.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {reviews.map((rev) => (
                    <article key={rev.id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, background: '#fff' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ width: 32, height: 32, borderRadius: '50%', background: '#0f172a', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13 }}>
                            {(rev.userName || '?').trim().charAt(0).toUpperCase()}
                          </span>
                          <div>
                            <strong style={{ display: 'block', fontSize: 14, color: '#0f172a' }}>{rev.userName}</strong>
                            <small style={{ color: '#64748b' }}>{new Date(rev.createdAt).toLocaleDateString('vi-VN')}</small>
                          </div>
                        </div>
                        <span className="hg-cat-tag hg-cat-tag--success">{Number(rev.rating).toFixed(1)}/5 ★</span>
                      </div>
                      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#334155' }}>{rev.comment}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="hg-cat-aside" aria-label="Đặt tour">
            <div className="hg-cat-box">
              <span className="hg-cat-price__label">Giá tour trọn gói</span>
              <p className="hg-cat-bigprice">
                {new Intl.NumberFormat('vi-VN').format(tour.priceVND)} ₫ <small>/ khách</small>
              </p>

              <p className="hg-cat-notice hg-cat-notice--spaced">
                <Info size={16} aria-hidden="true" />
                <span>
                  <strong>Chế độ thử nghiệm:</strong> đơn đặt được mô phỏng và xác nhận trong hệ thống nghiên cứu HuGo Travel, chưa thu tiền.
                </span>
              </p>

              <div className="hg-cat-stack hg-cat-stack--tight">
                <button
                  type="button"
                  onClick={() => {
                    void track({ itemId: tour.id, itemType: 'tour', eventType: 'CLICK', uiSurface: 'booking_modal' });
                    openBooking({
                      serviceType: 'tour',
                      serviceId: tour.id,
                      serviceName: tour.title,
                      unitPrice: tour.priceVND,
                    });
                  }}
                  className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg hg-cat-btn--block"
                >
                  Đặt giữ chỗ ngay
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/tour-planner', { state: { templateTour: tour } })}
                  className="hg-cat-btn hg-cat-btn--outline hg-cat-btn--block"
                >
                  <span>Sao chép &amp; tự sửa lịch trình</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowExportModal(true)}
                  className="hg-cat-btn hg-cat-btn--ghost hg-cat-btn--block"
                >
                  <Download size={16} aria-hidden="true" />
                  <span>Tải lịch trình chi tiết (PDF / HTML)</span>
                </button>
              </div>

              <hr className="hg-cat-divider hg-cat-divider--spaced" />
              <dl className="hg-cat-kv">
                <div><dt>Thời lượng</dt><dd>{tour.durationDays} ngày {tour.durationNights} đêm</dd></div>
                <div><dt>Điểm đến</dt><dd>{tour.destinationCity}</dd></div>
                <div><dt>Theo dõi đơn</dt><dd>Trong lịch sử tài khoản</dd></div>
                <div><dt>Thanh toán</dt><dd>Chưa xử lý thanh toán (MVP)</dd></div>
              </dl>
            </div>
          </aside>
        </div>
      </div>
      {showExportModal && (
        <ItineraryExportModal
          doc={fromTourPackage(tour, user?.fullName)}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
};
