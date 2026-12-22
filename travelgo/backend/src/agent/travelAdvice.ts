import { normalizeVietnamese, travelLocations } from './vietnameseNormalizer.js';
import { resolveLocation } from '../geography/vietnam.js';

/**
 * Kiến thức du lịch có sẵn để trả lời các câu tư vấn hay gặp mà không cần Gemini:
 * mùa đẹp, thời tiết theo mùa, mặc gì, đi lại, gợi ý theo nhóm khách, điểm chưa có trên HuGo, câu ngoài lề.
 * Đây là kiến thức chung theo mùa, không phải dự báo hay giá trực tiếp; câu trả lời luôn nói rõ điều đó khi cần.
 */

type City = {
  name: string;
  region: 'bac' | 'trung' | 'nam';
  best: string;
  weather: string;
  wear: string;
  highlights: string[];
  food: string[];
  rainy: string[];
  kids: string[];
  note?: string;
};

const CITIES: Record<string, City> = {
  'Hà Nội': {
    name: 'Hà Nội', region: 'bac',
    best: 'tháng 9–11 (mùa thu, mát, ít mưa) và tháng 3–4 (xuân ấm)',
    weather: 'Hè (tháng 6–8) nóng ẩm, hay mưa rào; đông (tháng 12–2) lạnh khoảng 10–17°C, có mưa phùn.',
    wear: 'Mùa đông cần áo khoác ấm, khăn; mùa hè mặc đồ thoáng, mang ô hoặc áo mưa mỏng.',
    highlights: ['Hồ Gươm và phố cổ', 'Văn Miếu – Quốc Tử Giám', 'Lăng Bác và Hoàng thành Thăng Long', 'Hồ Tây', 'Nhà tù Hỏa Lò', 'phố đi bộ quanh hồ (tối cuối tuần)'],
    food: ['phở', 'bún chả', 'chả cá Lã Vọng', 'bún đậu mắm tôm', 'cà phê trứng'],
    rainy: ['Bảo tàng Dân tộc học', 'Nhà tù Hỏa Lò', 'xem múa rối nước', 'Bảo tàng Phụ nữ Việt Nam', 'các trung tâm thương mại'],
    kids: ['Bảo tàng Dân tộc học (có khu nhà dân tộc ngoài trời)', 'múa rối nước', 'Hồ Tây đạp vịt', 'công viên Thủ Lệ'],
  },
  'Hạ Long': {
    name: 'Hạ Long', region: 'bac',
    best: 'tháng 4–6 và tháng 9–11 (trời trong, biển êm)',
    weather: 'Tháng 7–9 có thể có bão, tàu ra vịnh dễ bị hoãn; mùa đông lạnh, nhiều sương mù.',
    wear: 'Mang áo khoác mỏng khi đi du thuyền buổi tối, giày đế bám khi leo hang.',
    highlights: ['du thuyền vịnh Hạ Long', 'hang Sửng Sốt', 'đảo Ti Tốp', 'chèo kayak hang Luồn', 'Sun World Hạ Long'],
    food: ['chả mực', 'sá sùng', 'hàu nướng', 'ngán'],
    rainy: ['hang Sửng Sốt (trong hang)', 'Bảo tàng Quảng Ninh', 'trung tâm thương mại Bãi Cháy'],
    kids: ['Sun World Hạ Long', 'du thuyền ngắm vịnh', 'đảo Ti Tốp (bãi tắm nông)'],
    note: 'Từ Hà Nội đi cao tốc khoảng 2,5 giờ.',
  },
  'Sa Pa': {
    name: 'Sa Pa', region: 'bac',
    best: 'tháng 3–5 (mùa hoa, trời mát) và tháng 9–10 (lúa chín)',
    weather: 'Quanh năm mát; mùa đông (tháng 12–2) rất lạnh, có thể dưới 5°C. Băng giá hay tuyết không năm nào cũng có, nếu có thường vào các đợt rét đậm tháng 12–1, rõ nhất trên đỉnh Fansipan.',
    wear: 'Luôn mang áo khoác; mùa đông cần áo phao, găng tay, tất ấm; giày chống trơn để đi bản.',
    highlights: ['đỉnh Fansipan (cáp treo)', 'bản Cát Cát', 'bản Tả Van – Lao Chải', 'đèo Ô Quy Hồ', 'núi Hàm Rồng', 'chợ phiên Bắc Hà (sáng Chủ nhật)'],
    food: ['thắng cố', 'lợn cắp nách', 'cá hồi Sa Pa', 'đồ nướng chợ đêm'],
    rainy: ['cáp treo Fansipan (khi không có giông)', 'nhà thờ Đá', 'quán cà phê view thung lũng'],
    kids: ['cáp treo Fansipan', 'bản Cát Cát', 'núi Hàm Rồng'],
    note: 'Từ Hà Nội đi xe khách giường nằm khoảng 5–6 giờ.',
  },
  'Đà Nẵng': {
    name: 'Đà Nẵng', region: 'trung',
    best: 'tháng 2–8 (khô, biển đẹp)',
    weather: 'Mùa mưa bão từ tháng 9 đến 12, nhiều nhất tháng 10–11.',
    wear: 'Đồ đi biển, kem chống nắng, mũ; lên Bà Nà nên mang áo khoác mỏng vì trên núi lạnh hơn.',
    highlights: ['biển Mỹ Khê', 'bán đảo Sơn Trà và chùa Linh Ứng', 'Bà Nà Hills và Cầu Vàng', 'Ngũ Hành Sơn', 'cầu Rồng (phun lửa tối thứ Bảy, Chủ nhật)'],
    food: ['mì Quảng', 'bánh tráng cuốn thịt heo', 'bún chả cá', 'hải sản'],
    rainy: ['Bảo tàng Điêu khắc Chăm', 'Bảo tàng tranh 3D', 'chợ Hàn, chợ Cồn', 'trung tâm thương mại'],
    kids: ['Bà Nà Hills', 'biển Mỹ Khê', 'Công viên Châu Á (Asia Park)', 'Bảo tàng tranh 3D'],
  },
  'Hội An': {
    name: 'Hội An', region: 'trung',
    best: 'tháng 2–4 (mát, khô)',
    weather: 'Tháng 5–8 nắng nóng; tháng 9–12 mùa mưa, tháng 10–11 phố cổ có thể bị ngập.',
    wear: 'Giày êm để đi bộ phố cổ, đồ thoáng mát, kem chống muỗi khi đi rừng dừa buổi chiều.',
    highlights: ['phố cổ và Chùa Cầu', 'thả đèn hoa đăng trên sông Hoài', 'rừng dừa Bảy Mẫu', 'biển An Bàng', 'làng gốm Thanh Hà', 'Cù Lao Chàm'],
    food: ['cao lầu', 'cơm gà', 'bánh mì Hội An', 'mì Quảng', 'chè bắp'],
    rainy: ['các nhà cổ, hội quán trong phố cổ', 'lớp học nấu ăn', 'xưởng may áo dài, đèn lồng'],
    kids: ['rừng dừa Bảy Mẫu (đi thúng)', 'làng gốm Thanh Hà', 'biển An Bàng'],
    note: 'Tối 14 âm lịch hằng tháng, phố cổ có "Đêm phố cổ": hạn chế đèn điện, thắp đèn lồng, thả hoa đăng trên sông Hoài.',
  },
  'Huế': {
    name: 'Huế', region: 'trung',
    best: 'tháng 1–4 (mát, ít mưa)',
    weather: 'Hè (tháng 5–8) nóng; tháng 9–12 mưa nhiều, tháng 10–11 dễ có lũ.',
    wear: 'Đồ kín vai khi vào lăng, chùa; mang ô vì Huế mưa nhiều.',
    highlights: ['Đại Nội', 'lăng Khải Định', 'lăng Minh Mạng', 'chùa Thiên Mụ', 'sông Hương và cầu Trường Tiền', 'chợ Đông Ba'],
    food: ['bún bò Huế', 'cơm hến', 'bánh bèo, nậm, lọc', 'chè Huế'],
    rainy: ['Đại Nội (nhiều điện có mái che)', 'Bảo tàng Cổ vật Cung đình', 'nhà vườn An Hiên', 'nghe ca Huế'],
    kids: ['Đại Nội', 'đi thuyền rồng trên sông Hương', 'chợ Đông Ba'],
  },
  'Đà Lạt': {
    name: 'Đà Lạt', region: 'trung',
    best: 'tháng 11–4 (mùa khô, nắng đẹp; dã quỳ tháng 11, mai anh đào cuối tháng 12 đến đầu tháng 2)',
    weather: 'Quanh năm khoảng 15–24°C, đêm có thể xuống 10–12°C; mùa mưa tháng 5–10 hay mưa chiều.',
    wear: 'Áo khoác, khăn, tất ấm cho buổi tối; giày đi bộ vì đường dốc.',
    highlights: ['hồ Xuân Hương và chợ đêm', 'đồi chè Cầu Đất (săn mây sáng sớm)', 'thác Datanla', 'hồ Tuyền Lâm', 'đồi Robin và cáp treo', 'núi Langbiang', 'Ga Đà Lạt'],
    food: ['bánh căn', 'bánh tráng nướng', 'lẩu gà lá é', 'sữa đậu nành nóng'],
    rainy: ['Ga Đà Lạt', 'Dinh Bảo Đại', 'quán cà phê view thung lũng', 'Đường hầm điêu khắc'],
    kids: ['vườn thú Zoodoo', 'hồ Tuyền Lâm (đạp vịt)', 'Ga Đà Lạt (tàu đi Trại Mát)', 'Đường hầm điêu khắc'],
  },
  'Quy Nhơn': {
    name: 'Quy Nhơn', region: 'trung',
    best: 'tháng 2–8',
    weather: 'Mùa mưa bão tháng 9–12.',
    wear: 'Đồ đi biển, kem chống nắng, giày đế bám khi đi ghềnh đá.',
    highlights: ['Kỳ Co', 'Eo Gió', 'Hòn Khô', 'Ghềnh Ráng Tiên Sa', 'tháp Đôi', 'Bãi Xép'],
    food: ['bánh xèo tôm nhảy', 'bún chả cá', 'nem chợ Huyện', 'hải sản'],
    rainy: ['tháp Đôi', 'Bảo tàng Quang Trung', 'quán cà phê ven biển'],
    kids: ['Kỳ Co (bãi tắm nông)', 'Hòn Khô', 'quảng trường biển'],
    note: 'Quy Nhơn nay thuộc tỉnh Gia Lai.',
  },
  'Nha Trang': {
    name: 'Nha Trang', region: 'trung',
    best: 'tháng 1–8',
    weather: 'Mùa mưa tháng 9–12, nhiều nhất tháng 10–11.',
    wear: 'Đồ bơi, kem chống nắng, mũ; dép đi biển.',
    highlights: ['tour 3–4 đảo', 'VinWonders Nha Trang', 'Tháp Bà Ponagar', 'tắm bùn khoáng', 'Hòn Chồng', 'đảo Điệp Sơn (Vạn Ninh)'],
    food: ['bún chả cá', 'nem nướng Ninh Hòa', 'bánh căn', 'hải sản'],
    rainy: ['tắm bùn khoáng', 'Viện Hải dương học', 'Tháp Bà Ponagar', 'trung tâm thương mại'],
    kids: ['VinWonders Nha Trang', 'Viện Hải dương học', 'bãi biển Trần Phú'],
  },
  'Thành phố Hồ Chí Minh': {
    name: 'TP. Hồ Chí Minh', region: 'nam',
    best: 'tháng 12–4 (mùa khô)',
    weather: 'Hai mùa: khô tháng 12–4, mưa tháng 5–11 (thường mưa rào buổi chiều rồi tạnh).',
    wear: 'Đồ thoáng mát, mang áo mưa mỏng vào mùa mưa.',
    highlights: ['chợ Bến Thành', 'Dinh Độc Lập', 'Nhà thờ Đức Bà, Bưu điện Thành phố', 'phố đi bộ Nguyễn Huệ', 'Bảo tàng Chứng tích Chiến tranh', 'Địa đạo Củ Chi'],
    food: ['cơm tấm', 'hủ tiếu', 'bánh mì', 'ốc', 'phở'],
    rainy: ['Bảo tàng Chứng tích Chiến tranh', 'Dinh Độc Lập', 'Bảo tàng Mỹ thuật', 'các trung tâm thương mại'],
    kids: ['Thảo Cầm Viên', 'Đầm Sen', 'Suối Tiên'],
  },
  'Phú Quốc': {
    name: 'Phú Quốc', region: 'nam',
    best: 'tháng 11–4 (mùa khô, biển bờ Tây và phía Nam êm)',
    weather: 'Mùa mưa tháng 5–10, biển bờ Tây động; lúc này nên tắm biển phía Đông như Bãi Sao, Bãi Khem.',
    wear: 'Đồ bơi, kem chống nắng, mũ, kính râm.',
    highlights: ['Bãi Sao', 'cáp treo Hòn Thơm', 'VinWonders và Vinpearl Safari (Bắc đảo)', 'Grand World', 'Dinh Cậu và chợ đêm', 'Mũi Gành Dầu', 'hoàng hôn Sunset Town'],
    food: ['gỏi cá trích', 'bún quậy', 'nhum nướng', 'ghẹ Hàm Ninh'],
    rainy: ['Grand World', 'nhà tù Phú Quốc', 'cơ sở nước mắm, vườn tiêu', 'trung tâm thương mại'],
    kids: ['Vinpearl Safari', 'VinWonders', 'cáp treo Hòn Thơm và công viên nước Aquatopia'],
    note: 'Phú Quốc nay thuộc tỉnh An Giang.',
  },
  'Vũng Tàu': {
    name: 'Vũng Tàu', region: 'nam',
    best: 'tháng 11–4 (mùa khô)',
    weather: 'Mùa mưa tháng 5–10, mưa rào ngắn.',
    wear: 'Đồ đi biển, kem chống nắng.',
    highlights: ['Bãi Sau', 'Bãi Trước', 'tượng Chúa Kitô', 'Hải đăng Vũng Tàu', 'Mũi Nghinh Phong', 'Bạch Dinh'],
    food: ['bánh khọt', 'lẩu cá đuối', 'hải sản'],
    rainy: ['Bạch Dinh', 'Bảo tàng Vũ khí cổ', 'quán cà phê view biển'],
    kids: ['Bãi Sau', 'Hồ Mây Park', 'tượng Chúa Kitô (nhiều bậc thang, cân nhắc với bé nhỏ)'],
    note: 'Vũng Tàu nay thuộc TP. Hồ Chí Minh; từ trung tâm Sài Gòn đi cao tốc khoảng 2–2,5 giờ.',
  },
};

