import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config();

const detUuid = (seed: string): string => {
  const h = crypto.createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const AVATARS = Array.from({ length: 20 }, (_, i) => `/images/avatars/av-${String(i + 1).padStart(2, '0')}.jpg`);
const av = (idx: number) => AVATARS[((idx % AVATARS.length) + AVATARS.length) % AVATARS.length];

const EXTRA_COMMUNITY_POSTS = [
  {
    key: 'comm-dn-09', author: 'Phạm Minh Khôi', type: 'EXPERIENCE', dest: 'Đà Nẵng', dur: '3 ngày 2 đêm', cost: '4.200.000đ',
    title: 'Đà Nẵng 3N2Đ siêu trọn vẹn: Bà Nà Hills, bán đảo Sơn Trà & ngắm Cầu Rồng phun lửa',
    excerpt: 'Lịch trình vừa đủ thong thả cho cặp đôi hoặc nhóm bạn lần đầu đến thành phố đáng sống nhất Việt Nam.',
    imgs: ['/images/travel/da-nang-960.webp', '/images/travel/interior-modern-960.webp', '/images/travel/hoi-an-960.webp'],
  },
  {
    key: 'comm-nt-10', author: 'Vũ Thảo Ngân', type: 'ALBUM', dest: 'Nha Trang', dur: '3 ngày 2 đêm', cost: '4.800.000đ',
    title: 'Bộ ảnh lặn ngắm san hô Hòn Mun & tắm bùn khoáng nóng cực đã tại Nha Trang',
    excerpt: 'Nước biển Hòn Mun xanh hai màu nhìn rõ từng đàn cá, chiều về ngâm bùn khoáng thư giãn hết nấc.',
    imgs: ['/images/travel/nha-trang-960.webp', '/images/travel/phu-quoc-960.webp', '/images/travel/interior-aria-02-960.webp'],
  },
  {
    key: 'comm-vt-11', author: 'Nguyễn Tuấn Anh', type: 'REVIEW', dest: 'Vũng Tàu', dur: '2 ngày 1 đêm', cost: '1.800.000đ',
    title: 'Cuối tuần trốn Sài Gòn ra Vũng Tàu: Bánh khọt Gốc Vú Sữa, Hải Đăng & Bãi Sau',
    excerpt: 'Chỉ mất hơn 2 tiếng lái xe đã có ngay cuối tuần ngập tràn gió biển và hải sản tươi rói.',
    imgs: ['/images/travel/vung-tau-960.webp', '/images/travel/interior-aria-03-960.webp'],
  },
  {
    key: 'comm-hcm-12', author: 'Lê Bảo Trâm', type: 'REVIEW', dest: 'TP. Hồ Chí Minh', dur: '2 ngày 1 đêm', cost: '2.200.000đ',
    title: 'Sài Gòn một ngày không ngủ: Waterbus sông Sài Gòn, Cơm tấm Ba Ghiền & café chung cư cũ',
    excerpt: 'Gợi ý trọn bộ tọa độ check-in hoài niệm lẫn hiện đại cho ai muốn khám phá Sài Gòn đúng chất local.',
    imgs: ['/images/travel/ho-chi-minh-960.webp', '/images/travel/interior-aria-04-960.webp'],
  },
  {
    key: 'comm-pq-13', author: 'Trần Quốc Huy', type: 'EXPERIENCE', dest: 'Phú Quốc', dur: '4 ngày 3 đêm', cost: '6.500.000đ',
    title: 'Khám phá Bắc Đảo Phú Quốc: Làng chài Rạch Vẹm sao biển & Grand World về đêm',
    excerpt: 'Đi xe máy xuyên rừng nguyên sinh lên Rạch Vẹm ăn hải sản trên nhà bè nổi, chiều về ngắm Venice thu nhỏ.',
    imgs: ['/images/travel/phu-quoc-960.webp', '/images/travel/quy-nhon-coast-960.webp', '/images/travel/interior-aria-09-960.webp'],
  },
  {
    key: 'comm-dl-14', author: 'Hoàng Ngọc Diệp', type: 'ALBUM', dest: 'Đà Lạt', dur: '3 ngày 2 đêm', cost: '3.600.000đ',
    title: 'Top 5 tiệm cà phê view rừng thông & thung lũng đẹp quên lối về ở Đà Lạt',
    excerpt: 'Từ Túi Mơ To đến những góc nhỏ bên Hồ Tuyền Lâm, góc nào giơ máy lên cũng có ảnh triệu like.',
    imgs: ['/images/travel/da-lat-lake-960.webp', '/images/travel/interior-drake-960.webp', '/images/travel/interior-cozy-960.webp'],
  },
  {
    key: 'comm-hue-15', author: 'Đặng Nhật Minh', type: 'EXPERIENCE', dest: 'Huế', dur: '3 ngày 2 đêm', cost: '3.200.000đ',
    title: 'Huế thương trong 72 giờ: Đại Nội, Lăng Khải Định, làng hương Thủy Xuân & cà phê muối',
    excerpt: 'Đi Huế chậm rãi mới cảm nhận hết nét dịu dàng trầm mặc và nền ẩm thực quá đỗi tinh tế.',
    imgs: ['/images/travel/hue-960.webp', '/images/travel/interior-palace-960.webp'],
  },
  {
    key: 'comm-ha-16', author: 'Nguyễn Phương Thảo', type: 'ALBUM', dest: 'Hội An', dur: '2 ngày 1 đêm', cost: '2.900.000đ',
    title: 'Hội An lúc 6h sáng: Khoảnh khắc phố cổ bình yên không một bóng người',
    excerpt: 'Dậy sớm đi dạo dọc đường Trần Phú, Chùa Cầu rồi ghé uống ly cà phê trứng ngắm nắng lên trên mái ngói rêu.',
    imgs: ['/images/travel/hoi-an-960.webp', '/images/travel/interior-royal-960.webp'],
  },
  {
    key: 'comm-sp-17', author: 'Bùi Hải Nam', type: 'EXPERIENCE', dest: 'Sa Pa', dur: '3 ngày 2 đêm', cost: '4.100.000đ',
    title: 'Trekking nhẹ bản Tả Van – Lao Chải mùa lúa chín vàng óng cả thung lũng Mường Hoa',
    excerpt: 'Cung đường đi bộ dễ đi, qua những thửa ruộng bậc thang đẹp như tranh vẽ và giao lưu cùng người bản địa.',
    imgs: ['/images/travel/sa-pa-960.webp', '/images/travel/interior-cozy-960.webp'],
  },
  {
    key: 'comm-hl-18', author: 'Trương Mỹ Linh', type: 'REVIEW', dest: 'Hạ Long', dur: '2 ngày 1 đêm', cost: '3.900.000đ',
    title: 'Review chi tiết Bảo tàng Quảng Ninh, bãi biển Bãi Cháy & ăn hải sản nhà hàng Hồng Hạnh',
    excerpt: 'Đi Hạ Long ngoài vịnh còn có khu Hòn Gai cực đẹp và đồ ăn ngon mê ly không lo chặt chém.',
    imgs: ['/images/travel/ha-long-960.webp', '/images/travel/interior-lobby-960.webp'],
  },
  {
    key: 'comm-qn-19', author: 'Lê Thanh Sơn', type: 'ALBUM', dest: 'Quy Nhơn', dur: '3 ngày 2 đêm', cost: '3.700.000đ',
    title: 'Check-in Eo Gió – Đồi Cát Phương Mai – Tháp Đôi: Quy Nhơn đẹp hoang sơ đến ngỡ ngàng',
    excerpt: 'Nước biển xanh biếc, gió mát rượi và con người xứ Nẫu siêu thân thiện, mến khách.',
    imgs: ['/images/travel/quy-nhon-coast-960.webp', '/images/travel/interior-riff-960.webp'],
  },
  {
    key: 'comm-hn-20', author: 'Ngô Thu Thủy', type: 'EXPERIENCE', dest: 'Hà Nội', dur: '2 ngày 1 đêm', cost: '2.500.000đ',
    title: 'Đạp xe đón bình minh Hồ Tây, thăm Văn Miếu & thưởng thức cốm mùa thu Hà Nội',
    excerpt: 'Lịch trình nhẹ nhàng dành cho những ai muốn cảm nhận một Hà Nội rất thơ và rất xưa.',
    imgs: ['/images/travel/ha-noi-960.webp', '/images/travel/interior-london-960.webp'],
  },
  {
    key: 'comm-nb-21', author: 'Phan Đức Mạnh', type: 'EXPERIENCE', dest: 'Ninh Bình', dur: '2 ngày 1 đêm', cost: '2.100.000đ',
    title: 'Tràng An – Hang Múa – Tam Cốc 2N1Đ: Chốn bồng lai tiên cảnh cách Hà Nội chỉ 90 phút',
    excerpt: 'Leo 486 bậc đá lên đỉnh Ngọa Long ngắm toàn cảnh cánh đồng lúa Tam Cốc uốn lượn bên núi đá vôi.',
    imgs: ['/images/travel/ha-long-960.webp', '/images/travel/sa-pa-960.webp'],
  },
  {
    key: 'comm-hg-22', author: 'Đinh Hoàng Việt', type: 'ALBUM', dest: 'Hà Giang', dur: '4 ngày 3 đêm', cost: '4.500.000đ',
    title: 'Chinh phục đèo Mã Pí Lèng, sông Nho Quế & cột cờ Lũng Cú bằng xe máy',
    excerpt: 'Cung đường hạnh phúc hùng vĩ bậc nhất Việt Nam — một lần đi là nhớ mãi cả thanh xuân.',
    imgs: ['/images/travel/sa-pa-960.webp', '/images/travel/da-lat-lake-960.webp'],
  },
  {
    key: 'comm-dn-23', author: 'Võ Thị Kim Ngân', type: 'QA', dest: 'Đà Nẵng', dur: '4 ngày 3 đêm', cost: '5.000.000đ',
    title: 'Xin lịch trình ghép Đà Nẵng – Hội An – Huế trong 4 ngày 3 đêm có hợp lý không?',
    excerpt: 'Nhóm mình 4 người bay từ TP.HCM ra Đà Nẵng sáng thứ 5, muốn đi cả Hội An và Huế thì nên chia đêm thế nào?',
    imgs: ['/images/travel/da-nang-960.webp', '/images/travel/hue-960.webp'],
  },
  {
    key: 'comm-dl-24', author: 'Trần Anh Khoa', type: 'QA', dest: 'Đà Lạt', dur: '3 ngày 2 đêm', cost: '3.000.000đ',
    title: 'Tháng 12 đi Đà Lạt có còn hoa dã quỳ và đồi cỏ hồng không mọi người ơi?',
    excerpt: 'Mình chuẩn bị đặt phòng tuần tới, nhờ cộng đồng cập nhật tình hình thời tiết và các điểm săn mây đẹp nhất ạ!',
    imgs: ['/images/travel/da-lat-lake-960.webp'],
  },
  {
    key: 'comm-nt-25', author: 'Nguyễn Hoàng Yến', type: 'REVIEW', dest: 'Nha Trang', dur: '3 ngày 2 đêm', cost: '4.400.000đ',
    title: 'Top món ăn nhất định phải thử ở Nha Trang: Nem nướng Đặng Văn Quyên, Bún cá sứa & Bò nướng Lạc Cảnh',
    excerpt: 'Đi Nha Trang không chỉ có biển đẹp mà đồ ăn vừa ngon vừa rẻ, ăn 3 ngày vẫn thấy thòm thèm.',
    imgs: ['/images/travel/nha-trang-960.webp', '/images/travel/interior-modern-960.webp'],
  },
  {
    key: 'comm-pq-26', author: 'Lý Gia Hân', type: 'REVIEW', dest: 'Phú Quốc', dur: '3 ngày 2 đêm', cost: '5.800.000đ',
    title: 'Review ở resort khu Bãi Dài vs trung tâm Dương Đông: Nên chọn khu nào khi đi Phú Quốc?',
    excerpt: 'Mình đã thử ở cả 2 khu và tổng hợp ưu nhược điểm chi tiết để mọi người dễ chọn khách sạn phù hợp.',
    imgs: ['/images/travel/interior-palace-960.webp', '/images/travel/phu-quoc-960.webp'],
  },
  {
    key: 'comm-vt-27', author: 'Phạm Quốc Trung', type: 'ALBUM', dest: 'Vũng Tàu', dur: '2 ngày 1 đêm', cost: '1.600.000đ',
    title: 'Săn hoàng hôn rực lửa trên cung đường ven biển Trần Phú & Mũi Nghinh Phong Vũng Tàu',
    excerpt: '17h chiều chạy dọc cung đường ôm sát núi Nhỏ, gió biển thổi lồng lộng và bầu trời nhuộm cam tuyệt đẹp.',
    imgs: ['/images/travel/vung-tau-960.webp', '/images/travel/quy-nhon-coast-960.webp'],
  },
  {
    key: 'comm-ha-28', author: 'Đỗ Lan Anh', type: 'EXPERIENCE', dest: 'Hội An', dur: '2 ngày 1 đêm', cost: '2.700.000đ',
    title: 'Đạp xe ra làng rau Trà Quế, chèo thuyền thúng Rừng Dừa Bảy Mẫu & tắm biển An Bàng',
    excerpt: 'Một góc Hội An xanh mướt, gần gũi thiên nhiên hoàn toàn khác biệt bên cạnh khu phố cổ đèn lồng.',
    imgs: ['/images/travel/hoi-an-960.webp', '/images/travel/da-nang-960.webp'],
  },
  {
    key: 'comm-hn-29', author: 'Nguyễn Đức Thịnh', type: 'ALBUM', dest: 'Hà Nội', dur: '2 ngày 1 đêm', cost: '2.300.000đ',
    title: 'Trải nghiệm xe buýt 2 tầng City Tour Hà Nội về đêm & phố ẩm thực Tống Duy Tân',
    excerpt: 'Ngồi tầng 2 ngắm Nhà Hát Lớn, Lăng Bác, Cầu Long Biên lên đèn siêu lung linh trong tiết trời se lạnh.',
    imgs: ['/images/travel/ha-noi-960.webp', '/images/travel/interior-royal-960.webp'],
  },
  {
    key: 'comm-hcm-30', author: 'Trần Khánh Vy', type: 'EXPERIENCE', dest: 'TP. Hồ Chí Minh', dur: '2 ngày 1 đêm', cost: '2.400.000đ',
    title: 'Hành trình khám phá Địa đạo Củ Chi buổi sáng & du thuyền ăn tối trên sông Sài Gòn',
    excerpt: 'Sự kết hợp cực thú vị giữa lịch sử hào hùng ban ngày và khung cảnh thành phố rực rỡ ánh đèn ban đêm.',
    imgs: ['/images/travel/ho-chi-minh-960.webp', '/images/travel/interior-aria-09-960.webp'],
  },
];

const EXTRA_BLOGS = [
  { key: 'blog-14', dest: 'Đà Lạt', title: 'Săn Mây Đà Lạt Từ A Đến Z: 5 Tọa Độ Đẹp Nhất & Giờ Vàng Không Thể Bỏ Lỡ', dur: '3 ngày 2 đêm', cost: '3.200.000đ - 4.500.000đ', cover: '/images/travel/da-lat-lake-1920.webp', tags: ['Đà Lạt', 'Khám phá', 'Mẹo du lịch'] },
  { key: 'blog-15', dest: 'Phú Quốc', title: 'Cẩm Nang Foodtour Phú Quốc: 10 Món Đặc Sản Từ Bún Quậy Đến Ghẹ Hàm Ninh', dur: '3 ngày 2 đêm', cost: '4.800.000đ - 6.500.000đ', cover: '/images/travel/phu-quoc-1920.webp', tags: ['Phú Quốc', 'Ẩm thực'] },
  { key: 'blog-16', dest: 'Đà Nẵng', title: 'Lịch Trình Đà Nẵng – Hội An 4 Ngày 3 Đêm Tiết Kiệm Cho Nhóm Bạn Thân', dur: '4 ngày 3 đêm', cost: '4.500.000đ - 6.000.000đ', cover: '/images/travel/da-nang-1920.webp', tags: ['Đà Nẵng', 'Hội An', 'Mẹo du lịch'] },
  { key: 'blog-17', dest: 'Hội An', title: 'Đêm Rằm Phố Cổ Hội An: Kinh Nghiệm Thả Hoa Đăng, May Đồ & Ăn Sập Chợ Đêm', dur: '2 ngày 1 đêm', cost: '2.500.000đ - 3.500.000đ', cover: '/images/travel/hoi-an-1920.webp', tags: ['Hội An', 'Khám phá', 'Ẩm thực'] },
  { key: 'blog-18', dest: 'Huế', title: 'Khám Phá Lăng Tẩm Triều Nguyễn & Ẩm Thực Cung Đình Xứ Huế Trong 3 Ngày', dur: '3 ngày 2 đêm', cost: '3.000.000đ - 4.200.000đ', cover: '/images/travel/hue-1920.webp', tags: ['Khám phá', 'Ẩm thực'] },
  { key: 'blog-19', dest: 'Nha Trang', title: 'Kinh Nghiệm Đi Tour 3 Đảo Nha Trang, VinWonders & Tắm Bùn Khoáng Nóng', dur: '3 ngày 2 đêm', cost: '4.200.000đ - 5.800.000đ', cover: '/images/travel/nha-trang-1920.webp', tags: ['Khám phá', 'Mẹo du lịch'] },
  { key: 'blog-20', dest: 'Quy Nhơn', title: 'Tự Túc Quy Nhơn 3N2Đ: Kỳ Co, Eo Gió, Hòn Khô & Thiên Đường Bánh Xèo Tôm Nhảy', dur: '3 ngày 2 đêm', cost: '3.400.000đ - 4.600.000đ', cover: '/images/travel/quy-nhon-coast-1600.webp', tags: ['Khám phá', 'Ẩm thực'] },
  { key: 'blog-21', dest: 'Sa Pa', title: 'Kinh Nghiệm Chinh Phục Đỉnh Fansipan & Săn Biển Mây Mùa Đông Tại Sa Pa', dur: '3 ngày 2 đêm', cost: '3.800.000đ - 5.200.000đ', cover: '/images/travel/sa-pa-1920.webp', tags: ['Khám phá', 'Mẹo du lịch'] },
  { key: 'blog-22', dest: 'Hạ Long', title: 'Bí Kíp Chọn Du Thuyền Vịnh Hạ Long 2N1Đ Đáng Tiền Nhất Cho Gia Đình', dur: '2 ngày 1 đêm', cost: '3.500.000đ - 5.500.000đ', cover: '/images/travel/ha-long-1920.webp', tags: ['Mẹo du lịch', 'Khám phá'] },
  { key: 'blog-23', dest: 'Hà Nội', title: 'Mùa Thu Hà Nội Đi Đâu, Ăn Gì? Bản Đồ 12 Quán Ngon Trứ Danh 36 Phố Phường', dur: '2 ngày 1 đêm', cost: '2.000.000đ - 3.200.000đ', cover: '/images/travel/ha-noi-1920.webp', tags: ['Ẩm thực', 'Khám phá'] },
  { key: 'blog-24', dest: 'Thành phố Hồ Chí Minh', title: '48 Giờ Sống Như Người Sài Gòn: Kiến Trúc Trăm Tuổi, Waterbus & Ẩm Thực Đêm', dur: '2 ngày 1 đêm', cost: '2.200.000đ - 3.500.000đ', cover: '/images/travel/ho-chi-minh-1920.webp', tags: ['Ẩm thực', 'Khám phá'] },
  { key: 'blog-25', dest: 'Vũng Tàu', title: 'Cẩm Nang Nghỉ Dưỡng Cuối Tuần Vũng Tàu: Ăn Hải Sản Chợ Xóm Lưới & Check-in Hải Đăng', dur: '2 ngày 1 đêm', cost: '1.600.000đ - 2.600.000đ', cover: '/images/travel/vung-tau-1920.webp', tags: ['Mẹo du lịch', 'Ẩm thực'] },
  { key: 'blog-26', dest: 'Đà Lạt', title: 'Lịch Trình Đà Lạt Cho Gia Đình Có Người Lớn Tuổi & Trẻ Nhỏ: Nhẹ Nhàng, Ấm Cúng', dur: '3 ngày 2 đêm', cost: '3.800.000đ - 5.000.000đ', cover: '/images/travel/interior-cozy-1600.webp', tags: ['Đà Lạt', 'Mẹo du lịch'] },
  { key: 'blog-27', dest: 'Phú Quốc', title: 'Ngắm Hoàng Hôn Đẹp Nhất Phú Quốc Ở Đâu? Top 6 Tọa Độ Cực Phẩm Không Thể Bỏ Qua', dur: '3 ngày 2 đêm', cost: '5.000.000đ - 6.800.000đ', cover: '/images/travel/interior-palace-1600.webp', tags: ['Phú Quốc', 'Khám phá'] },
];

const COMMENT_PEOPLE = [
  'Nguyễn Minh Anh', 'Trần Hoàng Long', 'Lê Thị Phương Thảo', 'Phạm Quốc Bảo',
  'Vũ Ngọc Hà', 'Đặng Tuấn Kiệt', 'Hoàng Gia Linh', 'Bùi Đức Anh',
  'Đỗ Khánh Huyền', 'Ngô Văn Hùng', 'Mai Thanh Trúc', 'Phan Nhật Minh',
  'Trương Bảo Ngọc', 'Lý Quốc Đạt', 'Nguyễn Hải Yến', 'Trần Minh Quân',
];

const COMMENT_TEMPLATES = [
  (d: string) => `Bài chia sẻ về ${d} chi tiết quá bạn ơi! Mình cũng mới đi đợt vừa rồi, gửi góp vui tấm ảnh mình chụp ở đây nè.`,
  (d: string) => `Cảm ơn review cực kỳ có tâm! Cuối tháng này gia đình mình cũng lên lịch đi ${d}, lưu ngay mấy quán ngon bạn gợi ý.`,
  (d: string) => `Mình mê không khí ở ${d} lắm luôn, nhất định phải quay lại lần nữa. Ảnh bạn chụp lên màu đẹp quá!`,
  (d: string) => `Đúng chuẩn kinh nghiệm thực tế mình đang tìm! Mình vừa kết hợp thêm lịch trình trên HuGo Planner cho chuyến đi ${d} sắp tới.`,
];

async function run() {
  const client = new Client({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  // 1. Ensure columns exist on community_posts, community_post_comments, blog_comments
  await client.query(`
    ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS author_avatar TEXT NULL;
    ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS excerpt TEXT NULL;
    ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS start_date VARCHAR(30) NULL;
    ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS trip_duration VARCHAR(60) NULL;
    ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS cost_estimate VARCHAR(80) NULL;
    ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS author_avatar TEXT NULL;
    ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS image_url TEXT NULL;
    ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS author_avatar TEXT NULL;
    ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS image_url TEXT NULL;
  `);

  // 2. Backfill real portrait avatars & comment photos for ALL existing community_posts and comments
  const existingPosts = await client.query<{ id: string; images: string[]; destination_name: string }>(`SELECT id, images, destination_name FROM community_posts ORDER BY created_at DESC`);
  for (let i = 0; i < existingPosts.rows.length; i++) {
    const p = existingPosts.rows[i];
    await client.query(
      `UPDATE community_posts SET author_avatar = COALESCE(NULLIF(author_avatar,''), $2), trip_duration = COALESCE(NULLIF(trip_duration,''), '3 ngày 2 đêm'), cost_estimate = COALESCE(NULLIF(cost_estimate,''), '3.500.000đ – 5.000.000đ') WHERE id = $1`,
      [p.id, av(i)]
    );
  }
  const existingCommComments = await client.query<{ id: string; post_id: string }>(`SELECT id, post_id FROM community_post_comments ORDER BY created_at DESC`);
  const postImgMap = new Map(existingPosts.rows.map((p) => [p.id, Array.isArray(p.images) ? p.images[0] : '/images/travel/phu-quoc-960.webp']));
  for (let i = 0; i < existingCommComments.rows.length; i++) {
    const c = existingCommComments.rows[i];
    const attachImg = i % 2 === 0 ? postImgMap.get(c.post_id) || '/images/travel/da-lat-lake-960.webp' : null;
    await client.query(
      `UPDATE community_post_comments SET author_avatar = COALESCE(NULLIF(author_avatar,''), $2), image_url = COALESCE(image_url, $3) WHERE id = $1`,
      [c.id, av(i + 4), attachImg]
    );
  }

  // 3. Insert 22 new community posts (total 30 = 3 full pages of 10 posts!)
  let addedCommPosts = 0;
  let addedCommComments = 0;
  for (let i = 0; i < EXTRA_COMMUNITY_POSTS.length; i++) {
    const item = EXTRA_COMMUNITY_POSTS[i];
    const postId = detUuid(item.key);
    const createdAt = new Date(Date.now() - (i + 9) * 14 * 3600 * 1000).toISOString();
    const richBody =
      `${item.excerpt}\n\n` +
      `✨ Ngày 1: Di chuyển đến ${item.dest}, nhận phòng khách sạn gần trung tâm để tiện đi lại. Buổi chiều mình ghé tham quan các điểm biểu tượng nhất của ${item.dest}, chụp ảnh check-in lúc nắng chiều dịu nhẹ và thưởng thức bữa tối với loạt đặc sản địa phương cực kỳ cuốn miệng.\n\n` +
      `✨ Ngày 2: Dậy sớm đón bình minh, ăn sáng quán quen của người bản địa rồi dành trọn ngày khám phá những cung đường đẹp nhất tại ${item.dest}. Chiều ghé quán cà phê view thoáng nghỉ chân, tối dạo phố đêm tận hưởng không khí trong lành.\n\n` +
      `💡 Kinh nghiệm cá nhân:\n` +
      `- Nên đặt phòng trước ít nhất 1–2 tuần trên HuGo Travel để chọn được phòng view đẹp giá tốt.\n` +
      `- Mang giày thể thao êm chân, kính râm và sạc dự phòng vì góc nào ở ${item.dest} cũng muốn chụp hình.\n` +
      `- Tổng chi phí chuyến đi ${item.dur} của mình rơi vào khoảng ${item.cost}/người, rất hợp lý so với trải nghiệm nhận lại!`;

    const ins = await client.query(
      `INSERT INTO community_posts(
         id, author_name, author_avatar, post_type, title, excerpt, content,
         destination_name, start_date, trip_duration, cost_estimate, images, tags, likes_count, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15)
       ON CONFLICT (id) DO NOTHING`,
      [
        postId,
        item.author,
        av(i + 8),
        item.type,
        item.title,
        item.excerpt,
        richBody,
        item.dest,
        `2026-12-${String(Math.max(1, 14 - (i % 12))).padStart(2, '0')}`,
        item.dur,
        item.cost,
        JSON.stringify(item.imgs),
        JSON.stringify([item.dest, item.type]),
        18 + ((i * 7) % 62),
        createdAt,
      ]
    );
    if (ins.rowCount) addedCommPosts++;

    for (let j = 0; j < 3; j++) {
      const cid = detUuid(`${item.key}:c:${j}`);
      const person = COMMENT_PEOPLE[(i * 3 + j) % COMMENT_PEOPLE.length];
      const text = COMMENT_TEMPLATES[(i + j) % COMMENT_TEMPLATES.length](item.dest);
      const photo = j === 0 ? item.imgs[j % item.imgs.length] : j === 2 && item.imgs[1] ? item.imgs[1] : null;
      const cTime = new Date(Date.now() - ((i + 1) * 10 + j * 2) * 3600 * 1000).toISOString();
      const cIns = await client.query(
        `INSERT INTO community_post_comments(id, post_id, author_name, author_avatar, comment, image_url, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [cid, postId, person, av(i + j + 2), text, photo, cTime]
      );
      if (cIns.rowCount) addedCommComments++;
    }
  }

  // 4. Backfill real portrait avatars on ALL existing blog_posts and blog_comments + add 14 new blogs (total 27 = 3 full pages!)
  const existingBlogs = await client.query<{ id: string; cover_image: string }>(`SELECT id, cover_image FROM blog_posts ORDER BY created_at DESC`);
  for (let i = 0; i < existingBlogs.rows.length; i++) {
    await client.query(`UPDATE blog_posts SET author_avatar = $2 WHERE id = $1`, [existingBlogs.rows[i].id, av(i)]);
  }
  const existingBlogComments = await client.query<{ id: string; blog_id: string }>(`SELECT id, blog_id FROM blog_comments ORDER BY created_at DESC`);
  const blogCoverMap = new Map(existingBlogs.rows.map((b) => [b.id, b.cover_image]));
  for (let i = 0; i < existingBlogComments.rows.length; i++) {
    const bc = existingBlogComments.rows[i];
    const attachImg = i % 2 === 0 ? blogCoverMap.get(bc.blog_id) || '/images/travel/phu-quoc-960.webp' : null;
    await client.query(
      `UPDATE blog_comments SET author_avatar = COALESCE(NULLIF(author_avatar,''), $2), image_url = COALESCE(image_url, $3) WHERE id = $1`,
      [bc.id, av(i + 6), attachImg]
    );
  }

  const authorRes = await client.query<{ id: string }>(`SELECT id FROM users LIMIT 1`);
  const defaultAuthorId = authorRes.rows[0]?.id || null;
  let addedBlogs = 0;
  let addedBlogComments = 0;

  for (let i = 0; i < EXTRA_BLOGS.length; i++) {
    const b = EXTRA_BLOGS[i];
    const blogId = detUuid(b.key);
    const slug = `${b.key}-${b.dest.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-')}`;
    const authorName = COMMENT_PEOPLE[(i + 5) % COMMENT_PEOPLE.length];
    const excerpt = `Cẩm nang du lịch ${b.dest} chi tiết từ A–Z gồm lịch trình từng ngày, gợi ý khách sạn, quán ăn địa phương nổi tiếng và mẹo tối ưu chi phí (${b.cost}).`;
    const content =
      `Xin chào mọi người! Mình vừa hoàn thành chuyến đi ${b.dest} ${b.dur} tự túc cực kỳ đáng nhớ và tổng hợp lại toàn bộ kinh nghiệm thực tế để các bạn dễ dàng lên kế hoạch.\n\n` +
      `✨ Ngày 1: Khởi hành đến ${b.dest}, nhận phòng nghỉ ngơi rồi dạo quanh khu vực trung tâm. Buổi chiều ghé những điểm tham quan nổi tiếng nhất để chụp ảnh check-in lúc trời nắng dịu và thưởng thức bữa tối đậm chất địa phương.\n\n` +
      `✨ Ngày 2: Dành trọn ngày khám phá các thắng cảnh đặc trưng và thiên nhiên tuyệt đẹp của ${b.dest}. Buổi trưa ghé quán đặc sản nổi tiếng được cộng đồng HuGo Travel đánh giá cao, chiều thư giãn tại quán cà phê view đẹp và dạo chợ đêm.\n\n` +
      `✨ Ngày 3: Dậy sớm tận hưởng bầu không khí trong lành, mua đặc sản làm quà cho gia đình rồi thu xếp hành lý trở về.\n\n` +
      `💡 Kinh nghiệm & dự trù chi phí:\n` +
      `- Tổng chi phí tham khảo: ${b.cost}/người.\n` +
      `- Bạn có thể bấm "Sao chép thành tour cá nhân" bên dưới để tự chỉnh giờ giấc và địa điểm trên HuGo Planner nhé!`;

    const ins = await client.query(
      `INSERT INTO blog_posts(
         id, author_id, author_name, author_avatar, title, slug, excerpt, content,
         destination_name, cover_image, cost_estimate, trip_duration, tags, likes_count, is_featured, status, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,false,'APPROVED',NOW() - ($15 || ' days')::interval, NOW())
       ON CONFLICT (id) DO NOTHING`,
      [
        blogId,
        defaultAuthorId,
        authorName,
        av(i + 3),
        b.title,
        slug,
        excerpt,
        content,
        b.dest,
        b.cover,
        b.cost,
        b.dur,
        JSON.stringify(b.tags),
        35 + ((i * 9) % 80),
        String(i + 4),
      ]
    );
    if (ins.rowCount) addedBlogs++;

    for (let j = 0; j < 4; j++) {
      const bcId = detUuid(`${b.key}:bc:${j}`);
      const commenter = COMMENT_PEOPLE[(i * 2 + j + 1) % COMMENT_PEOPLE.length];
      const text = COMMENT_TEMPLATES[(i + j) % COMMENT_TEMPLATES.length](b.dest);
      const photo = j % 2 === 0 ? b.cover : null;
      const bcIns = await client.query(
        `INSERT INTO blog_comments(id, blog_id, user_name, author_avatar, comment, image_url, created_at)
         VALUES ($1,$2,$3,$4,$5,$6, NOW() - ($7 || ' hours')::interval)
         ON CONFLICT (id) DO NOTHING`,
        [bcId, blogId, commenter, av(i + j + 7), text, photo, String((i + 1) * 8 + j * 2)]
      );
      if (bcIns.rowCount) addedBlogComments++;
    }
  }

  const counts = await client.query(`
    SELECT
      (SELECT count(*)::int FROM community_posts) AS community_posts,
      (SELECT count(*)::int FROM community_post_comments) AS community_comments,
      (SELECT count(*)::int FROM blog_posts WHERE status='APPROVED') AS blog_posts,
      (SELECT count(*)::int FROM blog_comments) AS blog_comments
  `);
  console.log('ENRICHED:', { addedCommPosts, addedCommComments, addedBlogs, addedBlogComments, totals: counts.rows[0] });
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
