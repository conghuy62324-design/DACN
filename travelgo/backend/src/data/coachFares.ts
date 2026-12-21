/**
 * Giá vé xe khách tham khảo, MỘT CHIỀU một người, đọc từ các trang công khai ngày 20/12/2026.
 * - Bốn cột theo loại xe: vietnamtourism.com/vi/transport/<tuyến> (giá "từ" trên 12Go, cập nhật 1–10/12/2026).
 *   Riêng SG–Buôn Ma Thuột, HN–Hải Phòng, HN–Thanh Hóa, SG–Kiên Giang lấy từ mia.vn, sunparadiseland.com và trang nhà xe trên momo.vn.
 * - `low`: mức thấp nhất ghi trên trang tuyến của momo.vn/ve-xe. Mức "cao nhất" ở đó luôn bằng thấp nhất + 500.000đ nên không dùng.
 * Không phải giá trực tiếp: không biết còn chỗ, không theo ngày. Muốn cập nhật thì sửa bảng này và FARE_DATE.
 */
export const FARE_DATE = '12/2026';

export type CoachClass = 'seat' | 'sleeper' | 'limousine' | 'cabin';
export const CLASS_LABEL: Record<CoachClass, string> = { seat: 'Ghế ngồi', sleeper: 'Giường nằm', limousine: 'Limousine', cabin: 'Cabin riêng' };

/** Điểm đi/đến của xe khách: [tên hiển thị, các cách gọi đã bỏ dấu]. */
export const STOPS: Record<string, [string, string]> = {
  sg: ['Sài Gòn', 'thanh pho ho chi minh|tp ho chi minh|ho chi minh|sai gon|tphcm|hcm|sg'], hn: ['Hà Nội', 'ha noi|hn'],
  dl: ['Đà Lạt', 'da lat|lam dong'], nt: ['Nha Trang', 'nha trang|khanh hoa'], vt: ['Vũng Tàu', 'vung tau'], ct: ['Cần Thơ', 'can tho'],
  mn: ['Phan Thiết – Mũi Né', 'mui ne|phan thiet|binh thuan'], pr: ['Phan Rang', 'phan rang|ninh thuan|vinh hy'], th: ['Tuy Hòa', 'tuy hoa|phu yen'],
  qn: ['Quy Nhơn', 'quy nhon|binh dinh'], dn: ['Đà Nẵng', 'da nang'], ha: ['Hội An', 'hoi an'], hue: ['Huế', 'thua thien hue|hue'], qg: ['Quảng Ngãi', 'quang ngai'],
  dh: ['Đồng Hới', 'dong hoi|quang binh'], pn: ['Phong Nha', 'phong nha'], hl: ['Hạ Long', 'ha long|quang ninh'], sp: ['Sa Pa', 'sa pa|sapa'],
  nb: ['Ninh Bình', 'ninh binh'], hp: ['Hải Phòng', 'hai phong'], cb: ['Cao Bằng', 'cao bang'], hg: ['Hà Giang', 'ha giang'], mc: ['Mai Châu', 'mai chau'],
  vi: ['Vinh', 'nghe an|tp vinh|thanh pho vinh|vinh(?! (?:long|hy|phuc|ha long))'], tho: ['Thanh Hóa', 'thanh hoa'], hti: ['Hà Tĩnh', 'ha tinh'], sl: ['Sơn La', 'son la'],
  db: ['Điện Biên', 'dien bien'], lc: ['Lai Châu', 'lai chau'], ls: ['Lạng Sơn', 'lang son'], tq: ['Tuyên Quang', 'tuyen quang'],
  bmt: ['Buôn Ma Thuột', 'buon ma thuot|buon me thuot|dak lak|dac lac'], pl: ['Pleiku', 'pleiku|gia lai'], cm: ['Cà Mau', 'ca mau'],
  rg: ['Rạch Giá – Hà Tiên', 'rach gia|ha tien|kien giang'], cd: ['Châu Đốc – Long Xuyên', 'chau doc|long xuyen|an giang'], vl: ['Vĩnh Long', 'vinh long'],
  cl: ['Cao Lãnh – Sa Đéc', 'cao lanh|sa dec|dong thap'], tn: ['Tây Ninh', 'tay ninh'],
};

