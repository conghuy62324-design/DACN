import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Image as ImageIcon,
  Info,
  MapPin,
  Plus,
  Tag,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { CommunityPostType, CommunityService } from '../services/communityService';
import { DESTINATION_GUIDES } from '../constants/destinationsData';
import { useAuth } from '../context/AuthContext';

const COVER_SAMPLES = [
  { url: '/images/travel/phu-quoc-1920.webp', label: 'Phú Quốc' },
  { url: '/images/travel/da-lat-lake-1920.webp', label: 'Đà Lạt' },
  { url: '/images/travel/nha-trang-1920.webp', label: 'Nha Trang' },
  { url: '/images/travel/da-nang-1920.webp', label: 'Đà Nẵng' },
  { url: '/images/travel/hoi-an-1920.webp', label: 'Hội An' },
  { url: '/images/travel/hue-1920.webp', label: 'Huế' },
  { url: '/images/travel/ha-long-1920.webp', label: 'Hạ Long' },
  { url: '/images/travel/sa-pa-1920.webp', label: 'Sa Pa' },
  { url: '/images/travel/quy-nhon-coast-1600.webp', label: 'Quy Nhơn' },
  { url: '/images/travel/ha-noi-1920.webp', label: 'Hà Nội' },
  { url: '/images/travel/vung-tau-1920.webp', label: 'Vũng Tàu' },
  { url: '/images/travel/ho-chi-minh-1920.webp', label: 'TP.HCM' },
];

const DRAFT_KEY = 'hugo_community_post_draft_v1';

