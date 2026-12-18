import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Bell,
  Bookmark,
  Building2,
  CheckCircle2,
  ChevronRight,
  Crown,
  Headphones,
  Heart,
  Map,
  MapPinned,
  Star,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthService } from '../services/authService';
import { CommunityService, TravelMapService } from '../services/communityService';
import { TripService } from '../services/tripService';
import { BookingService } from '../services/bookingService';
import { VIETNAM_PROVINCES } from '../constants/vietnamMapData';

type SettingsSection = 'account' | 'achievements';

const AVATAR_CHOICES = [
  '/images/travel/phu-quoc-960.webp',
  '/images/travel/da-lat-lake-960.webp',
  '/images/travel/hoi-an-960.webp',
  '/images/travel/sa-pa-960.webp',
  '/images/travel/da-nang-960.webp',
  '/images/travel/ha-noi-960.webp',
];

export const AccountSettingsPage: React.FC = () => {
  const { user, loading, isPartner, updateCurrentUser } = useAuth();

  const [section, setSection] = useState<SettingsSection>('account');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  const [avatarModal, setAvatarModal] = useState(false);
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Achievement metrics
  const [visitedCount34, setVisitedCount34] = useState(0);
  const [tripsCount, setTripsCount] = useState(0);
  const [bookingsCount, setBookingsCount] = useState(0);
  const [postsCount, setPostsCount] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!user) return;
    setFullName(user.fullName || '');
    setPhone(user.phone || '');
    setAvatarUrl(user.avatarUrl || '');

    Promise.all([
      AuthService.getProfileExtras().catch(() => ({ bio: '', gender: '', birthDate: '', coverUrl: '' })),
      TravelMapService.load().catch(() => ({ visitedProvinces: [], wishlistProvinces: [], notes: {}, mapColor: '#f97316' })),
      TripService.getTrips().catch(() => []),
      BookingService.getBookings().catch(() => []),
      CommunityService.getPosts().catch(() => []),
    ]).then(([extras, mapData, trips, bookings, allPosts]) => {
      setBio(extras.bio || '');
      setGender(extras.gender || '');
      if (extras.birthDate) {
        const parts = extras.birthDate.split('-');
        if (parts.length === 3) {
          setBirthYear(parts[0]);
          setBirthMonth(String(Number(parts[1])));
          setBirthDay(String(Number(parts[2])));
        }
      }

      let ids = mapData.visitedProvinces || [];
      if (!ids.length) {
        try {
          const local = JSON.parse(localStorage.getItem('hugo_my_travel_map_v1') || '{}');
          if (Array.isArray(local.visitedProvinces)) ids = local.visitedProvinces;
        } catch {
          // ignore
        }
      }
      const set = new Set(ids);
      const unique34 = new Set(VIETNAM_PROVINCES.filter((p) => set.has(p.id)).map((p) => p.province34Id));
      setVisitedCount34(unique34.size);
      setTripsCount((trips || []).length);
      setBookingsCount((bookings || []).length);
      setPostsCount(
        (allPosts || []).filter(
          (p) =>
            p.userId === user.id ||
            p.authorName.trim().toLowerCase() === (user.fullName || '').trim().toLowerCase()
        ).length
      );
    });
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-[50vh] grid place-items-center text-sm font-semibold text-slate-500">
        Đang tải cài đặt tài khoản...
      </div>
    );
  }
  if (!user) return null;

  const hugoPoints = visitedCount34 * 30 + bookingsCount * 50 + tripsCount * 40 + postsCount * 35;
  const rankInfo =
    hugoPoints >= 1200
      ? { level: 'LVL 4 VÀNG', title: 'EXPLORER VÀNG', next: 'Hạng cao nhất', target: 1200, pct: 100 }
      : hugoPoints >= 700
        ? { level: 'LVL 3 BẠC', title: 'EXPLORER BẠC', next: 'Tiến trình hạng Vàng', target: 1200, pct: Math.min(100, Math.round(((hugoPoints - 700) / 500) * 100)) }
        : hugoPoints >= 300
          ? { level: 'LVL 2 ĐỒNG', title: 'EXPLORER ĐỒNG', next: 'Tiến trình hạng Bạc', target: 700, pct: Math.min(100, Math.round(((hugoPoints - 300) / 400) * 100)) }
          : { level: 'LVL 1 SẮT', title: 'EXPLORER SẮT', next: 'Tiến trình hạng Đồng', target: 300, pct: Math.min(100, Math.round((hugoPoints / 300) * 100)) };
  const remainingPts = Math.max(0, rankInfo.target - hugoPoints);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const birthDate =
        birthYear && birthMonth && birthDay
          ? `${birthYear}-${String(birthMonth).padStart(2, '0')}-${String(birthDay).padStart(2, '0')}`
          : '';
      const res = await AuthService.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        avatarUrl: avatarUrl.trim(),
        gender,
        birthDate,
        bio: bio.trim(),
      });
      updateCurrentUser(res.user);
      setStatusMsg('Đã lưu thay đổi thông tin cá nhân thành công!');
      window.setTimeout(() => setStatusMsg(''), 3200);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Chưa thể lưu thay đổi lúc này. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 py-8 pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[240px_1fr_290px]">
          {/* LEFT SETTINGS MENU (Matching Gody Image 4) */}
          <aside className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <h2 className="px-2 text-lg font-extrabold text-slate-900">Cài đặt</h2>
            <nav className="mt-4 space-y-1.5" aria-label="Menu cài đặt tài khoản">
              <button
                type="button"
                onClick={() => setSection('account')}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  section === 'account'
                    ? 'border border-orange-300 bg-orange-50/60 text-orange-600'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <UserIcon className="h-4 w-4" />
                  Quản lý tài khoản
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setSection('achievements')}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  section === 'achievements'
                    ? 'border border-orange-300 bg-orange-50/60 text-orange-600'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Award className="h-4 w-4" />
                  Bảng thành tích du lịch
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>

              <Link
                to="/bookings"
                className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Bookmark className="h-4 w-4" />
                  Đơn hàng &amp; Đặt chỗ
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>

              <Link
                to="/travel-map"
                className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MapPinned className="h-4 w-4" />
                  My Travel Map
                </span>
                <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-600">
                  Mới
                </span>
              </Link>

              <Link
                to="/my-trips"
                className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Map className="h-4 w-4" />
                  Chuyến đi của tôi
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>

              <Link
                to="/favorites"
                className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Heart className="h-4 w-4" />
                  Địa điểm yêu thích
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>

              {!isPartner && (
                <Link
                  to="/become-partner"
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Building2 className="h-4 w-4" />
                    Trở thành đối tác
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </Link>
              )}
            </nav>
          </aside>

          {/* CENTER CONTENT: THÔNG TIN CÁ NHÂN OR BẢNG THÀNH TÍCH */}
          <main className="min-w-0 space-y-5">
            {section === 'account' ? (
              <>
                <h1 className="text-2xl font-black tracking-tight text-slate-900 uppercase">
                  THÔNG TIN CÁ NHÂN
                </h1>

                <form
                  onSubmit={handleSave}
                  className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-6"
                >
                  <h2 className="text-base font-extrabold text-slate-900">Thông tin cơ bản</h2>

                  {/* Avatar row */}
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
                    <div className="flex items-center gap-4">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={fullName}
                          className="h-16 w-16 rounded-full object-cover shadow-xs"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-blue-300 to-blue-600 text-white">
                          <UserIcon className="h-8 w-8" />
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-bold text-slate-900">Ảnh hồ sơ</p>
                        <p className="text-xs text-slate-500">
                          Ảnh giúp mọi người nhận ra bạn trên cộng đồng du lịch.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAvatarModal(true)}
                      className="rounded-xl border border-orange-300 px-4 py-2 text-xs font-bold text-orange-600 transition-colors hover:bg-orange-50 cursor-pointer"
                    >
                      Thay đổi
                    </button>
                  </div>

                  {/* Name & Gender */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-bold text-slate-700">Họ và tên</span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-bold text-slate-700">Giới tính</span>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-400 focus:outline-none"
                      >
                        <option value="">Chọn giới tính</option>
                        <option value="Nam">Nam</option>
                        <option value="Nữ">Nữ</option>
                        <option value="Khác">Khác</option>
                      </select>
                    </label>
                  </div>

                  {/* Phone & Date of Birth */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-bold text-slate-700">Số điện thoại</span>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Thêm số điện thoại của bạn"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-400 focus:outline-none"
                      />
                    </label>
                    <div>
                      <span className="mb-1.5 block text-xs font-bold text-slate-700">Ngày sinh</span>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          aria-label="Ngày sinh"
                          value={birthDay}
                          onChange={(e) => setBirthDay(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm focus:border-orange-400 focus:outline-none"
                        >
                          <option value="">Ngày</option>
                          {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Tháng sinh"
                          value={birthMonth}
                          onChange={(e) => setBirthMonth(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm focus:border-orange-400 focus:outline-none"
                        >
                          <option value="">Tháng</option>
                          {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((m) => (
                            <option key={m} value={m}>Tháng {m}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Năm sinh"
                          value={birthYear}
                          onChange={(e) => setBirthYear(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm focus:border-orange-400 focus:outline-none"
                        >
                          <option value="">Năm</option>
                          {Array.from({ length: 65 }, (_, i) => String(2012 - i)).map((y) => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Email (Read-only with badge) */}
                  <div>
                    <span className="mb-1.5 block text-xs font-bold text-slate-700">Địa chỉ Email</span>
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                      <span className="text-sm font-medium text-slate-700">{user.email}</span>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                        Đã xác thực
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Dùng để đăng nhập và nhận thông báo đặt chỗ.
                    </p>
                  </div>

                  {/* Short Bio */}
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold text-slate-700">Giới thiệu bản thân</span>
                    <textarea
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Chia sẻ sở thích du lịch của bạn (VD: Mê săn mây Đà Lạt, thích phượt biển miền Trung...)"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-400 focus:outline-none"
                    />
                  </label>

                  {statusMsg && (
                    <p className="rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700">
                      ✓ {statusMsg}
                    </p>
                  )}
                  {errorMsg && (
                    <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700">
                      {errorMsg}
                    </p>
                  )}

                  <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                    <Link
                      to="/profile"
                      className="text-xs font-bold text-slate-500 hover:text-orange-600"
                    >
                      ← Xem trang cá nhân
                    </Link>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              /* BẢNG THÀNH TÍCH DU LỊCH */
              <>
                <h1 className="text-2xl font-black tracking-tight text-slate-900 uppercase">
                  BẢNG THÀNH TÍCH DU LỊCH
                </h1>
                <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl bg-orange-50 p-4 text-center">
                      <p className="text-2xl font-black text-orange-600">{visitedCount34}/34</p>
                      <p className="text-xs font-semibold text-slate-600">Tỉnh thành đã đi</p>
                    </div>
                    <div className="rounded-2xl bg-indigo-50 p-4 text-center">
                      <p className="text-2xl font-black text-indigo-600">{tripsCount}</p>
                      <p className="text-xs font-semibold text-slate-600">Hành trình đã lưu</p>
                    </div>
                    <div className="rounded-2xl bg-emerald-50 p-4 text-center">
                      <p className="text-2xl font-black text-emerald-600">{bookingsCount}</p>
                      <p className="text-xs font-semibold text-slate-600">Đơn đặt chỗ</p>
                    </div>
                    <div className="rounded-2xl bg-amber-50 p-4 text-center">
                      <p className="text-2xl font-black text-amber-600">{postsCount}</p>
                      <p className="text-xs font-semibold text-slate-600">Bài chia sẻ</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {[
                      { title: 'Khởi đầu hành trình', desc: 'Đánh dấu tỉnh thành đầu tiên trên My Travel Map', done: visitedCount34 >= 1, pts: '+30 điểm/tỉnh' },
                      { title: 'Nhà thiết kế lịch trình', desc: 'Tạo và lưu ít nhất 1 chuyến đi cá nhân', done: tripsCount >= 1, pts: '+40 điểm' },
                      { title: 'Thành viên cộng đồng', desc: 'Đăng bài chia sẻ trải nghiệm hoặc album ảnh du lịch', done: postsCount >= 1, pts: '+35 điểm' },
                      { title: 'Tín đồ xê dịch (10+ tỉnh thành)', desc: 'Khám phá ít nhất 10 tỉnh thành trên khắp Việt Nam', done: visitedCount34 >= 10, pts: 'Huy hiệu Bạc' },
                    ].map((badge) => (
                      <div
                        key={badge.title}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
                          badge.done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <CheckCircle2 className={`h-5 w-5 ${badge.done ? 'text-emerald-600' : 'text-slate-300'}`} />
                          <div>
                            <p className="text-sm font-bold text-slate-900">{badge.title}</p>
                            <p className="text-xs text-slate-500">{badge.desc}</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-orange-600 border border-orange-100">
                          {badge.pts}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </main>

          {/* RIGHT SIDEBAR (Exact Match to Gody Image 4!) */}
          <aside className="space-y-5">
            {/* Dark Navy Explorer Rank Card */}
            <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-5 text-white shadow-md">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold tracking-wider">
                  {rankInfo.level}
                </span>
                <Crown className="h-5 w-5 text-amber-400" />
              </div>
              <h3 className="mt-4 text-xl font-black italic tracking-wide">{rankInfo.title}</h3>
              <p className="mt-1 text-xs text-slate-300">Số dư: {hugoPoints} HuGo-Point</p>

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>{rankInfo.next}</span>
                  <span className="font-bold text-white">{rankInfo.pct}%</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-orange-400 transition-all duration-300"
                    style={{ width: `${rankInfo.pct}%` }}
                  />
                </div>
                {remainingPts > 0 && (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Còn {remainingPts} HuGo-Point để thăng hạng tiếp theo
                  </p>
                )}
              </div>
            </div>

            {/* Đặc quyền hiện tại */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3.5">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                Đặc quyền hiện tại
              </h3>
              <ul className="space-y-2 text-xs text-slate-600">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  x1 Tích điểm HuGo-Point cho mỗi chuyến đi
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  Lưu không giới hạn My Travel Map &amp; Lịch trình AI
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  Ưu đãi thành viên khi đặt phòng khách sạn
                </li>
              </ul>
              <button
                type="button"
                onClick={() => setSection('achievements')}
                className="w-full rounded-xl border border-orange-300 py-2.5 text-xs font-extrabold uppercase tracking-wide text-orange-600 transition-colors hover:bg-orange-50 cursor-pointer"
              >
                Xem bảng thành tích
              </button>
            </div>

            {/* Cần hỗ trợ */}
            <div className="rounded-3xl border border-sky-100 bg-sky-50/70 p-5 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white">
                  <Headphones className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-extrabold text-slate-900">Cần hỗ trợ?</h3>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Trợ lý HuGo AI và đội ngũ chăm sóc khách hàng luôn sẵn sàng giúp bạn 24/7.
              </p>
              <Link
                to="/assistant"
                className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline"
              >
                <Bell className="h-3.5 w-3.5" /> Trò chuyện với HuGo AI →
              </Link>
            </div>
          </aside>
        </div>
      </div>

      {/* Avatar Picker Modal */}
      {avatarModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setAvatarModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Chọn ảnh hồ sơ mới</h2>
              <button
                type="button"
                onClick={() => setAvatarModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {AVATAR_CHOICES.map((url) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => {
                    setAvatarUrl(url);
                    setAvatarModal(false);
                  }}
                  className="aspect-square overflow-hidden rounded-2xl border-2 border-transparent hover:border-orange-500 cursor-pointer"
                >
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customAvatarUrl.trim()) {
                  setAvatarUrl(customAvatarUrl.trim());
                  setCustomAvatarUrl('');
                  setAvatarModal(false);
                }
              }}
              className="flex gap-2 border-t border-slate-100 pt-3"
            >
              <input
                type="url"
                value={customAvatarUrl}
                onChange={(e) => setCustomAvatarUrl(e.target.value)}
                placeholder="Hoặc dán link ảnh đại diện..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                Chọn
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