/** Điểm chưa có dữ liệu khách sạn, quán ăn trên HuGo: chỉ tư vấn chung. */
const OUTSIDE: { re: RegExp; name: string; text: string; near: string }[] = [
  { re: /\bninh binh\b|\btrang an\b|\btam coc\b/, name: 'Ninh Bình', near: 'Hà Nội', text: 'Ninh Bình cách Hà Nội khoảng 2 giờ. Nổi bật: Tràng An, Tam Cốc – Bích Động, Hang Múa, chùa Bái Đính, cố đô Hoa Lư. Đẹp nhất tháng 5–6 (lúa chín ở Tam Cốc) và tháng 1–3 (mùa lễ hội).' },
  { re: /\bha giang\b|\bdong van\b|\bma pi leng\b|\blung cu\b/, name: 'Hà Giang (nay thuộc Tuyên Quang)', near: 'Hà Nội', text: 'Hà Giang cách Hà Nội khoảng 6–7 giờ xe. Nổi bật: đèo Mã Pì Lèng, sông Nho Quế, cột cờ Lũng Cú, phố cổ Đồng Văn, cổng trời Quản Bạ. Đẹp nhất tháng 9 (lúa chín), tháng 10–11 (hoa tam giác mạch), tháng 1–3 (hoa đào, hoa mận). Đường đèo nhiều, nếu chưa quen chạy xe nên thuê xe có người lái.' },
  { re: /\bmui ne\b|\bphan (?:thiet|tiet)\b|\bbinh thuan\b/, name: 'Phan Thiết – Mũi Né (nay thuộc Lâm Đồng)', near: 'Vũng Tàu', text: 'Phan Thiết – Mũi Né cách Sài Gòn khoảng 3–4 giờ qua cao tốc. Nổi bật: đồi cát bay, đồi cát trắng Bàu Trắng, Suối Tiên, làng chài Mũi Né, lướt ván diều. Đẹp nhất mùa khô tháng 11–4.' },
  { re: /\bcan tho\b|\bcho noi\b|\bcai rang\b/, name: 'Cần Thơ', near: 'TP. Hồ Chí Minh', text: 'Cần Thơ cách Sài Gòn khoảng 3–3,5 giờ. Nổi bật: chợ nổi Cái Răng (đi sớm 5–7 giờ sáng), bến Ninh Kiều, nhà cổ Bình Thủy, vườn trái cây. Mùa nước nổi khoảng tháng 9–11, mùa trái cây tháng 5–8.' },
  { re: /\bcon dao\b/, name: 'Côn Đảo (nay thuộc TP. Hồ Chí Minh)', near: 'Vũng Tàu', text: 'Côn Đảo đi máy bay từ Sài Gòn khoảng 1 giờ, hoặc tàu cao tốc từ Trần Đề (Sóc Trăng cũ) hay Vũng Tàu. Nổi bật: nghĩa trang Hàng Dương, di tích nhà tù Côn Đảo, bãi Đầm Trầu, lặn ngắm san hô. Biển thường êm khoảng tháng 3–9; cuối năm gió mạnh, tàu dễ bị hoãn.' },
  { re: /\bmoc chau\b/, name: 'Mộc Châu (Sơn La)', near: 'Hà Nội', text: 'Mộc Châu cách Hà Nội khoảng 4–5 giờ. Nổi bật: đồi chè trái tim, thác Dải Yếm, rừng thông Bản Áng, trang trại bò sữa. Hoa mận, hoa mơ nở tháng 1–2; hoa cải tháng 11–12.' },
  { re: /\btam dao\b/, name: 'Tam Đảo (nay thuộc Phú Thọ)', near: 'Hà Nội', text: 'Tam Đảo cách Hà Nội khoảng 2 giờ, mát vào mùa hè. Nổi bật: nhà thờ đá, thác Bạc, tháp truyền hình, rừng quốc gia Tam Đảo.' },
  { re: /\bphong nha\b|\bquang binh\b/, name: 'Phong Nha (nay thuộc Quảng Trị)', near: 'Huế', text: 'Phong Nha – Kẻ Bàng cách Huế khoảng 4 giờ. Nổi bật: động Phong Nha, động Thiên Đường, sông Chày – hang Tối. Đẹp nhất tháng 3–8; mùa mưa lũ tháng 9–11 một số hang đóng cửa.' },
];

