import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  MapPin,
  Plane,
  Plus,
  Sparkles,
  Star,
  Tag,
  UtensilsCrossed,
  Bed,
  BookOpen,
} from 'lucide-react';
import { DESTINATION_GUIDES, findDestinationGuide } from '../constants/destinationsData';
import { PlaceService } from '../services/placeService';
import { TourService } from '../services/tourService';
import { BlogService } from '../services/blogService';
import { BlogPost, Place, TourPackage } from '../types';
import { CatalogBreadcrumb } from '../components/explore/CatalogPageFilters';
import '../styles/hg-catalog.css';

type InfoTab = 'di-den' | 'di-lai' | 'an-uong' | 'mua-sam' | 'di-khi-nao';
type LeftSection = 'gioi-thieu' | 'diem-du-lich' | 'kinh-nghiem' | 'hinh-anh';

const INFO_TABS: { id: InfoTab; label: string; icon: React.ComponentType<any> }[] = [
  { id: 'di-den', label: 'Đi đến', icon: Plane },
  { id: 'di-lai', label: 'Đi lại', icon: Car },
  { id: 'an-uong', label: 'Ăn uống', icon: UtensilsCrossed },
  { id: 'mua-sam', label: 'Mua sắm', icon: Tag },
  { id: 'di-khi-nao', label: 'Đi khi nào', icon: Clock },
];

