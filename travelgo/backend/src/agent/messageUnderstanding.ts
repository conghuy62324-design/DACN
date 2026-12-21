import { DESTINATIONS, PROVINCES } from '../geography/vietnam.js';

/**
 * Đọc hiểu tin nhắn chat trước khi đưa cho phần còn lại của agent:
 * viết tắt, teencode, gõ thiếu/thừa/đảo chữ, sai chính tả theo âm, dính chữ, quên bật bộ gõ Telex.
 *
 * Nguyên tắc: chỉ sửa khi chắc. Từ viết đúng, tên riêng, số, ngày, giá tiền, email và link được giữ nguyên;
 * có hai cách hiểu ngang nhau thì để nguyên cho agent hỏi lại.
 */

const fold = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
const hasMarks = (v: string) => /[đĐ]/.test(v) || /\p{M}/u.test(v.normalize('NFD'));
const tone = (v: string) => /[\u0300\u0301\u0303\u0309\u0323]/.exec(v.normalize('NFD'))?.[0] || '';

// ---------------------------------------------------------------- Âm tiết tiếng Việt (đã bỏ dấu)
const RIMES = new Set(('a ac ach ai am an ang anh ao ap at au ay e ec em en eng eo ep et eu enh ech i ia ich iec iem ien ieng iep iet ieu ' +
  'im in inh ip it iu o oa oac oach oai oam oan oang oanh oao oat oay oc oe oen oeo oet oi om on ong op ot u ua uan uang uat uay uau uc ue ' +
  'uech uenh ui um un ung uoc uoi uom uon uong uop uot uou up ut uu uy uya uych uyen uyet uynh uyt uyu y yem yen yet yeu').split(' '));
export function isVietnameseSyllable(folded: string): boolean {
  const m = /^(ngh|ng|nh|gh|gi|kh|ch|ph|qu|th|tr|[bcdghklmnprstvx])?(.*)$/.exec(folded);
  if (!m) return false;
  const onset = m[1] || '', rime = m[2];
  if (onset === 'gi' && (!rime || RIMES.has(rime))) return true;
  if (onset === 'gi') return RIMES.has('i' + rime);
  if (onset === 'qu') return RIMES.has('u' + rime) || RIMES.has(rime);
  if (!RIMES.has(rime)) return false;
  const front = /^[eiy]/.test(rime);
  if (/^(?:k|gh|ngh)$/.test(onset)) return front;
  if (/^(?:c|ng|g)$/.test(onset)) return !front;
  return true;
}

/** Từ nước ngoài hay gặp khi nói chuyện du lịch: không coi là gõ sai. */
const FOREIGN = new Set(('hotel hostel motel resort villa homestay bungalow apartment condotel farmstay glamping camping camp spa gym bar pub club beach sea view ' +
  'lake garden city pool room suite deluxe standard superior family single double twin king queen tour tours trip travel check checkin checkout in out book booking ' +
  'online web website app wifi free ok okay oke combo buffet bbq seafood sushi pizza cafe coffee chill relax budget luxury premium vip star review rating top hot best ' +
  'photo selfie trekking biking kayak sup jetski show bus taxi grab car rooftop sunset center centre mall shopping market food local mini voucher sale deal promo code ' +
  'email gmail facebook zalo google map maps ai hugo gody travelgo plan weekend day night the and for from with near new old big one two less more').split(' '));

// ---------------------------------------------------------------- Khoảng cách chính tả
/** Hai cách viết đọc gần như nhau: s/x, tr/ch, d/gi/r/v, l/n, n/ng/nh, c/t/ch, i/y, iê/i, qu/w, ph/f. */
const targetSounds = new Map<string, string>();
const soundOf = (folded: string) => folded
  .replace(/^(?:ngh|ng)/, '7').replace(/^gh/, 'g').replace(/^(?:ph|f)/, 'f').replace(/^(?:tr|ch)/, 'c2').replace(/^(?:gi|d|r|v|z|j)(?=[aeiouy])/, 'z')
  .replace(/^(?:qu|w|cu(?=[aeiy])|ku)/, 'kw').replace(/^(?:kh)/, 'x2').replace(/^[ck](?!2)/, 'k').replace(/^s/, 'x').replace(/^l/, 'n')
  .replace(/y/g, 'i').replace(/ie(?=[a-z])/g, 'i').replace(/uo(?=[a-z])/g, 'u').replace(/au$/, 'ao')
  .replace(/(?:ng|nh|gn)$/, 'n').replace(/(?:ch|ck|c|k|t)$/, 't');

/** Nhớ tạm trong một câu rồi xóa; không giữ chữ của khách giữa các lượt. */
const seen = new Map<string, number>(), sounds = new Map<string, string>();
function soundKey(folded: string): string {
  let key = targetSounds.get(folded) ?? sounds.get(folded);
  if (key === undefined) sounds.set(folded, key = soundOf(folded));
  return key;
}

