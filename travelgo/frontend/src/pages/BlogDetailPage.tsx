import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { BlogService, BlogCommentItem } from '../services/blogService';
import { TourService } from '../services/tourService';
import { PlaceService } from '../services/placeService';
import { BlogPost, Place, TourPackage } from '../types';
import { DESTINATION_GUIDES } from '../constants/destinationsData';
import { useAuth } from '../context/AuthContext';
import {
  Heart,
  MapPin,
  Wallet,
  Clock,
  MessageSquare,
  Send,
  Compass,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Share2,
  CalendarDays,
  UtensilsCrossed,
  Sparkles,
  Bed,
  Info,
  Camera,
} from 'lucide-react';
import { formatDateVN } from '../utils/formatters';
import { CatalogBreadcrumb, CatalogState, catalogErrorText } from '../components/explore/CatalogPageFilters';
import { HotelGallery } from '../components/hotels/HotelGallery';
import '../styles/hg-catalog.css';

const initials = (name: string) => name.trim().split(/\s+/).slice(-1)[0]?.charAt(0).toUpperCase() || 'H';

function matchDestinationGuide(destinationName?: string) {
  if (!destinationName) return undefined;
  const norm = destinationName.toLowerCase();
  return DESTINATION_GUIDES.find(
    (g) =>
      norm.includes(g.name.toLowerCase()) ||
      g.name.toLowerCase().includes(norm) ||
      norm.includes(g.cityQuery.toLowerCase())
  );
}

