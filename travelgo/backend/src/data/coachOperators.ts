/**
 * Nhà xe khách quen thuộc: tổng đài, trang web và giá theo tuyến (một chiều, một người), đọc ngày 20/12/2026.
 * - `now`: bảng "Các nhà xe tuyến…" trên vietnamtourism.com/vi/transport (giá "từ" trên 12Go, 12/2026).
 * - `old`: giá trong bài giới thiệu nhà xe trên greensm.com/vn-vi/news/nha-xe-<tên>, đăng 12/2024–02/2025; nay thường đã cao hơn.
 * Tổng đài, trang web cũng lấy từ các bài greensm.com. futabus.vn chặn công cụ tự động nên không đọc giá trực tiếp từ đó.
 * Đây chỉ là giá công khai chép lại: HuGo không bán vé xe và không xếp hạng chất lượng nhà xe.
 */
import { STOPS } from './coachFares.js';

export interface CoachOperator {
  name: string;
  /** Các cách gọi đã bỏ dấu, kể cả dạng bộ sửa chính tả đổi ra ("thanh" thành "thang"); cách đầu tiên là cách viết chuẩn. */
  alias: string;
  /** Tên riêng đủ rõ, không cần chữ "xe" đi kèm. */
  distinct?: boolean;
  phone?: string; web?: string;
  now?: Record<string, number>;
  oldDate?: string;
  /** Nghìn đồng: [thấp, cao]. */
  old?: Record<string, [number, number]>;
  /** Có chạy (theo mia.vn/cam-nang-du-lich) nhưng chưa có giá đủ mới để nêu. */
  runs?: string[];
}

/** Thứ tự là thứ tự nêu tên: nhà xe nhiều tuyến trước. */
export const OPERATORS: CoachOperator[] = [
  { name: 'Phương Trang (FUTA)', alias: 'phuong trang|(?:ph?uong|fuong|phung) ?(?:trang|trag|chang|tran)|futa(?: bus(?: ?lines?)?)?', distinct: true, phone: '1900 6067', web: 'futabus.vn',
    now: { 'sg-dl': 410, 'sg-ct': 290, 'sg-vt': 260, 'sg-mn': 330, 'sg-pr': 420, 'sg-th': 460, 'sg-qn': 520, 'ct-dl': 600, 'dl-qn': 530, 'mn-nt': 460, 'nt-th': 480, 'nt-qn': 530, 'ha-nt': 530, 'ha-qn': 530, 'dn-qn': 530, 'dn-qg': 530 },
    oldDate: '01/2025', old: { 'sg-dl': [290, 290], 'sg-ct': [165, 165], 'sg-cd': [190, 190], 'dl-dn': [410, 410], 'ct-dl': [435, 435], 'sg-dn': [460, 460], 'dn-nt': [370, 370] },
    runs: ['sg-nt', 'sg-bmt', 'sg-cm', 'sg-rg', 'sg-hue', 'sg-qg', 'hn-dn'] },
  { name: 'Thành Bưởi', alias: 'thanh buoi|than[gh]? ?buoi', distinct: true, phone: '1900 6079', web: 'thanhbuoi.com.vn', now: { 'sg-dl': 410, 'sg-ct': 230 } },
  { name: 'Kumho Samco', alias: 'kumho(?: samco)?', distinct: true, phone: '1900 6065', web: 'kumhosamco.com.vn' },
  { name: 'Sao Việt', alias: 'sao viet', phone: '1900 6746', web: 'xesaoviet.com.vn', now: { 'sp-hg': 420 }, oldDate: '02/2025', old: { 'hn-sp': [310, 400] } },
  { name: 'Văn Minh', alias: 'van minh', phone: '1900 6467', web: 'vanminh76.vn', oldDate: '01/2025', old: { 'hn-vi': [300, 310], 'hn-hti': [300, 460] } },
  { name: 'Hoàng Long', alias: 'hoang long', phone: '1900 988 920', web: 'hoanglongasia.com' },
  { name: 'Hải Âu', alias: 'hai au', phone: '1900 2032', oldDate: '12/2024', old: { 'hn-hp': [130, 130] } },
  { name: 'Anh Huy Đất Cảng', alias: 'anh huy(?: dat cang)?', phone: '1900 1876', web: 'anhhuydatcang.com', oldDate: '12/2024', old: { 'hn-hp': [130, 220] } },
  { name: 'Tiến Oanh', alias: 'tien oanh', phone: '1900 6084', web: 'tienoanh.com', oldDate: '02/2025', old: { 'sg-dl': [320, 320], 'sg-bmt': [320, 320] } },
  { name: 'Cúc Tùng', alias: 'cuc tung', distinct: true, phone: '1900 6606', web: 'cuctung.com', oldDate: '12/2024', old: { 'sg-nt': [400, 430], 'dl-nt': [270, 270], 'nt-th': [160, 180], 'dn-nt': [420, 420], 'hue-nt': [550, 550] } },
  { name: 'Toàn Thắng', alias: 'toan thang', phone: '1900 6968', web: 'toanthangcar.com', oldDate: '12/2024', old: { 'sg-vt': [150, 200] } },
  { name: 'Điền Linh', alias: 'dien linh', phone: '1900 966 955', web: 'xedienlinh.com', oldDate: '01/2025', old: { 'sg-dl': [240, 270] } },
  { name: 'An Anh', alias: 'an anh', phone: '1900 8678', web: 'nhaxeananh.com', now: { 'sg-pr': 450 }, oldDate: '12/2024', old: { 'sg-dl': [450, 750], 'sg-pr': [270, 500] } },
  { name: 'Tân Quang Dũng', alias: 'tan quang dung|(?:tan )?quang? dung', phone: '1900 6053', web: 'tanquangdung.com', now: { 'dl-ha': 910, 'hn-ha': 880 } },
  { name: 'Chín Nghĩa', alias: 'chin nghia', phone: '1900 636 636', web: 'chinnghia.com.vn', oldDate: '01/2025', old: { 'sg-qg': [300, 340], 'hn-qg': [320, 350], 'bmt-qg': [200, 240], 'ct-qg': [390, 420] } },
  { name: 'Rạng Đông', alias: 'rang dong', phone: '1900 800 800', oldDate: '12/2024', old: { 'sg-qg': [350, 550] } },
  { name: 'Bằng Phấn', alias: 'bang phan', now: { 'hn-hg': 260, 'sp-hg': 320 } },
  { name: 'Hạnh Cafe', alias: 'hanh cafe|hanh ca phe', now: { 'sg-mn': 210, 'sg-pr': 300, 'mn-nt': 250, 'ha-nt': 420 } },
  { name: 'Bình Minh Tải', alias: 'binh minh tai', now: { 'sg-qn': 630, 'ha-nt': 410 } },
  { name: 'King Express', alias: 'king express', now: { 'hn-ha': 690, 'hn-mc': 310, 'nb-hue': 430, 'hue-pn': 220, 'ha-pn': 300, 'dn-sp': 990 } },
  { name: 'Camel Travel', alias: 'camel(?: travel| transport)?', now: { 'hn-pn': 630 } },
];