/** Damerau–Levenshtein, giới hạn 2 lần sửa; phân loại lần sửa duy nhất. */
function edit(typed: string, target: string): { count: number; kind?: 'swap' | 'drop' | 'extra' | 'replace' } {
  if (typed === target) return { count: 0 };
  if (Math.abs(typed.length - target.length) > 1) return { count: 9 };
  let i = 0;
  while (i < typed.length && typed[i] === target[i]) i++;
  if (typed.length === target.length) {
    if (typed[i] === target[i + 1] && typed[i + 1] === target[i] && typed.slice(i + 2) === target.slice(i + 2)) return { count: 1, kind: 'swap' };
    return typed.slice(i + 1) === target.slice(i + 1) ? { count: 1, kind: 'replace' } : { count: 2 };
  }
  if (typed.length < target.length) return typed.slice(i) === target.slice(i + 1) ? { count: 1, kind: 'drop' } : { count: 2 };
  return typed.slice(i + 1) === target.slice(i) ? { count: 1, kind: 'extra' } : { count: 2 };
}
const squeeze = (v: string) => v.replace(/([a-z])\1+/g, '$1');

/** Chi phí để coi `typed` là `target`; Infinity = không được coi là cùng một chữ. */
function cost(typed: string, target: string, loose: boolean): number {
  if (typed === target) return 0;
  const id = `${typed} ${target} ${loose ? 1 : 0}`;
  let value = seen.get(id);
  if (value === undefined) seen.set(id, value = measure(typed, target, loose));
  return value;
}
function measure(typed: string, target: string, loose: boolean): number {
  if (squeeze(typed) === squeeze(target)) return 0.2;
  const valid = isVietnameseSyllable(typed);
  if (soundKey(typed) === soundKey(target)) return valid ? 0.5 : 0.35;
  const e = edit(typed, target);
  if (e.count !== 1) return Infinity;
  // Chữ gõ ra vẫn là một âm tiết có thật thì chỉ tin lỗi rơi/đảo chữ trong cụm dịch vụ quen thuộc.
  if (valid) return loose && typed.length >= 2 && (e.kind === 'swap' || e.kind === 'drop' && typed[0] === target[0]) ? 0.8 : Infinity;
  return e.kind === 'replace' ? 0.9 : 0.6;
}

// ---------------------------------------------------------------- Từ điển cụm
type Phrase = { text: string; parts: string[]; place: boolean };
const phrase = (text: string, place = false): Phrase => ({ text, parts: fold(text).split(/[\s-]+/), place });
const SERVICE_PHRASES = [
  'khách sạn', 'nhà hàng', 'nhà nghỉ', 'căn hộ', 'quán ăn', 'quán cà phê', 'cà phê', 'địa điểm', 'điểm đến', 'điểm tham quan', 'tham quan', 'lịch trình', 'kế hoạch',
  'ngân sách', 'chi phí', 'hồ bơi', 'gần biển', 'sát biển', 'view biển', 'bãi biển', 'tắm biển', 'trung tâm', 'người lớn', 'trẻ em', 'em bé', 'gia đình', 'người yêu',
  'xe máy', 'ô tô', 'máy bay', 'xe khách', 'tàu hỏa', 'phương tiện', 'khởi hành', 'xuất phát', 'bao nhiêu', 'hải sản', 'đặc sản', 'ẩm thực', 'món ăn', 'ăn ngon', 'ăn uống',
  'ăn sáng', 'du lịch', 'ngày mai', 'hôm nay', 'cuối tuần', 'so sánh', 'đánh giá', 'khuyến mãi', 'ưu đãi', 'nghỉ dưỡng', 'yên tĩnh', 'sạch sẽ', 'đặt phòng', 'đặt bàn',
  'chuyến đi', 'gợi ý', 'tư vấn', 'home stay', 'thời tiết', 'di chuyển', 'giá rẻ', 'chi tiết', 'lãng mạn', 'thiên nhiên', 'văn hóa', 'lịch sử', 'mua sắm', 'chợ đêm', 'như thế nào',
  'vui chơi', 'giải trí', 'phòng đôi', 'phòng đơn', 'phòng gia đình', 'bữa sáng', 'miễn phí', 'tiện nghi', 'tiện ích', 'không gian', 'mỗi đêm', 'cả nhóm', 'tổng cộng',
].map(t => phrase(t));
const EXTRA_PLACES = ['Mũi Né', 'Phan Thiết', 'Côn Đảo', 'Ninh Bình', 'Cần Thơ', 'Tam Đảo', 'Mộc Châu', 'Phong Nha', 'Cát Bà', 'Sài Gòn', 'Hà Giang', 'Buôn Ma Thuột'];
const PLACE_PHRASES = [...new Set([...DESTINATIONS.map(d => d.name), ...PROVINCES.flatMap(p => [p.name, ...(p.legacyNames || [])]), ...EXTRA_PLACES])]
  .filter(n => /^[\p{L}]+(?: [\p{L}]+){1,3}$/u.test(n)).map(n => phrase(n, true));
