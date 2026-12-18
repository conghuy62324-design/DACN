import React, { useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { BlogService } from '../services/blogService';
import { uploadImageToStorage } from '../services/uploadService';
import { useAuth } from '../context/AuthContext';
import { Image, MapPin, Wallet, Clock, Tag, AlertTriangle, PenLine, Upload, X, CheckCircle2, ArrowRight } from 'lucide-react';
import {CatalogBreadcrumb,catalogErrorText} from '../components/explore/CatalogPageFilters';
import '../styles/hg-catalog.css';

const COVER_SAMPLES = [
  { url: '/images/travel/nha-trang-1920.webp', label: 'Nha Trang' },
  { url: '/images/travel/phu-quoc-1920.webp', label: 'Phú Quốc' },
  { url: '/images/travel/da-lat-lake-1920.webp', label: 'Đà Lạt' },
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

export const BlogCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAdmin } = useAuth();
  const prefilledDraft = (location.state as any)?.prefilledDraft;

  const [title, setTitle] = useState(prefilledDraft?.title || '');
  const [destinationName, setDestinationName] = useState(prefilledDraft?.destination || '');
  const [excerpt, setExcerpt] = useState(prefilledDraft?.summary || '');
  const [content, setContent] = useState(prefilledDraft?.content || '');
  // Không điền sẵn ảnh/chi phí/thời gian mẫu: người viết tự nhập để tránh đăng số liệu không có thật.
  const [coverImage, setCoverImage] = useState('');
  const [showSampleCovers, setShowSampleCovers] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      setErrorMsg('');
      const url = await uploadImageToStorage(file, 'blog-cover');
      setCoverImage(url);
    } catch {
      setErrorMsg('Không thể tải ảnh bìa lên máy chủ.');
    }
  };
  const [costEstimate, setCostEstimate] = useState(
    prefilledDraft?.totalCostVND
      ? `${new Intl.NumberFormat('vi-VN').format(prefilledDraft.totalCostVND)} VNĐ`
      : ''
  );
  const [tripDuration, setTripDuration] = useState(prefilledDraft?.durationText || '');
  const [tagInput, setTagInput] = useState(
    prefilledDraft?.suggestedTags?.join(', ') || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedPost, setSubmittedPost] = useState<{ id: string; title: string } | null>(null);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !excerpt || !content) {
      setErrorMsg('Vui lòng điền đầy đủ tiêu đề, tóm tắt và nội dung bài viết.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const tags = tagInput.split(',').map((t: string) => t.trim()).filter(Boolean);
      const matchedSample = COVER_SAMPLES.find((s) =>
        destinationName.toLowerCase().includes(s.label.toLowerCase())
      );
      const finalCover = coverImage.trim() || matchedSample?.url || '/images/travel/phu-quoc-1920.webp';
      const newPost = await BlogService.createBlog({
        title,
        excerpt,
        content,
        destinationName,
        authorName: user?.fullName || 'Lữ khách HuGo Travel',
        authorAvatar: user?.avatarUrl,
        coverImage: finalCover,
        costEstimate,
        tripDuration,
        tags,
      });

      setSubmittedPost({ id: newPost.id, title: newPost.title || title });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      setErrorMsg(catalogErrorText(err, 'Không thể đăng bài viết lúc này. Vui lòng thử lại!'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="hg-cat">
      <header className="hg-cat-head">
        <div className="hg-container">
          <div className="hg-cat-narrow">
            <CatalogBreadcrumb items={[{label:'Trang chủ',to:'/'},{label:'Cẩm nang du lịch',to:'/blog'},{label:'Viết bài'}]}/>
            <p className="hg-cat-eyebrow"><PenLine size={16} aria-hidden="true"/>Góc chia sẻ cộng đồng</p>
            <h1 className="hg-cat-h1">Viết bài chia sẻ kinh nghiệm du lịch</h1>
            <p className="hg-cat-lead">
              Chia sẻ khoảnh khắc đẹp, mẹo tiết kiệm chi phí và gợi ý lịch trình cho những người yêu du lịch khác.
            </p>
          </div>
        </div>
      </header>

      <div className="hg-container hg-cat-main">
        <div className="hg-cat-narrow hg-cat-box">
          {errorMsg && (
            <p role="alert" className="hg-cat-notice hg-cat-notice--error">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{errorMsg}</span>
            </p>
          )}

          {submittedPost ? (
            <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-8 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md">
                <CheckCircle2 size={30} aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-extrabold text-slate-900">Đã gửi bài viết thành công!</h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Bài viết <strong className="text-slate-900">“{submittedPost.title}”</strong> đã được ghi nhận và sẽ hiển thị công khai trên Cẩm nang du lịch ngay sau khi quản trị viên phê duyệt.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/blog')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-600 transition-colors cursor-pointer"
                >
                  Về trang Cẩm nang du lịch <ArrowRight size={16} />
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin/blogs')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-6 py-2.5 text-sm font-bold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Duyệt ngay trong Admin
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedPost(null);
                    setTitle('');
                    setExcerpt('');
                    setContent('');
                    setCoverImage('');
                  }}
                  className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Viết bài khác
                </button>
              </div>
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="hg-cat-form">
            <label className="hg-cat-field">
              <span>Tiêu đề bài viết</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Kinh nghiệm du lịch Phú Quốc mùa đẹp nhất"
                className="hg-cat-input"
              />
            </label>

            <div className="hg-cat-form__grid">
              <label className="hg-cat-field">
                <span><MapPin size={16} aria-hidden="true" />Địa điểm du lịch</span>
                <input
                  type="text"
                  required
                  value={destinationName}
                  onChange={(e) => setDestinationName(e.target.value)}
                  placeholder="Đà Nẵng, Hội An, Sa Pa…"
                  className="hg-cat-input"
                />
              </label>

              <label className="hg-cat-field">
                <span><Clock size={16} aria-hidden="true" />Thời gian chuyến đi</span>
                <input
                  type="text"
                  value={tripDuration}
                  onChange={(e) => setTripDuration(e.target.value)}
                  placeholder="Ví dụ: 3 ngày 2 đêm"
                  className="hg-cat-input"
                />
              </label>
            </div>

            <div className="hg-cat-form__grid">
              <label className="hg-cat-field">
                <span><Wallet size={16} aria-hidden="true" />Chi phí ước tính</span>
                <input
                  type="text"
                  value={costEstimate}
                  onChange={(e) => setCostEstimate(e.target.value)}
                  placeholder="Ví dụ: 4.000.000đ / người"
                  className="hg-cat-input"
                />
              </label>

              <label className="hg-cat-field">
                <span><Tag size={16} aria-hidden="true" />Chủ đề (cách nhau bởi dấu phẩy)</span>
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="Mẹo du lịch, Ẩm thực, Check-in"
                  className="hg-cat-input"
                />
              </label>
            </div>

            <div className="hg-cat-field">
              <span><Image size={16} aria-hidden="true" />Ảnh bìa bài viết</span>
              <div className="flex flex-wrap items-center gap-2.5 mt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 transition-colors cursor-pointer"
                >
                  <Upload size={15} aria-hidden="true" />
                  Chọn ảnh từ thư mục máy tính
                </button>
                <button
                  type="button"
                  onClick={() => setShowSampleCovers((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-xs font-bold text-orange-700 hover:bg-orange-100 transition-colors cursor-pointer"
                >
                  <Image size={15} aria-hidden="true" />
                  {showSampleCovers ? 'Ẩn kho ảnh mẫu' : 'Chọn từ kho ảnh HuGo'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCoverFileChange}
                />
              </div>

              {showSampleCovers && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-2.5">
                  {COVER_SAMPLES.map((s) => (
                    <button
                      key={s.url}
                      type="button"
                      onClick={() => {
                        setCoverImage(s.url);
                        setShowSampleCovers(false);
                      }}
                      className={`relative aspect-[16/10] overflow-hidden rounded-lg border-2 cursor-pointer ${
                        coverImage === s.url ? 'border-orange-500' : 'border-transparent hover:border-orange-300'
                      }`}
                    >
                      <img src={s.url} alt={s.label} className="h-full w-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-[10px] font-bold text-white text-center">
                        {s.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {coverImage && (
                <div className="relative mt-2.5 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 max-h-56">
                  <img src={coverImage} alt="Xem trước ảnh bìa" className="w-full max-h-56 object-cover" />
                  <button
                    type="button"
                    onClick={() => setCoverImage('')}
                    aria-label="Xóa ảnh bìa"
                    className="absolute top-2 right-2 rounded-full bg-black/65 p-1.5 text-white hover:bg-black/85 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <input
                type="text"
                value={coverImage.startsWith('data:image/') ? '' : coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                placeholder="Hoặc dán đường dẫn ảnh (https://...) — để trống sẽ tự chọn ảnh theo địa điểm"
                className="hg-cat-input mt-2"
              />
              <span className="hg-cat-field__hint">
                {coverImage.startsWith('data:image/')
                  ? '✓ Đã tải ảnh bìa từ máy tính của bạn.'
                  : 'Bạn có thể tải ảnh từ máy tính, chọn từ kho ảnh HuGo hoặc dán link ảnh.'}
              </span>
            </div>

            <label className="hg-cat-field">
              <span>Tóm tắt ngắn (1–2 câu)</span>
              <textarea
                rows={2}
                required
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="Tóm tắt những điểm hấp dẫn nhất trong bài viết của bạn…"
                className="hg-cat-textarea"
              />
            </label>

            <label className="hg-cat-field">
              <span>Nội dung chi tiết</span>
              <textarea
                rows={10}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Kể về chuyến đi của bạn: phương tiện di chuyển, nơi lưu trú, món ăn ngon và những lưu ý cần thiết…"
                className="hg-cat-textarea"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg hg-cat-btn--block"
            >
              {submitting ? 'Đang gửi bài viết…' : 'Gửi bài viết'}
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  );
};