export interface OperatorFare { operator: CoachOperator; low: number; high: number; date: string; current: boolean }

/** Giá của một nhà xe trên một tuyến; ưu tiên giá 12/2026. */
export function operatorFare(operator: CoachOperator, a: string, b: string): OperatorFare | undefined {
  const now = operator.now?.[`${a}-${b}`] ?? operator.now?.[`${b}-${a}`];
  if (now) return { operator, low: now * 1000, high: now * 1000, date: '12/2026', current: true };
  const old = operator.old?.[`${a}-${b}`] ?? operator.old?.[`${b}-${a}`];
  return old && { operator, low: old[0] * 1000, high: old[1] * 1000, date: operator.oldDate!, current: false };
}

export const runsRoute = (o: CoachOperator, a: string, b: string) => !!o.runs?.some(k => k === `${a}-${b}` || k === `${b}-${a}`);

/** Các nhà xe có giá trên tuyến, giá mới đứng trước. */
export const operatorsOn = (a: string, b: string): OperatorFare[] =>
  OPERATORS.map(o => operatorFare(o, a, b)).filter((f): f is OperatorFare => !!f).sort((x, y) => Number(y.current) - Number(x.current));

export const routesOf = (o: CoachOperator): [a: string, b: string][] =>
  [...new Set([...Object.keys(o.now ?? {}), ...Object.keys(o.old ?? {})])].map(k => k.split('-') as [string, string]).filter(([a, b]) => STOPS[a] && STOPS[b]);

/** Nhà xe nhắc tới trong câu đã bỏ dấu. Tên dễ trùng chữ thường (Văn Minh, Hoàng Long…) phải đi sau "xe", "vé", "hãng". */
export function operatorIn(norm: string): CoachOperator | undefined {
  return OPERATORS.find(o => new RegExp(o.distinct ? `\\b(?:${o.alias})\\b` : `\\b(?:xe|ve|hang)(?: khach| giuong nam| limousine)? (?:${o.alias})\\b`).test(norm));
}
