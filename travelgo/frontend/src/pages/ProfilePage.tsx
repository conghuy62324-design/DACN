import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  Calendar,
  Camera,
  Check,
  Compass,
  Globe,
  Heart,
  HelpCircle,
  MapPin,
  MapPinned,
  MessageSquare,
  PenLine,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthService } from '../services/authService';
import { CommunityPost, CommunityService, TravelMapService } from '../services/communityService';
import { TripService } from '../services/tripService';
import { BookingService } from '../services/bookingService';
import { useFavorites } from '../context/FavoritesContext';
import { VIETNAM_PROVINCES } from '../constants/vietnamMapData';
import { formatDateVN } from '../utils/formatters';
import { PersonalCardPanel } from '../components/hugo-local-ai/PersonalCardPanel';

type ProfileTab = 'posts' | 'map' | 'trips' | 'qa';

const COVER_PRESETS = [
  { url: '/images/travel/hue-1920.webp', label: 'Cố đô Huế' },
  { url: '/images/travel/phu-quoc-1920.webp', label: 'Phú Quốc' },
  { url: '/images/travel/da-lat-lake-1920.webp', label: 'Đà Lạt' },
  { url: '/images/travel/ha-long-1920.webp', label: 'Vịnh Hạ Long' },
  { url: '/images/travel/hoi-an-1920.webp', label: 'Phố cổ Hội An' },
  { url: '/images/travel/sa-pa-1920.webp', label: 'Sa Pa' },
];

const AVATAR_PRESETS = [
  '/images/travel/phu-quoc-960.webp',
  '/images/travel/da-lat-lake-960.webp',
  '/images/travel/hoi-an-960.webp',
  '/images/travel/sa-pa-960.webp',
  '/images/travel/da-nang-960.webp',
  '/images/travel/ha-noi-960.webp',
];