const plain = (v: string) => (v || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Ghép bản bỏ dấu thường với bản đã chuẩn hóa (sửa viết tắt) để bắt được cả hai cách gõ. */
export const adviceText = (message: string) => {
  const norm = normalizeVietnamese(message || '').normalized.replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Thêm tên đầy đủ của nơi được nhắc tắt ("sg", "dl", "đn") để các luật bên dưới nhận ra.
  const places = travelLocations(norm, 'destination').map((h) => plain(h.geo.catalogName) + (h.geo.catalogName === 'Thành phố Hồ Chí Minh' ? ' sai gon' : '')).join(' ');
  return `${plain(message)} | ${norm} | ${places}`;
};

const cityOf = (t: string): City | undefined => {
  for (const hit of travelLocations(t, 'destination')) {
    const name = hit.geo.catalogName;
    if (CITIES[name]) return CITIES[name];
    if (name === 'Sapa') return CITIES['Sa Pa'];
  }
  if (/\b(?:sai gon|tp ?hcm|ho chi minh)\b/.test(t)) return CITIES['Thành phố Hồ Chí Minh'];
  return undefined;
};
/** Điểm nhẹ nhàng, ít leo dốc, hợp người lớn tuổi và trẻ nhỏ. */
const EASY_PICKS: Record<string, string[]> = {
  'Đà Nẵng': ['Biển Mỹ Khê buổi sáng sớm: bãi thoải, sóng êm', 'Bán đảo Sơn Trà – chùa Linh Ứng: ô tô chạy lên tận cổng', 'Cầu Rồng – sông Hàn buổi tối (rồng phun lửa 21:00 thứ 7, CN), du thuyền sông Hàn ngồi ngắm', 'Công viên Châu Á (Asia Park): khu chơi cho bé, vòng quay Mặt Trời', 'Ngũ Hành Sơn: có thang máy lên chùa, không cần leo bậc', 'Bà Nà Hills: đi cáp treo nhưng đông, lạnh và đi bộ nhiều, ông bà nên cân nhắc'],
  'Hội An': ['Phố cổ đi bộ phẳng, có xích lô cho ông bà', 'Thả đèn hoa đăng trên sông Hoài buổi tối', 'Rừng dừa Bảy Mẫu đi thuyền thúng', 'Biển An Bàng buổi sáng'],
  'Đà Lạt': ['Hồ Xuân Hương đi xe điện quanh hồ', 'Quảng trường Lâm Viên', 'Vườn hoa thành phố', 'Đồi chè Cầu Đất ngắm cảnh', 'Lưu ý trời lạnh về đêm, mang áo ấm cho ông bà và bé'],
  'Nha Trang': ['Biển Trần Phú bãi thoải', 'VinWonders: đi cáp treo, nhiều khu chơi có mái', 'Viện Hải dương học', 'Tắm bùn khoáng I-Resort'],
  'Phú Quốc': ['Resort có bãi biển riêng, ít di chuyển', 'Vinpearl Safari đi xe buýt trong khu', 'Cáp treo Hòn Thơm', 'Chợ đêm Phú Quốc'],
  'Huế': ['Đại Nội đi xe điện', 'Du thuyền sông Hương nghe ca Huế', 'Chùa Thiên Mụ', 'Lăng Khải Định nhiều bậc, ông bà nên cân nhắc'],
  'Vũng Tàu': ['Bãi Sau bãi thoải', 'Hải đăng và tượng Chúa đi xe lên (tượng Chúa nhiều bậc)', 'Hồ Mây Park đi cáp treo'],
  'Hà Nội': ['Hồ Gươm, phố cổ đi xe điện', 'Lăng Bác, Văn Miếu', 'Múa rối nước có ghế ngồi', 'Vườn thú Thủ Lệ cho bé'],
};
const citiesIn = (t: string) => {
  const out: City[] = [];
  for (const hit of travelLocations(t, 'destination')) {
    const c = CITIES[hit.geo.catalogName] || (hit.geo.catalogName === 'Sapa' ? CITIES['Sa Pa'] : undefined);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
};
/** Lấy lại đúng chữ có dấu khách đã gõ cho cụm từ không dấu. */
const originalWords = (message: string, foldedPhrase: string) => {
  const words = (message || '').split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]+/gu, '')).filter(Boolean);
  const want = foldedPhrase.split(' ');
  for (let i = 0; i + want.length <= words.length; i++)
    if (want.every((w, j) => plain(words[i + j]) === w)) return words.slice(i, i + want.length).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return foldedPhrase;
};
const outsideOf = (t: string) => OUTSIDE.find((o) => o.re.test(t));
const list = (xs: string[]) => xs.map((x) => `• ${x}`).join('\n');

/** Hồ sơ tư vấn của một thành phố (dùng cho tư vấn theo dự báo thời tiết). */
export const cityAdviceProfile = (name?: string): { name: string; rainy: string[]; wear: string; weather: string } | undefined => {
  const c = name ? CITIES[name] || (name === 'Sapa' ? CITIES['Sa Pa'] : name === 'Hồ Chí Minh' ? CITIES['Thành phố Hồ Chí Minh'] : undefined) : undefined;
  return c ? { name: c.name, rainy: c.rainy, wear: c.wear, weather: c.weather } : undefined;
};
/** Thành phố đầu tiên được nhắc trong câu (catalogName), hoặc undefined. */
export const mentionedCityKey = (message: string): string | undefined => {
  const t = adviceText(message);
  for (const hit of travelLocations(t, 'destination')) {
    const name = hit.geo.catalogName;
    if (CITIES[name]) return name;
    if (name === 'Sapa') return 'Sa Pa';
  }
  if (/\b(?:sai gon|tp ?hcm|ho chi minh)\b/.test(t)) return 'Thành phố Hồ Chí Minh';
  return undefined;
};

