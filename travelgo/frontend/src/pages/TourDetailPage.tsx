import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  Sparkles,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Info,
  Compass,
  Plane,
} from 'lucide-react';
import { TourService } from '../services/tourService';
import { TourPackage, Place } from '../types';
import { PlaceService } from '../services/placeService';
import { useBooking } from '../context/BookingContext';
import { useTelemetry } from '../context/TelemetryContext';
import { useTelemetryView } from '../hooks/useTelemetryView';
import {CatalogBreadcrumb,CatalogState,catalogErrorText} from '../components/explore/CatalogPageFilters';
import '../styles/hg-catalog.css';
import { DetailGallery, DetailMobileBar, RatingInline } from '../components/detail/DetailParts';
import { ItinerarySplitView } from '../components/itinerary/ItinerarySplitView';
import { ItineraryExportButton } from '../components/itinerary/ItineraryExportButton';
import { tourSplitDays } from '../components/itinerary/tourStops';
import { docFromTour } from '../utils/itineraryExport';

export const TourDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { openBooking } = useBooking();
  const { track } = useTelemetry();
  const [tour, setTour] = useState<TourPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeDay, setActiveDay] = useState<number | 'all'>('all');
  // Địa điểm thật cùng thành phố (catalog công khai) để ghép tên điểm trong lịch trình với toạ độ.
  const [cityPlaces, setCityPlaces] = useState<Place[]>([]);
  const viewRef = useTelemetryView(!loading ? tour?.id : undefined, 'tour', 'tour_detail');

  useEffect(() => {
    const city = tour?.destinationCity;
    if (!city) return;
    let active = true;
    PlaceService.getPage({ city, limit: 100 })
      .then((page) => { if (active) setCityPlaces(page.items); })
      .catch(() => { if (active) setCityPlaces([]); });
    return () => { active = false; };
  }, [tour?.destinationCity]);

  const splitDays = useMemo(() => (tour ? tourSplitDays(tour, cityPlaces) : []), [tour, cityPlaces]);
  useEffect(() => {
    if (tour && !loading && window.location.hash === '#lo-trinh') {
      document.getElementById('lo-trinh')?.scrollIntoView({block:'start'});
    }
  }, [tour, loading]);
  const mapCenter = useMemo(() => {
    const p = cityPlaces.find((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude) && (x.latitude || x.longitude));
    return p ? { lat: p.latitude, lon: p.longitude } : null;
  }, [cityPlaces]);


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

  const crumbs = (title?: string) => <CatalogBreadcrumb items={[{label:'Trang chủ',to:'/'},{label:'Tour du lịch',to:'/tours'},{label:title||'Chi tiết tour'}]}/>;

  if (loading) {
    return (
      <div className="hg-cat hg-collection hg-destination hg-dt">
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
      <div className="hg-cat hg-collection hg-destination hg-dt">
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

  const gallery = Array.from(new Set([tour.heroImage, ...(tour.galleryImages ?? [])].filter(Boolean))) as string[];
  const priceText = new Intl.NumberFormat('vi-VN').format(tour.priceVND) + ' ₫';
  const book = () => {
    void track({ itemId: tour.id, itemType: 'tour', eventType: 'CLICK', uiSurface: 'booking_modal' });
    openBooking({
      serviceType: 'tour',
      serviceId: tour.id,
      serviceName: tour.title,
      unitPrice: tour.priceVND,
      preview: { location: tour.destinationCity, duration: durationText },
    });
  };
  const durationText = `${tour.durationDays} ngày ${tour.durationNights} đêm`;

  return (
    <div className="hg-cat hg-collection hg-destination hg-dt">
      <div className="hg-container hg-cat-main">
        {crumbs(tour.title)}

        <header ref={viewRef} className="hg-dt-head">
          <div className="hg-dt-head__text">
            <p className="hg-eyebrow hg-dt-kicker">Tour · {tour.destinationCity}</p>
            <h1 className="hg-dt-title">{tour.title}</h1>
            <div className="hg-dt-meta">
              <RatingInline rating={tour.reviewCount > 0 ? tour.bayesianScore : null} reviewCount={tour.reviewCount} />
              <span><Clock size={16} aria-hidden="true" />{durationText}</span>
              <span><Plane size={16} aria-hidden="true" />Khởi hành từ {tour.departureCity}</span>
            </div>
          </div>
        </header>

        <DetailGallery images={gallery} title={tour.title} />

        <div className="hg-dt-layout">
          <div className="hg-dt-main">
            <section className="hg-dt-section" aria-labelledby="tour-about">
              <h2 id="tour-about" className="hg-dt-h2">Giới thiệu</h2>
              <p className="hg-dt-lead">{tour.description}</p>
              {tour.highlights.length > 0 && (
                <>
                  <h2 className="hg-dt-h2">Điểm nổi bật</h2>
                  <ul className="hg-dt-checks">
                    {tour.highlights.map((h, i) => (
                      <li key={i}><CheckCircle2 size={18} aria-hidden="true" /><span>{h}</span></li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section className="hg-dt-section" aria-labelledby="tour-days">
              <div className="hg-itin-headrow">
                <h2 id="tour-days" className="hg-dt-h2">Lộ trình · {tour.destinationCity}</h2>
                <ItineraryExportButton build={() => docFromTour(tour, Object.fromEntries(splitDays.map((d) => [d.day, d.stops.map((x) => x.title)])))} />
              </div>
              <div id="lo-trinh" style={{scrollMarginTop:'9rem'}} />
              <ItinerarySplitView
                days={splitDays}
                activeDay={activeDay}
                onActiveDayChange={setActiveDay}
                fallbackCenter={mapCenter}
                emptyDayText="Ngày này chưa gắn điểm cụ thể; xem mô tả ở trên."
              />
            </section>

            <section className="hg-dt-section" aria-labelledby="tour-incl">
              <h2 id="tour-incl" className="hg-dt-h2">Giá tour</h2>
              <div className="hg-dt-cols">
                <div>
                  <h3 className="hg-dt-h3">Đã bao gồm</h3>
                  {tour.inclusions.length ? (
                    <ul className="hg-dt-checks hg-dt-checks--1">
                      {tour.inclusions.map((item, idx) => (
                        <li key={idx}><CheckCircle2 size={18} aria-hidden="true" /><span>{item}</span></li>
                      ))}
                    </ul>
                  ) : <p className="hg-cat-note">Nhà cung cấp chưa ghi rõ.</p>}
                </div>
                <div>
                  <h3 className="hg-dt-h3">Chưa bao gồm</h3>
                  {tour.exclusions.length ? (
                    <ul className="hg-dt-checks hg-dt-checks--1 hg-dt-checks--no">
                      {tour.exclusions.map((item, idx) => (
                        <li key={idx}><XCircle size={18} aria-hidden="true" /><span>{item}</span></li>
                      ))}
                    </ul>
                  ) : <p className="hg-cat-note">Nhà cung cấp chưa ghi rõ.</p>}
                </div>
              </div>
            </section>
          </div>

          <aside className="hg-dt-aside" aria-label="Đặt tour">
            <div className="hg-dt-book">
              <div className="hg-dt-book__price">
                <span>Giá trọn gói</span>
                <p>{priceText}<small> / khách</small></p>
              </div>
              <div className="hg-dt-book__form">
                <dl className="hg-dt-kv">
                  <div><dt>Thời lượng</dt><dd>{durationText}</dd></div>
                  <div><dt>Khởi hành</dt><dd>{tour.departureCity}</dd></div>
                  <div><dt>Điểm đến</dt><dd>{tour.destinationCity}</dd></div>
                </dl>
                <button type="button" onClick={book} className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg hg-cat-btn--block">
                  Đặt giữ chỗ
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/tour-planner', { state: { templateTour: tour } })}
                  className="hg-cat-btn hg-cat-btn--outline hg-cat-btn--block"
                >
                  <span>Tự sửa lịch trình này</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
                <p className="hg-dt-book__note"><Info size={16} aria-hidden="true" />Chế độ thử nghiệm · chưa thu tiền</p>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <DetailMobileBar label="Giá trọn gói" price={priceText} unit="/ khách">
        <button type="button" onClick={book} className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg">Đặt giữ chỗ</button>
      </DetailMobileBar>
    </div>
  );
};