const PHRASES = [...SERVICE_PHRASES, ...PLACE_PHRASES];
const EXACT = new Set(PHRASES.map(p => p.parts.join(' ')));
for (const p of PHRASES) for (const part of p.parts) targetSounds.set(part, soundOf(part));
const GLUED = PHRASES.filter(p => p.parts.join('').length >= 5).map(p => ({ p, key: p.parts.join('') }));
const POPULAR = new Set([...DESTINATIONS.map(d => d.name), ...EXTRA_PLACES].map(fold));
/** Cụm đủ quen để sửa cả khi chữ gõ nhầm vẫn là một chữ có nghĩa ("khách sạng", "nhà hàn"). */
const CORE = new Set(['khach san', 'nha hang', 'dia diem', 'diem tham quan', 'tham quan', 'lich trinh', 'ke hoach', 'ngan sach', 'ho boi', 'gan bien', 'hai san', 'dac san', 'bao nhieu', 'du lich', 'xe may', 'nguoi lon', 'home stay']);
/** Cụm có thật trông giống cụm trong từ điển. */
const REAL_PHRASES = new Set(['tam giao', 'mon an', 'hoi anh', 'di chuyen', 'chi phi', 'gia dinh', 'noi that', 'ngay may', 'dia danh', 'quan anh', 'hai san', 'ha lan', 'nam dinh', 'dat ban', 'dat phong',
  'nha hang', 'khach sang trong', 'co ban', 'binh an', 'an gian', 'mua sam', 'moi dem', 'mot dem', 'mua sang', 'ngon an', 'cac nhom', 'an uong', 'nguoi len', 'phuong tien', 'di choi', 'vui choi']);

// ---------------------------------------------------------------- Từ đơn: viết tắt, teencode
const WORDS: Record<string, string> = {
  ks: 'khách sạn', ksan: 'khách sạn', ksn: 'khách sạn', kss: 'khách sạn', htl: 'khách sạn', nhs: 'nhà hàng', nhang: 'nhà hàng',
  hst: 'homestay', hs: 'hải sản', hsan: 'hải sản', cf: 'cà phê', cfe: 'cà phê', cafe: 'cà phê', caphe: 'cà phê', coffe: 'cà phê', hb: 'hồ bơi',
  lt: 'lịch trình', ltr: 'lịch trình', ltrinh: 'lịch trình', kh: 'không', khoach: 'kế hoạch', ns: 'ngân sách', nsach: 'ngân sách', cphi: 'chi phí', cp: 'chi phí',
  dd: 'địa điểm', ddiem: 'địa điểm', tq: 'tham quan', tquan: 'tham quan', nl: 'người lớn', nglon: 'người lớn', te: 'trẻ em', trem: 'trẻ em',
  xm: 'xe máy', xmay: 'xe máy', oto: 'ô tô', mb: 'máy bay', mbay: 'máy bay', gd: 'gia đình', gdinh: 'gia đình', ny: 'người yêu', vk: 'vợ', ck: 'chồng',
  ko: 'không', k: 'không', kg: 'không', hk: 'không', hok: 'không', hong: 'không', hem: 'không', hum: 'không', khum: 'không', khom: 'không', hông: 'không', hổng: 'không',
  dc: 'được', dk: 'được', duoc: 'được', dx: 'được', cx: 'cũng', cg: 'cũng', vs: 'với', voi: 'với', r: 'rồi', rui: 'rồi', ui: 'rồi',
  bn: 'bao nhiêu', bnh: 'bao nhiêu', bnhiu: 'bao nhiêu', bnhieu: 'bao nhiêu', bnhiue: 'bao nhiêu', baonhiu: 'bao nhiêu', bnn: 'bao nhiêu', bnhju: 'bao nhiêu',
  nhiu: 'nhiều', nhju: 'nhiều', nhìu: 'nhiều', ntn: 'như thế nào', nth: 'như thế', nv: 'như vậy', ng: 'người', ngta: 'người ta', ngừi: 'người', ngui: 'người', nguoi: 'người', ngoi: 'người',
  mun: 'muốn', muon: 'muốn', mn: 'mọi người', mng: 'mọi người', mik: 'mình', mk: 'mình', mjk: 'mình', mjnh: 'mình', tui: 'tôi', toi: 'tôi', tớ: 'tôi',
  lm: 'làm', lam: 'làm', kim: 'kiếm', kím: 'kiếm', kiem: 'kiếm', tìn: 'tìm', tiem: 'tìm', bik: 'biết', bit: 'biết', bít: 'biết', bjt: 'biết', biet: 'biết',
  thik: 'thích', thix: 'thích', thjk: 'thích', thic: 'thích', thich: 'thích', iu: 'yêu', wa: 'quá', qa: 'quá', wá: 'quá', qá: 'quá', wan: 'quán', qan: 'quán',
  j: 'gì', ji: 'gì', zi: 'gì', z: 'vậy', zay: 'vậy', zậy: 'vậy', zui: 'vui', dzui: 'vui', zo: 'vô', trc: 'trước', trk: 'trước', sdt: 'số điện thoại', dt: 'điện thoại',
  bt: 'bình thường', bthg: 'bình thường', bthuong: 'bình thường', nhg: 'nhưng', nhug: 'nhưng', nma: 'nhưng mà', nhma: 'nhưng mà', cug: 'cũng', lun: 'luôn', lunn: 'luôn', hon: 'hơn',
  hnay: 'hôm nay', hqua: 'hôm qua', ngmai: 'ngày mai', nmai: 'ngày mai', ctuan: 'cuối tuần', tuần: 'tuần', dg: 'đánh giá', dgia: 'đánh giá', rv: 'review', ss: 'so sánh', ud: 'ưu đãi',
  ct: 'chi tiết', ctiet: 'chi tiết', pt: 'phương tiện', dl: 'du lịch', dlich: 'du lịch', rs: 'resort', resot: 'resort', rseort: 'resort', rsort: 'resort', homstay: 'homestay', hometay: 'homestay', homsetay: 'homestay',
  vila: 'villa', vilaa: 'villa', btw: 'nhân tiện', sg: 'Sài Gòn', hcm: 'TP HCM', tphcm: 'TP HCM', hn: 'Hà Nội', dn: 'Đà Nẵng', pq: 'Phú Quốc', vt: 'Vũng Tàu', nt: 'Nha Trang', hl: 'Hạ Long', sp: 'Sa Pa', sapa: 'Sa Pa',
  ha: 'Hội An', qnhon: 'Quy Nhơn', qnhn: 'Quy Nhơn', ptiet: 'Phan Thiết', hp: 'Hải Phòng', nb: 'Ninh Bình', dalat: 'Đà Lạt',
  trieeu: 'triệu', trịu: 'triệu', triu: 'triệu', chiệu: 'triệu', trieu: 'triệu', trệu: 'triệu', ngin: 'nghìn', nghin: 'nghìn', bỉn: 'biển', bien: 'biển', bển: 'biển',
  nghỉn: 'nghìn', dep: 'đẹp', dẹp: 'đẹp', rẽ: 'rẻ', giẻ: 'rẻ', hếu: 'Huế', huê: 'Huế', huể: 'Huế',
};
/** Chữ vừa là viết tắt vừa là chữ có thật (bỏ dấu): chỉ đổi đúng dạng đã ghi, hoặc khi ngữ cảnh rõ. */
const CITY_CODES = new Set(['sg', 'hn', 'dn', 'pq', 'vt', 'nt', 'hl', 'sp', 'ha', 'hp', 'nb', 'pt', 'ct', 'dl']);
const CITY_OF: Record<string, string> = { sg: 'Sài Gòn', hn: 'Hà Nội', dn: 'Đà Nẵng', pq: 'Phú Quốc', vt: 'Vũng Tàu', nt: 'Nha Trang', hl: 'Hạ Long', sp: 'Sa Pa', ha: 'Hội An', hp: 'Hải Phòng', nb: 'Ninh Bình', pt: 'Phan Thiết', ct: 'Cần Thơ', dl: 'Đà Lạt' };
/** Chỉ bổ sung dấu: để nguyên vì phần sau đã tự bỏ dấu. */
const ONLY_MARKS = (from: string, to: string) => fold(from) === fold(to);