export const CommunityCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const initialType = (searchParams.get('type') || 'EXPERIENCE').toUpperCase() as CommunityPostType;
  const [postType, setPostType] = useState<CommunityPostType>(
    ['EXPERIENCE', 'ALBUM', 'REVIEW', 'QA'].includes(initialType) ? initialType : 'EXPERIENCE'
  );
  const [coverImage, setCoverImage] = useState<string>('');
  const [extraImages, setExtraImages] = useState<string[]>([]);
  const [showSamplePicker, setShowSamplePicker] = useState(false);

  const [title, setTitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [destinationName, setDestinationName] = useState('Phú Quốc');
  const [startDate, setStartDate] = useState('');
  const [tripDuration, setTripDuration] = useState('');
  const [costEstimate, setCostEstimate] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [authorName, setAuthorName] = useState(user?.fullName || '');

  const [showTips, setShowTips] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
    if (user?.fullName && !authorName) setAuthorName(user.fullName);
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const d = JSON.parse(saved);
        if (d.title) setTitle(d.title);
        if (d.excerpt) setExcerpt(d.excerpt);
        if (d.content) setContent(d.content);
        if (d.coverImage) setCoverImage(d.coverImage);
        if (Array.isArray(d.extraImages)) setExtraImages(d.extraImages);
        if (d.destinationName) setDestinationName(d.destinationName);
        if (d.startDate) setStartDate(d.startDate);
        if (d.tripDuration) setTripDuration(d.tripDuration);
        if (d.costEstimate) setCostEstimate(d.costEstimate);
        if (d.tagInput) setTagInput(d.tagInput);
      }
    } catch {
      // ignore
    }
  }, [user?.fullName]);

  const readFileAsDataUrl = (file: File, onDone: (dataUrl: string) => void) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onDone(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readFileAsDataUrl(file, (url) => setCoverImage(url));
    e.target.value = '';
  };

  const handleGalleryUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    files.forEach((f) => {
      readFileAsDataUrl(f, (url) => {
        setExtraImages((prev) => (prev.length < 6 ? [...prev, url] : prev));
      });
    });
    e.target.value = '';
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          postType,
          title,
          excerpt,
          content,
          coverImage,
          extraImages,
          destinationName,
          startDate,
          tripDuration,
          costEstimate,
          tagInput,
        })
      );
      setToast('Đã lưu bản nháp bài viết!');
      window.setTimeout(() => setToast(''), 2600);
    } catch {
      setToast('Bản nháp quá lớn (ảnh tải lên dung lượng cao), hãy thử ảnh nhẹ hơn.');
    }
  };

  const appendTemplate = (snippet: string) => {
    setContent((prev) => (prev ? `${prev}\n\n${snippet}` : snippet));
  };

  const handlePublish = async () => {
    const finalAuthor = authorName.trim() || user?.fullName || 'Thành viên HuGo';
    if (title.trim().length < 4) {
      setError('Vui lòng nhập tiêu đề bài viết (tối thiểu 4 ký tự).');
      return;
    }
    const finalContent = content.trim() || excerpt.trim();
    if (finalContent.length < 10) {
      setError('Vui lòng nhập nội dung chia sẻ tối thiểu 10 ký tự.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const allImages = [
        coverImage || `/images/travel/${DESTINATION_GUIDES.find((d) => d.name === destinationName)?.slug || 'phu-quoc'}-960.webp`,
        ...extraImages,
      ].filter((x, i, arr) => x && arr.indexOf(x) === i);

      const tags = tagInput
        .split(/[,#]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const created = await CommunityService.createPost({
        authorName: finalAuthor,
        authorAvatar: user?.avatarUrl || '/images/avatars/av-01.jpg',
        postType,
        title: title.trim(),
        excerpt: excerpt.trim(),
        content: finalContent,
        destinationName,
        startDate,
        tripDuration,
        costEstimate,
        images: allImages,
        tags: tags.length ? tags : [destinationName],
      });

      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      navigate(`/community/${created.id}`);
    } catch (err: any) {
      setError(err?.message || 'Chưa thể đăng bài lúc này. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white pb-28">
      {/* COVER UPLOAD BANNER (Exact Match to Gody.vn Image 2!) */}
      <div className="relative h-64 w-full overflow-hidden border-b border-slate-100 bg-gradient-to-r from-sky-50 via-white to-orange-50 sm:h-72">
        {coverImage ? (
          <>
            <img src={coverImage} alt="Ảnh bìa bài viết" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-black/25" />
            <div className="absolute right-6 bottom-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow hover:bg-orange-600 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" /> Đổi ảnh từ máy
              </button>
              <button
                type="button"
                onClick={() => setShowSamplePicker((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-4 py-2 text-xs font-bold text-slate-800 shadow hover:bg-white cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5 text-orange-500" /> Chọn ảnh mẫu
              </button>
              <button
                type="button"
                onClick={() => setCoverImage('')}
                className="rounded-xl bg-black/55 p-2 text-white hover:bg-black/75 cursor-pointer"
                aria-label="Xóa ảnh bìa"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <ImageIcon className="h-10 w-10 text-slate-400" strokeWidth={1.5} />
            <p className="mt-2 text-base font-extrabold text-slate-800">Thêm hình ảnh cover bài viết</p>
            <p className="mt-0.5 text-xs text-slate-500">(Hình ảnh tối ưu: 1350px x 480px)</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-orange-600 cursor-pointer"
              >
                <ImageIcon className="h-4 w-4" />
                Thêm hình ảnh
              </button>
              <button
                type="button"
                onClick={() => setShowSamplePicker((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-white px-5 py-2.5 text-xs font-bold text-orange-600 transition-colors hover:bg-orange-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Chọn từ kho ảnh HuGo
              </button>
            </div>
          </div>
        )}
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleCoverUpload}
        />

        <Link
          to="/community"
          className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Quay lại Cộng đồng
        </Link>
      </div>

      {/* Optional Sample Cover Picker Drawer */}
      {showSamplePicker && (
        <div className="border-b border-slate-200 bg-slate-50 py-4">
          <div className="mx-auto max-w-4xl px-4">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-extrabold text-slate-700">Chọn ảnh bìa từ bộ ảnh du lịch HuGo Travel:</p>
              <button
                type="button"
                onClick={() => setShowSamplePicker(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {COVER_SAMPLES.map((s) => (
                <button
                  key={s.url}
                  type="button"
                  onClick={() => {
                    setCoverImage(s.url);
                    setDestinationName(s.label);
                    setShowSamplePicker(false);
                  }}
                  className="group relative aspect-[16/10] overflow-hidden rounded-lg border-2 border-transparent hover:border-orange-500 cursor-pointer"
                >
                  <img src={s.url} alt={s.label} className="h-full w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-[10px] font-bold text-white">
                    {s.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MAIN EDITOR BODY (Matching Gody.vn Image 2!) */}
      <div className="mx-auto max-w-4xl px-4 pt-8 sm:px-6 space-y-5">
        {/* Title input with 0/80 counter */}
        <div className="relative">
          <input
            type="text"
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tiêu đề bài viết"
            className="w-full rounded-2xl border border-slate-200 bg-white px-5 py-4 pr-16 text-lg font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-orange-400 focus:outline-none"
          />
          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-xs font-medium text-slate-400">
            {title.length}/80
          </span>
        </div>

        {/* Guide toggle + Post type / destination / author row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowTips((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
          >
            <Info className="h-4 w-4" />
            Hướng dẫn viết bài chia sẻ trên HuGo Travel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['EXPERIENCE', 'Trải nghiệm'],
                ['ALBUM', 'Album ảnh'],
                ['REVIEW', 'Review'],
                ['QA', 'Hỏi đáp'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPostType(k)}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  postType === k
                    ? 'bg-orange-500 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-orange-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {showTips && (
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs leading-relaxed text-slate-700">
            <strong>Mẹo viết bài hay:</strong> Chọn ảnh bìa rõ nét, tóm tắt cảm nhận ở phần <em>Giới thiệu ngắn</em>, ghi rõ số ngày và chi phí để cộng đồng dễ tham khảo, sau đó kể lại hành trình theo từng ngày (Ngày 1, Ngày 2...) kèm tên quán ăn &amp; khách sạn bạn đã trải nghiệm.
          </div>
        )}

        {/* Short Excerpt Box */}
        <textarea
          rows={3}
          value={excerpt}
          onChange={(e) => setExcerpt(e.target.value)}
          placeholder="Giới thiệu ngắn..."
          className="w-full rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-orange-400 focus:outline-none"
        />

        {/* 4-column Trip Meta Row (Matching Gody Image 2!) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 focus-within:border-orange-400">
            <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Ngày bắt đầu"
              className="w-full text-xs text-slate-700 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 focus-within:border-orange-400">
            <Clock className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={tripDuration}
              onChange={(e) => setTripDuration(e.target.value)}
              placeholder="Tổng số ngày (VD: 3N2Đ)"
              className="w-full text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 focus-within:border-orange-400">
            <Wallet className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={costEstimate}
              onChange={(e) => setCostEstimate(e.target.value)}
              placeholder="Chi phí chuyến đi"
              className="w-full text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 focus-within:border-orange-400">
            <Tag className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Nhập tìm kiếm tag..."
              className="w-full text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
        </div>

        {/* Destination & Author Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3">
            <MapPin className="h-4 w-4 shrink-0 text-orange-500" />
            <select
              value={destinationName}
              onChange={(e) => setDestinationName(e.target.value)}
              className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
            >
              {DESTINATION_GUIDES.map((d) => (
                <option key={d.slug} value={d.name}>
                  Điểm đến: {d.name}
                </option>
              ))}
              <option value="Ninh Bình">Điểm đến: Ninh Bình</option>
              <option value="Hà Giang">Điểm đến: Hà Giang</option>
              <option value="Côn Đảo">Điểm đến: Côn Đảo</option>
              <option value="Việt Nam">Điểm đến: Việt Nam</option>
            </select>
          </label>
          <label className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3">
            <span className="text-xs font-bold text-slate-500 shrink-0">Tác giả:</span>
            <input
              type="text"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Nhập tên tác giả..."
              className="w-full text-xs font-semibold text-slate-800 focus:outline-none"
            />
          </label>
        </div>

        {/* Main Diary Content Editor */}
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
            <span className="text-xs font-bold text-slate-500 mr-1">Chèn nhanh:</span>
            {[
              { label: '+ Ngày 1', text: '✨ Ngày 1: Di chuyển, nhận phòng và khám phá điểm đầu tiên...' },
              { label: '+ Ngày 2', text: '✨ Ngày 2: Tham quan các địa danh nổi bật & thưởng thức đặc sản...' },
              { label: '+ Ngày 3', text: '✨ Ngày 3: Mua quà đặc sản, cà phê sáng và trở về...' },
              { label: '+ Mẹo hay', text: '💡 Kinh nghiệm & lưu ý:\n- Nên đặt phòng trước...\n- Thời điểm chụp ảnh đẹp nhất...' },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => appendTemplate(b.text)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-600 cursor-pointer"
              >
                {b.label}
              </button>
            ))}
          </div>
          <textarea
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Kể lại chi tiết hành trình chuyến đi, quán ăn ngon, khách sạn đẹp và những trải nghiệm đáng nhớ của bạn..."
            className="w-full px-5 py-4 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        {/* Extra Album Photos Section */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-slate-900">Ảnh album đính kèm ({extraImages.length}/6)</p>
              <p className="text-xs text-slate-500">Thêm nhiều ảnh để bài chia sẻ sinh động hơn</p>
            </div>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-white px-3.5 py-2 text-xs font-bold text-orange-600 hover:bg-orange-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Tải ảnh từ máy
            </button>
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleGalleryUpload}
            />
          </div>

          {extraImages.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
              {extraImages.map((img, idx) => (
                <div key={idx} className="relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <img src={img} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setExtraImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1 right-1 rounded-full bg-black/65 p-1 text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Quick click-to-add from travel samples */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {COVER_SAMPLES.slice(0, 8).map((s) => {
              const added = extraImages.includes(s.url);
              return (
                <button
                  key={s.url}
                  type="button"
                  onClick={() =>
                    setExtraImages((prev) =>
                      prev.includes(s.url) ? prev.filter((x) => x !== s.url) : prev.length < 6 ? [...prev, s.url] : prev
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    added ? 'bg-orange-500 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-orange-300'
                  }`}
                >
                  {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                  Ảnh {s.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">{error}</p>
        )}
      </div>

      {toast && (
        <div className="fixed right-6 bottom-20 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* STICKY BOTTOM BAR (Exact Match to Gody.vn Image 2: "Lưu nháp" + "Đăng bài"!) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 py-3.5 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-center gap-3 px-4">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="rounded-full border border-slate-300 bg-white px-7 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            Lưu nháp
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handlePublish()}
            className="rounded-full bg-orange-500 px-9 py-2.5 text-sm font-extrabold text-white shadow-md transition-colors hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Đang đăng bài...' : 'Đăng bài'}
          </button>
        </div>
      </div>
    </div>
  );
};
