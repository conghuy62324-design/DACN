/**
 * Nhận diện yêu cầu dẫn đường / chỉ đường trong chat HuGo AI
 * (ví dụ: "Dẫn tôi tới Chợ Hàn", "Chỉ đường đến Cầu Rồng", "Đường đi Hồ Gươm", "Dẫn tôi tới quán đó").
 * Tra cứu tọa độ thực trong 10.800 địa điểm & địa danh Việt Nam, trả về `dan_duong`, `dich`, `auto_dan_duong: true`
 * để ChatWidget tự động bật MapView chỉ đường từng bước (turn-by-turn).
 */
import { NavPlaceMatch, Point, searchNavigationTargets, stripAccents } from './geo.js';

export interface NavigationChatHit {
  answer: string;
  dan_duong?: { ten: string; lat: number; lon: number } | null;
  dich?: { ten: string; lat: number; lon: number };
  auto_dan_duong?: boolean;
  can_vi_tri?: boolean;
  diem?: Array<{
    ten: string;
    lat: number;
    lon: number;
    url?: string | null;
    diem?: number | null;
  }>;
  cards?: Array<{
    ten: string;
    diem: number | null;
    gia_tu: number | null;
    url: string;
  }>;
  hoi_lai?: { cau_hoi: string; nut: { nhan: string; hoi: string }[] };
  params: Record<string, unknown>;
}

const ITINERARY_GUARD = /\b(lich trinh|ke hoach|ngan sach|\d+\s*ngay|\d+\s*dem|tour\b)/i;

const COREF_TARGETS = new Set([
  'quan do',
  'cho do',
  'noi do',
  'dia diem do',
  'diem do',
  'khach san do',
  'nha hang do',
  'quan nay',
  'cho nay',
  'noi nay',
  'quan vua roi',
  'cho vua roi',
  'noi vua roi',
  'quan dau tien',
  'noi dau tien',
  'cho dau tien',
  'that place',
  'there',
]);

function extractDestinationQuery(question: string): { isNav: boolean; isSwitchAlt?: boolean; targetQuery: string } {
  const trimmed = question.trim();
  const norm = stripAccents(trimmed);

  // Người dùng bấm nút "Không phải quán này?" hoặc nói "quán khác" trên bản đồ dẫn đường
  if (/^(khong phai quan nay|khong phai cho nay|quan khac|cho khac|noi khac|doi quan khac|not this place|another place)\??$/.test(norm)) {
    return { isNav: true, isSwitchAlt: true, targetQuery: '' };
  }

  // Không cướp câu hỏi lập lịch trình nhiều ngày
  if (ITINERARY_GUARD.test(norm)) {
    return { isNav: false, targetQuery: '' };
  }

  const patterns: RegExp[] = [
    /(?:hay\s+|giup\s+(?:toi|minh)\s+|lam on\s+)?(?:dan|chi)\s+(?:toi|minh|em|anh|chi)?\s*(?:duong\s+)?(?:toi|den|di|ra|vao|len|xuong|qua|ve)\s+(.+)$/i,
    /(?:tim\s+duong|duong\s+di|cach\s+di|loi\s+di|mo\s+ban\s+do(?:\s+dan\s+duong)?)\s+(?:toi|den|ra|vao|di|ve)?\s*(.+)$/i,
    /(?:navigate|directions|route|take\s+me|guide\s+me|show\s+way)\s+to\s+(.+)$/i,
  ];

  // Khớp trên bản có dấu lẫn không dấu để giữ tên hiển thị sạch
  const cleanSuffix = (s: string) =>
    s
      .replace(/[?!.…]+$/g, '')
      .replace(/\b(nhe|nha|giup toi|giup minh|voi|duoc khong|dc ko|di|ngay|luon|dum|gium|please)\b\s*$/gi, '')
      .trim();

  // Dùng bản gốc có dấu cho regex tiếng Việt có dấu trước
  const vnPatterns: RegExp[] = [
    /(?:hãy\s+|giúp\s+(?:tôi|mình)\s+|làm ơn\s+)?(?:dẫn|chỉ)\s+(?:tôi|mình|em|anh|chị)?\s*(?:đường\s+)?(?:tới|đến|đi|ra|vào|lên|xuống|qua|về)\s+(.+)$/i,
    /(?:tìm\s+đường|đường\s+đi|cách\s+đi|lối\s+đi|mở\s+bản\s+đồ(?:\s+dẫn\s+đường)?)\s+(?:tới|đến|ra|vào|đi|về)?\s*(.+)$/i,
  ];

  for (const re of vnPatterns) {
    const m = trimmed.match(re);
    if (m?.[1]) {
      const target = cleanSuffix(m[1]);
      if (target.length >= 2) return { isNav: true, targetQuery: target };
    }
  }
  for (const re of patterns) {
    const m = norm.match(re);
    if (m?.[1]) {
      const target = cleanSuffix(m[1]);
      if (target.length >= 2) return { isNav: true, targetQuery: target };
    }
  }

  return { isNav: false, targetQuery: '' };
}