/** Thành phố có đủ khách sạn, quán, điểm để lập lịch kèm bản đồ. */
export const isPlannableCity = (name?: string) => !!name && (!!CITIES[name] || name === 'Sapa');
/** Trả lời cho điểm đến chưa có dữ liệu lập lịch. */
export function outsideCatalogReply(message: string, cityName: string): string {
  const o = outsideOf(adviceText(message));
  const names = Object.values(CITIES).map((c) => c.name).join(', ');
  return o
    ? `${o.text}\n\nHiện HuGo Travel chưa có khách sạn, quán ăn ở ${o.name} nên mình chưa lên được lịch trình kèm bản đồ cho nơi này. Nếu muốn, mình lên lịch cho điểm gần đó là **${o.near}** nhé.`
    : `Hiện HuGo Travel chưa có đủ khách sạn, quán ăn, điểm tham quan ở **${cityName}** nên mình chưa lên được lịch trình kèm bản đồ cho nơi này. Các điểm đến mình lập lịch được: ${names}.`;
}

/** Câu hỏi xin thông tin, không phải xin danh sách khách sạn/quán/điểm. */
export function isInfoQuestion(message: string): boolean {
  const t = adviceText(message);
  return /\b(?:mua nao|thang may|thoi diem nao|luc nao|khi nao|thoi tiet|co mua|co bao|bao lu|co tuyet|lanh khong|lanh ko|lanh k|nong khong|nhiet do|mac gi|mang gi|chuan bi gi|can chuan bi|can mang|hanh ly|mat bao lau|bao lau|bao xa|bao nhieu km|bao nhieu tieng|bao nhieu gio|may tieng|may gio|di bang gi|di nhu the nao|an toan khong|co nguy hiem|visa|thi thuc|ho chieu|sap nhap|thuoc tinh nao|say xe|thue xe may|doi tien|luu y gi|kinh nghiem)\b/.test(t);
}

/** Câu ngoài phạm vi du lịch: từ chối nhẹ nhàng, không gọi Gemini. */
export function offTopicReply(message: string): string | null {
  const t = adviceText(message);
  if (/\b(?:viet code|lap trinh|python|javascript|java|c\+\+|sql|giai toan|bai tap|lam van|viet bai luan|gia vang|chung khoan|co phieu|bitcoin|tien ao|xo so|ty so|bong da|ke chuyen cuoi|ke chuyen|lam tho|boi bai|tu vi)\b/.test(t))
    return 'Mình là trợ lý du lịch của HuGo Travel nên chỉ hỗ trợ được chuyện đi chơi thôi nè 😊 Mình có thể gợi ý điểm đến, khách sạn, quán ăn, ước tính chi phí hoặc lên lịch trình kèm bản đồ. Bạn đang muốn đi đâu?';
  return null;
}

const MONTH_PICKS: Record<number, string[]> = {
  1: ['Đà Lạt (mai anh đào, nắng đẹp)', 'Phú Quốc (mùa khô, biển êm)', 'Hội An, Huế (mát, ít mưa)', 'Sa Pa (săn băng giá, hoa đào)', 'Mộc Châu (hoa mận)'],
  2: ['Đà Lạt', 'Phú Quốc', 'Hội An', 'Huế', 'Ninh Bình (mùa lễ hội)', 'Mộc Châu (hoa mận)'],
  3: ['Sa Pa (mùa hoa)', 'Hội An', 'Huế', 'Đà Nẵng', 'Phú Quốc', 'Ninh Bình'],
  4: ['Đà Nẵng', 'Nha Trang', 'Quy Nhơn', 'Hạ Long', 'Sa Pa'],
  5: ['Đà Nẵng', 'Quy Nhơn', 'Nha Trang', 'Hạ Long', 'Ninh Bình (lúa chín Tam Cốc)'],
  6: ['Đà Nẵng, Hội An', 'Quy Nhơn', 'Nha Trang', 'Sa Pa (trốn nóng)', 'Ninh Bình'],
  7: ['Đà Nẵng', 'Quy Nhơn', 'Nha Trang', 'Sa Pa (trốn nóng)', 'Đà Lạt (mát, hay mưa chiều)'],
  8: ['Đà Nẵng', 'Quy Nhơn', 'Nha Trang', 'Sa Pa', 'Đà Lạt'],
  9: ['Hà Nội (vào thu)', 'Sa Pa (lúa chín)', 'Hà Giang (lúa chín)', 'Hạ Long'],
  10: ['Hà Nội', 'Hà Giang (hoa tam giác mạch)', 'Sa Pa', 'Hạ Long'],
  11: ['Đà Lạt (dã quỳ)', 'Hà Nội', 'Hà Giang (tam giác mạch)', 'Phú Quốc (bắt đầu mùa khô)'],
  12: ['Đà Lạt', 'Phú Quốc', 'TP. Hồ Chí Minh, Vũng Tàu (mùa khô)', 'Sa Pa (săn băng giá)', 'Hà Nội (se lạnh)'],
};
const RAINY_MONTHS: Record<string, number[]> = { trung: [9, 10, 11, 12], nam: [5, 6, 7, 8, 9, 10, 11], bac: [6, 7, 8] };
/** Mùa mưa riêng từng nơi (Đà Lạt, Nha Trang, Phú Quốc khác vùng). */
const CITY_RAINY: Record<string, number[]> = { 'Đà Lạt': [5, 6, 7, 8, 9, 10], 'Nha Trang': [9, 10, 11, 12], 'Phú Quốc': [5, 6, 7, 8, 9, 10] };

const DURATIONS: [RegExp, RegExp, string][] = [
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\bda lat\b/, 'Sài Gòn – Đà Lạt: xe khách khoảng 6–8 giờ; máy bay khoảng 50 phút tới sân bay Liên Khương, thêm 30–40 phút vào trung tâm.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\bvung tau\b/, 'Sài Gòn – Vũng Tàu: ô tô hoặc xe khách qua cao tốc khoảng 2–2,5 giờ; tàu cao tốc khoảng 2 giờ.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\bnha trang\b/, 'Sài Gòn – Nha Trang: xe khách khoảng 7–8 giờ (đi cao tốc nhanh hơn); máy bay khoảng 1 giờ; tàu hỏa khoảng 8 giờ.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\bphu quoc\b/, 'Sài Gòn – Phú Quốc: máy bay khoảng 1 giờ; hoặc xe tới Rạch Giá/Hà Tiên rồi tàu cao tốc, tổng khoảng 8–10 giờ.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\bcan tho\b/, 'Sài Gòn – Cần Thơ: xe khách khoảng 3–3,5 giờ.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\b(?:mui ne|phan (?:thiet|tiet))\b/, 'Sài Gòn – Phan Thiết/Mũi Né: khoảng 3–4 giờ qua cao tốc.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\b(?:ha noi)\b/, 'Sài Gòn – Hà Nội: máy bay khoảng 2 giờ; tàu hỏa khoảng 30–35 giờ.'],
  [/\b(?:sai gon|ho chi minh|hcm)\b/, /\b(?:da nang|hoi an|hue)\b/, 'Sài Gòn – Đà Nẵng: máy bay khoảng 1 giờ 20 phút; tàu hỏa khoảng 16–18 giờ.'],
  [/\bha noi\b/, /\bha long\b/, 'Hà Nội – Hạ Long: khoảng 2,5 giờ đi cao tốc.'],
  [/\bha noi\b/, /\b(?:sa pa|sapa)\b/, 'Hà Nội – Sa Pa: xe khách khoảng 5–6 giờ qua cao tốc Nội Bài – Lào Cai; tàu đêm tới Lào Cai khoảng 8 giờ rồi thêm 1 giờ lên Sa Pa.'],
  [/\bha noi\b/, /\bninh binh\b/, 'Hà Nội – Ninh Bình: khoảng 2 giờ.'],
  [/\bha noi\b/, /\bha giang\b/, 'Hà Nội – Hà Giang: xe khách khoảng 6–7 giờ.'],
  [/\bha noi\b/, /\b(?:da nang|hoi an|hue)\b/, 'Hà Nội – Đà Nẵng: máy bay khoảng 1 giờ 15 phút; tàu hỏa khoảng 15–17 giờ.'],
  [/\bha noi\b/, /\bphu quoc\b/, 'Hà Nội – Phú Quốc: máy bay khoảng 2 giờ.'],
  [/\bda nang\b/, /\bhoi an\b/, 'Đà Nẵng – Hội An: khoảng 45 phút đi ô tô.'],
  [/\bda nang\b/, /\bhue\b/, 'Đà Nẵng – Huế: khoảng 2–2,5 giờ đi ô tô qua hầm Hải Vân; tàu hỏa khoảng 2,5–3 giờ (cung đèo Hải Vân rất đẹp).'],
  [/\bnha trang\b/, /\bda lat\b/, 'Nha Trang – Đà Lạt: khoảng 3,5–4 giờ qua đèo Khánh Lê.'],
];