/** Mã địa danh của dự án → bến xe dùng để tra vé (tâm tỉnh sau sáp nhập). */
export const STOP_OF: Record<string, string> = {
  'destination:ho-chi-minh': 'sg', '79': 'sg', 'destination:ha-noi': 'hn', '01': 'hn', 'destination:da-lat': 'dl', '68': 'dl', 'destination:nha-trang': 'nt', '56': 'nt',
  'destination:vung-tau': 'vt', '92': 'ct', 'destination:quy-nhon': 'qn', '52': 'qn', 'destination:da-nang': 'dn', '48': 'dn', 'destination:hoi-an': 'ha',
  'destination:hue': 'hue', '46': 'hue', '51': 'qg', '44': 'dh', 'destination:ha-long': 'hl', '22': 'hl', 'destination:sa-pa': 'sp', '37': 'nb', '31': 'hp', '04': 'cb',
  '08': 'tq', '40': 'vi', '38': 'tho', '42': 'hti', '14': 'sl', '11': 'db', '12': 'lc', '20': 'ls', '66': 'bmt', '96': 'cm', '91': 'rg', '86': 'vl',
  'destination:phu-quoc': 'rg', // ra đảo thì đi xe tới Hà Tiên hoặc Rạch Giá rồi đi tàu
};

type Row = [a: string, b: string, km: number, seat: number, sleeper: number, limousine: number, cabin: number, low?: number];
/** Nghìn đồng; 0 là không có số. */
export const ROWS: Row[] = [
  ['sg', 'dl', 300, 410, 410, 520, 490, 200], ['sg', 'nt', 430, 450, 320, 0, 280, 250], ['sg', 'vt', 100, 260, 0, 260, 0, 160], ['sg', 'ct', 170, 290, 230, 290, 250, 180],
  ['sg', 'mn', 220, 220, 200, 270, 220], ['sg', 'pr', 330, 420, 300, 0, 350], ['sg', 'th', 560, 460, 460, 0, 630], ['sg', 'qn', 650, 520, 590, 0, 630],
  ['sg', 'bmt', 350, 0, 400, 0, 0, 224], ['sg', 'rg', 270, 0, 0, 0, 350, 250], ['sg', 'cm', 310, 0, 0, 0, 0, 210], ['sg', 'cd', 230, 0, 0, 0, 0, 180], ['sg', 'cl', 150, 0, 0, 0, 0, 160],
  ['sg', 'vl', 135, 0, 0, 0, 0, 210], ['sg', 'tn', 100, 0, 0, 0, 0, 125], ['sg', 'pl', 500, 0, 0, 0, 0, 300], ['sg', 'qg', 830, 0, 0, 0, 0, 480], ['sg', 'dn', 960, 0, 0, 0, 0, 550],
  ['sg', 'hue', 1050, 0, 0, 0, 0, 590], ['sg', 'hn', 1700, 0, 0, 0, 0, 1200], ['ct', 'dl', 470, 600, 660, 0, 1050],
  ['dl', 'nt', 135, 320, 0, 300, 400], ['dl', 'qn', 360, 530, 440, 560, 560], ['dl', 'ha', 700, 0, 680, 0, 640], ['dl', 'dn', 660, 0, 0, 0, 0, 510], ['mn', 'nt', 220, 460, 250, 0, 230],
  ['nt', 'qn', 220, 480, 0, 360, 560], ['nt', 'th', 120, 480, 0, 200, 500], ['ha', 'nt', 520, 530, 410, 0, 640], ['ha', 'qn', 290, 530, 480, 0, 630],
  ['dn', 'nt', 530, 540, 380, 0, 590], ['dn', 'qn', 320, 530, 450, 0, 470], ['dn', 'ha', 30, 176, 147, 126, 172], ['dn', 'hue', 100, 0, 210, 143, 177], ['dn', 'dh', 270, 0, 350, 0, 350],
  ['dn', 'pn', 280, 0, 300, 0, 330], ['dn', 'bmt', 530, 0, 0, 0, 0, 350], ['hue', 'ha', 130, 470, 220, 290, 260], ['hue', 'pn', 210, 0, 220, 380, 260], ['ha', 'pn', 350, 0, 300, 0, 330],
  ['hue', 'nb', 570, 950, 430, 0, 500], ['nb', 'pn', 375, 0, 500, 630, 380], ['nb', 'sp', 400, 0, 540, 0, 530], ['nb', 'hl', 160, 192, 0, 310, 480],
  ['hn', 'sp', 320, 440, 240, 350, 390], ['hn', 'hl', 170, 230, 0, 230, 340, 160], ['hn', 'nb', 95, 183, 0, 178, 210], ['hn', 'hp', 120, 0, 0, 220, 0, 130],
  ['hn', 'cb', 280, 0, 640, 360, 560], ['hn', 'hg', 300, 540, 260, 320, 320], ['hn', 'mc', 140, 0, 0, 290, 0], ['hn', 'dh', 500, 0, 410, 0, 590], ['hn', 'pn', 470, 0, 520, 0, 440],
  ['hn', 'hue', 665, 840, 490, 0, 500], ['hn', 'dn', 770, 0, 620, 0, 590, 450], ['hn', 'ha', 800, 1110, 690, 0, 710], ['hn', 'nt', 1300, 0, 0, 0, 1300],
  ['hn', 'tho', 160, 0, 0, 220, 350, 210], ['hn', 'vi', 300, 0, 0, 0, 0, 230], ['hn', 'hti', 350, 0, 0, 0, 0, 260], ['hn', 'sl', 300, 0, 0, 0, 0, 270], ['hn', 'db', 470, 0, 0, 0, 0, 400],
  ['hn', 'lc', 400, 0, 0, 0, 0, 300], ['hn', 'tq', 130, 0, 0, 0, 0, 180], ['hn', 'ls', 160, 0, 0, 0, 0, 190],
  ['hl', 'sp', 410, 0, 610, 690, 700], ['sp', 'hg', 230, 0, 0, 320, 320], ['hg', 'cb', 270, 580, 0, 440, 0],
];

