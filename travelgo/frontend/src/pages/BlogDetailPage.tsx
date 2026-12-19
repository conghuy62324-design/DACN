import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { BlogService } from '../services/blogService';
import { BlogPost } from '../types';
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
  Info,
} from 'lucide-react';
import { formatDateVN } from '../utils/formatters';
import {CatalogBreadcrumb,CatalogState,catalogErrorText} from '../components/explore/CatalogPageFilters';
import '../styles/hg-catalog.css';

const initials = (name: string) => name.trim().split(/\s+/).slice(-1)[0]?.charAt(0).toUpperCase() || 'H';

export const BlogDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [blog, setBlog] = useState<BlogPost | null>(null);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  // Bình luận chỉ lưu tạm trong trình duyệt (chưa có API); không dựng sẵn bình luận mẫu.
  const [comments, setComments] = useState<{ id: string; name: string; text: string; date: string }[]>([]);
  const [newCommentName, setNewCommentName] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    const fetchBlog = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const data = await BlogService.getBlogById(id || 'b-1');
        setBlog(data);
        setLikesCount(data.likesCount);
      } catch (e: any) {
        console.error(e);
        setBlog(null);
        setLoadError(/không tìm thấy|không tồn tại/i.test(String(e?.message || '')) ? 'NOT_FOUND' : catalogErrorText(e, 'Chưa tải được bài viết. Vui lòng thử lại sau ít phút.'));
      } finally {
        setLoading(false);
      }
    };

    fetchBlog();
  }, [id, retry]);

  const handleLike = async () => {
    if (!blog || liked) return;
    setLiked(true);
    setLikesCount(likesCount + 1);
    try {
      await BlogService.likeBlog(blog.id);
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentName || !newCommentText) return;

    setComments([
      {
        id: `c-${Date.now()}`,
        name: newCommentName,
        text: newCommentText,
        date: new Date().toISOString().split('T')[0],
      },
      ...comments,
    ]);
    setNewCommentName('');
    setNewCommentText('');
  };

  const crumbs = (title?: string) => <CatalogBreadcrumb items={[{label:'Trang chủ',to:'/'},{label:'Cẩm nang du lịch',to:'/blog'},{label:title||'Bài viết'}]}/>;

  if (loading || !blog) {
    return (
      <div className="hg-cat hg-collection hg-p-misc hg-p-blog hg-p-blog-detail hg-rd">
        <div className="hg-container hg-cat-main">
          <div className="hg-rd-col">
            {crumbs()}
            {loading ? (
              <div role="status">
                <span className="hg-cat-sr">Đang tải bài viết…</span>
                <div className="hg-cat-skelhead" aria-hidden="true">
                  <span className="hg-cat-skel" />
                  <span className="hg-cat-skel" />
                </div>
                <div className="hg-cat-cover" aria-hidden="true"><span className="hg-cat-skel hg-cat-skel--fill" /></div>
              </div>
            ) : loadError === 'NOT_FOUND' ? (
              <CatalogState
                role="status"
                icon={<BookOpen size={32} aria-hidden="true" />}
                title="Không tìm thấy bài viết"
                text="Bài viết không tồn tại hoặc chưa được duyệt hiển thị."
                actions={<Link to="/blog" className="hg-cat-btn hg-cat-btn--outline">Xem cẩm nang khác</Link>}
              />
            ) : (
              <CatalogState
                role="alert"
                tone="error"
                title="Chưa tải được bài viết"
                text={loadError}
                actions={<>
                  <button type="button" className="hg-cat-btn hg-cat-btn--outline" onClick={() => setRetry((v) => v + 1)}>Thử lại</button>
                  <Link to="/blog" className="hg-cat-btn hg-cat-btn--ghost">Về trang cẩm nang</Link>
                </>}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hg-cat hg-collection hg-p-misc hg-p-blog hg-p-blog-detail hg-rd">
      <div className="hg-container hg-cat-main">
        <article className="hg-rd-article">
          <div className="hg-rd-col">
            {crumbs(blog.title)}
            {blog.tags.length > 0 && (
              <p className="hg-rd-tags">
                {blog.tags.slice(0, 3).map((t, idx) => (
                  <span key={idx}>#{t}</span>
                ))}
              </p>
            )}
            <h1 className="hg-rd-title">{blog.title}</h1>
            <div className="hg-rd-byline">
              <span className="hg-rd-avatar">
                {blog.authorAvatar ? <img src={blog.authorAvatar} alt="" /> : initials(blog.authorName)}
              </span>
              <p>
                <b>{blog.authorName}</b>
                <span>{formatDateVN(blog.createdAt)}</span>
              </p>
              <button
                type="button"
                onClick={handleLike}
                aria-pressed={liked}
                aria-label={`Thích bài viết, hiện có ${likesCount} lượt thích`}
                className="hg-rd-like"
              >
                <Heart size={18} aria-hidden="true" />
                <span>{likesCount}</span>
              </button>
            </div>
          </div>

          <figure className="hg-rd-cover">
            <img src={blog.coverImage} alt={blog.title} onError={(e) => e.currentTarget.parentElement?.classList.add('hg-cat-imgfail')} />
          </figure>

          <div className="hg-rd-col">
            <dl className="hg-rd-facts">
              <div><dt><MapPin size={16} aria-hidden="true" />Địa điểm</dt><dd>{blog.destinationName || '—'}</dd></div>
              <div><dt><Clock size={16} aria-hidden="true" />Thời gian</dt><dd>{blog.tripDuration || '—'}</dd></div>
              <div><dt><Wallet size={16} aria-hidden="true" />Chi phí</dt><dd>{blog.costEstimate || '—'}</dd></div>
            </dl>

            <div className="hg-rd-prose">{blog.content}</div>

            <aside className="hg-rd-cta">
              <div>
                <h2><Compass size={20} aria-hidden="true" />Thích lịch trình này?</h2>
                <p>Mở trong HuGo Planner để tự chọn ngày và ước tính chi phí.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate('/tour-planner', {
                    state: {
                      templateTour: {
                        destinationCity: blog.destinationName,
                        departureCity: 'Hà Nội',
                        priceVND: 4000000,
                      },
                    },
                  })
                }
                className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg"
              >
                <span>Tạo lịch trình</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </aside>

            <section className="hg-rd-comments" aria-labelledby="blog-comments-title">
              <h2 id="blog-comments-title" className="hg-rd-h2">
                <MessageSquare size={20} aria-hidden="true" />
                Bình luận ({comments.length})
              </h2>
              <p className="hg-rd-note"><Info size={16} aria-hidden="true" />Bình luận chỉ hiển thị trên thiết bị của bạn, chưa lưu lên máy chủ.</p>

              <form onSubmit={handleAddComment} className="hg-cat-form hg-rd-form">
                <label className="hg-cat-field">
                  <span>Họ tên</span>
                  <input
                    type="text"
                    required
                    value={newCommentName}
                    onChange={(e) => setNewCommentName(e.target.value)}
                    placeholder="Họ tên của bạn"
                    className="hg-cat-input"
                  />
                </label>
                <label className="hg-cat-field">
                  <span>Nội dung</span>
                  <textarea
                    rows={3}
                    required
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    placeholder="Chia sẻ cảm nghĩ hoặc mẹo du lịch của bạn…"
                    className="hg-cat-textarea"
                  />
                </label>
                <div>
                  <button type="submit" className="hg-cat-btn hg-cat-btn--primary">
                    <Send size={16} aria-hidden="true" />
                    <span>Gửi bình luận</span>
                  </button>
                </div>
              </form>

              {comments.length > 0 && (
                <div className="hg-cat-stack hg-cat-comments__list">
                  {comments.map((c) => (
                    <div key={c.id} className="hg-cat-review">
                      <div className="hg-cat-review__head">
                        <div className="hg-cat-review__who">
                          <span className="hg-cat-avatar">{initials(c.name)}</span>
                          <p className="hg-cat-review__name">{c.name}</p>
                        </div>
                        <span className="hg-cat-review__sub">{formatDateVN(c.date)}</span>
                      </div>
                      <p className="hg-cat-review__body">{c.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </article>
      </div>
    </div>
  );
};
