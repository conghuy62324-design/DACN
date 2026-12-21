import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

/**
 * Tín hiệu rút từ đánh giá đã đăng của khách: điểm sao thật, tỷ lệ chê, điểm phụ (phục vụ, giá, vị trí, trải nghiệm)
 * và những điều khách hay nhắc trong bình luận. Chỉ đọc bình luận khách cho phép dùng cho AI (ai_usage_allowed);
 * không giữ nội dung bình luận hay danh tính, chỉ giữ số đếm theo chủ đề.
 */
export interface ReviewSignal {
  count: number;
  /** Trung bình sao của các đánh giá đã đăng. */
  stars: number;
  /** Tỷ lệ đánh giá 3 sao trở xuống. */
  lowShare: number;
  service?: number; price?: number; location?: number; experience?: number;
  /** Số bình luận nhắc tới từng chủ đề (chỉ ý khen hoặc mô tả, câu phủ định không tính). */
  topics: Record<string, number>;
  /** Số bình luận đã đọc chủ đề. */
  analyzed: number;
}

/** Chủ đề khách hay nhắc, viết không dấu để so với bình luận đã bỏ dấu. */
export const REVIEW_TOPICS: Record<string, { label: string; re: RegExp }> = {
  family: { label: 'hợp đi cùng gia đình, trẻ em', re: /\b(?:gia dinh|tre em|tre nho|cac be|con nho|em be)\b/ },
  view: { label: 'view đẹp', re: /\b(?:view|ngam canh|khung canh|canh dep|ban cong)\b/ },
  beach: { label: 'gần biển', re: /\b(?:gan bien|ra bien|sat bien|bai bien|view bien)\b/ },
  quiet: { label: 'yên tĩnh', re: /\b(?:yen tinh|binh yen|thu gian|chill)\b/ },
  clean: { label: 'sạch sẽ', re: /\b(?:sach se|sach)\b/ },
  staff: { label: 'phục vụ nhiệt tình', re: /\b(?:nhiet tinh|than thien|de thuong|chu dao|ho tro)\b/ },
  tasty: { label: 'món ngon', re: /\b(?:ngon|dam da|tuoi|mon an)\b/ },
  value: { label: 'giá hợp lý', re: /\b(?:gia (?:hop ly|mem|re|phai chang)|bo re|dang tien|xung dang)\b/ },
  photo: { label: 'nhiều góc chụp ảnh', re: /\b(?:chup anh|check in|song ao|goc chup)\b/ },
  sunset: { label: 'ngắm hoàng hôn', re: /\b(?:hoang hon|binh minh|san may)\b/ },
  pool: { label: 'hồ bơi đẹp', re: /\b(?:ho boi|be boi)\b/ },
  breakfast: { label: 'bữa sáng ngon', re: /\b(?:an sang|bua sang|buffet sang)\b/ },
  central: { label: 'vị trí trung tâm, tiện đi lại', re: /\b(?:trung tam|tien di lai|gan cho|di bo)\b/ },
  history: { label: 'giàu giá trị văn hóa, lịch sử', re: /\b(?:lich su|van hoa|di tich|co kinh)\b/ },
  guide: { label: 'hướng dẫn viên tốt', re: /\b(?:huong dan vien|thuyet minh)\b/ },
  crowded: { label: 'hay đông khách', re: /\b(?:dong khach|dong nguoi|cho lau|xep hang|chen chuc)\b/ },
  noisy: { label: 'hơi ồn', re: /\b(?:hoi on|on ao|rat on|tieng on)\b/ },
};
/** Chủ đề chê: làm giảm điểm. */
const NEGATIVE = new Set(['crowded', 'noisy']);