/** Từ đơn dùng để sửa chữ gõ hỏng không còn là âm tiết tiếng Việt. */
const VOCABULARY = ('khách sạn nhà hàng quán người triệu nghìn ngày đêm tháng tuần ngân sách lịch trình phòng thích chuyến biển kiếm tìm chơi tham quan điểm thêm giảm tăng chọn tiết hoạch ' +
  'không được nhiều muốn giúp trung trẻ đẹp ngon rẻ gần dưới trên khoảng nghỉ dưỡng đánh giá sạch yên tĩnh đường đi đến tại tôi mình cho với trước phương tiện gợi lập xuất phát ' +
  'nhóm bạn gia đình buổi sáng chiều trưa tối thuê đặt bàn chùa núi thác đảo hồ chợ bảo tàng nhất nào bao nhiêu khởi hành thành phố món uống').split(' ').map(text => ({ text, key: fold(text) }));

// ---------------------------------------------------------------- Telex gõ khi chưa bật tiếng Việt
const TONES: Record<string, string> = { s: '\u0301', f: '\u0300', r: '\u0309', x: '\u0303', j: '\u0323' };
function telex(word: string): string | undefined {
  const w = word.toLowerCase();
  if (!/^[a-z]{2,10}$/.test(w) || !/dd|aa|ee|oo|[aou]w|w|[sfrxj]/.test(w.slice(1))) return;
  let mark = '', body = w;
  const t = /^([^aeiouy]*[aeiouyw]+[a-z]*?)([sfrxj])([a-z]*)$/.exec(w.slice(0));
  if (t && !/[sfrxj]/.test(t[3])) { mark = TONES[t[2]]; body = t[1] + t[3]; }
  // Dấu mũ/móc có thể gõ ở cuối chữ: "nawng", "nangw", "muoons", "ddif".
  body = body.replace(/^dd/, 'đ').replace(/^d(.*)d$/, 'đ$1').replace(/uow|uwow|uwo/, 'ươ').replace(/aa/, 'â').replace(/ee/, 'ê').replace(/oo/, 'ô')
    .replace(/aw/, 'ă').replace(/ow/, 'ơ').replace(/uw/, 'ư').replace(/^([^aeiou]*)uo([a-z]*)w$/, '$1ươ$2').replace(/^([^aou]*)([aou])([a-z]*)w$/, (_m, a, v, b) => a + ({ a: 'ă', o: 'ơ', u: 'ư' } as any)[v] + b).replace(/w/, 'ư');
  if (body === w && !mark) return;
  if (mark) {
    const vowels = [...body.matchAll(/[aăâeêioôơuưy]/g)].map(v => v.index!);
    if (!vowels.length) return;
    const modified = vowels.filter(i => /[ăâêôơư]/.test(body[i]));
    const start = /^(?:qu|gi)[aăâeêioôơuưy]/.test(body) ? vowels.slice(1) : vowels;
    const at = modified.length ? modified[modified.length - 1] : start.length >= 2 && start[start.length - 1] === body.length - 1 ? start[start.length - 2] : start[start.length - 1];
    body = body.slice(0, at + 1) + mark + body.slice(at + 1);
  }
  const out = body.normalize('NFC');
  return isVietnameseSyllable(fold(out)) ? out : undefined;
}