function findLastPlaceFromHistory(history: Array<{ question: string; answer: string; params?: Record<string, any> }>): NavPlaceMatch | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const p = history[i]?.params;
    if (p?.last_place && typeof p.last_place.lat === 'number' && typeof p.last_place.lon === 'number') {
      return p.last_place as NavPlaceMatch;
    }
    if (p?.nav_target && typeof p.nav_target.lat === 'number' && typeof p.nav_target.lon === 'number') {
      return p.nav_target as NavPlaceMatch;
    }
  }
  return null;
}

function findAlternativesFromHistory(history: Array<{ question: string; answer: string; params?: Record<string, any> }>): NavPlaceMatch[] {
  for (let i = history.length - 1; i >= 0; i--) {
    const alts = history[i]?.params?.nav_candidates;
    if (Array.isArray(alts) && alts.length > 1) {
      return alts.slice(1, 5) as NavPlaceMatch[];
    }
  }
  return [];
}

function buildPlaceSubtitle(m: NavPlaceMatch): string {
  const parts = [m.dia_chi, m.thanh_pho].filter(Boolean);
  if (parts.length === 2 && stripAccents(parts[0]!).includes(stripAccents(parts[1]!))) {
    return parts[0]!;
  }
  return parts.join(', ');
}

export async function tryResolveNavigationIntent(input: {
  question: string;
  position: Point | null;
  history: Array<{ question: string; answer: string; params?: Record<string, any> }>;
}): Promise<NavigationChatHit | null> {
  const parsed = extractDestinationQuery(input.question);
  if (!parsed.isNav) return null;

  // Trường hợp bấm "Không phải quán này?" hoặc hỏi "quán khác"
  if (parsed.isSwitchAlt) {
    const alts = findAlternativesFromHistory(input.history);
    if (!alts.length) {
      return {
        answer: 'Bạn hãy gõ rõ tên địa điểm hoặc khu vực bạn muốn đến (ví dụ: “Dẫn tôi tới Chợ Hàn” hoặc “Chỉ đường đến Cầu Rồng”) để mình mở bản đồ dẫn đường nhé!',
        params: { intent: 'dan_duong' },
      };
    }
    return {
      answer: 'Mình tìm thấy các địa điểm khác gần khớp yêu cầu của bạn. Bạn chọn điểm muốn tới để mở bản đồ dẫn đường từng bước nhé:',
      diem: alts.map((m) => ({ ten: m.ten, lat: m.lat, lon: m.lon, url: m.url ?? null, diem: m.diem ?? null })),
      hoi_lai: {
        cau_hoi: 'Bạn muốn đến nơi nào?',
        nut: alts.slice(0, 4).map((m) => ({ nhan: m.ten, hoi: `Dẫn tôi tới ${m.ten}` })),
      },
      params: { intent: 'dan_duong', nav_candidates: alts },
    };
  }

  let matches: NavPlaceMatch[] = [];
  const normTarget = stripAccents(parsed.targetQuery);

  // Xử lý đại từ tham chiếu ("dẫn tôi tới quán đó", "chỉ đường đến chỗ vừa rồi")
  if (COREF_TARGETS.has(normTarget)) {
    const prev = findLastPlaceFromHistory(input.history);
    if (prev) {
      matches = [prev];
    } else {
      return {
        answer: 'Bạn muốn mình dẫn đường tới địa điểm nào? Hãy nói tên cụ thể nhé, ví dụ: “Dẫn tôi tới Chợ Hàn” hoặc “Chỉ đường đến Hồ Hoàn Kiếm”.',
        params: { intent: 'dan_duong' },
      };
    }
  } else {
    matches = await searchNavigationTargets(parsed.targetQuery, input.position, 6);
  }

  if (!matches.length) {
    return {
      answer: `Mình chưa tìm thấy tọa độ của “${parsed.targetQuery}” trong dữ liệu HuGo Travel. Bạn thử nhập tên địa điểm kèm tên tỉnh/thành (ví dụ: “Dẫn tôi tới Chợ Hàn”, “Chỉ đường đến Cầu Rồng Đà Nẵng”) nhé!`,
      params: { intent: 'dan_duong' },
    };
  }

  const best = matches[0];
  const target = { ten: best.ten, lat: best.lat, lon: best.lon };
  const subtitle = buildPlaceSubtitle(best);
  const locNote = subtitle ? ` (${subtitle})` : '';

  const answer = input.position
    ? `Đang mở bản đồ dẫn đường từng bước tới ${best.ten}${locNote}. Bạn có thể đổi phương tiện (Đi bộ / Xe máy / Ô tô) hoặc bật loa để nghe chỉ dẫn từng ngã rẽ!`
    : `Mình đã tìm thấy ${best.ten}${locNote}. Bạn bật vị trí GPS hoặc chọn điểm đang đứng trên bản đồ để HuGo chỉ đường từng bước nhé!`;

  const cards = best.url
    ? [{ ten: best.ten, diem: best.diem ?? null, gia_tu: best.gia_tu ?? null, url: best.url }]
    : undefined;

  return {
    answer,
    dan_duong: target,
    dich: target,
    auto_dan_duong: true,
    can_vi_tri: !input.position,
    diem: matches.length > 1
      ? matches.slice(0, 4).map((m) => ({ ten: m.ten, lat: m.lat, lon: m.lon, url: m.url ?? null, diem: m.diem ?? null }))
      : undefined,
    cards,
    params: {
      intent: 'dan_duong',
      nav_target: best,
      last_place: best,
      nav_candidates: matches,
    },
  };
}
