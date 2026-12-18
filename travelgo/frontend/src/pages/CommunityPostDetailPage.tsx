import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Clock,
  Heart,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Send,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CommunityComment,
  CommunityPost,
  CommunityService,
} from '../services/communityService';
import { useAuth } from '../context/AuthContext';
import { formatDateVN } from '../utils/formatters';
import { HotelGallery } from '../components/hotels/HotelGallery';

const QUICK_COMMENT_PHOTOS = [
  { url: '/images/travel/phu-quoc-960.webp', label: 'Phú Quốc' },
  { url: '/images/travel/da-lat-lake-960.webp', label: 'Đà Lạt' },
  { url: '/images/travel/hoi-an-960.webp', label: 'Hội An' },
  { url: '/images/travel/sa-pa-960.webp', label: 'Sa Pa' },
  { url: '/images/travel/ha-long-960.webp', label: 'Hạ Long' },
  { url: '/images/travel/da-nang-960.webp', label: 'Đà Nẵng' },
];

const TYPE_LABEL: Record<string, string> = {
  EXPERIENCE: 'Trải nghiệm du lịch',
  ALBUM: 'Album ảnh',
  REVIEW: 'Review thực tế',
  QA: 'Hỏi đáp cộng đồng',
};

export const CommunityPostDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const commentPhotoRef = useRef<HTMLInputElement | null>(null);

  const [post, setPost] = useState<CommunityPost | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [related, setRelated] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [shareMsg, setShareMsg] = useState('');

  // New comment form (with photo attachment!)
  const [authorName, setAuthorName] = useState(user?.fullName || '');
  const [commentText, setCommentText] = useState('');
  const [commentImage, setCommentImage] = useState<string>('');
  const [showQuickPhotos, setShowQuickPhotos] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  useEffect(() => {
    if (user?.fullName && !authorName) setAuthorName(user.fullName);
  }, [user?.fullName]);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!id) return;
    setLoading(true);
    setLiked(false);
    CommunityService.getPostById(id)
      .then((res) => {
        setPost(res.post);
        setComments(res.comments || []);
        setRelated(res.related || []);
      })
      .catch(() => setPost(null))
      .finally(() => setLoading(false));
  }, [id]);

  const handleLike = async () => {
    if (!post || liked) return;
    setLiked(true);
    setPost((p) => (p ? { ...p, likesCount: p.likesCount + 1 } : p));
    try {
      const likesCount = await CommunityService.likePost(post.id);
      setPost((p) => (p ? { ...p, likesCount } : p));
    } catch {
      // ignore
    }
  };

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setShareMsg('Đã sao chép liên kết bài chia sẻ!');
    window.setTimeout(() => setShareMsg(''), 2500);
  };

  const handleCommentFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCommentImage(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    const name = authorName.trim() || user?.fullName || '';
    if (name.length < 2 || commentText.trim().length < 3) return;
    setSubmitting(true);
    try {
      const saved = await CommunityService.addComment(post.id, {
        authorName: name,
        authorAvatar: user?.avatarUrl || undefined,
        comment: commentText.trim(),
        imageUrl: commentImage || undefined,
      });
      setComments((prev) => [saved, ...prev]);
      setPost((p) => (p ? { ...p, commentsCount: p.commentsCount + 1 } : p));
      setCommentText('');
      setCommentImage('');
      setShowQuickPhotos(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] grid place-items-center text-sm font-semibold text-slate-500">
        Đang tải bài chia sẻ...
      </div>
    );
  }

  if (!post) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-extrabold text-slate-900">Không tìm thấy bài chia sẻ</h1>
        <Link
          to="/community"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Quay lại Cộng đồng du lịch
        </Link>
      </div>
    );
  }

  const galleryItems = (post.images || []).map((url, idx) => ({
    id: `${post.id}-img-${idx}`,
    url,
    altText: `${post.title} – ảnh ${idx + 1}`,
  }));

  const paragraphs = (post.content || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen bg-slate-50/70 py-8 pb-20">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8">
        {/* Back link */}
        <Link
          to="/community"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-orange-600"
        >
          <ArrowLeft className="h-4 w-4" /> Quay lại Cộng đồng du lịch
        </Link>

        {/* Main Article Card */}
        <article className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xs">
          {/* Top Cover / Photo Mosaic */}
          {galleryItems.length > 0 && (
            <div className="p-4 sm:p-6 pb-0">
              <HotelGallery images={galleryItems} title={post.title} />
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-6">
            {/* Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-orange-50 border border-orange-200 px-3 py-0.5 text-xs font-bold text-orange-700">
                {TYPE_LABEL[post.postType] || 'Chia sẻ'}
              </span>
              {post.destinationName && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-0.5 text-xs font-bold text-slate-700">
                  <MapPin className="h-3.5 w-3.5 text-orange-500" />
                  {post.destinationName}
                </span>
              )}
            </div>

            {/* Title */}
            <h1 className="text-2xl font-black leading-tight text-slate-900 sm:text-3xl">
              {post.title}
            </h1>

            {/* Author & Actions Row */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-3">
                <img
                  src={post.authorAvatar || '/images/avatars/av-01.jpg'}
                  alt={post.authorName}
                  className="h-12 w-12 rounded-full border-2 border-orange-100 object-cover shadow-xs"
                />
                <div>
                  <p className="text-sm font-extrabold text-slate-900">{post.authorName}</p>
                  <p className="text-xs text-slate-500">Chia sẻ ngày {formatDateVN(post.createdAt)}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleLike()}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    liked
                      ? 'border-rose-200 bg-rose-50 text-rose-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                  Thích ({post.likesCount})
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  Chia sẻ
                </button>
                {shareMsg && <span className="text-xs font-semibold text-emerald-600">{shareMsg}</span>}
              </div>
            </div>

            {/* Optional Trip Facts Row */}
            {(post.tripDuration || post.costEstimate || post.startDate) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {post.startDate && (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-slate-50 px-4 py-3 text-xs">
                    <Calendar className="h-4 w-4 text-orange-500" />
                    <div>
                      <span className="block text-slate-500">Ngày khởi hành</span>
                      <strong className="text-slate-900">{post.startDate}</strong>
                    </div>
                  </div>
                )}
                {post.tripDuration && (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-slate-50 px-4 py-3 text-xs">
                    <Clock className="h-4 w-4 text-orange-500" />
                    <div>
                      <span className="block text-slate-500">Thời lượng</span>
                      <strong className="text-slate-900">{post.tripDuration}</strong>
                    </div>
                  </div>
                )}
                {post.costEstimate && (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-slate-50 px-4 py-3 text-xs">
                    <Wallet className="h-4 w-4 text-orange-500" />
                    <div>
                      <span className="block text-slate-500">Chi phí tham khảo</span>
                      <strong className="text-slate-900">{post.costEstimate}</strong>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Excerpt & Body */}
            <div className="space-y-4 text-[15.5px] leading-relaxed text-slate-700">
              {post.excerpt && (
                <p className="font-semibold text-slate-900 text-base">{post.excerpt}</p>
              )}
              {paragraphs.map((para, idx) => {
                if (/^(✨|Ngày\s+\d+)/i.test(para)) {
                  return (
                    <div key={idx} className="rounded-2xl border-l-4 border-orange-500 bg-orange-50/50 px-4 py-3.5 whitespace-pre-line text-slate-800">
                      {para}
                    </div>
                  );
                }
                if (/^(💡|Kinh nghiệm|Lưu ý)/i.test(para)) {
                  return (
                    <div key={idx} className="rounded-2xl border border-sky-200 bg-sky-50/60 px-4 py-3.5 whitespace-pre-line text-slate-800">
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

            {/* COMMENTS SECTION WITH REAL AVATARS & ATTACHED PHOTOS */}
            <section className="border-t border-slate-200 pt-7 space-y-5">
              <h2 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
                <MessageCircle className="h-5 w-5 text-orange-500" />
                Bình luận &amp; ảnh thực tế từ cộng đồng ({comments.length})
              </h2>

              <form
                onSubmit={handleSubmitComment}
                className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={user?.avatarUrl || '/images/avatars/av-01.jpg'}
                    alt=""
                    className="h-10 w-10 rounded-full object-cover shrink-0"
                  />
                  <input
                    type="text"
                    required
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Tên hiển thị của bạn..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold focus:border-orange-400 focus:outline-none"
                  />
                </div>

                <textarea
                  rows={3}
                  required
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Chia sẻ trải nghiệm của bạn, đặt câu hỏi hoặc đính kèm ảnh chuyến đi..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-orange-400 focus:outline-none"
                />

                {commentImage && (
                  <div className="relative inline-block">
                    <img
                      src={commentImage}
                      alt="Ảnh đính kèm bình luận"
                      className="h-24 w-36 rounded-xl border border-slate-200 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setCommentImage('')}
                      className="absolute -top-2 -right-2 rounded-full bg-slate-900 p-1 text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {showQuickPhotos && (
                  <div className="flex flex-wrap gap-2">
                    {QUICK_COMMENT_PHOTOS.map((img) => (
                      <button
                        key={img.url}
                        type="button"
                        onClick={() => {
                          setCommentImage(img.url);
                          setShowQuickPhotos(false);
                        }}
                        className="relative h-14 w-20 overflow-hidden rounded-lg border-2 border-transparent hover:border-orange-500 cursor-pointer"
                      >
                        <img src={img.url} alt={img.label} className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => commentPhotoRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-orange-400 hover:text-orange-600 cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5 text-orange-500" /> Tải ảnh lên
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickPhotos((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-orange-400 hover:text-orange-600 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-amber-500" /> Chọn ảnh nhanh
                    </button>
                    <input
                      ref={commentPhotoRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCommentFile}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-5 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submitting ? 'Đang gửi...' : 'Gửi bình luận'}
                  </button>
                </div>
              </form>

              <div className="space-y-4">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
                  >
                    <img
                      src={c.authorAvatar || '/images/avatars/av-02.jpg'}
                      alt={c.authorName}
                      className="h-10 w-10 rounded-full object-cover shrink-0 border border-slate-100"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{c.authorName}</span>
                        <span className="text-xs text-slate-400">· {formatDateVN(c.createdAt)}</span>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-700">{c.comment}</p>
                      {c.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxImg(c.imageUrl!)}
                          className="block overflow-hidden rounded-xl border border-slate-200 cursor-pointer group"
                        >
                          <img
                            src={c.imageUrl}
                            alt={`Ảnh chia sẻ của ${c.authorName}`}
                            loading="lazy"
                            className="h-40 w-60 object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </article>

        {/* Related Community Posts */}
        {related.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-extrabold text-slate-900">Bài chia sẻ liên quan</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {related.map((rp) => (
                <Link
                  key={rp.id}
                  to={`/community/${rp.id}`}
                  className="group flex gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs transition-all hover:border-orange-300 hover:shadow-md"
                >
                  {rp.images[0] && (
                    <img
                      src={rp.images[0]}
                      alt={rp.title}
                      className="h-24 w-28 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-orange-600">{rp.destinationName}</p>
                    <h3 className="mt-0.5 line-clamp-2 text-sm font-extrabold text-slate-900 group-hover:text-orange-600">
                      {rp.title}
                    </h3>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                      <img
                        src={rp.authorAvatar || '/images/avatars/av-03.jpg'}
                        alt=""
                        className="h-5 w-5 rounded-full object-cover"
                      />
                      <span className="truncate font-semibold">{rp.authorName}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxImg(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImg(null)}
            className="absolute top-4 right-4 rounded-full bg-white p-2 text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxImg}
            alt="Ảnh bình luận"
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