// ---------------------------------------------------------------- Chữ, ngữ cảnh
type Token = { raw: string; text: string; key: string; gap: string; isWord: boolean; fixed: boolean };
const PREPOSITION = /^(?:o|tai|di|den|toi|tu|ra|vao|len|xuong|qua|sang|ve|quanh|gan|khu|thanh pho|tp|trong)$/;
const BEFORE_PLACE = /(?:^|\s)(?:khach san|nha hang|homestay|resort|villa|quan|quan an|tour|du lich|lich trinh|ke hoach|tham quan|dia diem|choi|bien|phong|re|dep|ngon|san|xuat phat|khoi hanh|chi phi|sao)$/;

function tokenize(message: string): Token[] {
  const tokens: Token[] = [];
  // Link, email, ngày tháng và mã có số được giữ thành một khối để không bị sửa.
  for (const m of message.matchAll(/(\s*)(https?:\/\/\S+|\S+@\S+|\d[\d.,:/-]*\d|\d|[\p{L}\p{M}]+|[^\s\p{L}\p{M}\d])/gu)) {
    const raw = m[2], isWord = /^[\p{L}\p{M}]+$/u.test(raw);
    tokens.push({ raw, text: raw, key: isWord ? fold(raw) : raw.toLowerCase(), gap: m[1], isWord, fixed: false });
  }
  return tokens;
}

/** Tên riêng: viết hoa chữ đầu giữa câu, không phải viết tắt toàn chữ hoa. */
const properName = (t: Token, index: number) => index > 0 && /^\p{Lu}\p{Ll}+$/u.test(t.raw);

function expandNumbers(message: string): string {
  return message
    .replace(/(?<![\p{L}\d])(\d{1,2})\s?n(?:gày|gay|g)?\s?(\d{1,2})\s?[đd](?:êm|em)?(?![\p{L}\d])/giu, (m, a, b) => Math.abs(+a - +b) <= 1 ? `${a} ngày ${b} đêm` : m)
    .replace(/(?<![\p{L}\d])(\d{1,2})\s?[đd](?:êm|em)?\s?(\d{1,2})\s?n(?:gày|gay)?(?![\p{L}\d])/giu, (m, a, b) => +a === +b + 1 ? `${a} ngày ${b} đêm` : +b - +a === 1 || a === b ? `${b} ngày ${a} đêm` : m)
    .replace(/(?<![\p{L}\d])(\d{1,2})\s?(?:nl|ng\s?l[ớo]n|nglon)(?=\d|[^\p{L}]|$)/giu, '$1 người lớn ')
    .replace(/(?<![\p{L}\d])(\d{1,2})\s?te(?![\p{L}\d])/giu, '$1 trẻ em')
    .replace(/(?<![\p{L}\d])(\d{1,2})\s?(?:ng|ngừi|ngui|ngừoi|đứa|dua|mạng)(?![\p{L}\d])/giu, '$1 người')
    .replace(/(?<=[^\p{L}\d][đd]i\s)(\d{1,2})\s?n(?![\p{L}\d])/giu, '$1 ngày')
    .replace(/(?<![\p{L}\d])(\d{1,2})\s?bữa(?!\s*(?:ăn|sáng|trưa|tối|chính|cơm|buffet|\p{L}*\/))(?![\p{L}\d])/giu, '$1 ngày')
    .replace(/(?<![\p{L}\d])([1-5])\s?(?:\*|⭐|★|[sx]ao(?![\p{L}]))/giu, '$1 sao')
    .replace(/(?<![\p{L}\d])(\d{1,3}(?:[.,]\d)?)\s?(?:triệu|trịu|trieu|triu|tr|củ)\s?(?:rưỡi|rưởi|ruoi|rữi|rưởy)(?![\p{L}\d])/giu, (m, a) => /[.,]/.test(a) ? m : `${a}.5 triệu`)
    .replace(/(?<![\p{L}\d])(?:nửa|nữa|nua) (?:triệu|trịu|trieu|tr|củ)(?![\p{L}\d])/giu, '500 nghìn')
    .replace(/((?:dưới|duoi|tầm|tam|khoảng|khoang|giá|gia|không quá|ko quá|max)\s)(\d{1,2})\s?(?:lít|lit)(?![\p{L}\d])/giu, (_m, a, b) => `${a}${+b * 100} nghìn`)
    .replace(/(\d\s?(?:k|tr|triệu|trieu|nghìn|ngàn|củ|đ))\s?\/\s?(?:1\s?)?(đêm|dem|đ|d|người|nguoi|ng|ngày|ngay|n)(?![\p{L}\d])/giu, (_m, a, u) => `${a}/${/^ng?(?:ư|u)/i.test(u) || /^ng$/i.test(u) ? 'người' : /^n/i.test(u) ? 'ngày' : 'đêm'}`);
}