const fold = (v: string) => (v || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ');
const NEGATED = /\b(?:khong|chua|cha|chang|thieu)\s+(?:\w+\s+)?$/;

let cache: { at: number; map: Map<string, ReviewSignal> } | undefined;
let loading: Promise<Map<string, ReviewSignal>> | undefined;
const TTL = 10 * 60_000;

/** Đếm chủ đề trong một bình luận; bỏ qua chỗ bị phủ định ("không sạch"). */
export function reviewTopics(comment: string): string[] {
  const text = fold(comment);
  const out: string[] = [];
  for (const [key, { re }] of Object.entries(REVIEW_TOPICS)) {
    const g = new RegExp(re.source, 'g');
    for (const m of text.matchAll(g)) {
      if (!NEGATED.test(text.slice(Math.max(0, m.index! - 20), m.index!))) { out.push(key); break; }
    }
  }
  return out;
}

async function load(): Promise<Map<string, ReviewSignal>> {
  const stars = await sequelize.query<any>(
    `SELECT target_id id, count(*)::int n, avg(rating)::float stars, avg((rating<=3)::int)::float low,
       avg(rating_service)::float service, avg(rating_price)::float price, avg(rating_location)::float location, avg(rating_experience)::float experience
     FROM reviews WHERE moderation_status='PUBLISHED' AND target_type='place' GROUP BY target_id`, { type: QueryTypes.SELECT });
  const map = new Map<string, ReviewSignal>();
  for (const r of stars) map.set(r.id, {
    count: r.n, stars: r.stars, lowShare: r.low, topics: {}, analyzed: 0,
    ...(r.service ? { service: r.service } : {}), ...(r.price ? { price: r.price } : {}),
    ...(r.location ? { location: r.location } : {}), ...(r.experience ? { experience: r.experience } : {}),
  });
  // Bình luận: chỉ những bài khách cho phép dùng cho AI, mỗi nơi tối đa 80 bài mới nhất.
  const comments = await sequelize.query<any>(
    `SELECT target_id id, comment FROM (
       SELECT target_id, comment, row_number() OVER (PARTITION BY target_id ORDER BY created_at DESC) k
       FROM reviews WHERE moderation_status='PUBLISHED' AND target_type='place' AND ai_usage_allowed=true) x WHERE k<=80`, { type: QueryTypes.SELECT });
  for (const c of comments) {
    const s = map.get(c.id); if (!s) continue;
    s.analyzed++;
    for (const t of reviewTopics(String(c.comment || ''))) s.topics[t] = (s.topics[t] || 0) + 1;
  }
  return map;
}

/** Bảng tín hiệu đánh giá, nạp lại mỗi 10 phút; lỗi cơ sở dữ liệu thì trả bảng rỗng (planner vẫn chạy). */
export async function reviewSignals(): Promise<Map<string, ReviewSignal>> {
  if (cache && Date.now() - cache.at < TTL) return cache.map;
  loading ??= load().then((map) => { cache = { at: Date.now(), map }; return map; })
    .catch(() => cache?.map ?? new Map()).finally(() => { loading = undefined; });
  return loading;
}
/** Bảng đã nạp (không chờ), dùng trong code đồng bộ. */
export const cachedReviewSignals = () => cache?.map;
/** Chỉ dùng trong test. */
export const setReviewSignalsForTest = (map?: Map<string, ReviewSignal>) => { cache = map ? { at: Date.now(), map } : undefined; };

/** Tỷ lệ bình luận nhắc tới một chủ đề. */
export const topicShare = (s: ReviewSignal | undefined, key: string) => s && s.analyzed >= 3 ? (s.topics[key] || 0) / s.analyzed : 0;

/**
 * Điểm chất lượng 0..1 theo đánh giá thật: trung bình Bayes của sao (ít đánh giá thì kéo về mức chung),
 * trừ tỷ lệ chê và chủ đề chê, cộng nhẹ khi điểm phụ phục vụ/giá cao.
 */
export function reviewQuality(s: ReviewSignal | undefined, fallbackRating?: number, fallbackCount?: number): number {
  const prior = 4.6, m = 12;
  const n = s?.count ?? fallbackCount ?? 0, avg = s?.stars ?? fallbackRating ?? prior;
  const bayes = (n * avg + m * prior) / (n + m);
  let q = (bayes - 3.5) / 1.5;
  if (s) {
    q -= s.lowShare * 0.6;
    q -= (topicShare(s, 'crowded') + topicShare(s, 'noisy')) * 0.15;
    const sub = [s.service, s.price, s.experience].filter((x): x is number => typeof x === 'number');
    if (sub.length) q += ((sub.reduce((a, b) => a + b, 0) / sub.length) - 4.5) * 0.1;
  }
  return Math.max(0, Math.min(1, q));
}

/** Chủ đề liên quan tới sở thích khách chọn. */
const PREF_TOPICS: Record<string, string[]> = {
  'bien': ['beach', 'view', 'sunset'], 'nghi-duong': ['quiet', 'pool', 'view'], 'am-thuc': ['tasty', 'value'],
  'check-in': ['photo', 'view', 'sunset'], 'van-hoa': ['history', 'guide'], 'thien-nhien': ['view', 'sunset', 'quiet'],
  'gia-dinh': ['family', 'clean'], 'phieu-luu': ['guide', 'view'], 'mua-sam': ['central'],
};
/** Mức khách khen đúng điều mình cần (0..1). */
export function reviewFit(s: ReviewSignal | undefined, preferences: string[] = []): number {
  if (!s || s.analyzed < 3) return 0;
  const keys = [...new Set(preferences.flatMap((p) => PREF_TOPICS[p] || []))];
  if (!keys.length) return 0;
  return Math.min(1, keys.reduce((sum, k) => sum + topicShare(s, k), 0) / Math.min(keys.length, 2));
}

/** Câu ngắn "khách khen ..." từ các chủ đề được nhắc nhiều nhất (bỏ chủ đề chê). */
export function praiseText(s: ReviewSignal | undefined, max = 2, first: string[] = []): string {
  if (!s || s.analyzed < 3) return '';
  // Điều khách đang hỏi (vd. gia đình) được nêu trước nếu bình luận thật sự hay nhắc.
  const top = Object.entries(s.topics).filter(([k, n]) => !NEGATIVE.has(k) && n / s.analyzed >= 0.15)
    .sort((a, b) => Number(first.includes(b[0])) - Number(first.includes(a[0])) || b[1] - a[1]).slice(0, max).map(([k]) => REVIEW_TOPICS[k].label);
  return top.join(', ');
}
/** "4,8★ (42 đánh giá)". */
export const starsText = (s: ReviewSignal | undefined) => s ? `${s.stars.toFixed(1).replace('.', ',')}★ (${s.count} đánh giá)` : '';