export const ProfilePage: React.FC = () => {
  const { user, loading, updateCurrentUser } = useAuth();
  const { favorites } = useFavorites();

  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [bio, setBio] = useState('');
  const [coverUrl, setCoverUrl] = useState('/images/travel/hue-1920.webp');
  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [pickerMode, setPickerMode] = useState<'avatar' | 'cover' | null>(null);
  const [customUrl, setCustomUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const [myPosts, setMyPosts] = useState<CommunityPost[]>([]);
  const [myTrips, setMyTrips] = useState<any[]>([]);
  const [bookingCount, setBookingCount] = useState(0);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!user) return;

    Promise.all([
      AuthService.getProfileExtras().catch(() => ({ bio: '', gender: '', birthDate: '', coverUrl: '/images/travel/hue-1920.webp' })),
      CommunityService.getPosts().catch(() => []),
      TripService.getTrips().catch(() => []),
      BookingService.getBookings().catch(() => []),
      TravelMapService.load().catch(() => ({ visitedProvinces: [], wishlistProvinces: [], notes: {}, mapColor: '#f97316' })),
    ]).then(([extras, allPosts, trips, bookings, travelMap]) => {
      setBio(extras.bio || '');
      setBioDraft(extras.bio || '');
      if (extras.coverUrl) setCoverUrl(extras.coverUrl);

      setMyPosts(
        allPosts.filter(
          (p) =>
            p.userId === user.id ||
            p.authorName.trim().toLowerCase() === (user.fullName || '').trim().toLowerCase()
        )
      );
      setMyTrips(trips || []);
      setBookingCount((bookings || []).length);

      let ids = travelMap.visitedProvinces || [];
      if (!ids.length) {
        try {
          const local = JSON.parse(localStorage.getItem('hugo_my_travel_map_v1') || '{}');
          if (Array.isArray(local.visitedProvinces)) ids = local.visitedProvinces;
        } catch {
          // ignore
        }
      }
      setVisitedIds(ids);
    });
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-[50vh] grid place-items-center text-sm font-semibold text-slate-500">
        Đang tải trang cá nhân...
      </div>
    );
  }
  if (!user) return null;

  // Compute unique 34-province visited names
  const visitedSet = new Set(visitedIds);
  const visited34Map = new Map<string, string>();
  for (const p of VIETNAM_PROVINCES) {
    if (visitedSet.has(p.id)) visited34Map.set(p.province34Id, p.province34Name);
  }
  const visitedProvinceNames = [...visited34Map.values()].sort((a, b) => a.localeCompare(b, 'vi'));
  const visitedCount34 = visitedProvinceNames.length;
  const visitedPct = ((visitedCount34 / 34) * 100).toFixed(2);

  const sharePosts = myPosts.filter((p) => p.postType !== 'QA');
  const qaPosts = myPosts.filter((p) => p.postType === 'QA');

  const saveBio = async () => {
    setSaving(true);
    try {
      const res = await AuthService.updateProfile({ bio: bioDraft.trim() });
      setBio(res.extras.bio);
      setEditingBio(false);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const applyPhoto = async (url: string) => {
    if (!url.trim() || !pickerMode) return;
    setSaving(true);
    try {
      if (pickerMode === 'avatar') {
        const res = await AuthService.updateProfile({ avatarUrl: url.trim() });
        updateCurrentUser(res.user);
      } else {
        const res = await AuthService.updateProfile({ coverUrl: url.trim() });
        setCoverUrl(res.extras.coverUrl);
      }
      setPickerMode(null);
      setCustomUrl('');
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 py-8 pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[290px_1fr]">
          {/* LEFT PROFILE CARD (Matching Gody Image 3) */}
          <aside className="space-y-4">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-xs">
              {/* Big Circular Avatar + Camera Button */}
              <div className="relative mx-auto h-32 w-32">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-32 w-32 rounded-full border-4 border-white object-cover shadow-md"
                  />
                ) : (
                  <div className="flex h-32 w-32 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-blue-300 via-blue-400 to-blue-600 text-white shadow-md">
                    <UserIcon className="h-16 w-16 opacity-90" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setPickerMode('avatar')}
                  title="Đổi ảnh đại diện"
                  className="absolute right-1 bottom-1 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition-colors hover:border-orange-400 hover:text-orange-600 cursor-pointer"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </div>

              <h1 className="mt-4 text-lg font-extrabold tracking-tight text-slate-900">
                {user.fullName}
              </h1>

              {/* Editable Bio */}
              <div className="mt-2">
                {editingBio ? (
                  <div className="space-y-2 text-left">
                    <textarea
                      rows={3}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                      placeholder="Viết đôi dòng giới thiệu về bản thân..."
                      className="w-full rounded-xl border border-orange-300 px-3 py-2 text-xs focus:outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBio(false);
                          setBioDraft(bio);
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveBio()}
                        className="rounded-lg bg-orange-500 px-3 py-1 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                      >
                        Lưu
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingBio(true)}
                    className="group inline-flex items-center gap-1.5 text-xs italic text-slate-500 hover:text-orange-600 cursor-pointer"
                  >
                    <span>{bio || 'Viết đôi dòng giới thiệu về bản thân'}</span>
                    <PenLine className="h-3.5 w-3.5 shrink-0 opacity-70 group-hover:opacity-100" />
                  </button>
                )}
              </div>

              {/* 2x2 Stats Grid (Matching Gody Image 3) */}
              <div className="mt-6 grid grid-cols-2 gap-y-4 border-t border-slate-100 pt-5">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-base font-extrabold text-slate-900">
                    <Globe className="h-4 w-4 text-slate-500" />
                    {visitedCount34 > 0 ? 1 : 0}
                  </p>
                  <p className="text-xs text-slate-500">Quốc gia</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1.5 text-base font-extrabold text-slate-900">
                    <MapPin className="h-4 w-4 text-orange-500" />
                    {visitedCount34}
                  </p>
                  <p className="text-xs text-slate-500">Tỉnh thành</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1.5 text-base font-extrabold text-slate-900">
                    <MessageSquare className="h-4 w-4 text-slate-500" />
                    {myPosts.length}
                  </p>
                  <p className="text-xs text-slate-500">Bài chia sẻ</p>
                </div>
                <div>
                  <p className="inline-flex items-center gap-1.5 text-base font-extrabold text-slate-900">
                    <Compass className="h-4 w-4 text-slate-500" />
                    {myTrips.length}
                  </p>
                  <p className="text-xs text-slate-500">Hành trình</p>
                </div>
              </div>
            </div>

            {/* Secondary quick cards matching Gody left rail */}
            <Link
              to="/bookings"
              className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-5 py-4 text-sm font-bold text-slate-800 shadow-xs transition-colors hover:border-orange-300 hover:text-orange-600"
            >
              <span className="inline-flex items-center gap-2.5">
                <Bookmark className="h-4 w-4 text-orange-500" />
                {bookingCount} Đơn đặt chỗ
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </Link>

            <Link
              to="/favorites"
              className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-5 py-4 text-sm font-bold text-slate-800 shadow-xs transition-colors hover:border-orange-300 hover:text-orange-600"
            >
              <span className="inline-flex items-center gap-2.5">
                <Heart className="h-4 w-4 text-rose-500" />
                {favorites.length} Địa điểm yêu thích
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </Link>

            <PersonalCardPanel key={'card:' + user.id} defaultName={user.fullName || ''} defaultPhone={(user as any).phone?.trim() || ''} />
          </aside>

          {/* RIGHT MAIN AREA (Cover Banner + 4 Clean Tabs matching Gody Image 3) */}
          <div className="min-w-0 space-y-6">
            {/* Cover Photo Banner */}
            <div className="relative h-56 overflow-hidden rounded-3xl bg-slate-200 shadow-sm sm:h-64">
              <img
                src={coverUrl}
                alt="Ảnh bìa trang cá nhân"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              <div className="absolute right-4 bottom-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerMode('cover')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-xs transition-colors hover:bg-black/75 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Đổi ảnh bìa
                </button>
                <Link
                  to="/account-settings"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-900 shadow-md transition-colors hover:bg-orange-50 hover:text-orange-700"
                >
                  <PenLine className="h-3.5 w-3.5" />
                  Chỉnh sửa trang cá nhân
                </Link>
              </div>
            </div>

            {/* Horizontal Underline Tabs */}
            <div className="border-b border-slate-200">
              <nav className="flex flex-wrap gap-6" aria-label="Mục trang cá nhân">
                {[
                  { key: 'posts', label: 'Bài chia sẻ' },
                  { key: 'map', label: 'My Travel Map' },
                  { key: 'trips', label: 'Hành trình' },
                  { key: 'qa', label: 'Hỏi đáp' },
                ].map((tab) => {
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key as ProfileTab)}
                      className={`relative pb-3 text-sm font-bold transition-colors cursor-pointer ${
                        active ? 'text-orange-500' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                      {active && (
                        <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-orange-500" />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* TAB CONTENT */}
            {activeTab === 'posts' && (
              <div className="space-y-4">
                {sharePosts.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
                    <Sparkles className="mx-auto h-9 w-9 text-orange-400" />
                    <h2 className="mt-3 text-base font-extrabold text-slate-900">
                      Chưa có bài chia sẻ nào
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Hãy chia sẻ kỷ niệm chuyến đi, album ảnh hoặc quán ăn tâm đắc với cộng đồng HuGo Travel!
                    </p>
                    <Link
                      to="/community"
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-600"
                    >
                      <PenLine className="h-3.5 w-3.5" />
                      Viết bài chia sẻ ngay
                    </Link>
                  </div>
                ) : (
                  sharePosts.map((post) => (
                    <article
                      key={post.id}
                      className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row"
                    >
                      {post.images[0] && (
                        <img
                          src={post.images[0]}
                          alt={post.title}
                          className="h-36 w-full rounded-xl object-cover sm:w-48 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          {post.destinationName && (
                            <span className="rounded-full bg-orange-50 px-2.5 py-0.5 font-bold text-orange-700">
                              {post.destinationName}
                            </span>
                          )}
                          <span>{formatDateVN(post.createdAt)}</span>
                        </div>
                        <h3 className="mt-1.5 text-base font-extrabold text-slate-900">{post.title}</h3>
                        <p className="mt-1.5 line-clamp-3 text-sm text-slate-600">{post.content}</p>
                        <div className="mt-3 flex items-center gap-4 text-xs font-semibold text-slate-500">
                          <span>❤️ {post.likesCount} lượt thích</span>
                          <span>💬 {post.commentsCount} bình luận</span>
                          <Link to="/community" className="ml-auto text-orange-600 hover:underline">
                            Xem trên Cộng đồng →
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
            )}

            {activeTab === 'map' && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                      <MapPinned className="h-5 w-5 text-orange-500" />
                      Bản đồ du lịch Việt Nam của bạn
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Bạn đã khám phá <strong className="text-orange-600">{visitedCount34}/34 tỉnh thành</strong> ({visitedPct}% Việt Nam).
                    </p>
                  </div>
                  <Link
                    to="/travel-map"
                    className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-600"
                  >
                    Mở bản đồ tương tác <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {visitedProvinceNames.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {visitedProvinceNames.map((name) => (
                      <span
                        key={name}
                        className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700"
                      >
                        <Check className="h-3 w-3" /> {name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                    Bạn chưa đánh dấu tỉnh thành nào. Bấm nút <strong>Mở bản đồ tương tác</strong> để tick những nơi bạn từng đặt chân tới nhé!
                  </p>
                )}
              </div>
            )}

            {activeTab === 'trips' && (
              <div className="space-y-3">
                {myTrips.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
                    <Compass className="mx-auto h-9 w-9 text-orange-400" />
                    <h2 className="mt-3 text-base font-extrabold text-slate-900">Chưa có hành trình nào được lưu</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Tạo ngay lịch trình du lịch thông minh bằng AI hoặc tự thiết kế theo ý thích.
                    </p>
                    <Link
                      to="/tour-planner"
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-600"
                    >
                      Tạo lịch trình mới <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  myTrips.map((trip: any) => (
                    <Link
                      key={trip.id}
                      to={`/my-trips/${trip.id}`}
                      className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-colors hover:border-orange-300"
                    >
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">{trip.title}</h3>
                        <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-orange-500" />
                            {trip.destinationCity}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            {trip.startDate} – {trip.endDate}
                          </span>
                        </p>
                      </div>
                      <ArrowRight className="h-5 w-5 text-orange-500 shrink-0" />
                    </Link>
                  ))
                )}
              </div>
            )}

            {activeTab === 'qa' && (
              <div className="space-y-3">
                {qaPosts.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
                    <HelpCircle className="mx-auto h-9 w-9 text-sky-500" />
                    <h2 className="mt-3 text-base font-extrabold text-slate-900">Chưa có câu hỏi nào</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Cần hỏi kinh nghiệm ăn chơi, di chuyển hay chọn phòng? Đặt câu hỏi ngay trên Cộng đồng du lịch!
                    </p>
                    <Link
                      to="/community"
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-600"
                    >
                      Đặt câu hỏi ngay
                    </Link>
                  </div>
                ) : (
                  qaPosts.map((q) => (
                    <div key={q.id} className="rounded-2xl border border-slate-200/80 bg-white p-5">
                      <h3 className="text-base font-extrabold text-slate-900">{q.title}</h3>
                      <p className="mt-1.5 text-sm text-slate-600">{q.content}</p>
                      <p className="mt-2 text-xs text-slate-400">
                        {formatDateVN(q.createdAt)} · {q.commentsCount} câu trả lời
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Avatar / Cover Picker Modal */}
      {pickerMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPickerMode(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {pickerMode === 'avatar' ? 'Chọn ảnh đại diện' : 'Chọn ảnh bìa trang cá nhân'}
              </h2>
              <button
                type="button"
                onClick={() => setPickerMode(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {(pickerMode === 'avatar' ? AVATAR_PRESETS : COVER_PRESETS.map((c) => c.url)).map((url) => (
                <button
                  key={url}
                  type="button"
                  disabled={saving}
                  onClick={() => void applyPhoto(url)}
                  className="overflow-hidden rounded-xl border-2 border-transparent hover:border-orange-500 cursor-pointer aspect-[4/3]"
                >
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void applyPhoto(customUrl);
              }}
              className="flex gap-2 border-t border-slate-100 pt-3"
            >
              <input
                type="url"
                required
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="Hoặc dán đường link ảnh (https://...)"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                Áp dụng
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