function fixWord(t: Token, i: number, tokens: Token[]): string | undefined {
  const lower = t.raw.normalize('NFC').toLowerCase(), marked = hasMarks(t.raw);
  const prev = tokens[i - 1], next = tokens[i + 1], beforeNumber = !!prev && /\d$/.test(prev.text) && !t.gap;
  const before = tokens.slice(Math.max(0, i - 3), i).filter(x => x.isWord).map(x => fold(x.text)).join(' ');
  if (/^\d/.test(prev?.text || '') && /^(?:k|tr|d|m|km|h|p|g|kg|usd|n)$/.test(t.key)) return; // đơn vị của số
  if (t.fixed || /^[ivx]+$/.test(t.key) || t.key === 'hcm' && (prev?.key === 'tp' || prev?.key === '.' && tokens[i - 2]?.key === 'tp')) return;
  if (t.key === 'nhiu' && /\bbao$/.test(before)) return 'nhiêu';
  if (t.key === 'km' || properName(t, i)) return;

  // Mã tên thành phố: cần giới từ, loại dịch vụ đứng trước, hoặc mẫu "hn đi đn" / "sg - đl".
  if (CITY_CODES.has(t.key) && t.raw.length === 2) {
    const prep = PREPOSITION.test(prev?.isWord ? fold(prev.text) : '') && !(t.key === 'ct' && fold(prev!.text) === 've') && !(t.key === 'pt' && fold(prev!.text) !== 'o' && /phuong tien/.test(before));
    const after = BEFORE_PLACE.test(before), leads = /^(?:di|ra|vao|-|>|->)$/.test(next?.key || '');
    const nextIsPlace = !!next?.isWord && (PLACE_PHRASES.some(p => p.parts[0] === next.key) || PREPOSITION.test(next.key) && next.key !== 'di');
    // "dl có gì chơi", "dl t12 có lạnh không": hỏi về một nơi nên là Đà Lạt, không phải "du lịch".
    if (t.key === 'dl' && !marked) {
      const rest = tokens.slice(i + 1, i + 6).filter(x => x.isWord || /^\d/.test(x.text) || /^t\d{1,2}$/i.test(x.text)).map(x => fold(x.text)).join(' ');
      if (/^(?:co (?:gi|lanh|nong|mua|dep|tuyet|xa|nen)|co j|thang|t ?\d|mua|lanh|nong|an gi|an j|choi gi|choi j|o dau|nhiet do|hom nay|ngay mai|tuan sau|cach|bao xa|mat bao|may tieng|dep (?:nhat|khong|ko|k)|vao|dip)/.test(rest)) return 'Đà Lạt';
    }
    if (t.key === 'dl' && (!marked && nextIsPlace || !prep && !after)) return marked ? 'Đà Lạt' : 'du lịch';
    if (marked && /^(?:đn|đl)$/.test(lower)) return CITY_OF[t.key];
    if (t.key !== 'ha' && (prep || after && !/^(?:ct|pt|sp)$/.test(t.key) || leads && !/^(?:ct|pt|sp|dl)$/.test(t.key)) || t.key === 'ha' && t.raw === 'HA' && prep) return CITY_OF[t.key];
    if (!['ct', 'pt'].includes(t.key)) return;
  }
  if (t.key === 'nh' && !marked) {
    if (/\bbao$/.test(before)) return 'nhiêu';
    return /(?:^|\s)(?:tim|kiem|kim|mun|muon|co|goi y|ks|cac|nhung|may|va|hoac|hay)$/.test(before) || PREPOSITION.test(next?.key || '') ? 'nhà hàng' : undefined;
  }
  if (t.key === 'kh' && !marked) return next?.key === 'san' ? 'khách' : beforeNumber || /^\d+$/.test(prev?.text || '') ? 'khách' : 'không';
  if (lower === 'k' && beforeNumber) return;
  if (t.key === 't' && !marked && /^(?:mun|muon|can|dinh|tinh|thik|thich|di|o)$/.test(next?.key || '')) return 'tôi';
  if (/^m$/.test(lower) && /^(?:mun|muon|can|dinh)$/.test(next?.key || '')) return 'mình';
  if (lower === 'r' || lower === 'ui' || lower === 'hong' || lower === 'ha') { if (lower === 'hong') return; if (lower !== 'r' || i === 0) return; }
  if (lower === 'hông') { const n = next?.key || ''; return /^(?:gian|ben)$/.test(n) ? undefined : 'không'; }
  if (Object.hasOwn(WORDS, lower)) { const to = WORDS[lower]; return ONLY_MARKS(lower, to) ? undefined : to; }
  // Viết tắt gõ kèm dấu: "ksạn", "bnhiêu".
  if (marked && t.key.length >= 3 && !isVietnameseSyllable(t.key) && Object.hasOwn(WORDS, t.key)) return WORDS[t.key];
  // Viết tắt có dấu đ: "đd", "đđ", "đc", "đg".
  if (marked && /^đ[đdcg]$/.test(lower)) return ({ 'đđ': 'địa điểm', 'đd': 'địa điểm', 'đc': 'được', 'đg': 'đánh giá' } as Record<string, string>)[lower];

  if (isVietnameseSyllable(t.key) || FOREIGN.has(t.key) || t.key.length < 3) {
    if (!marked && t.key.length >= 2 && !FOREIGN.has(t.key) && !isVietnameseSyllable(t.key)) { const x = telex(t.raw); if (x) return x; }
    return;
  }
  if (!marked) { const x = telex(t.raw); if (x && (VOCABULARY.some(v => v.key === fold(x)) || PHRASES.some(p => p.parts.includes(fold(x))))) return x; }
  const flat = squeeze(t.key);
  if (flat !== t.key && (isVietnameseSyllable(flat) || FOREIGN.has(flat))) return flat;
  // Cụm viết dính: "khachsan", "nhatrag".
  if (t.key.length >= 5) {
    const glued = GLUED.map(g => ({ p: g.p, c: edit(t.key, g.key) })).filter(g => g.c.count === 0 || g.c.count === 1 && t.key.length >= 7);
    const exact = glued.filter(g => g.c.count === 0);
    if (exact.length === 1 || !exact.length && glued.length === 1) return (exact[0] || glued[0]).p.text;
  }
  const viaSound = t.key.replace(/^f/, 'ph').replace(/^w/, 'qu').replace(/^q(?!u)/, 'qu').replace(/^dz/, 'd').replace(/^j/, 'gi').replace(/ck$/, 'ch').replace(/(?<=n)k$/, 'h').replace(/(?<=[iye])k$/, 'ch').replace(/(?<=[aou])k$/, 'c').replace(/(?<=[aeiouy])g$/, 'ng');
  if (t.key[0] !== 'z' && viaSound !== t.key && VOCABULARY.some(v => v.key === viaSound)) return VOCABULARY.find(v => v.key === viaSound)!.text;
  const ranked = VOCABULARY.map(v => ({ text: v.text, key: v.key, c: cost(t.key, v.key, false) })).filter(v => v.c <= (t.key.length <= 3 ? 0.6 : 0.9) && v.key.length >= 3 && v.key[0] === (t.key[0] === v.key[0] || cost(t.key, v.key, false) < 0.5 ? v.key[0] : t.key[1])).sort((a, b) => a.c - b.c);
  const keys = [...new Set(ranked.filter(r => r.c < ranked[0].c + 0.2).map(r => r.key))];
  return keys.length === 1 ? ranked[0].text : undefined;
}