export interface CoachFare {
  /** Thấp nhất thấy được, mức dùng để tính, và loại xe tốt. */
  low: number; mid: number; high: number;
  classes: { kind: CoachClass; vnd: number }[];
  km?: number;
  /** false: tuyến chưa tra được vé, ước lượng theo quãng đường. */
  listed: boolean;
}

const round = (n: number) => Math.round(n / 10_000) * 10_000;

/** Mức khởi điểm rồi cộng theo km, khớp với các tuyến có giá trong bảng. */
export const fareByDistance = (km: number) => Math.max(100_000, round(120_000 + km * 680));

export function coachFare(a: string | undefined, b: string | undefined, km: number): CoachFare {
  const row = a && b ? ROWS.find(r => r[0] === a && r[1] === b || r[0] === b && r[1] === a) : undefined;
  if (!row) { const mid = fareByDistance(km); return { low: round(mid * 0.8), mid, high: round(mid * 1.5), classes: [], listed: false }; }
  const classes = (['seat', 'sleeper', 'limousine', 'cabin'] as const).map((kind, i) => ({ kind, vnd: Number(row[3 + i]) * 1000 })).filter(c => c.vnd > 0);
  const cheapest = classes.length ? Math.min(...classes.map(c => c.vnd)) : 0, low = row[7] ? row[7] * 1000 : cheapest;
  // Chỉ có giá thấp nhất thì cộng một phần tư: vé đúng giờ, đúng chỗ hiếm khi ở mức rẻ nhất.
  const mid = cheapest || round(low * 1.25), better = classes.filter(c => c.kind !== 'seat').map(c => c.vnd);
  return { low: Math.min(low, mid), mid, high: Math.max(mid, better.length ? Math.max(...better) : round(mid * 1.4)), classes, km: row[2], listed: true };
}

/** Dịp lễ nhà xe phụ thu: báo chí ghi 40% dịp 30/4, 40–70% dịp Tết. Tết Nguyên đán cần thêm năm mới ở đây. */
const PEAKS: [from: string, to: string, name: string, extra: number][] = [
  ['2027-01-30', '2027-02-14', 'Tết Nguyên đán', 0.5], ['2028-01-19', '2028-02-03', 'Tết Nguyên đán', 0.5],
];
export function peakOf(date?: string): { name: string; extra: number } | undefined {
  if (!date) return undefined;
  const day = date.slice(0, 10), peak = PEAKS.find(([from, to]) => day >= from && day <= to);
  if (peak) return { name: peak[2], extra: peak[3] };
  const md = day.slice(5);
  if (md >= '04-29' && md <= '05-02') return { name: 'lễ 30/4', extra: 0.4 };
  if (md >= '08-31' && md <= '09-03') return { name: 'lễ 2/9', extra: 0.4 };
  return undefined;
}

/** Các bến nhắc tới trong câu đã bỏ dấu; `tu X` đứng trước. */
export function stopsIn(norm: string): string[] {
  const hits: { key: string; at: number; end: number; from: boolean }[] = [];
  for (const [key, [, names]] of Object.entries(STOPS)) {
    const m = new RegExp(`\\b(?:${names})\\b`).exec(norm);
    if (m) hits.push({ key, at: m.index, end: m.index + m[0].length, from: /\btu (?:tp |thanh pho )?$/.test(norm.slice(0, m.index)) });
  }
  return hits.filter(h => !hits.some(o => o !== h && o.at <= h.at && o.end >= h.end && o.end - o.at > h.end - h.at))
    .sort((x, y) => Number(y.from) - Number(x.from) || x.at - y.at).map(h => h.key);
}