export const BlogDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [blog, setBlog] = useState<BlogPost | null>(null);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [comments, setComments] = useState<BlogCommentItem[]>([]);
  const [relatedTours, setRelatedTours] = useState<TourPackage[]>([]);
  const [attractions, setAttractions] = useState<Place[]>([]);
  const [restaurants, setRestaurants] = useState<Place[]>([]);

  const [newCommentName, setNewCommentName] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [commentSuccess, setCommentSuccess] = useState('');
  const [shareToast, setShareToast] = useState('');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (user?.fullName && !newCommentName) {
      setNewCommentName(user.fullName);
    }
  }, [user?.fullName]);

  useEffect(() => {
    window.scrollTo(0, 0);
    const fetchBlog = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const data = await BlogService.getBlogById(id || 'b-1');
        setBlog(data);
        setLikesCount(data.likesCount);

        const city = data.destinationName || '';
        const guideMatch = matchDestinationGuide(city);
        const cityQuery = guideMatch?.cityQuery || city;

        const [loadedComments, cityTours, cityAttractions, cityRestaurants] = await Promise.all([
          BlogService.getComments(data.id).catch(() => []),
          cityQuery ? TourService.getTours({ city: cityQuery }).catch(() => []) : Promise.resolve([]),
          cityQuery
            ? PlaceService.getPage({ city: cityQuery, category: 'attraction', limit: 6 })
                .then((r) => r.items)
                .catch(() => [])
            : Promise.resolve([]),
          cityQuery
            ? PlaceService.getPage({ city: cityQuery, category: 'restaurant', limit: 4 })
                .then((r) => r.items)
                .catch(() => [])
            : Promise.resolve([]),
        ]);

        setComments(loadedComments);
        setRelatedTours(cityTours);
        setAttractions(cityAttractions);
        setRestaurants(cityRestaurants);
      } catch (e: any) {
        console.error(e);
        setBlog(null);
        setLoadError(
          /không tìm thấy|không tồn tại/i.test(String(e?.message || ''))
            ? 'NOT_FOUND'
            : catalogErrorText(e, 'Chưa tải được bài viết. Vui lòng thử lại sau ít phút.')
        );
      } finally {
        setLoading(false);
      }
    };

    fetchBlog();
  }, [id, retry]);

  const handleLike = async () => {
    if (!blog || liked) return;
    setLiked(true);
    setLikesCount((c) => c + 1);
    try {
      await BlogService.likeBlog(blog.id);
    } catch (e) {
      console.error(e);
    }
  };

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setShareToast('Đã sao chép liên kết bài viết!');
    window.setTimeout(() => setShareToast(''), 2500);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blog) return;
    const trimmedName = newCommentName.trim() || user?.fullName || '';
    const trimmedText = newCommentText.trim();
    if (trimmedName.length < 2 || trimmedText.length < 4) {
      setCommentError('Vui lòng nhập họ tên và nội dung bình luận tối thiểu 4 ký tự.');
      return;
    }

    setSubmittingComment(true);
    setCommentError('');
    setCommentSuccess('');
    try {
      const saved = await BlogService.addComment(blog.id, {
        userName: trimmedName,
        comment: trimmedText,
      });
      setComments((prev) => [saved, ...prev]);
      setNewCommentText('');
      setCommentSuccess('Bình luận của bạn đã được đăng!');
      window.setTimeout(() => setCommentSuccess(''), 3000);
    } catch (err: any) {
      setCommentError(err?.message || 'Chưa thể gửi bình luận lúc này. Vui lòng thử lại.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const crumbs = (title?: string) => (
    <CatalogBreadcrumb
      items={[
        { label: 'Trang chủ', to: '/' },
        { label: 'Cẩm nang du lịch', to: '/blog' },
        { label: title || 'Bài viết' },
      ]}
    />
  );

  if (loading || !blog) {
    return (
      <div className="hg-cat">
        <div className="hg-container hg-cat-main">
          <div className="hg-cat-article">
            {crumbs()}
            {loading ? (
              <div role="status">
                <span className="hg-cat-sr">Đang tải bài viết…</span>
                <div className="hg-cat-skelhead" aria-hidden="true">
                  <span className="hg-cat-skel" />
                  <span className="hg-cat-skel" />
                </div>
                <div className="hg-cat-cover" aria-hidden="true">
                  <span className="hg-cat-skel hg-cat-skel--fill" />
                </div>
              </div>
            ) : loadError === 'NOT_FOUND' ? (
              <CatalogState
                role="status"
                icon={<BookOpen size={32} aria-hidden="true" />}
                title="Không tìm thấy bài viết"
                text="Bài viết không tồn tại hoặc chưa được duyệt hiển thị."
                actions={
                  <Link to="/blog" className="hg-cat-btn hg-cat-btn--outline">
                    Xem cẩm nang khác
                  </Link>
                }
              />
            ) : (
              <CatalogState
                role="alert"
                tone="error"
                title="Chưa tải được bài viết"
                text={loadError}
                actions={
                  <>
                    <button
                      type="button"
                      className="hg-cat-btn hg-cat-btn--outline"
                      onClick={() => setRetry((v) => v + 1)}
                    >
                      Thử lại
                    </button>
                    <Link to="/blog" className="hg-cat-btn hg-cat-btn--ghost">
                      Về trang cẩm nang
                    </Link>
                  </>
                }
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  const destGuide = matchDestinationGuide(blog.destinationName);
  const paragraphs = (blog.content || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Build rich photo gallery for this travel diary (cover + destination guide photos)
  const diaryPhotos = [
    { id: 'cover', url: blog.coverImage, altText: blog.title },
    ...(destGuide?.gallery || []).map((g, i) => ({ id: `dest-${i}`, url: g.url, altText: g.caption })),
  ].filter((img, idx, arr) => img.url && arr.findIndex((x) => x.url === img.url) === idx);

  const primaryTour = relatedTours[0];

  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-slate-50/70 pt-20 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-5">{crumbs(blog.title)}</div>

        {/* Gody.vn-style 2-column layout: Sticky Left Menu + Rich Right Diary */}
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">
          {/* LEFT SIDEBAR (Gody.vn Style) */}
          <aside className="lg:sticky lg:top-24 space-y-5">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5">
              <p className="text-lg font-extrabold text-slate-900 mb-3">
                {blog.destinationName || 'Việt Nam'}
              </p>
              <nav aria-label="Mục lục cẩm nang" className="divide-y divide-slate-100">
                {[
                  { id: 'blog-intro', label: 'Giới thiệu', icon: Info },
                  { id: 'blog-itinerary', label: 'Lịch trình gợi ý', icon: CalendarDays },
                  { id: 'blog-places', label: 'Điểm du lịch', icon: MapPin },
                  { id: 'blog-gallery', label: `Hình ảnh (${diaryPhotos.length})`, icon: Camera },
                  { id: 'blog-comments', label: `Bình luận (${comments.length})`, icon: MessageSquare },
                ].map(({ id: secId, label, icon: Icon }) => (
                  <button
                    key={secId}
                    type="button"
                    onClick={() => scrollToSection(secId)}
                    className="w-full flex items-center justify-between py-3 text-sm font-medium text-slate-700 hover:text-orange-600 transition-colors cursor-pointer text-left"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-slate-400" />
                      {label}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                ))}
              </nav>
            </div>

            {/* Quick action box */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Lên kế hoạch nhanh
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate('/tour-planner', {
                    state: {
                      templateTour: {
                        destinationCity: blog.destinationName,
                        departureCity: 'TP. Hồ Chí Minh',
                        priceVND: primaryTour?.priceVND || 4000000,
                      },
                    },
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-2.5 px-3 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tạo lịch trình {blog.destinationName}
              </button>
              {destGuide && (
                <>
                  <Link
                    to={`/destinations/${destGuide.slug}`}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs py-2.5 px-3 transition-colors"
                  >
                    <Compass className="w-3.5 h-3.5 text-orange-500" />
                    Cẩm nang điểm đến {destGuide.name}
                  </Link>
                  <Link
                    to={`/hotels/search?locationId=${encodeURIComponent(destGuide.locationId)}&rooms=${encodeURIComponent(
                      JSON.stringify([{ adults: 2, childAges: [] }])
                    )}&page=1`}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs py-2.5 px-3 transition-colors"
                  >
                    <Bed className="w-3.5 h-3.5 text-indigo-600" />
                    Xem khách sạn {destGuide.name}
                  </Link>
                </>
              )}
            </div>
          </aside>

          {/* RIGHT MAIN ARTICLE */}
          <article className="min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-8">
            {/* Cover hero image */}
            <div className="rounded-xl overflow-hidden aspect-[16/8] bg-slate-100">
              <img
                src={blog.coverImage}
                alt={blog.title}
                className="w-full h-full object-cover"
                onError={(e) => e.currentTarget.parentElement?.classList.add('hg-cat-imgfail')}
              />
            </div>

            {/* Header block matching Gody Image 4 */}
            <header id="blog-intro" className="space-y-4">
              {blog.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {blog.tags.map((t, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-600 border border-orange-100"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight tracking-tight">
                {blog.title}
              </h1>

              {/* Author + Date + Share/Like row */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-orange-100 text-orange-700 font-bold text-sm flex items-center justify-center overflow-hidden">
                    {blog.authorAvatar ? (
                      <img src={blog.authorAvatar} alt="" className="w-full h-full object-cover" />
                    ) : (
                      initials(blog.authorName)
                    )}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{blog.authorName}</p>
                    <p className="text-xs text-slate-500">Ngày đăng: {formatDateVN(blog.createdAt)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLike}
                    aria-pressed={liked}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      liked
                        ? 'bg-rose-50 text-rose-600 border-rose-200'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Heart size={15} className={liked ? 'fill-rose-500 text-rose-500' : ''} />
                    <span>{likesCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Share2 size={15} />
                    <span>Chia sẻ</span>
                  </button>
                  {shareToast && <span className="text-xs font-medium text-emerald-600">{shareToast}</span>}
                </div>
              </div>

              {/* 3 quick trip facts */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
                  <MapPin size={18} className="text-orange-500 shrink-0" />
                  <div className="text-xs">
                    <span className="text-slate-500 block">Địa điểm</span>
                    <strong className="text-slate-900 text-sm">{blog.destinationName || 'Việt Nam'}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
                  <Clock size={18} className="text-orange-500 shrink-0" />
                  <div className="text-xs">
                    <span className="text-slate-500 block">Thời gian đề xuất</span>
                    <strong className="text-slate-900 text-sm">{blog.tripDuration || '3 ngày 2 đêm'}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
                  <Wallet size={18} className="text-orange-500 shrink-0" />
                  <div className="text-xs">
                    <span className="text-slate-500 block">Dự trù chi phí</span>
                    <strong className="text-slate-900 text-sm">{blog.costEstimate || '3.000.000đ – 5.000.000đ'}</strong>
                  </div>
                </div>
              </div>
            </header>

            {/* Lead summary + Multi-day Travel Diary body (Gody style!) */}
            <div className="space-y-4 text-[15.5px] leading-relaxed text-slate-700">
              {blog.excerpt && (
                <p className="font-semibold text-slate-900 text-base leading-relaxed">
                  {blog.excerpt}
                </p>
              )}

              {paragraphs.map((para, idx) => {
                const isDayHeading = /^(✨\s*)?(Ngày\s+\d+|Ngày đầu tiên|Ngày thứ)/i.test(para);
                const isTipBlock = /^(💡|Kinh nghiệm|Lưu ý)/i.test(para);
                if (isDayHeading) {
                  const firstColon = para.indexOf(':');
                  const hasSplit = firstColon > 0 && firstColon < 60;
                  const heading = hasSplit ? para.slice(0, firstColon) : para;
                  const rest = hasSplit ? para.slice(firstColon + 1).trim() : '';
                  return (
                    <div
                      key={idx}
                      className="rounded-xl bg-orange-50/60 border-l-4 border-orange-500 px-4 py-3.5 space-y-1.5"
                    >
                      <h3 className="text-base font-extrabold text-slate-900">{heading}</h3>
                      {rest && <p className="text-slate-700 leading-relaxed">{rest}</p>}
                    </div>
                  );
                }
                if (isTipBlock) {
                  return (
                    <div
                      key={idx}
                      className="rounded-xl bg-sky-50/70 border border-sky-200/70 px-4 py-3.5 text-slate-800 whitespace-pre-line"
                    >
                      {para}
                    </div>
                  );
                }
                return (
                  <p key={idx} className="whitespace-pre-line">
                    {para}
                  </p>
                );
              })}
            </div>

            {/* Attached Real Day-by-Day Itinerary & Tours for this Destination */}
            <section id="blog-itinerary" className="pt-4 border-t border-slate-100 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                    <CalendarDays className="w-5 h-5 text-orange-500" />
                    Lịch trình tham khảo tại {blog.destinationName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Các lịch trình thực tế gắn liền với bài cẩm nang để bạn tham khảo hoặc tùy chỉnh theo ý muốn.
                  </p>
                </div>
                <Link
                  to="/tours"
                  className="text-xs font-bold text-orange-600 hover:underline inline-flex items-center gap-1"
                >
                  Xem tất cả lịch trình <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {primaryTour && primaryTour.itineraryDays && primaryTour.itineraryDays.length > 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/70">
                    <div>
                      <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full mb-1">
                        {primaryTour.durationDays} ngày {primaryTour.durationNights} đêm · {primaryTour.reviewCount} đánh giá
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900">{primaryTour.title}</h3>
                    </div>
                    <Link
                      to={`/tours/${primaryTour.id}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                    >
                      Xem chi tiết tour & bản đồ <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="space-y-3">
                    {primaryTour.itineraryDays.map((d) => (
                      <div
                        key={d.day}
                        className="rounded-xl bg-white border border-slate-200/80 p-4 flex gap-3.5 items-start"
                      >
                        <div className="w-14 shrink-0 text-center rounded-lg bg-orange-500 text-white py-1.5">
                          <span className="block text-[10px] font-semibold uppercase opacity-90">Ngày</span>
                          <span className="block text-base font-extrabold leading-none">{d.day}</span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h4 className="text-sm font-bold text-slate-900">{d.title}</h4>
                          <p className="text-xs text-slate-600 leading-relaxed">{d.description}</p>
                          {d.places && d.places.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {d.places.map((pl, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700"
                                >
                                  <MapPin className="w-3 h-3 text-orange-500" />
                                  {pl}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {relatedTours.length > 1 && (
                    <div className="pt-2">
                      <p className="text-xs font-bold text-slate-600 mb-2">
                        Các lịch trình khác tại {blog.destinationName}:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {relatedTours.slice(1, 3).map((t) => (
                          <Link
                            key={t.id}
                            to={`/tours/${t.id}`}
                            className="flex items-center gap-3 rounded-xl bg-white border border-slate-200 p-3 hover:border-orange-300 transition-colors"
                          >
                            <img
                              src={t.heroImage}
                              alt={t.title}
                              className="w-16 h-16 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 line-clamp-2">{t.title}</p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {t.durationDays}N{t.durationNights}Đ · {t.reviewCount} bình luận
                              </p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-600">
                  Bạn có thể tạo lịch trình chi tiết từng giờ cho {blog.destinationName} trực tiếp với HuGo Planner.
                </div>
              )}

              {/* CTA Banner */}
              <div className="hg-cat-banner">
                <div>
                  <h2>
                    <Compass size={18} aria-hidden="true" /> Bạn thích lịch trình trong bài viết này?
                  </h2>
                  <p>Đưa điểm đến sang HuGo Planner để tự chọn ngày, kéo thả điểm đến và tải lịch trình về máy.</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate('/tour-planner', {
                      state: {
                        templateTour: {
                          destinationCity: blog.destinationName,
                          departureCity: 'TP. Hồ Chí Minh',
                          priceVND: primaryTour?.priceVND || 4000000,
                        },
                      },
                    })
                  }
                  className="hg-cat-btn hg-cat-btn--cta"
                >
                  <span>Sao chép thành tour cá nhân</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>

            {/* Real Landmarks & Local Food Picks (Info-Only) */}
            {(attractions.length > 0 || restaurants.length > 0) && (
              <section id="blog-places" className="pt-4 border-t border-slate-100 space-y-5">
                <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-orange-500" />
                  Điểm tham quan &amp; Ẩm thực nổi bật tại {blog.destinationName}
                </h2>

                {attractions.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-700">Điểm tham quan đáng ghé</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                      {attractions.map((pl) => (
                        <Link
                          key={pl.id}
                          to={`/places/${pl.id}`}
                          className="group rounded-xl border border-slate-200 overflow-hidden bg-white hover:shadow-md transition-all"
                        >
                          <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                            <img
                              src={pl.heroImage}
                              alt={pl.name}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                          <div className="p-3">
                            <p className="text-sm font-bold text-slate-900 group-hover:text-orange-600 line-clamp-1">
                              {pl.name}
                            </p>
                            <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                              {pl.address || pl.city}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {restaurants.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-700 flex items-center gap-1.5">
                      <UtensilsCrossed className="w-4 h-4 text-orange-500" />
                      Quán ăn địa phương nổi tiếng
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {restaurants.map((r) => (
                        <Link
                          key={r.id}
                          to={`/places/${r.id}`}
                          className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5 bg-white hover:border-orange-300 transition-colors"
                        >
                          <img
                            src={r.heroImage}
                            alt={r.name}
                            loading="lazy"
                            className="w-16 h-16 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 line-clamp-1">{r.name}</p>
                            <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                              {r.summary || r.address}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Photo gallery strip */}
            {diaryPhotos.length > 1 && (
              <section id="blog-gallery" className="pt-4 border-t border-slate-100 space-y-3">
                <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                  <Camera className="w-5 h-5 text-orange-500" />
                  Thư viện ảnh {blog.destinationName} ({diaryPhotos.length} ảnh)
                </h2>
                <HotelGallery images={diaryPhotos} title={`Hình ảnh ${blog.destinationName}`} />
              </section>
            )}

            {/* Persistent Community Comments Section */}
            <section
              id="blog-comments"
              className="pt-6 border-t border-slate-200 space-y-5"
              aria-labelledby="blog-comments-title"
            >
              <h2 id="blog-comments-title" className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                <MessageSquare size={20} className="text-orange-500" aria-hidden="true" />
                Bình luận &amp; kinh nghiệm từ cộng đồng ({comments.length})
              </h2>

              <form
                onSubmit={handleAddComment}
                className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-bold text-slate-700 mb-1 block">Họ tên của bạn</span>
                    <input
                      type="text"
                      required
                      value={newCommentName}
                      onChange={(e) => setNewCommentName(e.target.value)}
                      placeholder="Nhập họ tên..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700 mb-1 block">Nội dung bình luận</span>
                  <textarea
                    rows={3}
                    required
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    placeholder="Chia sẻ trải nghiệm thực tế, hỏi thêm thông tin về lịch trình hoặc gợi ý quán ngon..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </label>

                {commentError && <p className="text-xs font-semibold text-rose-600">{commentError}</p>}
                {commentSuccess && <p className="text-xs font-semibold text-emerald-600">{commentSuccess}</p>}

                <div>
                  <button
                    type="submit"
                    disabled={submittingComment}
                    className="inline-flex items-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-bold text-sm px-5 py-2.5 transition-colors cursor-pointer"
                  >
                    <Send size={15} aria-hidden="true" />
                    <span>{submittingComment ? 'Đang gửi...' : 'Gửi bình luận'}</span>
                  </button>
                </div>
              </form>

              {comments.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ cảm nhận về hành trình này!
                </p>
              ) : (
                <div className="space-y-3">
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-200/80 bg-white p-4 space-y-2.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={c.authorAvatar || '/images/avatars/av-04.jpg'}
                            alt={c.userName}
                            className="w-10 h-10 rounded-full object-cover border border-slate-100"
                          />
                          <div>
                            <p className="text-sm font-bold text-slate-900">{c.userName}</p>
                            <p className="text-[11px] text-slate-400">{formatDateVN(c.createdAt)}</p>
                          </div>
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed pl-12">{c.comment}</p>
                      {c.imageUrl && (
                        <div className="pl-12">
                          <img
                            src={c.imageUrl}
                            alt={`Ảnh chia sẻ của ${c.userName}`}
                            loading="lazy"
                            className="h-36 w-56 rounded-xl border border-slate-200 object-cover"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </article>
        </div>
      </div>
    </div>
  );
};
