import {HotelPublicDetail} from './HotelPublicDetail';
import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { 
  MapPin, 
  Clock, 
  Star, 
  ShieldCheck, 
  Heart, 
  Share2, 
  Check, 
  Calendar, 
  Users, 
  MessageSquare, 
  Info,
  Plus,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { Place, Review } from '../types';
import { PlaceService } from '../services/placeService';
import { BookingService } from '../services/bookingService';
import { DetailGallery, DetailMobileBar, RatingInline } from '../components/detail/DetailParts';
import { formatCurrencyVND } from '../utils/formatters';
import { useFavorites } from '../context/FavoritesContext';
import { useBooking } from '../context/BookingContext';
import { useTelemetry } from '../context/TelemetryContext';
import { useTelemetryView } from '../hooks/useTelemetryView';
import { useAuth } from '../context/AuthContext';
import { Booking } from '../types';
import {ReviewInsightsPanel} from '../components/common/ReviewInsightsPanel';
import {api} from '../services/api';
import {CatalogBreadcrumb,CatalogState,catalogErrorText} from '../components/explore/CatalogPageFilters';
import '../styles/hg-catalog.css';
import {PromoPanel} from '../components/promo/PromoPanel';
import { openHuGoChat } from '../components/hugo-local-ai/openChat';

export const PlaceDetailPage: React.FC = () => {
 const {id}=useParams();const enabled=import.meta.env.VITE_HOTEL_DOMAIN_ENABLED==='true';
 const explicit=new URLSearchParams(window.location.search).get('hotel')==='1'||window.location.pathname.startsWith('/hotels/');
 const catalog=new URLSearchParams(window.location.search).get('catalog')==='1';
 const [native,setNative]=useState<boolean|null>(null);
 useEffect(()=>{if(!enabled||explicit||catalog)return;const c=new AbortController();setNative(null);void api.get('/hotels/'+id,{signal:c.signal}).then(()=>{if(!c.signal.aborted)setNative(true);}).catch(e=>{if(!c.signal.aborted)setNative(e.code!=='HOTEL_NOT_FOUND');});return()=>c.abort();},[id,enabled,explicit,catalog]);
 if(enabled&&!explicit&&!catalog&&native===null)return <div className="pt-28 pb-16 text-center" role="status">Đang kiểm tra thông tin nơi lưu trú…</div>;
 return enabled&&!catalog&&(explicit||native)?<HotelPublicDetail/>:<LegacyPlaceDetailPage/>;
};
const LegacyPlaceDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const recommendationRequestId = searchParams.get('recommendationRequestId') || undefined;
  const [place, setPlace] = useState<Place | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewLoadError, setReviewLoadError] = useState(false);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [similarPlaces, setSimilarPlaces] = useState<Place[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'itinerary' | 'inclusions' | 'policies' | 'reviews'>(()=>new URLSearchParams(window.location.search).get('tab')==='reviews'?'reviews':'overview');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);

  // Booking Card State
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);

  // New Review Form State
  const [newReviewScore, setNewReviewScore] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');
  const [analysisConsent,setAnalysisConsent]=useState(false),[editingReviewId,setEditingReviewId]=useState<string>(),[reviewRevision,setReviewRevision]=useState(0),[reportReasons,setReportReasons]=useState<Record<string,string>>({});
  const [selectedReviewBooking, setSelectedReviewBooking] = useState('');
  const [eligibleReviewBookings, setEligibleReviewBookings] = useState<Booking[]>([]);
  const [myReviewIds, setMyReviewIds] = useState<Set<string>>(new Set());
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSuccessMsg, setReviewSuccessMsg] = useState('');
  const [reviewErrorMsg, setReviewErrorMsg] = useState('');

  const { toggleFavorite, isFavorite, isPending } = useFavorites();
  const { openBooking } = useBooking();
  const { track } = useTelemetry();
  const { user } = useAuth();
  const telemetryItemType = place?.category === 'hotel' || place?.category === 'restaurant' ? place.category : 'place';
  const viewRef = useTelemetryView(!loading ? place?.id : undefined, telemetryItemType, 'place_detail');

  useEffect(() => {
    window.scrollTo(0, 0);
    let active = true;
    setLoading(true);
    setLoadError('');
    setPlace(null);
    setReviews([]);
    setSimilarPlaces([]);
    setEligibleReviewBookings([]);
    setMyReviewIds(new Set());
    setSelectedReviewBooking('');
    setReviewLoadError(false);
    setReviewsLoading(true);

    // A slow or unavailable account service must not block the public details.
    void PlaceService.getPlaceById(id || 'p-danang-hoian').then(placeData => {
      if (!active) return;
      setPlace(placeData);
      setLoading(false);
      void PlaceService.getReviews(placeData.id).then(items => {
        if (active) setReviews(items);
      }).catch(() => { if (active) setReviewLoadError(true); })
        .finally(() => { if (active) setReviewsLoading(false); });
      void PlaceService.getPlaces({ category: placeData.category }).then(items => {
        if (active) setSimilarPlaces(items.filter(p => p.id !== placeData.id).slice(0, 3));
      }).catch(() => { if (active) setSimilarPlaces([]); });
      if (user) {
        // Without the review history, do not suggest possibly reviewed bookings.
        void Promise.allSettled([BookingService.getBookings(), PlaceService.getMyReviews()])
          .then(([bookings, mine]) => {
            if (!active || mine.status !== 'fulfilled') return;
            setMyReviewIds(new Set(mine.value.map(review => review.id)));
            if (bookings.status !== 'fulfilled') return;
            const reviewed = new Set(mine.value.map(review => review.bookingId));
            setEligibleReviewBookings(bookings.value.filter(booking =>
              booking.bookingStatus === 'COMPLETED' && booking.placeId === placeData.id && !reviewed.has(booking.id)));
          });
      }
    }).catch(err => {
      if (!active) return;
      setLoadError(/không tìm thấy|không tồn tại/i.test(String(err?.message || '')) ? 'NOT_FOUND' : catalogErrorText(err, 'Chưa tải được thông tin địa điểm. Vui lòng thử lại sau ít phút.'));
      setLoading(false);
    });
    return () => { active = false; };
  }, [id, user?.id, retry]);
  useEffect(()=>{if(!loading&&activeTab==='reviews'&&/^#review-[0-9a-f-]{36}$/i.test(window.location.hash))document.getElementById(window.location.hash.slice(1))?.scrollIntoView({block:'center'});},[loading,activeTab,reviews]);

  if (loading || !place) {
    return (
      <div className="hg-cat hg-collection hg-destination hg-dt">
        <div className="hg-container hg-cat-main">
          <CatalogBreadcrumb items={[{ label: 'Trang chủ', to: '/' }, { label: 'Khám phá', to: '/explore' }, { label: 'Chi tiết' }]} />
          {loading ? (
            <div role="status">
              <span className="hg-cat-sr">Đang tải thông tin hành trình...</span>
              <div className="hg-cat-skelhead" aria-hidden="true">
                <span className="hg-cat-skel" />
                <span className="hg-cat-skel" />
              </div>
              <div className="hg-cat-gallery" aria-hidden="true">
                <figure><span className="hg-cat-skel hg-cat-skel--fill" /></figure>
                <figure><span className="hg-cat-skel hg-cat-skel--fill" /></figure>
                <figure><span className="hg-cat-skel hg-cat-skel--fill" /></figure>
              </div>
            </div>
          ) : loadError === 'NOT_FOUND' ? (
            <CatalogState
              role="status"
              icon={<MapPin size={32} aria-hidden="true" />}
              title="Không tìm thấy địa điểm"
              text="Địa điểm không tồn tại hoặc đã tạm ngừng hiển thị."
              actions={<Link to="/explore" className="hg-cat-btn hg-cat-btn--outline">Khám phá dịch vụ khác</Link>}
            />
          ) : (
            <CatalogState
              role="alert"
              tone="error"
              title="Chưa tải được thông tin địa điểm"
              text={loadError || 'Kết nối tới máy chủ chưa ổn định. Vui lòng thử lại sau ít phút.'}
              actions={<>
                <button type="button" className="hg-cat-btn hg-cat-btn--outline" onClick={() => setRetry((v) => v + 1)}>Thử lại</button>
                <Link to="/explore" className="hg-cat-btn hg-cat-btn--ghost">Về trang Khám phá</Link>
              </>}
            />
          )}
        </div>
      </div>
    );
  }

  const unitPrice = place.priceFrom;
  const totalPrice = unitPrice * adults + unitPrice * 0.7 * children;
  const favorited = isFavorite(place.id);

  const handleBookingClick = () => {
    if(place.isDemo||place.priceFrom==null)return;
    if (place.category !== 'hotel' && place.category !== 'restaurant') { navigate('/tours'); return; }
    // Khách sạn: backend tính giá theo phòng/đêm và chỉ nhận đặt qua luồng chọn phòng (T035 mục 4),
    // đường đặt chung trả 409 → chuyển sang trang chọn phòng nếu module khách sạn bật, không thì hỏi HuGo.
    if (place.category === 'hotel') {
      void track({ itemId: place.id, itemType: telemetryItemType, eventType: 'CLICK', uiSurface: 'booking_modal', requestId: recommendationRequestId });
      if (import.meta.env.VITE_HOTEL_DOMAIN_ENABLED === 'true') navigate(`/hotels/${place.id}?hotel=1`);
      else openHuGoChat(`Khách sạn ${place.name} còn phòng ngày ${selectedDate || 'gần nhất'} không?`);
      return;
    }
    void track({ itemId: place.id, itemType: telemetryItemType, eventType: 'CLICK', uiSurface: 'booking_modal', requestId: recommendationRequestId });
    openBooking({
      serviceType: place.category as any,
      serviceId: place.id,
      serviceName: place.name,
      unitPrice: place.priceFrom,
      initialDate: selectedDate,
      preview: { location: place.address || place.city },
      imageUrl: place.heroImage,
      recommendationRequestId,
    });
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newReviewComment.trim()) return;

    setSubmittingReview(true);
    setReviewErrorMsg('');
    try {
      const added = await (editingReviewId?PlaceService.updateReview(editingReviewId, {rating:newReviewScore,comment:newReviewComment,analysisConsent:analysisConsent?'REVIEW_INSIGHTS_V1':'DECLINED'}):PlaceService.addReview(place.id, {
        bookingId: selectedReviewBooking || undefined,
        rating: newReviewScore,
        comment: newReviewComment,
        analysisConsent:analysisConsent?'REVIEW_INSIGHTS_V1':'DECLINED',
      }));

      setReviews((current) => editingReviewId?current.map(r=>r.id===editingReviewId?added:r):[added, ...current]);
      setEditingReviewId(undefined);setAnalysisConsent(false);setReviewRevision(v=>v+1);
      setMyReviewIds((current) => new Set(current).add(added.id));
      if (selectedReviewBooking) {
        setEligibleReviewBookings((current) => current.filter((booking) => booking.id !== selectedReviewBooking));
      }
      setReviewSuccessMsg(added.verificationStatus === 'VERIFIED'
        ? 'Đánh giá xác thực từ booking hoàn thành đã được ghi nhận.'
        : 'Đánh giá đã được ghi nhận là chưa xác thực.');
      setNewReviewComment('');
      setSelectedReviewBooking('');

      // Refresh place stats
      const updated = await PlaceService.getPlaceById(place.id);
      setPlace(updated);
    } catch (e: any) {
      setReviewErrorMsg(/^(?:REVIEW_|INVALID_REVIEW)/.test(e?.code||'')?e.message:'Không thể gửi đánh giá. Hãy kiểm tra nội dung hoặc sửa đánh giá đang có.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleAddToItinerary = () => {
    const plannerDestination = `/tour-planner?mandatoryPlaceId=${encodeURIComponent(place.id)}`;
    void track({
      itemId: place.id,
      itemType: telemetryItemType,
      eventType: 'CLICK',
      uiSurface: 'place_detail',
      requestId: recommendationRequestId,
    });
    if (!user) {
      navigate('/login', { state: { from: plannerDestination } });
      return;
    }
    navigate(plannerDestination);
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!window.confirm('Xóa đánh giá này?')) return;
    try {
      await PlaceService.deleteReview(reviewId);setReviewRevision(v=>v+1);
      setReviews((current) => current.filter((review) => review.id !== reviewId));
      setMyReviewIds((current) => { const next = new Set(current); next.delete(reviewId); return next; });
      const updated = await PlaceService.getPlaceById(place.id);
      setPlace(updated);
    } catch (e: any) {
      setReviewErrorMsg(e?.response?.data?.message || 'Không thể xóa đánh giá.');
    }
  };


  const bookable = place.category === 'hotel' || place.category === 'restaurant';
  const hasPrice = unitPrice != null && unitPrice > 0;
  const priceText = hasPrice ? formatCurrencyVND(unitPrice) : 'Chưa có giá';
  const isHotel = place.category === 'hotel';
  const hotelModuleOn = import.meta.env.VITE_HOTEL_DOMAIN_ENABLED === 'true';
  const priceUnit = isHotel ? '/ phòng / đêm' : '/ khách';
  const categoryCrumb = place.category === 'hotel'
    ? { label: 'Khách sạn', to: '/hotels' }
    : place.category === 'restaurant'
      ? { label: 'Nhà hàng', to: '/restaurants' }
      : { label: 'Khám phá', to: '/explore' };
  const kindLabel = place.category === 'hotel' ? 'Khách sạn' : place.category === 'restaurant' ? 'Nhà hàng' : 'Điểm tham quan';
  const dateLabel = place.category === 'hotel' ? 'Ngày nhận phòng' : 'Ngày đặt bàn';
  const ctaLabel = place.isDemo ? 'Chưa nhận đặt chỗ' : place.priceFrom == null ? 'Chưa có giá xác minh' : place.category === 'hotel' ? (hotelModuleOn ? 'Xem phòng & đặt' : 'Hỏi phòng trống') : 'Đặt bàn';
  const bookDisabled = place.isDemo || place.priceFrom == null;
  const gallery = Array.from(new Set([place.heroImage, ...(place.galleryImages ?? [])].filter(Boolean))) as string[];
  const hasItinerary = !!place.itinerary && place.itinerary.length > 0;
  const tabs = [
    { id: 'overview', label: 'Tổng quan' },
    ...(hasItinerary ? [{ id: 'itinerary', label: 'Lịch trình' }] : []),
    { id: 'inclusions', label: place.category === 'hotel' ? 'Tiện nghi' : 'Dịch vụ' },
    { id: 'policies', label: 'Chính sách' },
    { id: 'reviews', label: reviewsLoading || reviewLoadError ? 'Đánh giá' : `Đánh giá (${reviews.length})` },
  ];

  return (
    <div className="hg-cat hg-collection hg-destination hg-dt">
      <div className="hg-container hg-cat-main">
        <CatalogBreadcrumb items={[{ label: 'Trang chủ', to: '/' }, categoryCrumb, { label: place.name }]} />

        <header className="hg-dt-head">
          <div className="hg-dt-head__text">
            <p className="hg-eyebrow hg-dt-kicker">{kindLabel}{(place.city || place.province) ? ` · ${place.city || place.province}` : ''}</p>
            <h1 className="hg-dt-title">{place.name}</h1>
            <div className="hg-dt-meta">
              <RatingInline rating={place.rating} reviewCount={place.reviewCount} />
              {(place.address || place.province) && (
                <span><MapPin size={16} aria-hidden="true" />{place.address || place.province}</span>
              )}
              {place.duration && <span><Clock size={16} aria-hidden="true" />{place.duration}</span>}
            </div>
          </div>
          <div className="hg-dt-actions">
            <button
              type="button"
              data-testid="add-place-to-itinerary"
              onClick={handleAddToItinerary}
              className="hg-cat-btn hg-cat-btn--outline"
            >
              <Plus size={16} aria-hidden="true" />
              <span>Thêm vào lịch trình</span>
            </button>
            <button
              type="button"
              data-testid="place-favorite"
              aria-pressed={favorited}
              disabled={isPending(place.id)}
              onClick={() => toggleFavorite(place, 'place_detail', recommendationRequestId)}
              className="hg-cat-btn hg-cat-btn--ghost hg-cat-like"
            >
              <Heart size={16} aria-hidden="true" />
              <span>{favorited ? 'Đã lưu' : 'Lưu'}</span>
            </button>
            <button
              type="button"
              aria-label="Chia sẻ liên kết"
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href);
                alert('Đã sao chép liên kết chia sẻ vào khay nhớ tạm!');
              }}
              className="hg-cat-btn hg-cat-btn--ghost"
            >
              <Share2 size={16} aria-hidden="true" />
              <span className="hg-dt-hide-sm">Chia sẻ</span>
            </button>
          </div>
        </header>

        <DetailGallery images={gallery} title={place.name} viewRef={viewRef} />
        {/* Điện thoại: cột đặt chỗ nằm cuối trang nên hiện khung ưu đãi ngay dưới ảnh */}
        <PromoPanel placeId={place.id} className="hg-promo-panel--top" />

        <div className="hg-dt-layout">
          <div className="hg-dt-main">
            <div className="hg-dt-tabs" role="tablist" aria-label="Thông tin chi tiết">
              {tabs.map((tab) => (
                <button
                  type="button"
                  role="tab"
                  key={tab.id}
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === 'overview' && (
              <section className="hg-dt-section" role="tabpanel" aria-label="Tổng quan">
                <p className="hg-dt-lead">{place.description || place.summary || 'Nhà cung cấp chưa cập nhật mô tả.'}</p>
                {place.highlights.length > 0 && (
                  <>
                    <h2 className="hg-dt-h2">Điểm nổi bật</h2>
                    <ul className="hg-dt-checks">
                      {place.highlights.map((h, i) => (
                        <li key={i}><Check size={18} aria-hidden="true" /><span>{h}</span></li>
                      ))}
                    </ul>
                  </>
                )}
                <Link to={'/assistant?listing=' + encodeURIComponent(place.id)} className="hg-dt-ask">
                  <Sparkles size={18} aria-hidden="true" />
                  <span>Hỏi trợ lý HuGo về {kindLabel.toLowerCase()} này</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </section>
            )}

            {activeTab === 'itinerary' && (
              <section className="hg-dt-section" role="tabpanel" aria-label="Lịch trình">
                {hasItinerary ? (
                  <ol className="hg-cat-days hg-cat-days--spaced">
                    {place.itinerary!.map((step) => (
                      <li key={step.day} className="hg-cat-day">
                        <span className="hg-cat-day__num">{step.day}</span>
                        <div>
                          <h3>{step.title}</h3>
                          <p>{step.desc}</p>
                          {step.image && (
                            <div className="hg-cat-day__img">
                              <img src={step.image} alt={step.title} loading="lazy" decoding="async" />
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="hg-cat-note">Lịch trình chi tiết sẽ được gửi kèm hợp đồng du lịch.</p>
                )}
              </section>
            )}

            {activeTab === 'inclusions' && (
              <section className="hg-dt-section" role="tabpanel" aria-label="Dịch vụ">
                <h2 className="hg-dt-h2">Đã bao gồm</h2>
                {place.amenities.length > 0 ? (
                  <ul className="hg-dt-checks">
                    {place.amenities.map((item, idx) => (
                      <li key={idx}><Check size={18} aria-hidden="true" /><span>{item}</span></li>
                    ))}
                  </ul>
                ) : <p className="hg-cat-note">Nhà cung cấp chưa cung cấp danh sách dịch vụ.</p>}

                <h2 className="hg-dt-h2">Chưa bao gồm</h2>
                <ul className="hg-dt-bullets">
                  <li>Chi phí cá nhân ngoài chương trình (giặt là, đồ uống mini bar)</li>
                  <li>Tiền bồi dưỡng (tip) cho tài xế và hướng dẫn viên (tùy tâm)</li>
                  <li>Thuế VAT (nếu xuất hóa đơn đỏ công ty)</li>
                </ul>
              </section>
            )}

            {activeTab === 'policies' && (
              <section className="hg-dt-section" role="tabpanel" aria-label="Chính sách">
                <div className="hg-dt-policy">
                  <div>
                    <h3>Theo dõi và hủy đơn</h3>
                    <p>Bạn có thể hủy đơn đang chờ hoặc đã xác nhận trong lịch sử. Hệ thống MVP chưa xử lý thanh toán hay hoàn tiền.</p>
                  </div>
                  <div>
                    <h3>Trẻ em</h3>
                    <p>Người lớn tính đơn giá, trẻ em giảm 30%. Số tiền xác nhận lấy từ máy chủ khi tạo đơn.</p>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'reviews' && (
              <section className="hg-dt-section hg-dt-reviews" role="tabpanel" aria-label="Đánh giá">
                <div className="hg-dt-reviews__head">
                  <h2 className="hg-dt-h2">Đánh giá của khách</h2>
                  <RatingInline rating={place.rating} reviewCount={place.reviewCount} />
                </div>

                {reviewSuccessMsg && (
                  <p className="hg-cat-notice hg-cat-notice--success">
                    <ShieldCheck size={16} aria-hidden="true" />
                    <span>{reviewSuccessMsg}</span>
                  </p>
                )}
                {reviewErrorMsg && (
                  <p role="alert" className="hg-cat-notice hg-cat-notice--error">
                    <Info size={16} aria-hidden="true" />
                    <span>{reviewErrorMsg}</span>
                  </p>
                )}

                <ReviewInsightsPanel placeId={place.id} revision={reviewRevision}/>

                {reviewsLoading ? <p role="status">Đang tải đánh giá…</p> : reviewLoadError ? (
                  <p role="status">Chưa tải được đánh giá. <button className="hg-cat-link" onClick={() => setRetry(n => n + 1)}>Thử lại</button></p>
                ) : reviews.length === 0 ? (
                  <p className="hg-cat-note">Chưa có đánh giá nào.</p>
                ) : (
                  <div className="hg-dt-reviewlist">
                    {reviews.map((rev) => (
                      <div key={rev.id} id={'review-'+rev.id} className="hg-cat-review">
                        <div className="hg-cat-review__head">
                          <div className="hg-cat-review__who">
                            <span className="hg-cat-avatar">
                              {rev.userAvatar ? <img src={rev.userAvatar} alt="" /> : (rev.userName || 'K').trim().charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <p className="hg-cat-review__name">{rev.userName}</p>
                              <div className="hg-cat-review__sub">
                                <span>{new Date(rev.createdAt).toLocaleDateString('vi-VN')}</span>
                                {rev.verificationStatus === 'VERIFIED' ? (
                                  <span data-testid="verified-review">
                                    <ShieldCheck size={14} aria-hidden="true" /> Đã xác thực booking
                                  </span>
                                ) : <span>Chưa xác thực</span>}
                              </div>
                            </div>
                          </div>
                          <span className="hg-cat-stars" role="img" aria-label={`${Math.round(rev.rating)} trên 5 sao`}>
                            {[...Array(Math.round(rev.rating))].map((_, i) => (
                              <Star key={i} size={16} aria-hidden="true" />
                            ))}
                          </span>
                        </div>
                        <p className="hg-cat-review__body">{rev.comment}</p>
                        {(user || myReviewIds.has(rev.id)) && (
                          <div className="hg-cat-review__tools">
                            {user&&<>
                              <select aria-label="Lý do báo cáo đánh giá" className="hg-cat-select" value={reportReasons[rev.id]||'SPAM'} onChange={e=>setReportReasons(v=>({...v,[rev.id]:e.target.value}))}>
                                <option value="SPAM">Spam</option>
                                <option value="ABUSE">Nội dung không phù hợp</option>
                                <option value="PRIVACY">Thông tin riêng tư</option>
                                <option value="MISLEADING">Thông tin gây hiểu nhầm</option>
                              </select>
                              <button type="button" className="hg-cat-link" onClick={async()=>{try{await api.post('/reviews/'+rev.id+'/report',{reason:reportReasons[rev.id]||'SPAM'});setReviewSuccessMsg('Đã gửi báo cáo để quản trị viên kiểm tra.');}catch{setReviewErrorMsg('Chưa gửi được báo cáo.');}}}>Báo cáo đánh giá</button>
                            </>}
                            {myReviewIds.has(rev.id)&&<button type="button" className="hg-cat-link" onClick={()=>{setEditingReviewId(rev.id);setNewReviewScore(rev.rating);setNewReviewComment(rev.comment);setAnalysisConsent(false);}}>Sửa đánh giá</button>}
                            {myReviewIds.has(rev.id) && (
                              <button type="button" onClick={() => handleDeleteReview(rev.id)} className="hg-cat-link hg-cat-link--danger">
                                Xóa đánh giá
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <form aria-label="Đánh giá dịch vụ" onSubmit={handleAddReview} className="hg-dt-form hg-cat-form">
                  <h3 className="hg-dt-h3">
                    <MessageSquare size={18} aria-hidden="true" />
                    {editingReviewId ? 'Sửa đánh giá của bạn' : 'Viết đánh giá'}
                  </h3>
                  {!user && <p className="hg-cat-note">Đăng nhập để gửi đánh giá.</p>}
                  <div className="hg-cat-form__grid">
                    <label className="hg-cat-field">
                      <span>Đơn đã hoàn thành (không bắt buộc)</span>
                      <select
                        disabled={!!editingReviewId} data-testid="review-booking"
                        value={selectedReviewBooking}
                        onChange={(e) => setSelectedReviewBooking(e.target.value)}
                        className="hg-cat-select"
                      >
                        <option value="">Không gắn đơn — đánh giá chưa xác thực</option>
                        {eligibleReviewBookings.map((booking) => (
                          <option key={booking.id} value={booking.id}>{booking.bookingCode} — {booking.serviceName}</option>
                        ))}
                      </select>
                    </label>
                    <div className="hg-cat-field">
                      <label htmlFor="review-rating">Số sao</label>
                      <select
                        id="review-rating"
                        value={newReviewScore}
                        onChange={(e) => setNewReviewScore(Number(e.target.value))}
                        className="hg-cat-select"
                      >
                        <option value={5}>★★★★★ 5 sao (Tuyệt vời)</option>
                        <option value={4}>★★★★☆ 4 sao (Rất tốt)</option>
                        <option value={3}>★★★☆☆ 3 sao (Bình thường)</option>
                        <option value={2}>★★☆☆☆ 2 sao (Kém)</option>
                        <option value={1}>★☆☆☆☆ 1 sao (Rất tệ)</option>
                      </select>
                    </div>
                  </div>
                  <div className="hg-cat-field">
                    <label htmlFor="review-comment">Nội dung</label>
                    <textarea
                      id="review-comment"
                      rows={3}
                      required
                      minLength={10}
                      maxLength={2000}
                      value={newReviewComment}
                      onChange={(e) => setNewReviewComment(e.target.value)}
                      placeholder="Chia sẻ cảm nhận về chất lượng phục vụ, không gian, giá cả…"
                      className="hg-cat-textarea"
                    />
                  </div>
                  <label className="hg-cat-check">
                    <input type="checkbox" checked={analysisConsent} onChange={e=>setAnalysisConsent(e.target.checked)}/>
                    <span>Cho phép tổng hợp bình luận công khai này để tư vấn (không dùng thông tin riêng tư).</span>
                  </label>
                  <div>
                    <button
                      type="submit"
                      disabled={submittingReview || !user}
                      data-testid="review-submit"
                      className="hg-cat-btn hg-cat-btn--primary"
                    >
                      {submittingReview ? 'Đang gửi...' : 'Gửi đánh giá'}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </div>

          <aside className="hg-dt-aside" aria-label={bookable ? 'Đặt chỗ' : 'Thông tin tham quan'}>
            <PromoPanel placeId={place.id} className="hg-promo-panel--aside" />
            <div className="hg-dt-book" id="hg-dt-book">
              <div className={'hg-dt-book__price' + (hasPrice ? '' : ' is-empty')}>
                <span>{bookable ? 'Giá từ' : 'Vé tham khảo'}</span>
                <p>{priceText}{hasPrice && <small> {priceUnit}</small>}</p>
              </div>

              {bookable ? (
                <div className="hg-dt-book__form">
                  <label className="hg-cat-field">
                    <span><Calendar size={16} aria-hidden="true" />{dateLabel}</span>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="hg-cat-input"
                    />
                  </label>

                  {!isHotel && <div className="hg-dt-guests">
                    <div className="hg-cat-stepper">
                      <span>Người lớn</span>
                      <div>
                        <button type="button" aria-label="Giảm người lớn" disabled={adults<=1} onClick={() => setAdults(Math.max(1, adults - 1))}>−</button>
                        <b aria-live="polite">{adults}</b>
                        <button type="button" aria-label="Tăng người lớn" onClick={() => setAdults(adults + 1)}>+</button>
                      </div>
                    </div>
                    <div className="hg-cat-stepper">
                      <span>Trẻ em<small>Giảm 30%</small></span>
                      <div>
                        <button type="button" aria-label="Giảm trẻ em" disabled={children<=0} onClick={() => setChildren(Math.max(0, children - 1))}>−</button>
                        <b aria-live="polite">{children}</b>
                        <button type="button" aria-label="Tăng trẻ em" onClick={() => setChildren(children + 1)}>+</button>
                      </div>
                    </div>
                  </div>}

                  {!isHotel && <dl className="hg-dt-total">
                    <dt>Tạm tính</dt>
                    <dd>{unitPrice==null?'Chưa có giá':formatCurrencyVND(totalPrice)}</dd>
                  </dl>}

                  <button
                    type="button"
                    onClick={handleBookingClick}
                    disabled={bookDisabled}
                    className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg hg-cat-btn--block"
                  >
                    {ctaLabel}
                  </button>
                  <p className="hg-dt-book__note"><ShieldCheck size={16} aria-hidden="true" />{isHotel ? 'Giá theo phòng mỗi đêm · chọn hạng phòng ở bước sau' : 'Chưa thu tiền · theo dõi trong Đơn đặt chỗ'}</p>
                </div>
              ) : (
                <div className="hg-dt-book__form">
                  <dl className="hg-dt-kv">
                    {place.duration && <div><dt>Thời gian gợi ý</dt><dd>{place.duration}</dd></div>}
                    <div><dt>Khu vực</dt><dd>{place.province || place.city || '—'}</dd></div>
                  </dl>
                  <button type="button" onClick={handleAddToItinerary} className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg hg-cat-btn--block">
                    <Plus size={18} aria-hidden="true" />Thêm vào lịch trình
                  </button>
                  <Link to="/tours" className="hg-cat-btn hg-cat-btn--outline hg-cat-btn--block">Xem tour có thể đặt</Link>
                </div>
              )}
            </div>
          </aside>
        </div>

        {similarPlaces.length > 0 && (
          <section className="hg-dt-similar" aria-labelledby="similar-title">
            <div className="hg-dt-similar__head">
              <h2 id="similar-title" className="hg-cat-h2">Có thể bạn cũng thích</h2>
              <Link to={categoryCrumb.to} className="hg-cat-link">
                Xem tất cả <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            <div className="hg-cat-grid">
              {similarPlaces.map((sim) => (
                <Link key={sim.id} to={`/places/${sim.id}`} className="hg-cat-card">
                  <span className="hg-cat-card__media">
                    <img src={sim.heroImage} alt="" loading="lazy" decoding="async" onError={(e) => e.currentTarget.parentElement?.classList.add('hg-cat-imgfail')} />
                  </span>
                  <span className="hg-cat-card__body">
                    <span className="hg-cat-card__meta">
                      <span>
                        <Star size={14} aria-hidden="true" />
                        {Number.isFinite(sim.rating)&&sim.reviewCount>0?`${Number(sim.rating).toFixed(1)} (${sim.reviewCount})`:'Chưa có đánh giá'}
                      </span>
                      {sim.duration && <span><Clock size={14} aria-hidden="true" />{sim.duration}</span>}
                    </span>
                    <span className="hg-cat-card__title">{sim.name}</span>
                  </span>
                  <span className="hg-cat-card__foot">
                    {sim.priceFrom != null && sim.priceFrom > 0 ? (
                      <span className="hg-cat-price">
                        <span className="hg-cat-price__label">Giá từ</span>
                        <span className="hg-cat-price__value">{formatCurrencyVND(sim.priceFrom)}</span>
                      </span>
                    ) : <span className="hg-cat-price__label">{sim.province || sim.city}</span>}
                    <span className="hg-cat-link">Xem <ArrowRight size={16} aria-hidden="true" /></span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <DetailMobileBar label={bookable ? 'Giá từ' : 'Vé tham khảo'} price={priceText} unit={hasPrice ? priceUnit : undefined}>
        {bookable ? (
          <button type="button" onClick={handleBookingClick} disabled={bookDisabled} className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg">{ctaLabel}</button>
        ) : (
          <button type="button" onClick={handleAddToItinerary} className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg"><Plus size={18} aria-hidden="true" />Lịch trình</button>
        )}
      </DetailMobileBar>
    </div>
  );
};
