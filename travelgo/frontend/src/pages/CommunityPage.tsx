import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  MapPin,
  MapPinned,
  MessageCircle,
  PenLine,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  CommunityPost,
  CommunityPostType,
  CommunityService,
  RecentCommunityComment,
} from '../services/communityService';
import { DESTINATION_GUIDES } from '../constants/destinationsData';
import { useAuth } from '../context/AuthContext';
import { formatDateVN } from '../utils/formatters';

const POST_TYPE_META: Record<
  CommunityPostType,
  { label: string; badgeClass: string; icon: React.ComponentType<any> }
> = {
  EXPERIENCE: { label: 'Trải nghiệm', badgeClass: 'bg-orange-50 text-orange-700 border-orange-200', icon: Compass },
  ALBUM: { label: 'Album ảnh', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200', icon: Camera },
  REVIEW: { label: 'Review thực tế', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: Star },
  QA: { label: 'Hỏi đáp', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200', icon: HelpCircle },
};

export const CommunityPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [recentComments, setRecentComments] = useState<RecentCommunityComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeType, setActiveType] = useState<string>('');
  const [activeDest, setActiveDest] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 10, pages: 1 });
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const loadFeed = async (opts?: { type?: string; destination?: string; search?: string; page?: number }) => {
    setLoading(true);
    try {
      const targetPage = opts?.page ?? page;
      const [pageData, latestComments] = await Promise.all([
        CommunityService.getPostsPage({
          type: opts?.type ?? activeType,
          destination: opts?.destination ?? activeDest,
          search: opts?.search ?? searchQuery,
          page: targetPage,
          limit: 10,
        }),
        CommunityService.getRecentComments().catch(() => []),
      ]);
      setPosts(pageData.items);
      setMeta(pageData.meta);
      setRecentComments(latestComments);
    } catch (err) {
      console.error('Failed to load community feed:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void loadFeed({ page });
  }, [activeType, activeDest, page]);

  const changeFilter = (nextType: string, nextDest: string) => {
    setPage(1);
    setActiveType(nextType);
    setActiveDest(nextDest);
  };

  const handleLike = async (e: React.MouseEvent, postId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (likedIds.has(postId)) return;
    setLikedIds((prev) => new Set(prev).add(postId));
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, likesCount: p.likesCount + 1 } : p)));
    try {
      const updated = await CommunityService.likePost(postId);
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, likesCount: updated } : p)));
    } catch {
      // keep optimistic UI
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/80 pb-20">
      {/* HERO BANNER */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <img
          src="/images/travel/ha-long-1920.webp"
          alt="Cộng đồng du lịch Việt Nam"
          className="absolute inset-0 h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/45 to-slate-900/30" />
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/90 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-sm">
            <Sparkles className="h-3.5 w-3.5" /> Cộng đồng HuGo Travel
          </span>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
            BLOG &amp; CỘNG ĐỒNG DU LỊCH VIỆT NAM
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-200 sm:text-base">
            Hàng chục bài chia sẻ thực tế, album ảnh check-in, review quán ngon và kinh nghiệm du lịch tự túc từ cộng đồng yêu xê dịch.
          </p>
        </div>
      </section>

      {/* MAIN 2-COLUMN CONTENT */}
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_320px]">
          {/* LEFT COLUMN: Composer Launcher + Filter + Feed + Pagination */}
          <div className="min-w-0 space-y-6">
            {/* Gody-style Share Composer Box -> Navigates to full-page Editor (/community/create)! */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-3">
                <img
                  src={user?.avatarUrl || '/images/avatars/av-01.jpg'}
                  alt={user?.fullName || 'Avatar'}
                  className="h-11 w-11 shrink-0 rounded-full object-cover border border-orange-100 shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => navigate('/community/create?type=EXPERIENCE')}
                  className="flex-1 rounded-full border-2 border-orange-300 bg-orange-50/30 px-5 py-2.5 text-left text-sm text-slate-500 transition-colors hover:border-orange-400 hover:bg-orange-50/60 cursor-pointer"
                >
                  Chia sẻ trải nghiệm, blog du lịch, album ảnh hoặc hỏi đáp...
                </button>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 pl-14 text-sm font-semibold text-slate-700">
                <Link
                  to="/community/create?type=EXPERIENCE"
                  className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-orange-50 hover:text-orange-600"
                >
                  <PenLine className="h-4 w-4 text-orange-500" />
                  Viết bài
                </Link>
                <Link
                  to="/community/create?type=ALBUM"
                  className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-amber-50 hover:text-amber-600"
                >
                  <ImageIcon className="h-4 w-4 text-amber-500" />
                  Hình ảnh
                </Link>
                <Link
                  to="/community/create?type=REVIEW"
                  className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-emerald-50 hover:text-emerald-600"
                >
                  <Star className="h-4 w-4 text-emerald-500" />
                  Review
                </Link>
                <Link
                  to="/community/create?type=QA"
                  className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-sky-50 hover:text-sky-600"
                >
                  <HelpCircle className="h-4 w-4 text-sky-500" />
                  Hỏi đáp
                </Link>
              </div>
            </div>

            {/* Category & Search Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: '', label: 'Tất cả' },
                  { key: 'EXPERIENCE', label: 'Trải nghiệm' },
                  { key: 'ALBUM', label: 'Album ảnh' },
                  { key: 'REVIEW', label: 'Review' },
                  { key: 'QA', label: 'Hỏi đáp' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => changeFilter(tab.key, activeDest)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      activeType === tab.key
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-orange-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  void loadFeed({ search: searchQuery, page: 1 });
                }}
                className="relative"
              >
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm bài chia sẻ..."
                  className="w-52 rounded-full border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs focus:border-orange-400 focus:outline-none"
                />
              </form>
            </div>

            {activeDest && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>Đang lọc theo điểm đến:</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 font-bold text-orange-700">
                  {activeDest}
                  <button type="button" onClick={() => changeFilter(activeType, '')} className="ml-1 cursor-pointer">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              </div>
            )}

            {/* FEED LIST */}
            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                <p className="text-base font-bold text-slate-800">Chưa có bài chia sẻ nào khớp bộ lọc</p>
                <p className="mt-1 text-sm text-slate-500">Hãy là người đầu tiên chia sẻ trải nghiệm du lịch của bạn nhé!</p>
              </div>
            ) : (
              <div className="space-y-5">
                {posts.map((post) => {
                  const metaInfo = POST_TYPE_META[post.postType] || POST_TYPE_META.EXPERIENCE;
                  const MetaIcon = metaInfo.icon;
                  const liked = likedIds.has(post.id);

                  return (
                    <article
                      key={post.id}
                      className="group overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all hover:border-orange-300 hover:shadow-md"
                    >
                      <div className="flex flex-col gap-4 sm:flex-row">
                        {post.images.length > 0 && (
                          <Link
                            to={`/community/${post.id}`}
                            className={`shrink-0 overflow-hidden rounded-xl bg-slate-100 ${
                              post.images.length === 1
                                ? 'sm:w-56 h-48 sm:h-44'
                                : 'sm:w-64 grid grid-cols-2 gap-1 h-48 sm:h-44'
                            }`}
                          >
                            {post.images.slice(0, 4).map((img, idx) => (
                              <div key={idx} className="relative h-full w-full overflow-hidden">
                                <img
                                  src={img}
                                  alt={`${post.title} - ảnh ${idx + 1}`}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                              </div>
                            ))}
                          </Link>
                        )}

                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${metaInfo.badgeClass}`}
                              >
                                <MetaIcon className="h-3 w-3" />
                                {metaInfo.label}
                              </span>
                              {post.destinationName && (
                                <button
                                  type="button"
                                  onClick={() => changeFilter(activeType, post.destinationName || '')}
                                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-orange-50 hover:text-orange-600 cursor-pointer"
                                >
                                  <MapPin className="h-3 w-3 text-orange-500" />
                                  {post.destinationName}
                                </button>
                              )}
                              {post.tripDuration && (
                                <span className="text-[11px] font-semibold text-slate-400">
                                  · {post.tripDuration}
                                </span>
                              )}
                            </div>

                            <h2 className="mt-2 text-lg font-extrabold leading-snug text-slate-900">
                              <Link to={`/community/${post.id}`} className="hover:text-orange-600 transition-colors">
                                {post.title}
                              </Link>
                            </h2>

                            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                              <img
                                src={post.authorAvatar || '/images/avatars/av-01.jpg'}
                                alt={post.authorName}
                                className="h-7 w-7 rounded-full object-cover border border-orange-100"
                              />
                              <span className="font-bold text-slate-800">{post.authorName}</span>
                              <span>·</span>
                              <span>{formatDateVN(post.createdAt)}</span>
                            </div>

                            <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-slate-600">
                              {post.excerpt || post.content}
                            </p>
                          </div>

                          {/* Action bar */}
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={(e) => void handleLike(e, post.id)}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                                  liked
                                    ? 'border-rose-200 bg-rose-50 text-rose-600'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                Thích ({post.likesCount})
                              </button>
                              <Link
                                to={`/community/${post.id}`}
                                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-600 hover:border-orange-300 hover:text-orange-600"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                Bình luận ({post.commentsCount})
                              </Link>
                            </div>

                            <Link
                              to={`/community/${post.id}`}
                              className="inline-flex items-center gap-1 text-xs font-extrabold text-orange-600 hover:underline"
                            >
                              Đọc chi tiết <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* PAGINATION BAR (Trang 1, 2, 3...) */}
            {meta.pages > 1 && (
              <nav aria-label="Phân trang bài chia sẻ" className="flex flex-wrap items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-orange-300 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" /> Trước
                </button>

                {Array.from({ length: meta.pages }, (_, idx) => idx + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    aria-current={page === n ? 'page' : undefined}
                    className={`h-9 w-9 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                      page === n
                        ? 'bg-orange-500 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-orange-300'
                    }`}
                  >
                    {n}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={page >= meta.pages}
                  onClick={() => setPage((p) => Math.min(meta.pages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-orange-300 disabled:opacity-40 cursor-pointer"
                >
                  Sau <ChevronRight className="h-4 w-4" />
                </button>
                <span className="ml-2 text-xs font-medium text-slate-400">
                  Trang {page}/{meta.pages} · {meta.total} bài viết
                </span>
              </nav>
            )}
          </div>

          {/* RIGHT SIDEBAR: "Bình luận mới nhất" with REAL portrait avatars + thumbnails! */}
          <aside className="space-y-6 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="text-lg font-extrabold text-slate-900">Bình luận mới nhất</h2>
              <div className="mt-4 space-y-4">
                {recentComments.length === 0 ? (
                  <p className="text-xs text-slate-500">Đang cập nhật bình luận từ cộng đồng...</p>
                ) : (
                  recentComments.slice(0, 8).map((item) => {
                    const targetHref = item.source === 'blog' ? `/blog/${item.targetId}` : `/community/${item.targetId}`;
                    return (
                      <div key={item.id} className="flex items-start gap-3 border-b border-slate-100 pb-3.5 last:border-0 last:pb-0">
                        <img
                          src={item.authorAvatar || '/images/avatars/av-04.jpg'}
                          alt={item.authorName}
                          className="h-9 w-9 shrink-0 rounded-full object-cover border border-slate-100"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs leading-snug text-slate-700">
                            <strong className="font-bold text-slate-900">{item.authorName}</strong>{' '}
                            <span className="text-slate-500">bình luận trong</span>{' '}
                            <Link to={targetHref} className="font-bold text-slate-900 hover:text-orange-600">
                              {item.targetTitle}
                            </Link>
                          </p>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-500">“{item.comment}”</p>
                          {item.imageUrl && (
                            <Link to={targetHref} className="mt-1.5 inline-block overflow-hidden rounded-lg border border-slate-200">
                              <img src={item.imageUrl} alt="" className="h-14 w-24 object-cover" />
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* My Travel Map Promo Card */}
            <div className="rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50 p-5">
              <div className="flex items-center gap-2 text-orange-700">
                <MapPinned className="h-5 w-5" />
                <h3 className="text-sm font-extrabold">My Travel Map Việt Nam</h3>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Đánh dấu những tỉnh thành bạn đã đặt chân tới trên bản đồ Việt Nam và tải bản đồ du lịch của riêng bạn!
              </p>
              <Link
                to="/travel-map"
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 transition-colors"
              >
                <MapPinned className="h-3.5 w-3.5" />
                Mở bản đồ của tôi
              </Link>
            </div>

            {/* Destination Topic Pills */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-extrabold text-slate-900">Chủ đề theo điểm đến</h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {DESTINATION_GUIDES.map((d) => (
                  <button
                    key={d.slug}
                    type="button"
                    onClick={() => changeFilter(activeType, activeDest === d.name ? '' : d.name)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      activeDest === d.name
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-orange-50 hover:text-orange-600'
                    }`}
                  >
                    #{d.name}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