/** Sửa theo cụm: "khách sạng" → "khách sạn", "đà lạc" → "Đà Lạt", "nha chang" → "Nha Trang". */
function fixPhrases(tokens: Token[]) {
  for (let i = 0; i < tokens.length; i++) {
    let best: { p: Phrase; c: number; n: number } | undefined, second = Infinity;
    for (const n of [4, 3, 2]) {
      const part = tokens.slice(i, i + n);
      if (part.length < n || part.some((t, j) => !t.isWord || j > 0 && !t.gap)) continue;
      const keys = part.map(t => fold(t.text));
      if (keys.some(k => k.includes(' '))) continue;
      const joined = keys.join(' ');
      if (EXACT.has(joined)) { i += n - 1; best = undefined; break; }
      if (REAL_PHRASES.has(joined) || n === 2 && REAL_PHRASES.has(joined + ' ' + fold(tokens[i + 2]?.text || ''))) continue;
      const prev = tokens[i - 1]?.isWord ? fold(tokens[i - 1].text) : '';
      const context = PREPOSITION.test(prev) || BEFORE_PLACE.test(tokens.slice(Math.max(0, i - 3), i).filter(x => x.isWord).map(x => fold(x.text)).join(' '));
      for (const p of PHRASES) {
        if (p.parts.length !== n) continue;
        // Không chữ nào khớp sẵn hoặc gần đúng ở vị trí đầu thì bỏ qua sớm.
        if (cost(keys[0], p.parts[0], true) === Infinity) continue;
        let total = 0, exact = 0, validChanged = 0;
        for (let j = 0; j < n; j++) {
          const c = cost(keys[j], p.parts[j], !p.place || context && POPULAR.has(p.parts.join(' ')));
          total += c;
          // Chữ chỉ có một, hai ký tự thì sửa kiểu gì cũng ra chữ khác: "ở TP" không phải "ô tô".
          if (c > 0.2 && Math.max(keys[j].length, p.parts[j].length) < 3 && soundKey(keys[j]) !== soundKey(p.parts[j])) total = Infinity;
          if (total === Infinity) break;
          // Chữ khớp nhưng dấu thanh khác hẳn ("hỏi anh" ≠ "Hội An") nghĩa là người dùng đang nói chuyện khác.
          const typed = tone(part[j].text), wanted = tone(p.text.split(/[\s-]+/)[j]);
          if (p.place && typed && typed !== wanted && !(/[\u0303\u0309]/.test(typed) && /[\u0303\u0309]/.test(wanted)) && isVietnameseSyllable(keys[j]) && c > 0.2) total += 0.6;
          if (p.place && c === 0 && typed && typed !== wanted && !(/[\u0303\u0309]/.test(typed) && /[\u0303\u0309]/.test(wanted))) total += 0.6;
          if (c === 0) exact++;
          else if (isVietnameseSyllable(keys[j])) validChanged++;
        }
        if (total > (n === 2 ? 1.25 : 1.4)) continue;
        // Hai chữ đều có thật mà đều bị đổi, hoặc địa danh không có ngữ cảnh: chưa đủ chắc.
        if (validChanged && !(p.place ? context && POPULAR.has(p.parts.join(' ')) : CORE.has(p.parts.join(' ')))) continue;
        if (validChanged > 1 && !(p.place && context) && !exact) continue;
        if (n === 2 && !exact && validChanged === 2 && total > 1) continue;
        const c = total - (n - 2) * 0.1 - (POPULAR.has(p.parts.join(' ')) ? 0.15 : 0);
        if (!best || c < best.c) { if (best && best.p.parts.join() !== p.parts.join()) second = best.c; best = { p, c, n }; }
        else if (best.p.parts.join() !== p.parts.join()) second = Math.min(second, c);
      }
      if (best) break;
    }
    if (!best || second - best.c < 0.12) continue;
    const words = best.p.text.split(/[\s-]+/);
    for (let j = 0; j < best.n; j++) { tokens[i + j].text = words[j]; tokens[i + j].fixed = true; }
    i += best.n - 1;
  }
}