/** Trả lời tư vấn từ kiến thức có sẵn; null khi không có chủ đề phù hợp. */
export function localTravelAdvice(message: string, contextCity?: string): string | null {
  const t = adviceText(message);
  const off = offTopicReply(message);
  if (off) return off;
  const city = cityOf(t) || (contextCity ? CITIES[contextCity] : undefined);
  const outside = outsideOf(t);
  const footer = (c?: City) => c ? `\n\nBạn muốn mình gợi ý chỗ ở, quán ăn hay lên luôn lịch trình ${c.name} kèm bản đồ không?` : '';

  // "3h chiều tới, 9h tối bay về, đi được mấy chỗ": tính quỹ giờ thật, trừ giờ ra sân bay.
  const clock = [...t.matchAll(/\b(\d{1,2})\s*(?:h|gio)\s*(\d{1,2})?\s*(sang|trua|chieu|toi|dem)?\b/g)].map((m) => {
    let h = Number(m[1]); const part = m[3];
    if ((part === 'chieu' || part === 'toi' || part === 'dem') && h < 12) h += 12;
    if (part === 'trua' && h < 11) h += 12;
    return h + (Number(m[2]) || 0) / 60;
  });
  if (city && clock.length >= 2 && clock[1] > clock[0] && /\b(?:bay ve|ve lai|phai ve|di duoc may|di dc may|choi duoc|choi dc|tranh thu|may cho)\b/.test(t)) {
    const flight = /\b(?:bay|may bay|san bay)\b/.test(t), buffer = flight ? 2 : 1;
    const free = Math.max(0, clock[1] - clock[0] - buffer), stops = Math.max(1, Math.min(5, Math.floor(free / 1.25)));
    const hh = (x: number) => `${Math.floor(x)}:${String(Math.round((x % 1) * 60)).padStart(2, '0')}`;
    // Bỏ chỗ xa cả buổi (Bà Nà, Hội An, cáp treo, đảo) khi quỹ giờ ngắn.
    const picks = city.highlights.filter((p) => free >= 6 || !/\b(?:ba na|hoi an|cap treo|dao|vinwonders|safari|langbiang|fansipan)\b/i.test(adviceText(p))).slice(0, stops);
    return `Từ ${hh(clock[0])} đến ${hh(clock[1])} là ${hh(clock[1] - clock[0]).replace(':00', '')} tiếng; trừ ${buffer} tiếng ${flight ? 'ra sân bay, làm thủ tục' : 'đi lại, nghỉ'} thì còn khoảng **${hh(free).replace(':00', '')} tiếng để chơi**, đi được khoảng **${stops} chỗ** gần nhau (mỗi chỗ ~1 tiếng kể cả đi lại):\n${list(picks)}\n\n` +
      `Ăn tối một món đặc sản (${city.food.slice(0, 2).join(', ')}) gần chỗ cuối, rồi ra ${flight ? 'sân bay' : 'điểm về'} trước ${hh(clock[1] - buffer)}. Gửi hành lý ở khách sạn hoặc dịch vụ giữ đồ để đi nhẹ người.${footer(city)}`;
  }

  // Sáp nhập tỉnh
  const merge = t.match(/\b(?:tinh|thanh pho)?\s*([a-z ]{3,20}?)\s+(?:gio |nay |da )?(?:sap nhap|nhap) (?:vao|voi)?/);
  if (/\bsap nhap|thuoc tinh nao|gio la tinh nao|nay la tinh nao\b/.test(t)) {
    const name = merge?.[1]?.replace(/^(?:tinh|thanh pho)\s+/, '').trim();
    const geo = name ? resolveLocation(name) : undefined;
    if (geo && name && plain(geo.catalogName) !== name)
      return `Theo sắp xếp đơn vị hành chính năm 2025, **${originalWords(message, name)}** nay thuộc **${geo.catalogName}**. Khi tìm chỗ ở hay lên lịch trình, bạn cứ gọi tên cũ, mình vẫn hiểu nhé.`;
  }

  // Thị thực
  if (/\b(?:visa|thi thuc)\b/.test(t))
    return 'Việt Nam cấp **thị thực điện tử (e-visa)** cho công dân các nước, thời hạn tối đa 90 ngày, xin trực tuyến trên cổng thị thực điện tử của Cục Quản lý Xuất nhập cảnh. Công dân một số nước được **miễn thị thực** với thời hạn tùy từng nước. Quy định có thể thay đổi, bạn nên kiểm tra theo quốc tịch cụ thể trên trang chính thức hoặc với đại sứ quán trước khi đi.';

  // Thuê xe máy
  if (/\bthue xe may\b/.test(t))
    return `Giá thuê xe máy ở các điểm du lịch${city ? ` như ${city.name}` : ''} thường khoảng **100.000–150.000đ/ngày với xe số** và **150.000–250.000đ/ngày với xe ga**, thuê nhiều ngày thường rẻ hơn (giá tham khảo, tùy mùa). Lưu ý: cần bằng lái hạng A1, luôn đội mũ bảo hiểm, chụp ảnh tình trạng xe khi nhận và hỏi rõ có cần đặt cọc giấy tờ không.${footer(city)}`;

  // Say xe
  if (/\bsay xe\b/.test(t))
    return `Nếu hay say xe${city ? ` mà muốn đi ${city.name}` : ''}:\n• Ưu tiên **máy bay** hoặc **tàu hỏa** (ít lắc hơn xe khách đi đèo).\n• Đi xe khách thì chọn ghế hàng đầu hoặc giữa xe, giường tầng dưới; chọn chuyến đêm để ngủ.\n• Uống thuốc chống say trước khi lên xe khoảng 30 phút, ăn nhẹ, tránh nhìn điện thoại lâu.\n• Mang theo dầu gió, kẹo gừng và túi nilon.${footer(city)}`;

  // Đi xe máy có an toàn không
  if (/\b(?:an toan|nguy hiem)\b/.test(t) && /\bxe may|phuot\b/.test(t))
    return `Đi xe máy đường dài${city ? ` tới ${city.name}` : ''} được nếu bạn quen tay lái: xe phải bảo dưỡng phanh, lốp trước khi đi; đi ban ngày, tránh chạy đèo lúc tối hoặc mưa; giữ tốc độ vừa phải, nghỉ mỗi 1–2 giờ; mang áo mưa, đèn pin, bộ vá xe. Nếu chưa quen đi đèo, nên đi xe khách rồi thuê xe máy ở nơi đến.${footer(city)}`;

  // Sân bay về trung tâm
  if (/\bsan bay\b/.test(t) && /\b(?:bao xa|trung tam|bao lau|ve|di)\b/.test(t)) {
    if (/\btan son nhat\b/.test(t)) return 'Sân bay Tân Sơn Nhất cách trung tâm Quận 1 khoảng 7–8 km, đi taxi/xe công nghệ mất 20–40 phút tùy giờ (khoảng 120.000–200.000đ). Có xe buýt 109 và 152 về khu Bến Thành.';
    if (/\bnoi bai\b/.test(t)) return 'Sân bay Nội Bài cách phố cổ Hà Nội khoảng 30 km, đi taxi/xe công nghệ khoảng 45–60 phút (khoảng 250.000–350.000đ). Có xe buýt 86 chạy về phố cổ và ga Hà Nội.';
    if (/\bda nang\b/.test(t)) return 'Sân bay Đà Nẵng nằm ngay trong thành phố, cách biển Mỹ Khê khoảng 5–6 km, đi taxi chừng 15 phút.';
    if (/\blien khuong\b|\bda lat\b/.test(t)) return 'Sân bay Liên Khương cách trung tâm Đà Lạt khoảng 30 km, đi xe buýt sân bay hoặc taxi khoảng 30–40 phút.';
    if (/\bphu quoc\b/.test(t)) return 'Sân bay Phú Quốc cách trung tâm Dương Đông khoảng 10 km (15–20 phút), cách Bắc đảo Gành Dầu khoảng 40 phút.';
  }

  // Mất bao lâu / bao xa / đi bằng gì
  if (/\b(?:mat bao lau|bao lau|bao xa|bao nhieu km|bao nhieu tieng|bao nhieu gio|may tieng|may gio|di bang gi|di nhu the nao|di sao)\b/.test(t)) {
    const hits = DURATIONS.filter(([a, b]) => a.test(t) && b.test(t));
    if (hits.length) return hits.map((h) => h[2]).join('\n') + '\n\nThời gian là ước tính, còn tùy giờ đi và tình trạng đường. Bạn muốn mình xem giá vé xe hoặc lên lịch trình luôn không?';
  }

  // Thời tiết / mùa đẹp / mặc gì / chuẩn bị gì cho một nơi
  const askSeason = /\b(?:mua nao|thang may|thoi diem nao|luc nao dep|khi nao dep|di luc nao|dep nhat|nen di thang)\b/.test(t);
  const askWeather = /\b(?:thoi tiet|co mua|mua nhieu|co bao|bao lu|co tuyet|lanh khong|lanh ko|lanh k|nong khong|nhiet do)\b/.test(t);
  const askWear = /\b(?:mac gi|mang gi|mac do|chuan bi gi|can chuan bi|can mang|hanh ly|luu y gi|kinh nghiem)\b/.test(t);
  const askRain = /\b(?:troi mua|neu mua|mua thi|ngay mua)\b/.test(t);
  if (askRain && city)
    return `Nếu ${city.name} trời mưa, bạn có thể chuyển sang các chỗ trong nhà hoặc có mái che:\n${list(city.rainy)}\n\nNhớ mang áo mưa mỏng và giày chống trơn nhé.${footer(city)}`;
  if (outside && (askSeason || askWeather || askWear || /\b(?:co gi|choi gi|dep khong|nen di|o dau)\b/.test(t)))
    return `${outside.text}\n\nHiện HuGo Travel chưa có khách sạn, quán ăn ở ${outside.name} nên mình chưa lên được lịch trình kèm bản đồ cho nơi này. Nếu muốn, mình lên lịch cho điểm gần đó là **${outside.near}** nhé.`;
  if (city && (askSeason || askWeather || askWear)) {
    const parts: string[] = [];
    const month = Number(t.match(/\bthang (\d{1,2})\b/)?.[1]);
    if (askWeather && /\btuan sau|ngay mai|hom nay|tuan nay\b/.test(t))
      parts.push(`Mình không có dự báo thời tiết theo ngày. Bạn xem dự báo mới nhất trên trang của Trung tâm Dự báo Khí tượng Thủy văn quốc gia hoặc ứng dụng thời tiết trước khi đi nhé. Theo mùa thì:`);
    if (month >= 1 && month <= 12) {
      const rainy = (CITY_RAINY[city.name] || RAINY_MONTHS[city.region]).includes(month);
      parts.push(`Tháng ${month} ở ${city.name}: ${rainy ? 'đang trong mùa mưa' : 'thường thuận lợi'}. ${city.weather}`);
      // "có nên đi không": trả lời thẳng, kèm cách đi cho an toàn nếu là mùa mưa.
      if (/\b(?:co nen|nen di|nen khong|nen ko)\b/.test(t))
        parts.push(rainy
          ? `**Vẫn đi được, nhưng nên linh hoạt:** đặt phòng, vé loại hủy/đổi được; xem dự báo 3–5 ngày trước khi đi và hoãn nếu có bão hoặc áp thấp; xếp thêm chỗ trong nhà phòng khi mưa (${city.rainy.slice(0, 2).join(', ')}). Bù lại tháng này vắng khách, phòng thường rẻ hơn. Nếu bạn muốn chắc trời đẹp để tắm biển, đi lại tốt thì nên chọn ${city.best}.`
          : `**Nên đi:** tháng ${month} thời tiết thường thuận lợi ở ${city.name}. Nhớ đặt phòng sớm nếu trùng dịp lễ.`);
    } else {
      parts.push(`**${city.name}** đẹp nhất vào ${city.best}. ${city.weather}`);
    }
    if (askWear) parts.push(`Nên mang: ${city.wear}`);
    if (city.note && /\b(?:ram|14 am lich|dem pho co)\b/.test(t)) parts.push(city.note);
    return parts.join('\n\n') + footer(city);
  }
  // "đi du lịch cần chuẩn bị gì" (chưa nói nơi nào): danh sách chung.
  if (!city && !outside && askWear)
    return `Đồ nên mang khi đi du lịch:\n${list(['Giấy tờ: CCCD/hộ chiếu, bằng lái nếu thuê xe, vé và xác nhận đặt phòng (chụp lại trên điện thoại)', 'Tiền mặt ít và thẻ ngân hàng; nhiều nơi nhận chuyển khoản QR', 'Sạc dự phòng, sạc điện thoại', 'Thuốc cơ bản: hạ sốt, đau bụng, say xe, băng cá nhân', 'Quần áo theo thời tiết nơi đến, áo mưa mỏng, giày đi bộ êm', 'Kem chống nắng, mũ, kính (đi biển); áo ấm (Đà Lạt, Sa Pa)'])}\n\nBạn cho mình biết đi đâu, tháng mấy để mình dặn kỹ hơn theo thời tiết nơi đó nhé.`;
  // "tháng 10 miền trung có bão không"
  if (/\bmien (?:trung|bac|nam)\b/.test(t) && (askWeather || askSeason)) {
    const region = /\bmien trung\b/.test(t) ? 'trung' : /\bmien nam\b/.test(t) ? 'nam' : 'bac';
    const month = Number(t.match(/\bthang (\d{1,2})\b/)?.[1]);
    const text = region === 'trung'
      ? 'Miền Trung có mùa mưa bão từ khoảng tháng 9 đến tháng 12, nhiều nhất tháng 10–11; Đà Nẵng, Hội An, Huế, Quy Nhơn hay có mưa lớn, lũ. Mùa khô đẹp nhất tháng 2–8. Riêng Đà Lạt (Tây Nguyên) mưa vào tháng 5–10.'
      : region === 'nam'
        ? 'Miền Nam có hai mùa: khô tháng 12–4, mưa tháng 5–11 (thường mưa rào buổi chiều). Phú Quốc đẹp nhất tháng 11–4.'
        : 'Miền Bắc có bốn mùa: hè nóng và mưa rào tháng 6–8, có thể có bão; thu đẹp tháng 9–11; đông lạnh tháng 12–2.';
    return `${month ? `Tháng ${month}: ` : ''}${text}\n\nTrước ngày đi, bạn nên xem dự báo thời tiết mới nhất để chủ động đổi lịch nếu có bão.`;
  }

  // So sánh hai nơi
  const two = citiesIn(t);
  if (two.length >= 2 && /\b(?:so sanh|hay|voi|hon|nen di dau|chon)\b/.test(t)) {
    const [a, b] = two;
    const one = (c: City) => `**${c.name}**\n• Đẹp nhất: ${c.best}\n• Nổi bật: ${c.highlights.slice(0, 4).join(', ')}\n• Món nên thử: ${c.food.slice(0, 3).join(', ')}`;
    return `${one(a)}\n\n${one(b)}\n\nNếu bạn thích phố xá, ăn uống và nhiều chỗ chơi thì chọn nơi có nhiều điểm tham quan gần nhau; thích nghỉ dưỡng, biển đảo thì chọn nơi có resort và bãi biển đẹp. Bạn đi mấy ngày, mấy người để mình gợi ý cụ thể hơn?`;
  }

  // Gợi ý theo tháng / dịp
  const month = Number(t.match(/\bthang (\d{1,2})\b/)?.[1]);
  const whereToGo = /\b(?:nen di dau|di dau|di choi dau|cho nao|noi nao|diem nao|goi y)\b/.test(t);
  if (whereToGo && month >= 1 && month <= 12)
    return `Tháng ${month} mình gợi ý:\n${list(MONTH_PICKS[month])}\n\nBạn đi từ đâu, mấy ngày để mình lên lịch trình kèm chi phí nhé?`;
  if (whereToGo && /\btet\b/.test(t))
    return `Dịp Tết thời tiết đẹp ở:\n${list(['Phú Quốc, Vũng Tàu, TP. Hồ Chí Minh (mùa khô, nắng ấm)', 'Đà Lạt (mùa hoa, se lạnh)', 'Hội An, Huế (mát)', 'Sa Pa, Hà Nội (lạnh, không khí Tết miền Bắc)'])}\n\nLưu ý: vé xe, vé máy bay và phòng dịp Tết tăng mạnh, nên đặt sớm; nhiều quán ăn nghỉ mùng 1–3.`;
  if (whereToGo || /\bmuon di\b/.test(t)) {
    if (/\b(?:mat|tron nong|mua he|he nay)\b/.test(t))
      return `Mùa hè đi cho mát:\n${list(['Sa Pa (quanh năm mát, hè khoảng 20–25°C)', 'Đà Lạt (mát nhưng hay mưa chiều)', 'Tam Đảo, Mộc Châu (gần Hà Nội)', 'Đà Nẵng, Quy Nhơn, Nha Trang (đúng mùa biển đẹp)'])}\n\nBạn thích núi hay biển để mình lên lịch trình nhé?`;
    if (/\bbien\b/.test(t) && /\b(?:sai gon|hcm|ho chi minh)\b/.test(t))
      return `Biển gần Sài Gòn:\n${list(['Vũng Tàu: khoảng 2–2,5 giờ, đi về trong ngày cũng được', 'Long Hải, Hồ Tràm: khoảng 2,5 giờ, yên tĩnh hơn', 'Phan Thiết – Mũi Né: khoảng 3–4 giờ qua cao tốc', 'Phú Quốc, Côn Đảo: bay khoảng 1 giờ'])}\n\nTrên HuGo hiện có đủ khách sạn, quán ăn cho Vũng Tàu và Phú Quốc. Bạn muốn mình lên lịch trình chỗ nào?`;
    if (/\bbien\b/.test(t))
      return `Mấy chỗ biển đẹp nè:\n${list(['Phú Quốc (đẹp tháng 11–4)', 'Nha Trang (tháng 1–8)', 'Đà Nẵng – Hội An (tháng 2–8)', 'Quy Nhơn (tháng 2–8)', 'Vũng Tàu (gần Sài Gòn)', 'Hạ Long (vịnh, du thuyền)'])}\n\nBạn đi từ đâu, mấy ngày, mấy người để mình lên lịch trình nhé?`;
    if (/\b(?:gan ha noi|quanh ha noi)\b/.test(t) || (/\bha noi\b/.test(t) && /\b(?:cuoi tuan|gan)\b/.test(t)))
      return `Gần Hà Nội, đi cuối tuần hợp lý:\n${list(['Ninh Bình (khoảng 2 giờ): Tràng An, Tam Cốc', 'Hạ Long (khoảng 2,5 giờ): du thuyền ngủ đêm trên vịnh', 'Tam Đảo (khoảng 2 giờ): mát, yên tĩnh', 'Mộc Châu (4–5 giờ): đồi chè, hoa theo mùa', 'Sa Pa (5–6 giờ): nên đi 2 đêm'])}\n\nHuGo có sẵn khách sạn, quán ăn cho Hạ Long và Sa Pa. Bạn muốn mình lên lịch trình chỗ nào?`;
    if (/\b(?:gan sai gon|quanh sai gon)\b/.test(t) || (/\b(?:sai gon|hcm)\b/.test(t) && /\b(?:cuoi tuan|gan)\b/.test(t)))
      return `Gần Sài Gòn, đi cuối tuần hợp lý:\n${list(['Vũng Tàu (2–2,5 giờ)', 'Phan Thiết – Mũi Né (3–4 giờ)', 'Cần Thơ (3–3,5 giờ): chợ nổi Cái Răng', 'Đà Lạt (đi xe đêm, nên đi 2 đêm)'])}\n\nBạn muốn mình lên lịch trình chỗ nào?`;
    // Có người lớn tuổi và/hoặc trẻ nhỏ, đã nêu điểm đến: tư vấn đúng nơi đó, không gợi ý thành phố khác.
    const ages = [...t.matchAll(/\b(\d{1,2})\s*tuoi\b/g)].map((m) => Number(m[1]));
    const elderly = /\b(?:ong ba|ong noi|ong ngoai|ba noi|ba ngoai|nguoi gia|nguoi lon tuoi|cao tuoi|bo me (?:gia|lon tuoi))\b/.test(t) || ages.some((a) => a >= 60);
    const kid = /\b(?:con nho|tre nho|tre em|em be|be \d|be nho|gia dinh co be)\b/.test(t) || ages.some((a) => a <= 10);
    if (two.length === 1 && (elderly || kid)) {
      const c = two[0];
      const who = elderly && kid ? 'ông bà và bé' : elderly ? 'người lớn tuổi' : 'bé';
      const picks = EASY_PICKS[c.name] || c.highlights.slice(0, 5);
      return `Đi **${c.name}** cùng ${who} thì nên chọn chỗ ít đi bộ, ít leo dốc, có chỗ ngồi nghỉ và đi xe ngắn:\n${list(picks)}\n\n` +
        `Cách xếp cho đỡ mệt:\n${list([
          'Mỗi ngày 2–3 điểm, đi sáng sớm và chiều mát, nghỉ trưa ở khách sạn 11:30–14:30',
          'Thuê ô tô riêng hoặc taxi thay cho xe máy, để xe đón tận cửa',
          'Ở khách sạn trung tâm, có thang máy' + (kid ? ', hồ bơi và phòng gia đình' : ''),
          ...(elderly ? ['Tránh chỗ nhiều bậc thang, đông người chen chúc hoặc đổi nhiệt độ đột ngột; mang theo thuốc thường dùng'] : []),
        ])}\n\nBạn muốn mình lên lịch ${c.name} theo nhịp nhẹ nhàng như vậy không? Cho mình biết đi từ đâu và ngày đi nhé.`;
    }
    if (kid && elderly)
      return `Đi cùng ông bà và bé nên chọn nơi đi lại ngắn, ít leo dốc:\n${list(['Đà Nẵng: biển Mỹ Khê, Sơn Trà đi ô tô tận nơi, sân bay sát trung tâm', 'Nha Trang: biển êm, VinWonders đi tàu/cáp', 'Phú Quốc: resort khép kín, biển êm (tháng 11–4)', 'Vũng Tàu: gần Sài Gòn, đi xe ngắn'])}\n\nMẹo: mỗi ngày 2–3 điểm, nghỉ trưa ở khách sạn, đi ô tô riêng thay xe máy.`;
    if (kid)
      return `Đi cùng bé nhỏ nên chọn nơi đi lại ngắn, nhiều chỗ chơi cho trẻ:\n${list(['Phú Quốc: Vinpearl Safari, VinWonders, biển êm (tháng 11–4)', 'Nha Trang: VinWonders, Viện Hải dương học', 'Đà Nẵng: biển Mỹ Khê, Bà Nà Hills', 'Đà Lạt: mát, vườn thú Zoodoo, hồ Tuyền Lâm', 'Vũng Tàu: gần Sài Gòn, đi xe ngắn'])}\n\nMẹo: chọn khách sạn có hồ bơi, phòng gia đình; mỗi ngày 2–3 điểm, chừa giờ nghỉ trưa cho bé.`;
    if (/\b(?:bo me|ong ba|lon tuoi|nguoi gia|cao tuoi)\b/.test(t))
      return `Đi cùng bố mẹ lớn tuổi nên chọn nơi ít leo trèo, đi lại nhẹ nhàng:\n${list(['Huế: di tích bằng phẳng, nhịp sống chậm', 'Hội An: phố cổ đi bộ ngắn, ngồi thuyền sông Hoài', 'Vũng Tàu, Phú Quốc: nghỉ dưỡng biển, ở resort', 'Đà Lạt: khí hậu dễ chịu (lưu ý đường dốc, trời lạnh về đêm)'])}\n\nMẹo: ưu tiên máy bay hoặc xe giường nằm, mỗi ngày 2–3 điểm, mang theo thuốc thường dùng.`;
    if (/\b(?:mot minh|di solo|1 minh)\b/.test(t))
      return `Đi một mình dễ đi, an toàn và dễ làm quen:\n${list(['Hội An: phố cổ nhỏ, đi bộ, nhiều hostel', 'Đà Lạt: mát, nhiều quán cà phê, dễ ghép tour', 'Hà Nội: phố cổ, ăn uống đêm', 'Sa Pa: trekking theo nhóm với hướng dẫn viên địa phương'])}\n\nMẹo: gửi lịch trình cho người thân, giữ giấy tờ trong túi riêng.`;
    if (/\b(?:trang mat|honeymoon|lang man|cap doi|nguoi yeu)\b/.test(t))
      return `Đi trăng mật, lãng mạn:\n${list(['Phú Quốc: resort biển, hoàng hôn Sunset Town', 'Đà Lạt: se lạnh, cà phê view đồi thông', 'Nha Trang: resort trên đảo, tour lặn biển', 'Hội An: phố đèn lồng, thả hoa đăng', 'Quy Nhơn: biển vắng, resort yên tĩnh'])}\n\nBạn đi mấy ngày để mình lên lịch trình nhé?`;
    if (/\b(?:re|tiet kiem|binh dan|it tien)\b/.test(t))
      return `Đi tiết kiệm mà vẫn vui:\n${list(['Đà Lạt: phòng, ăn uống rẻ, nhiều điểm miễn phí', 'Huế: chi phí ăn ở thấp', 'Quy Nhơn: hải sản rẻ, biển đẹp', 'Vũng Tàu: gần Sài Gòn, đi xe khách rẻ', 'Hà Nội: ăn uống đường phố rẻ, nhiều điểm đi bộ'])}\n\nBạn cho mình biết đi từ đâu, mấy ngày, ngân sách bao nhiêu để mình tính chi phí cụ thể nhé.`;
  }

  // Một nơi cụ thể ngoài 13 điểm
  if (outside) return `${outside.text}\n\nHiện HuGo Travel chưa có khách sạn, quán ăn ở ${outside.name} nên mình chưa lên được lịch trình kèm bản đồ cho nơi này. Nếu muốn, mình lên lịch cho điểm gần đó là **${outside.near}** nhé.`;

  // "Đà Lạt có gì chơi / có gì đẹp / ăn gì"
  if (city && /\b(?:co gi|choi gi|dep khong|co dep|an gi|mon gi|dac san|noi tieng)\b/.test(t)) {
    const food = /\b(?:an gi|mon gi|dac san)\b/.test(t);
    return food
      ? `Đặc sản ${city.name} nên thử: ${city.food.join(', ')}.${footer(city)}`
      : `Ở **${city.name}** nên ghé:\n${list(city.highlights)}\n\nĐẹp nhất vào ${city.best}.${footer(city)}`;
  }
  // "Phú Quốc nên ở khu nào"
  if (city?.name === 'Phú Quốc' && /\b(?:khu nao|o dau|nen o)\b/.test(t))
    return 'Ở Phú Quốc nên chọn theo mục đích:\n• **Dương Đông** (trung tâm): gần chợ đêm, quán ăn, giá phòng mềm.\n• **Bãi Trường**: dải resort ven biển, gần sân bay.\n• **Bắc đảo – Gành Dầu**: gần VinWonders, Safari, Grand World, yên tĩnh.\n• **Nam đảo – An Thới**: gần cáp treo Hòn Thơm, Sunset Town, Bãi Sao.\n\nBạn muốn mình lọc khách sạn ở khu nào?';
  return null;
}