export const DestinationGuidePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const guide = findDestinationGuide(slug) || DESTINATION_GUIDES[0];

  const [activeSection, setActiveSection] = useState<LeftSection>('gioi-thieu');
  const [activeInfoTab, setActiveInfoTab] = useState<InfoTab>('an-uong');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [showAllPhotos, setShowAllPhotos] = useState(false);

  const [attractions, setAttractions] = useState<Place[]>([]);
  const [restaurants, setRestaurants] = useState<Place[]>([]);
  const [tours, setTours] = useState<TourPackage[]>([]);
  const [blogs, setBlogs] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo(0, 0);
    setPhotoIndex(0);
    setShowAllPhotos(false);
    setActiveSection('gioi-thieu');
    setLoading(true);

    Promise.all([
      PlaceService.getPage({ city: guide.cityQuery, category: 'attraction', limit: 50 })
        .then((r) => r.items)
        .catch(() => []),
      PlaceService.getPage({ city: guide.cityQuery, category: 'restaurant', limit: 50 })
        .then((r) => r.items)
        .catch(() => []),
      TourService.getTours({ city: guide.cityQuery }).catch(() => []),
      BlogService.getBlogs().catch(() => []),
    ])
      .then(([cityAttractions, cityRestaurants, cityTours, allBlogs]) => {
        setAttractions(cityAttractions);
        setRestaurants(cityRestaurants);
        setTours(cityTours);
        setBlogs(
          (allBlogs || []).filter((b) =>
            (b.destinationName || '').toLowerCase().includes(guide.name.toLowerCase()) ||
            guide.name.toLowerCase().includes((b.destinationName || '').toLowerCase())
          )
        );
      })
      .finally(() => setLoading(false));
  }, [guide.slug, guide.cityQuery, guide.name]);

  // Combine curated gallery with real photos from attractions/restaurants
  const allPhotos = [
    ...guide.gallery,
    ...attractions.slice(0, 4).map((a) => ({ url: a.heroImage, caption: a.name })),
  ].filter((img, idx, arr) => img.url && arr.findIndex((x) => x.url === img.url) === idx);

  const currentPhoto = allPhotos[photoIndex % Math.max(1, allPhotos.length)] || guide.gallery[0];

  const jumpTo = (sec: LeftSection, elementId: string) => {
    setActiveSection(sec);
    document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-white pt-20 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <CatalogBreadcrumb
            items={[
              { label: 'Trang chủ', to: '/' },
              { label: 'Khám phá điểm đến', to: '/explore' },
              { label: guide.name },
            ]}
          />
        </div>

        {/* Main 2-column Gody Destination Guide Layout (matching Image 4!) */}
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 items-start">
          {/* LEFT SIDEBAR: Signature Gody-style Black-Bordered Card with Orange Offset Shadow */}
          <aside className="lg:sticky lg:top-24 space-y-6">
            <div className="relative">
              {/* Orange offset shadow block */}
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-2 translate-y-2 rounded-sm bg-orange-400"
              />
              {/* Main white navigation box */}
              <div className="relative bg-white border-2 border-slate-900 rounded-sm pt-6 pb-2 px-5">
                <span className="absolute -top-4 left-4 bg-white px-2 text-xl font-extrabold text-slate-900 tracking-tight">
                  {guide.name}
                </span>

                <nav aria-label={`Mục lục du lịch ${guide.name}`} className="divide-y divide-slate-200">
                  {([
                    ['gioi-thieu', 'Giới thiệu', 'dest-intro'],
                    ['diem-du-lich', 'Điểm du lịch', 'dest-attractions'],
                    ['kinh-nghiem', 'Kinh nghiệm du lịch', 'dest-tips'],
                    ['hinh-anh', 'Hình ảnh', 'dest-gallery'],
                  ] as const).map(([key, label, targetId]) => {
                    const active = activeSection === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => jumpTo(key, targetId)}
                        className={`w-full flex items-center justify-between py-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                          active ? 'text-orange-500 font-bold' : 'text-slate-700 hover:text-orange-500'
                        }`}
                      >
                        <span>{label}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>

            {/* Quick companion links for this destination */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Công cụ cho chuyến đi {guide.name}
              </p>
              <button
                type="button"
                onClick={() => navigate('/tour-planner', { state: { templateTour: { destinationCity: guide.name, departureCity: 'Hà Nội', priceVND: 4000000 } } })}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-2.5 px-3 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Lên lịch trình đi {guide.name} bằng AI
              </button>
              <Link
                to={`/hotels/search?locationId=${encodeURIComponent(guide.locationId)}&rooms=${encodeURIComponent(JSON.stringify([{ adults: 2, childAges: [] }]))}&page=1`}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs py-2.5 px-3 transition-colors"
              >
                <Bed className="w-3.5 h-3.5 text-indigo-600" />
                Xem khách sạn tại {guide.name}
              </Link>
            </div>

            {/* Switch to other destinations quickly */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-bold text-slate-700 mb-2.5">Điểm đến khác tại Việt Nam</p>
              <div className="flex flex-wrap gap-1.5">
                {DESTINATION_GUIDES.map((d) => (
                  <Link
                    key={d.slug}
                    to={`/destinations/${d.slug}`}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      d.slug === guide.slug
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-orange-50 hover:text-orange-600'
                    }`}
                  >
                    {d.name}
                  </Link>
                ))}
              </div>
            </div>
          </aside>

          {/* RIGHT MAIN CONTENT (Exact Gody Image 4 Style) */}
          <main className="min-w-0 space-y-10">
            {/* Heading + 5 Iconic Horizontal Tabs */}
            <section id="dest-intro">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                  {guide.name}
                </h1>
                <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-orange-500" />
                  {guide.province} · Việt Nam
                </span>
              </div>

              {/* 5 Gody-style Tabs: Đi đến | Đi lại | Ăn uống | Mua sắm | Đi khi nào */}
              <div className="flex flex-wrap gap-2.5 mb-6" role="tablist" aria-label="Thông tin nhanh điểm đến">
                {INFO_TABS.map(({ id, label, icon: Icon }) => {
                  const active = activeInfoTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveInfoTab(id)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-white border-2 border-slate-900 text-slate-900 shadow-sm'
                          : 'bg-white border border-slate-200 text-slate-600 hover:border-orange-300 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-orange-500" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Destination Intro Paragraph */}
              <p className="text-[15px] leading-7 text-slate-800 font-medium mb-6">
                {guide.intro}
              </p>

              {/* Dynamic Panel for the 5 Tabs */}
              <div className="rounded-2xl border border-orange-100 bg-orange-50/40 p-5">
                {activeInfoTab === 'di-den' && (
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 mb-2 flex items-center gap-2">
                      <Plane className="w-4 h-4 text-orange-500" /> Cách đi đến {guide.name}
                    </h2>
                    <p className="text-sm text-slate-700 leading-relaxed">{guide.gettingThere}</p>
                  </div>
                )}
                {activeInfoTab === 'di-lai' && (
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 mb-2 flex items-center gap-2">
                      <Car className="w-4 h-4 text-orange-500" /> Đi lại tại {guide.name}
                    </h2>
                    <p className="text-sm text-slate-700 leading-relaxed">{guide.gettingAround}</p>
                  </div>
                )}
                {activeInfoTab === 'an-uong' && (
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 mb-2 flex items-center gap-2">
                      <UtensilsCrossed className="w-4 h-4 text-orange-500" /> Ăn uống &amp; Quán ngon nổi tiếng tại {guide.name}
                    </h2>
                    <p className="text-sm text-slate-700 leading-relaxed mb-4">{guide.foodIntro}</p>
                    {restaurants.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {restaurants.map((rest) => (
                          <Link
                            key={rest.id}
                            to={`/places/${rest.id}`}
                            className="flex items-start gap-3 p-3 rounded-xl bg-white border border-slate-200/90 hover:border-orange-400 transition-all"
                          >
                            <img
                              src={rest.heroImage}
                              alt={rest.name}
                              loading="lazy"
                              className="w-16 h-16 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 leading-snug">{rest.name}</div>
                              <div className="text-xs text-slate-500 mt-0.5 truncate">{rest.address || guide.name}</div>
                              <div className="text-xs text-amber-600 font-semibold mt-1 flex items-center gap-1">
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                {Number(rest.rating || 4.7).toFixed(1)} ({rest.reviewCount || 0} đánh giá)
                              </div>
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {activeInfoTab === 'mua-sam' && (
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 mb-2 flex items-center gap-2">
                      <Tag className="w-4 h-4 text-orange-500" /> Mua sắm &amp; Đặc sản làm quà tại {guide.name}
                    </h2>
                    <p className="text-sm text-slate-700 leading-relaxed">{guide.shopping}</p>
                  </div>
                )}
                {activeInfoTab === 'di-khi-nao' && (
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 mb-2 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-orange-500" /> Nên đi {guide.name} vào thời gian nào?
                    </h2>
                    <p className="text-sm text-slate-700 leading-relaxed">{guide.bestTime}</p>
                  </div>
                )}
              </div>
            </section>

            {/* Photo Gallery Section (matching Image 4 "Hình ảnh du lịch Đà Lạt") */}
            <section id="dest-gallery">
              <h2 className="text-2xl font-extrabold text-slate-900 mb-4">
                Hình ảnh du lịch {guide.name}
              </h2>
              <div className="relative rounded-2xl overflow-hidden bg-slate-100 shadow-sm border border-slate-200">
                <img
                  src={currentPhoto.url}
                  alt={currentPhoto.caption}
                  className="w-full h-[320px] sm:h-[400px] object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent px-5 py-4 flex items-end justify-between gap-4">
                  <p className="text-white text-sm font-semibold drop-shadow">{currentPhoto.caption}</p>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      aria-label="Ảnh trước"
                      onClick={() => setPhotoIndex((i) => (i - 1 + allPhotos.length) % allPhotos.length)}
                      className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-800 flex items-center justify-center shadow cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Ảnh tiếp theo"
                      onClick={() => setPhotoIndex((i) => (i + 1) % allPhotos.length)}
                      className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-800 flex items-center justify-center shadow cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAllPhotos((v) => !v)}
                      className="px-3.5 py-2 rounded-lg bg-white/95 hover:bg-white text-slate-900 text-xs font-bold shadow cursor-pointer"
                    >
                      {showAllPhotos ? 'Thu gọn' : `Xem tất cả ảnh (${allPhotos.length})`}
                    </button>
                  </div>
                </div>
              </div>

              {showAllPhotos && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">
                  {allPhotos.map((p, idx) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => setPhotoIndex(idx)}
                      className={`rounded-xl overflow-hidden border-2 text-left cursor-pointer ${
                        idx === photoIndex % allPhotos.length ? 'border-orange-500' : 'border-transparent'
                      }`}
                    >
                      <img src={p.url} alt={p.caption} className="w-full h-28 object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Tourist Attractions Section (Info-Only, NO prices, NO booking buttons!) */}
            <section id="dest-attractions">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    Điểm du lịch nổi bật tại {guide.name}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Các địa danh tham quan, thắng cảnh và điểm check-in được cộng đồng du lịch yêu thích để bạn tham khảo.
                  </p>
                </div>
                <span className="text-xs font-bold text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
                  {attractions.length} điểm tham quan
                </span>
              </div>

              {loading ? (
                <p className="text-sm text-slate-500">Đang tải danh sách điểm du lịch...</p>
              ) : attractions.length === 0 ? (
                <p className="text-sm text-slate-500">Đang cập nhật thêm các điểm tham quan tại {guide.name}.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {attractions.map((spot) => (
                    <article
                      key={spot.id}
                      className="rounded-2xl border border-slate-200 overflow-hidden bg-white hover:shadow-md transition-shadow flex flex-col"
                    >
                      <Link to={`/places/${spot.id}`} className="block relative h-44 bg-slate-100">
                        <img
                          src={spot.heroImage}
                          alt={spot.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-3 left-3 bg-slate-900/75 text-white text-[11px] font-bold px-2.5 py-1 rounded-full">
                          Điểm du lịch
                        </span>
                      </Link>
                      <div className="p-4 flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                          <span className="flex items-center gap-1 truncate">
                            <MapPin className="w-3.5 h-3.5 text-orange-500 flex-shrink-0" />
                            {spot.address || guide.name}
                          </span>
                          <span className="flex items-center gap-1 font-bold text-amber-600 flex-shrink-0">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {Number(spot.rating || 4.7).toFixed(1)}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-900 mb-1.5">
                          <Link to={`/places/${spot.id}`} className="hover:text-orange-600">
                            {spot.name}
                          </Link>
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mb-4">
                          {spot.summary}
                        </p>
                        <div className="mt-auto flex items-center gap-2 pt-3 border-t border-slate-100">
                          <Link
                            to={`/places/${spot.id}`}
                            className="flex-1 text-center py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                          >
                            Xem thông tin
                          </Link>
                          <Link
                            to={`/tour-planner?mandatoryPlaceId=${encodeURIComponent(spot.id)}`}
                            className="inline-flex items-center gap-1 py-2 px-3 rounded-xl border border-slate-300 hover:border-orange-400 hover:text-orange-600 text-slate-700 text-xs font-bold"
                          >
                            <Plus className="w-3.5 h-3.5" /> Lịch trình
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Travel Tips, Blogs & Sample Itineraries */}
            <section id="dest-tips" className="space-y-6">
              <div>
                <h2 className="text-2xl font-extrabold text-slate-900 mb-3">
                  Kinh nghiệm du lịch {guide.name}
                </h2>
                <ul className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                  {guide.tips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                      <Compass className="w-4 h-4 text-orange-500 mt-1 flex-shrink-0" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {tours.length > 0 && (
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 mb-3">
                    Lịch trình tham khảo tại {guide.name}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {tours.map((t) => (
                      <Link
                        key={t.id}
                        to={`/tours/${t.id}`}
                        className="flex items-center gap-3.5 p-3.5 rounded-2xl border border-slate-200 hover:border-orange-400 transition-all bg-white"
                      >
                        <img src={t.heroImage} alt={t.title} className="w-20 h-20 rounded-xl object-cover flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold text-orange-600">
                            {t.durationDays} ngày {t.durationNights} đêm · {t.itineraryDays.length} ngày chi tiết
                          </span>
                          <div className="text-sm font-bold text-slate-900 line-clamp-2 mt-0.5">{t.title}</div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 mt-1">
                            Xem lịch trình &amp; bản đồ <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {blogs.length > 0 && (
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 mb-3 flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-orange-500" />
                    Cẩm nang &amp; Bài viết chia sẻ về {guide.name}
                  </h3>
                  <div className="space-y-3">
                    {blogs.map((b) => (
                      <Link
                        key={b.id}
                        to={`/blog/${b.id}`}
                        className="flex items-start gap-4 p-4 rounded-2xl border border-slate-200 hover:border-orange-400 bg-white transition-all"
                      >
                        <img src={b.coverImage} alt={b.title} className="w-24 h-20 rounded-xl object-cover flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-extrabold text-slate-900">{b.title}</h4>
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{b.excerpt}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </main>
        </div>
      </div>
    </div>
  );
};