const DIALECT = new Set(['mô', 'răng', 'rứa', 'ri', 'ni', 'nớ', 'tê', 'mần', 'chừ', 'bữa', 'dzọt', 'vọt', 'xị', 'nhậu', 'lầy', 'xỉu', 'dzậy', 'hen', 'nghen', 'bển', 'trển', 'ngoải', 'trỏng', 'quẩy', 'phượt', 'sương', 'cháy']);
const TOPIC_WORDS = new Set(['hotel', 'hostel', 'resort', 'villa', 'homestay', 'bungalow', 'tour', 'quan', 'phong', 'an', 'choi', 've', 'xe', 'luu', 'huy']);
/** Câu đã qua bộ quy tắc mà vẫn còn chữ lạ, hoặc chưa thấy nói về việc gì: nên nhờ mô hình đọc thêm. */
export function needsDeeperReading(message: string): boolean {
  const words = tokenize(message).filter(t => t.isWord);
  if (words.length < 3) return false;
  if (words.some((t, i) => t.key.length > 1 && !isVietnameseSyllable(t.key) && !FOREIGN.has(t.key) && !['tp', 'hcm', 'km', 'tr', 'vnd'].includes(t.key) && !properName(t, i))) return true;
  // Tiếng địa phương, tiếng lóng: chữ có thật nhưng nghĩa khác tiếng phổ thông.
  if (words.some(t => DIALECT.has(t.raw.normalize('NFC').toLowerCase()))) return true;
  const keys = words.map(t => t.key);
  return !keys.some((k, i) => TOPIC_WORDS.has(k) || SERVICE_PHRASES.some(p => p.parts.every((x, j) => keys[i + j] === x)));
}

export type MessageUnderstanding = { message: string; changed: boolean };

/** Trả về câu đã hiểu. Nếu không có gì cần sửa, trả lại đúng chuỗi ban đầu. */
export function understandMessage(message: string): MessageUnderstanding {
  try { return understand(message); } finally { seen.clear(); sounds.clear(); }
}
function understand(message: string): MessageUnderstanding {
  if (typeof message !== 'string' || !message.trim() || message.length > 2000) return { message, changed: false };
  const spaced = expandNumbers(message.normalize('NFC')), tokens = tokenize(spaced);
  let touched = spaced !== message.normalize('NFC');
  fixPhrases(tokens);
  tokens.forEach((t, i) => {
    if (!t.isWord) return;
    const to = fixWord(t, i, tokens);
    if (to && to !== t.raw) { t.text = to; t.fixed = true; }
  });
  // Tách lại để cụm vừa mở rộng và chữ đứng cạnh được xét cùng nhau.
  const second = tokenize(tokens.map(t => t.gap + t.text).join(''));
  fixPhrases(second);
  touched ||= tokens.some(t => t.fixed) || second.some(t => t.fixed);
  if (!touched) return { message, changed: false };
  const out = second.map(t => t.gap + t.text).join('').replace(/\bhome stay\b/gi, 'homestay').replace(/\s+/g, ' ').trim();
  return { message: out, changed: fold(out) !== fold(message.replace(/\s+/g, ' ').trim()) };
}
