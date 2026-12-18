import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-famous-food-v1:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const FAMOUS_FOOD_SPOTS = [
  // NHA TRANG
  { slug: 'nem-nuong-dang-van-quyen-nhatrang', name: 'Nem Nướng Đặng Văn Quyên – Nha Trang', city: 'Nha Trang', province: 'Khánh Hòa', address: '16A Lãn Ông, Xương Huân, Nha Trang', lat: 12.2498, lng: 109.1932, priceFrom: 65000, rating: 4.8, summary: 'Quán nem nướng Ninh Hòa nổi tiếng nhất Nha Trang với nước chấm thịt băm béo ngậy đặc trưng.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'banh-canh-ca-ba-thua-nhatrang', name: 'Bánh Canh Chả Cá Bà Thừa – Nha Trang', city: 'Nha Trang', province: 'Khánh Hòa', address: '10A Phan Chu Trinh, Xương Huân, Nha Trang', lat: 12.2512, lng: 109.1945, priceFrom: 45000, rating: 4.7, summary: 'Bánh canh cá dầm, chả cá thu tươi ngon nước dùng thanh ngọt đậm vị biển Nha Trang.', heroImage: '/images/travel/nha-trang-960.webp', cuisines: ['seafood', 'local'] },
  { slug: 'hai-san-thanh-suong-nhatrang', name: 'Hải Sản Thanh Sương – Nha Trang', city: 'Nha Trang', province: 'Khánh Hòa', address: '15 Trần Phú, Vĩnh Nguyên, Nha Trang', lat: 12.2121, lng: 109.2089, priceFrom: 220000, rating: 4.7, summary: 'Quán hải sản tươi sống nổi tiếng đường Trần Phú, chọn trực tiếp tại bể với giá hợp lý.', heroImage: '/images/travel/nha-trang-960.webp', cuisines: ['seafood', 'local'] },
  { slug: 'rainforest-cafe-nhatrang', name: 'Cafe Rainforest – Nha Trang', city: 'Nha Trang', province: 'Khánh Hòa', address: '146 Võ Trứ, Tân Lập, Nha Trang', lat: 12.2408, lng: 109.1887, priceFrom: 65000, rating: 4.7, summary: 'Quán cà phê kiến trúc rừng nhiệt đới độc đáo nổi tiếng bậc nhất thành phố biển Nha Trang.', heroImage: '/images/travel/interior-modern-960.webp', cuisines: ['vietnamese', 'family'] },

  // HUẾ
  { slug: 'bun-bo-hue-ba-tuyet-real', name: 'Bún Bò Huế Bà Tuyết', city: 'Huế', province: 'Huế', address: '47 Nguyễn Công Trứ, Phú Hội, Huế', lat: 16.4685, lng: 107.5951, priceFrom: 55000, rating: 4.8, summary: 'Tô bún bò Huế đậm đà chuẩn vị Cố đô với chả cua, gân bò và nước dùng mắm ruốc thơm lừng.', heroImage: '/images/travel/hue-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'com-hen-hoa-dong-hue', name: 'Cơm Hến Hoa Đông – Cồn Hến Huế', city: 'Huế', province: 'Huế', address: '64 Kiệt 7 Ưng Bình, Vỹ Dạ, Huế', lat: 16.4792, lng: 107.6015, priceFrom: 30000, rating: 4.8, summary: 'Quán cơm hến, bún hến gia truyền nổi tiếng nhất Cồn Hến đậm chất dân dã xứ Huế.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'banh-beo-ba-do-hue', name: 'Quán Bánh Bèo Nậm Lọc Bà Đỏ – Huế', city: 'Huế', province: 'Huế', address: '08 Nguyễn Bỉnh Khiêm, Phú Cát, Huế', lat: 16.4754, lng: 107.5892, priceFrom: 75000, rating: 4.7, summary: 'Địa chỉ thưởng thức bánh bèo chén, bánh nậm, bánh bột lọc và nem lụi nức tiếng xứ Huế.', heroImage: '/images/travel/hue-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'ca-phe-muoi-hue-nguyen-luong-bang', name: 'Cà Phê Muối Huế (Nguyễn Lương Bằng)', city: 'Huế', province: 'Huế', address: '142 Đặng Thái Thân / 10 Nguyễn Lương Bằng, Huế', lat: 16.4628, lng: 107.5992, priceFrom: 35000, rating: 4.8, summary: 'Nơi khai sinh món Cà phê muối trứ danh đất Cố đô, vị đậm béo hài hòa khó quên.', heroImage: '/images/travel/interior-royal-960.webp', cuisines: ['vietnamese', 'local'] },

  // ĐÀ NẴNG
  { slug: 'mi-quang-ba-mua-danang', name: 'Mì Quảng Bà Mua – Đà Nẵng', city: 'Đà Nẵng', province: 'Đà Nẵng', address: '19 Trần Bình Trọng, Hải Châu, Đà Nẵng', lat: 16.0688, lng: 108.2195, priceFrom: 65000, rating: 4.7, summary: 'Thương hiệu Mì Quảng nổi tiếng nhất Đà Nẵng với mì Quảng ếch, gà ta, tôm thịt đậm vị.', heroImage: '/images/travel/da-nang-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'banh-trang-thit-heo-tran-danang', name: 'Đặc Sản Trần – Bánh Tráng Cuốn Thịt Heo', city: 'Đà Nẵng', province: 'Đà Nẵng', address: '04 Lê Duẩn, Hải Châu, Đà Nẵng', lat: 16.0718, lng: 108.2219, priceFrom: 145000, rating: 4.8, summary: 'Bánh tráng cuốn thịt heo hai đầu da ăn kèm rau sống Trà Quế và mắm nêm trứ danh Đà Nẵng.', heroImage: '/images/travel/interior-modern-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'hai-san-be-man-vo-nguyen-giap-danang', name: 'Hải Sản Bé Mặn – Võ Nguyên Giáp Đà Nẵng', city: 'Đà Nẵng', province: 'Đà Nẵng', address: 'Lô 8 Võ Nguyên Giáp, Mân Thái, Sơn Trà, Đà Nẵng', lat: 16.0824, lng: 108.2485, priceFrom: 250000, rating: 4.7, summary: 'Quán hải sản tươi sống đông khách bậc nhất ven biển Mỹ Khê, chế biến nhanh đậm vị.', heroImage: '/images/travel/da-nang-960.webp', cuisines: ['seafood', 'local'] },

  // HỘI AN
  { slug: 'banh-mi-phuong-hoian', name: 'Bánh Mì Phượng – Hội An', city: 'Hội An', province: 'Đà Nẵng', address: '2B Phan Châu Trinh, Cẩm Châu, Hội An', lat: 15.8787, lng: 108.3318, priceFrom: 35000, rating: 4.8, summary: 'Tiệm bánh mì nổi tiếng thế giới tại Hội An với lớp vỏ giòn rụm và nhân thịt, pate đậm đà.', heroImage: '/images/travel/hoi-an-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'com-ga-ba-buoi-hoian', name: 'Cơm Gà Bà Buội – Hội An', city: 'Hội An', province: 'Đà Nẵng', address: '22 Phan Châu Trinh, Minh An, Hội An', lat: 15.8784, lng: 108.3292, priceFrom: 55000, rating: 4.7, summary: 'Quán cơm gà xé phay truyền thống hơn 60 năm tuổi nức tiếng Phố cổ Hội An.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'cao-lau-thanh-hoian', name: 'Cao Lầu Thanh – Hội An', city: 'Hội An', province: 'Đà Nẵng', address: '26 Thái Phiên, Minh An, Hội An', lat: 15.8794, lng: 108.3271, priceFrom: 45000, rating: 4.8, summary: 'Tô cao lầu sợi dai vàng óng, thịt xá xíu mềm thơm và tóp mỡ giòn chuẩn vị phố Hội.', heroImage: '/images/travel/hoi-an-960.webp', cuisines: ['vietnamese', 'local'] },

  // ĐÀ LẠT
  { slug: 'lau-ga-la-e-tao-ngo-dalat', name: 'Lẩu Gà Lá É Tao Ngộ – Đà Lạt', city: 'Đà Lạt', province: 'Lâm Đồng', address: '05 Đường 3 Tháng 4, Phường 3, Đà Lạt', lat: 11.9331, lng: 108.4459, priceFrom: 200000, rating: 4.8, summary: 'Quán lẩu gà lá é nổi tiếng nhất Đà Lạt với nước dùng cay thơm lá é, măng tươi và gà ta chắc thịt.', heroImage: '/images/travel/da-lat-lake-960.webp', cuisines: ['bbq_hotpot', 'local'] },
  { slug: 'banh-can-le-yersin-dalat', name: 'Bánh Căn Lệ – Yersin Đà Lạt', city: 'Đà Lạt', province: 'Lâm Đồng', address: '27/44 Yersin, Phường 10, Đà Lạt', lat: 11.9438, lng: 108.4526, priceFrom: 50000, rating: 4.7, summary: 'Bánh căn nướng khuôn đất nóng hổi chấm nước mắm xíu mại béo ngậy cho buổi sáng se lạnh.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'nem-nuong-ba-hung-dalat', name: 'Nem Nướng Bà Hùng – Đà Lạt', city: 'Đà Lạt', province: 'Lâm Đồng', address: '328 Phan Đình Phùng, Phường 2, Đà Lạt', lat: 11.9482, lng: 108.4368, priceFrom: 65000, rating: 4.7, summary: 'Thương hiệu nem nướng nổi tiếng lâu đời tại Đà Lạt với rau sống tươi giòn và tương chấm đậm đà.', heroImage: '/images/travel/interior-drake-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'tiem-ca-phe-tui-mo-to-dalat', name: 'Tiệm Cà Phê Túi Mơ To – Đà Lạt', city: 'Đà Lạt', province: 'Lâm Đồng', address: 'Hẻm 31 Sào Nam, Phường 11, Đà Lạt', lat: 11.9488, lng: 108.4742, priceFrom: 70000, rating: 4.8, summary: 'Quán cà phê vườn cúc họa mi view thung lũng và nhà lồng đèn lung linh nổi tiếng bậc nhất Đà Lạt.', heroImage: '/images/travel/da-lat-lake-960.webp', cuisines: ['vietnamese', 'family'] },

  // HÀ NỘI
  { slug: 'pho-gia-truyen-bat-dan-hanoi', name: 'Phở Gia Truyền Bát Đàn – Hà Nội', city: 'Hà Nội', province: 'Hà Nội', address: '49 Bát Đàn, Cửa Đông, Hoàn Kiếm, Hà Nội', lat: 21.0332, lng: 105.8458, priceFrom: 65000, rating: 4.8, summary: 'Quán phở bò Hà Nội cổ truyền nước dùng trong ngọt xương, thịt bò tái chín thơm lừng.', heroImage: '/images/travel/ha-noi-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'bun-cha-huong-lien-hanoi', name: 'Bún Chả Hương Liên (Bún Chả Obama) – Hà Nội', city: 'Hà Nội', province: 'Hà Nội', address: '24 Lê Văn Hưu, Hai Bà Trưng, Hà Nội', lat: 21.0181, lng: 105.8529, priceFrom: 70000, rating: 4.7, summary: 'Quán bún chả nướng than hoa và nem hải sản nổi tiếng khắp thế giới giữa lòng Hà Nội.', heroImage: '/images/travel/interior-modern-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'ca-phe-giang-hanoi', name: 'Cà Phê Giảng (Cà Phê Trứng) – Hà Nội', city: 'Hà Nội', province: 'Hà Nội', address: '39 Nguyễn Hữu Huân, Hoàn Kiếm, Hà Nội', lat: 21.0339, lng: 105.8543, priceFrom: 45000, rating: 4.8, summary: 'Cà phê trứng huyền thoại ra đời từ năm 1946 với lớp kem trứng mịn béo thơm mùi cà phê phin.', heroImage: '/images/travel/interior-royal-960.webp', cuisines: ['vietnamese', 'local'] },

  // TP. HỒ CHÍ MINH
  { slug: 'pho-hoa-pasteur-hcm', name: 'Phở Hòa Pasteur – Quận 3 TP.HCM', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '260C Pasteur, Phường Võ Thị Sáu, Quận 3, TP.HCM', lat: 10.7852, lng: 106.6895, priceFrom: 90000, rating: 4.7, summary: 'Quán phở miền Nam nổi tiếng hơn 50 năm với nước dùng đậm vị, đĩa rau giá đầy đặn.', heroImage: '/images/travel/ho-chi-minh-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'com-tam-ba-ghien-hcm', name: 'Cơm Tấm Ba Ghiền – TP.HCM', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '84 Đặng Văn Ngữ, Phường 10, Phú Nhuận, TP.HCM', lat: 10.7931, lng: 106.6708, priceFrom: 85000, rating: 4.8, summary: 'Cơm tấm sườn nướng khổng lồ đạt danh hiệu Michelin Bib Gourmand trứ danh Sài Gòn.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'banh-mi-huynh-hoa-hcm', name: 'Bánh Mì Huỳnh Hoa – Quận 1 TP.HCM', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '26 Lê Thị Riêng, Bến Thành, Quận 1, TP.HCM', lat: 10.7712, lng: 106.6924, priceFrom: 68000, rating: 4.7, summary: 'Ổ bánh mì đầy ắp pate, bơ, thịt nguội và chả lụa nổi tiếng bậc nhất Sài Gòn.', heroImage: '/images/travel/ho-chi-minh-960.webp', cuisines: ['vietnamese', 'local'] },

  // PHÚ QUỐC
  { slug: 'bun-quay-kien-xay-phuquoc', name: 'Bún Quậy Kiến Xây – Phú Quốc', city: 'Phú Quốc', province: 'An Giang', address: '28 Bạch Đằng, Dương Đông, Phú Quốc', lat: 10.2178, lng: 103.9571, priceFrom: 75000, rating: 4.8, summary: 'Món bún quậy tôm mực tươi ép sợi tại chỗ kèm nước chấm tự pha đặc sản độc nhất Phú Quốc.', heroImage: '/images/travel/phu-quoc-960.webp', cuisines: ['seafood', 'local'] },
  { slug: 'nha-hang-xin-chao-phuquoc', name: 'Nhà Hàng Hải Sản Xin Chào – Phú Quốc', city: 'Phú Quốc', province: 'An Giang', address: '66 Trần Hưng Đạo, Dương Đông, Phú Quốc', lat: 10.2116, lng: 103.9585, priceFrom: 250000, rating: 4.7, summary: 'Nhà hàng hải sản view biển ngắm hoàng hôn cực đẹp với gỏi cá trích và ghẹ Hàm Ninh tươi ngon.', heroImage: '/images/travel/phu-quoc-960.webp', cuisines: ['seafood', 'family'] },

  // HẠ LONG
  { slug: 'nha-hang-hong-hanh-3-halong', name: 'Nhà Hàng Hải Sản Hồng Hạnh 3 – Hạ Long', city: 'Hạ Long', province: 'Quảng Ninh', address: '50 Hạ Long, Bãi Cháy, Hạ Long', lat: 20.9554, lng: 107.0498, priceFrom: 300000, rating: 4.8, summary: 'Chuỗi nhà hàng hải sản nổi tiếng nhất Quảng Ninh với chả mực giã tay, bề bề và lẩu hải sản.', heroImage: '/images/travel/ha-long-960.webp', cuisines: ['seafood', 'family'] },
  { slug: 'bun-be-be-ba-ngan-halong', name: 'Bún Bề Bề & Chả Mực Gốc Bàng – Hạ Long', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Ngõ 1 Nhà Hát, Bạch Đằng, Hạ Long', lat: 20.9532, lng: 107.0785, priceFrom: 65000, rating: 4.7, summary: 'Bánh cuốn chả mực giã tay và bún bề bề tôm tươi thơm nức đặc sản sáng Hạ Long.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['seafood', 'local'] },

  // SA PA
  { slug: 'nha-hang-a-phu-sapa', name: 'Nhà Hàng A Phủ – Đặc Sản Tây Bắc Sa Pa', city: 'Sa Pa', province: 'Lào Cai', address: '15 Fansipan, Thị xã Sa Pa', lat: 22.3348, lng: 103.8419, priceFrom: 220000, rating: 4.8, summary: 'Nhà hàng đặc sản Tây Bắc nổi tiếng nhất Sa Pa với thắng cố, lẩu cá hồi và gà bản nướng tiêu xanh.', heroImage: '/images/travel/sa-pa-960.webp', cuisines: ['bbq_hotpot', 'local'] },
  { slug: 'viettrekking-coffee-sapa', name: 'Viettrekking Coffee & Restaurant – Sa Pa', city: 'Sa Pa', province: 'Lào Cai', address: '33 Hoàng Liên, Thị xã Sa Pa', lat: 22.3321, lng: 103.8428, priceFrom: 75000, rating: 4.8, summary: 'Quán cà phê ngắm tàu hỏa leo núi Mường Hoa băng qua biển mây nổi tiếng bậc nhất Sa Pa.', heroImage: '/images/travel/sa-pa-960.webp', cuisines: ['vietnamese', 'family'] },

  // VŨNG TÀU
  { slug: 'banh-khot-goc-vu-sua-vungtau', name: 'Bánh Khọt Gốc Vú Sữa – Vũng Tàu', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: '14 Nguyễn Trường Tộ, Phường 2, Vũng Tàu', lat: 10.3385, lng: 107.0789, priceFrom: 65000, rating: 4.7, summary: 'Thương hiệu bánh khọt tôm tươi giòn rụm ăn kèm rau sống và đồ chua nức tiếng Vũng Tàu.', heroImage: '/images/travel/vung-tau-960.webp', cuisines: ['vietnamese', 'local'] },
  { slug: 'lau-ca-duoi-hoang-minh-vungtau', name: 'Lẩu Cá Đuối Hoàng Minh – Vũng Tàu', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: '44 Trương Công Định, Phường 3, Vũng Tàu', lat: 10.3442, lng: 107.0765, priceFrom: 180000, rating: 4.8, summary: 'Quán lẩu cá đuối măng chua nổi tiếng số 1 Vũng Tàu, cá tươi ngọt thịt và nước lẩu chua thanh.', heroImage: '/images/travel/interior-modern-960.webp', cuisines: ['seafood', 'bbq_hotpot'] },
  { slug: 'hai-san-ganh-hao-vungtau', name: 'Nhà Hàng Hải Sản Gành Hào – Vũng Tàu', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: '03 Trần Phú, Phường 5, Vũng Tàu', lat: 10.3541, lng: 107.0642, priceFrom: 280000, rating: 4.7, summary: 'Nhà hàng hải sản sát mặt biển ngắm hoàng hôn Bãi Dâu đẹp nhất thành phố biển Vũng Tàu.', heroImage: '/images/travel/vung-tau-960.webp', cuisines: ['seafood', 'family'] },

  // QUY NHƠN
  { slug: 'banh-xeo-tom-nhay-ong-hung-quynhon', name: 'Bánh Xèo Tôm Nhảy Ông Hùng – Quy Nhơn', city: 'Quy Nhơn', province: 'Gia Lai', address: '24 Diên Hồng, Lê Hồng Phong, Quy Nhơn', lat: 13.7748, lng: 109.2241, priceFrom: 60000, rating: 4.8, summary: 'Bánh xèo tôm đất tươi giòn rụm cuốn bánh tráng rau sống chấm mắm đậu phộng béo ngậy.', heroImage: '/images/travel/quy-nhon-coast-960.webp', cuisines: ['seafood', 'local'] },
  { slug: 'bun-ca-phuong-teo-quynhon', name: 'Bún Chả Cá Phượng Tèo – Quy Nhơn', city: 'Quy Nhơn', province: 'Gia Lai', address: '209 Nguyễn Huệ, Trần Phú, Quy Nhơn', lat: 13.7678, lng: 109.2268, priceFrom: 45000, rating: 4.7, summary: 'Bún chả cá Quy Nhơn nước dùng xương cá ngọt thanh ăn kèm rau ghém và ớt rim xứ Nẫu.', heroImage: '/images/travel/interior-cozy-960.webp', cuisines: ['seafood', 'local'] },
];

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  const bizRes = await client.query(`SELECT id FROM businesses WHERE type = 'RESTAURANT' AND status = 'ACTIVE' LIMIT 1`);
  const restBiz = bizRes.rows[0]?.id || null;

  let added = 0;
  for (const r of FAMOUS_FOOD_SPOTS) {
    const id = detUuid(r.slug);
    const reviewCount = 180;
    const bayesian = Number(((reviewCount * r.rating + 10 * 4.2) / (reviewCount + 10)).toFixed(2));
    const res = await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'restaurant',$5,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
         $15,'[]'::jsonb,'["Đặc sản địa phương nổi tiếng","Quán ăn có thật"]'::jsonb,'["Wi-Fi","Điều hòa"]'::jsonb,true,'{"daily":"06:30 - 22:00"}'::jsonb,'{}'::jsonb,
         'APPROVED',$16::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        id, restBiz, r.name, r.slug, r.summary, r.city, r.province, r.address,
        r.lat, r.lng, r.priceFrom, r.rating, reviewCount, bayesian,
        r.heroImage, JSON.stringify({ cuisines: r.cuisines, source: 'PARTNER_VERIFIED' }),
      ]
    );
    if (res.rowCount && res.rowCount > 0) added++;
  }

  await client.end();
  console.log(`Added ${added} famous real Vietnamese restaurants/cafes across all 12 destinations!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