/** Câu hỏi chung chung không bắt được chủ đề: trả lời ngắn và gợi ý cách hỏi, thay cho bảng thống kê. */
export function generalHelpReply(): string {
  return 'Mình chưa chắc bạn cần gì nè. Mình có thể giúp:\n• **Gợi ý điểm đến** (theo tháng, theo sở thích, đi cùng bé, bố mẹ…)\n• **Tìm khách sạn, quán ăn, điểm chơi** ở Hà Nội, Hạ Long, Sa Pa, Đà Nẵng, Hội An, Huế, Đà Lạt, Quy Nhơn, Nha Trang, TP. Hồ Chí Minh, Phú Quốc, Vũng Tàu\n• **Lên lịch trình kèm bản đồ và chi phí**, ví dụ: *"đi Đà Lạt 3 ngày 2 người từ Sài Gòn ngày 15/1 đi xe khách"*\n\nBạn đang tính đi đâu?';
}

/** Câu khách hỏi về lịch trình đang có (ngày mấy đi đâu, tổng chi phí, trời mưa, cho bé). */
export function answerAboutPlan(message: string, plan: any, cost?: { total: number; lines?: { label: string; vnd: number }[] }): string | null {
  if (!plan?.days?.length) return null;
  const t = adviceText(message);
  if (/\b(?:bo|xoa|doi|thay|them|bot|chuyen|loai)\b/.test(t)) return null;
  const words: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7 };
  const dayHit = t.match(/\bngay (?:thu )?(\d{1,2}|mot|hai|ba|bon|tu|nam|sau|bay)\b/) || t.match(/\bhom (?:thu )?(\d{1,2}|hai|ba|bon)\b/);
  const city = CITIES[plan.destinationCity];
  const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')}đ`;
  if (/\b(?:troi mua|neu mua|mua thi|ngay mua)\b/.test(t) && city)
    return `Nếu hôm đó ${city.name} mưa, bạn đổi sang các chỗ trong nhà:\n${list(city.rainy)}\n\nMuốn đổi hẳn trong lịch, bạn nhắn kiểu *"bỏ điểm số 2"* để mình tính lại nhé.`;
  if (dayHit && /\b(?:di dau|di nhung dau|lam gi|co gi|o dau|choi gi|lich|an gi|nhu the nao|ra sao|gom)\b/.test(t)) {
    const n = Number(dayHit[1]) || words[dayHit[1]];
    const day = plan.days[n - 1];
    if (!day) return `Lịch hiện tại chỉ có ${plan.days.length} ngày (${plan.startDate.split('-').reverse().join('/')} – ${plan.endDate.split('-').reverse().join('/')}).`;
    const slot: Record<string, string> = { morning: 'Sáng', lunch: 'Trưa', afternoon: 'Chiều', dinner: 'Tối', evening: 'Tối' };
    const rows = day.activities.map((a: any) => {
      const move = typeof a.transitBeforeMinutes === 'number' && a.transitBeforeMinutes > 0 ? `   ↳ đi ~${a.transitBeforeMinutes} phút${typeof a.transitBeforeMeters === 'number' ? ` (${(a.transitBeforeMeters / 1000).toFixed(1).replace('.', ',')} km)` : ''}\n` : '';
      return `${move}• ${a.expectedStart ? `Đến ${a.expectedStart}` : slot[a.timeSlot] || ''}${a.expectedEnd ? ' → rời ' + a.expectedEnd : ''}: **${a.title}**${a.estimatedCostVND ? ` (khoảng ${vnd(a.estimatedCostVND)})` : ''}`;
    });
    const theme = String(day.themeTitle || '').replace(/^\s*Ngày\s*\d+\s*[:–-]\s*/i, '');
    return `**Ngày ${n} (${day.date.split('-').reverse().join('/')})${theme ? ' – ' + theme : ''}**\n${rows.join('\n')}\n\nChi phí ngày này khoảng **${vnd(day.dayEstimatedCostVND)}** cho cả nhóm. Bấm vào ngày ${n} trên bản đồ để xem đường đi nhé.`;
  }
  if (/\b(?:tong chi phi|tong cong|tong tien|het bao nhieu|ton bao nhieu|chi phi bao nhieu|chi phi la bao nhieu|bao nhieu tien|het nhieu khong|chi phi the nao)\b/.test(t) && !travelLocations(t, 'destination').some((h) => h.geo.catalogName !== plan.destinationCity && h.geo.catalogName !== plan.departureCity)) {
    if (cost?.total) {
      const lines = (cost.lines || []).filter((l) => l.vnd > 0).map((l) => `• ${l.label}: ${vnd(l.vnd)}`);
      return `Tổng chi phí chuyến ${plan.destinationCity} khoảng **${vnd(cost.total)}** cho cả nhóm:\n${lines.join('\n')}\n\nĐây là ước tính từ giá tham khảo trên HuGo và giá vé phổ biến, chưa phải giá đặt chỗ.`;
    }
    return `Lịch hiện tại dự toán khoảng **${vnd(plan.totalEstimatedCostVND)}** cho cả nhóm (chưa gồm vé đi về).`;
  }
  if (/\b(?:tre em|tre con|cho be|con nho|em be)\b/.test(t) && city)
    return `Ở ${city.name}, chỗ hợp với trẻ em:\n${list(city.kids)}\n\nMuốn thêm vào lịch, bạn nhắn tên chỗ đó, mình tìm và tính lại nhé.`;
  return null;
}
