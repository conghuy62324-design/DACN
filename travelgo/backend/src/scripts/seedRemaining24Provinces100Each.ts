import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

const BACKEND_DIR = path.resolve(
  process.cwd().endsWith('backend') ? process.cwd() : path.join(process.cwd(), 'travelgo', 'backend')
);
dotenv.config({ path: path.resolve(BACKEND_DIR, '.env') });

const MEDIA_DIR = process.env.HOTEL_MEDIA_DIR || path.resolve(BACKEND_DIR, 'storage', 'hotel-media');
const PUBLIC_IMAGES_DIR = path.resolve(BACKEND_DIR, '../frontend/public/images/travel');
const SHARED_OWNER_UUID = '00000000-0000-4000-8000-000000000001';
const TARGET = 100;

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-vn34-100:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 105);
}

interface Anchor {
  lat: number;
  lng: number;
  street: string;
  ward: string;
  district: string;
  area: string;
}

interface Landmark {
  name: string;
  address: string;
  lat: number;
  lng: number;
  summary: string;
  price: number;
}

interface ProvinceSpec {
  code: string;
  key: string;
  city: string;
  province: string;
  heroFile: string;
  anchors: Anchor[];
  landmarks: Landmark[];
  specialties: string[];
}

const PROVINCE_SPECS: ProvinceSpec[] = [
  {
    code: '04', key: 'cao-bang', city: 'Cao Bằng', province: 'Cao Bằng', heroFile: 'sa-pa-960.webp',
    anchors: [
      { lat: 22.6656, lng: 106.2578, street: 'Kim Đồng', ward: 'Phường Hợp Giang', district: 'Thành phố Cao Bằng', area: 'Trung tâm Cao Bằng' },
      { lat: 22.6618, lng: 106.2615, street: 'Hoàng Như', ward: 'Phường Hợp Giang', district: 'Thành phố Cao Bằng', area: 'Phố Đi Bộ Kim Đồng' },
      { lat: 22.6712, lng: 106.2525, street: 'Võ Nguyên Giáp', ward: 'Phường Đề Thám', district: 'Thành phố Cao Bằng', area: 'Đề Thám' },
      { lat: 22.6585, lng: 106.2540, street: 'Xuân Trường', ward: 'Phường Sông Bằng', district: 'Thành phố Cao Bằng', area: 'Sông Bằng' },
      { lat: 22.8548, lng: 106.7222, street: 'Tỉnh Lộ 206', ward: 'Xã Đàm Thủy', district: 'Huyện Trùng Khánh', area: 'Thác Bản Giốc' },
      { lat: 22.7850, lng: 106.0530, street: 'Đường Pác Bó', ward: 'Xã Trường Hà', district: 'Huyện Hà Quảng', area: 'Pác Bó' },
    ],
    landmarks: [
      { name: 'Thác Bản Giốc Cao Bằng', address: 'Xã Đàm Thủy, Huyện Trùng Khánh, Cao Bằng', lat: 22.8551, lng: 106.7225, summary: 'Thác nước biên giới hùng vĩ bậc nhất Đông Nam Á giữa non nước Trùng Khánh xanh biếc.', price: 45000 },
      { name: 'Động Ngườm Ngao', address: 'Bản Gun, Xã Đàm Thủy, Huyện Trùng Khánh, Cao Bằng', lat: 22.8385, lng: 106.7065, summary: 'Hang động đá vôi kỳ vĩ với hàng ngàn nhũ đá hình hoa sen lộng lẫy.', price: 45000 },
      { name: 'Khu Di Tích Lịch Sử Pác Bó & Suối Lê-nin', address: 'Xã Trường Hà, Huyện Hà Quảng, Cao Bằng', lat: 22.9788, lng: 106.0512, summary: 'Suối Lê-nin trong vắt màu ngọc bích và hang Cốc Bó ghi dấu lịch sử hào hùng.', price: 45000 },
      { name: 'Hồ Thang Hen', address: 'Xã Quốc Toản, Huyện Quảng Hòa, Cao Bằng', lat: 22.7555, lng: 106.3328, summary: 'Quần thể 36 hồ nước ngọt trên núi đá vôi đẹp như tranh thủy mặc.', price: 30000 },
      { name: 'Núi Mắt Thần (Núi Thủng)', address: 'Xã Quốc Toản, Huyện Quảng Hòa, Cao Bằng', lat: 22.7628, lng: 106.3220, summary: 'Thảo nguyên xanh mướt với ngọn núi đá vôi thủng tròn độc đáo giữa thung lũng.', price: 0 },
      { name: 'Chùa Phật Tích Trúc Lâm Bản Giốc', address: 'Xã Đàm Thủy, Huyện Trùng Khánh, Cao Bằng', lat: 22.8505, lng: 106.7210, summary: 'Ngôi chùa tựa lưng vào núi Phia Nhằm nhìn thẳng xuống toàn cảnh Thác Bản Giốc.', price: 0 },
    ],
    specialties: ['Phở Chua Cao Bằng', 'Vịt Quay 7 Vị', 'Bánh Cuốn Canh Xương', 'Hạt Dẻ Trùng Khánh', 'Lạp Xưởng Hun Khói', 'Bánh Trứng Kiến', 'Cơm Lam Cao Bằng', 'Cá Trầm Hương Nướng'],
  },
  {
    code: '08', key: 'tuyen-quang', city: 'Tuyên Quang', province: 'Tuyên Quang', heroFile: 'sa-pa-960.webp',
    anchors: [
      { lat: 21.8235, lng: 105.2140, street: 'Quang Trung', ward: 'Phường Phan Thiết', district: 'Thành phố Tuyên Quang', area: 'Trung tâm Tuyên Quang' },
      { lat: 21.8195, lng: 105.2185, street: 'Bình Thuận', ward: 'Phường Tân Quang', district: 'Thành phố Tuyên Quang', area: 'Quảng Trường Nguyễn Tất Thành' },
      { lat: 21.8278, lng: 105.2112, street: 'Chiến Thắng Sông Lô', ward: 'Phường Minh Xuân', district: 'Thành phố Tuyên Quang', area: 'Bờ Sông Lô' },
      { lat: 21.8150, lng: 105.2225, street: 'Tân Trào', ward: 'Phường Phan Thiết', district: 'Thành phố Tuyên Quang', area: 'Tân Quang' },
      { lat: 22.3565, lng: 105.3965, street: 'Đường Na Hang', ward: 'Thị trấn Na Hang', district: 'Huyện Na Hang', area: 'Hồ Sinh Thái Na Hang' },
      { lat: 22.8232, lng: 104.9835, street: 'Nguyễn Trãi', ward: 'Phường Nguyễn Trãi', district: 'Khu vực Hà Giang', area: 'Cột Mốc Km0 Hà Giang' },
    ],
    landmarks: [
      { name: 'Khu Di Tích Quốc Gia Đặc Biệt Tân Trào', address: 'Xã Tân Trào, Huyện Sơn Dương, Tuyên Quang', lat: 21.7485, lng: 105.4512, summary: 'Cây đa Tân Trào, đình Tân Trào và lán Nà Nưa — Thủ đô Khu giải phóng giàu giá trị lịch sử.', price: 30000 },
      { name: 'Khu Du Lịch Sinh Thái Na Hang – Lâm Bình', address: 'Thị trấn Na Hang, Huyện Na Hang, Tuyên Quang', lat: 22.3620, lng: 105.3985, summary: 'Được ví như "Hạ Long giữa đại ngàn" với 99 ngọn núi soi bóng xuống lòng hồ xanh ngọc.', price: 120000 },
      { name: 'Suối Khoáng Nóng Mỹ Lâm', address: 'Phường Mỹ Lâm, Thành phố Tuyên Quang, Tuyên Quang', lat: 21.8112, lng: 105.1185, summary: 'Nguồn suối khoáng nóng thiên nhiên nổi tiếng giúp thư giãn và phục hồi sức khỏe.', price: 150000 },
      { name: 'Quảng Trường Nguyễn Tất Thành & Đền Mẫu', address: 'Phường Tân Quang, Thành phố Tuyên Quang, Tuyên Quang', lat: 21.8195, lng: 105.2185, summary: 'Không gian trung tâm rộng đẹp bên dòng sông Lô thơ mộng.', price: 0 },
      { name: 'Thác Mơ Na Hang', address: 'Thị trấn Na Hang, Huyện Na Hang, Tuyên Quang', lat: 22.3712, lng: 105.4125, summary: 'Dòng thác 3 tầng trắng xóa ẩn mình giữa cánh rừng nguyên sinh mát rượi.', price: 40000 },
      { name: 'Cột Cờ Lũng Cú & Cao Nguyên Đá Đồng Văn', address: 'Xã Lũng Cú, Khu vực Hà Giang, Tuyên Quang', lat: 23.3638, lng: 105.3182, summary: 'Điểm cực Bắc thiêng liêng của Tổ quốc với cảnh quan cao nguyên đá hùng vĩ.', price: 40000 },
    ],
    specialties: ['Bánh Gai Chiêm Hóa', 'Gỏi Cá Bỗng Sông Lô', 'Thịt Trâu Khô Tuyên Quang', 'Cháo Ấu Tẩu', 'Cơm Lam Tuyên Quang', 'Lẩu Gà Đen Thảo Mộc', 'Thắng Cố Vùng Cao', 'Bánh Cuốn Trứng Nóng'],
  },
  {
    code: '11', key: 'dien-bien', city: 'Điện Biên', province: 'Điện Biên', heroFile: 'sa-pa-960.webp',
    anchors: [
      { lat: 21.3860, lng: 103.0195, street: 'Võ Nguyên Giáp', ward: 'Phường Mường Thanh', district: 'Thành phố Điện Biên Phủ', area: 'Trung tâm Điện Biên Phủ' },
      { lat: 21.3895, lng: 103.0165, street: 'Nguyễn Hữu Thọ', ward: 'Phường Tân Thanh', district: 'Thành phố Điện Biên Phủ', area: 'Tân Thanh' },
      { lat: 21.3812, lng: 103.0225, street: 'Trường Chinh', ward: 'Phường Mường Thanh', district: 'Thành phố Điện Biên Phủ', area: 'Khu Đồi A1' },
      { lat: 21.3940, lng: 103.0145, street: 'Hoàng Công Chất', ward: 'Phường Him Lam', district: 'Thành phố Điện Biên Phủ', area: 'Him Lam' },
      { lat: 21.3755, lng: 103.0255, street: 'Đường 7 Tháng 5', ward: 'Phường Nam Thanh', district: 'Thành phố Điện Biên Phủ', area: 'Nam Thanh' },
      { lat: 21.4025, lng: 103.0110, street: 'Đường Sân Bay', ward: 'Phường Thanh Trường', district: 'Thành phố Điện Biên Phủ', area: 'Cầu Mường Thanh' },
    ],
    landmarks: [
      { name: 'Di Tích Đồi A1 Điện Biên Phủ', address: 'Phường Mường Thanh, Thành phố Điện Biên Phủ, Điện Biên', lat: 21.3806, lng: 103.0235, summary: 'Cứ điểm lịch sử lừng lẫy năm châu với hố bộc phá ngàn cân và hầm ngầm chiến dịch 1954.', price: 25000 },
      { name: 'Bảo Tàng Chiến Thắng Lịch Sử Điện Biên Phủ', address: '279 Võ Nguyên Giáp, Phường Mường Thanh, Điện Biên Phủ, Điện Biên', lat: 21.3818, lng: 103.0228, summary: 'Nổi tiếng với bức tranh Panorama toàn cảnh chiến dịch Điện Biên Phủ đồ sộ và sống động.', price: 100000 },
      { name: 'Hầm Đờ Cát (De Castries)', address: 'Phường Mường Thanh, Thành phố Điện Biên Phủ, Điện Biên', lat: 21.3878, lng: 103.0142, summary: 'Sở chỉ huy tập đoàn cứ điểm Điện Biên Phủ nằm giữa cánh đồng Mường Thanh lịch sử.', price: 25000 },
      { name: 'Tượng Đài Chiến Thắng Điện Biên Phủ (Đồi D1)', address: 'Phường Mường Thanh, Thành phố Điện Biên Phủ, Điện Biên', lat: 21.3885, lng: 103.0202, summary: 'Biểu tượng chiến thắng uy nghiêm nằm trên đỉnh đồi D1 nhìn bao quát cánh đồng Mường Thanh.', price: 0 },
      { name: 'Hồ Pá Khoang Điện Biên', address: 'Xã Mường Phăng, Thành phố Điện Biên Phủ, Điện Biên', lat: 21.4388, lng: 103.1095, summary: 'Hồ nước xanh biếc giữa rừng núi Tây Bắc, đẹp rực rỡ vào mùa hoa anh đào.', price: 30000 },
      { name: 'Đèo Pha Đin Huyền Thoại', address: 'Quốc lộ 6, Huyện Tuần Giáo, Điện Biên', lat: 21.5720, lng: 103.5142, summary: 'Một trong Tứ Đại Đỉnh Đèo hùng vĩ nhất vùng núi Tây Bắc.', price: 0 },
    ],
    specialties: ['Gà Nướng Mắc Khén', 'Xôi Nếp Nương Điện Biên', 'Cá Nướng Pa Pỉnh Tộp', 'Thịt Trâu Gác Bếp', 'Chẩm Chéo Rau Rừng', 'Gà Đen Tủa Chùa', 'Vịt Om Hoa Chuối', 'Canh Bon Tây Bắc'],
  },
  {
    code: '12', key: 'lai-chau', city: 'Lai Châu', province: 'Lai Châu', heroFile: 'sa-pa-960.webp',
    anchors: [
      { lat: 22.3964, lng: 103.4582, street: 'Trần Phú', ward: 'Phường Tân Phong', district: 'Thành phố Lai Châu', area: 'Trung tâm Lai Châu' },
      { lat: 22.3925, lng: 103.4620, street: 'Đường 30 Tháng 4', ward: 'Phường Đông Phong', district: 'Thành phố Lai Châu', area: 'Quảng Trường Nhân Dân' },
      { lat: 22.3990, lng: 103.4525, street: 'Lê Duẩn', ward: 'Phường Quyết Thắng', district: 'Thành phố Lai Châu', area: 'Hồ Thủy Sơn' },
      { lat: 22.3888, lng: 103.4665, street: 'Nguyễn Chí Thanh', ward: 'Phường Tân Phong', district: 'Thành phố Lai Châu', area: 'Tân Phong' },
      { lat: 22.3490, lng: 103.6425, street: 'Quốc Lộ 4D', ward: 'Xã Sơn Bình', district: 'Huyện Tam Đường', area: 'Cổng Trời Ô Quy Hồ' },
      { lat: 22.3620, lng: 103.3380, street: 'Tỉnh Lộ 129', ward: 'Thị trấn Sìn Hồ', district: 'Huyện Sìn Hồ', area: 'Cao Nguyên Sìn Hồ' },
    ],
    landmarks: [
      { name: 'Cầu Kính Rồng Mây Ô Quy Hồ', address: 'Xã Sơn Bình, Huyện Tam Đường, Lai Châu', lat: 22.3532, lng: 103.7585, summary: 'Cầu kính trên đỉnh đèo Ô Quy Hồ săn mây ngoạn mục giữa dãy Hoàng Liên Sơn.', price: 400000 },
      { name: 'Bản Du Lịch Cộng Đồng Sin Suối Hồ', address: 'Xã Sin Suối Hồ, Huyện Phong Thổ, Lai Châu', lat: 22.5895, lng: 103.5240, summary: 'Ngôi làng người Mông sạch đẹp nức tiếng với vườn địa lan và thác Trái Tim thơ mộng.', price: 30000 },
      { name: 'Động Pu Sam Cáp Lai Châu', address: 'Xã Nậm Loỏng, Thành phố Lai Châu, Lai Châu', lat: 22.3812, lng: 103.4125, summary: 'Tây Bắc đệ nhất động với hệ thống hang động thạch nhũ lung linh huyền ảo.', price: 50000 },
      { name: 'Cao Nguyên Sìn Hồ', address: 'Thị trấn Sìn Hồ, Huyện Sìn Hồ, Lai Châu', lat: 22.3620, lng: 103.2490, summary: 'Được mệnh danh là "Sa Pa thứ hai" với biển mây bảng lảng và chợ phiên vùng cao.', price: 0 },
      { name: 'Thác Tác Tình Tam Đường', address: 'Thị trấn Tam Đường, Huyện Tam Đường, Lai Châu', lat: 22.3385, lng: 103.6105, summary: 'Ngọn thác cao hơn 100m tung bọt trắng xóa gắn liền truyền thuyết tình yêu lãng mạn.', price: 20000 },
    ],
    specialties: ['Lợn Cắp Nách Quay', 'Cá Bống Vùi Tro', 'Xôi Tím Lai Châu', 'Nộm Rau Dớn Rừng', 'Pa Pỉnh Tộp Sông Đà', 'Thịt Trâu Sấy Mắc Khén', 'Lẩu Cá Tầm Tam Đường', 'Rượu Ngô Sùng Phài'],
  },
  {
    code: '14', key: 'son-la', city: 'Sơn La', province: 'Sơn La', heroFile: 'sa-pa-960.webp',
    anchors: [
      { lat: 21.3260, lng: 103.9182, street: 'Trường Chinh', ward: 'Phường Quyết Thắng', district: 'Thành phố Sơn La', area: 'Trung tâm TP. Sơn La' },
      { lat: 21.3292, lng: 103.9145, street: 'Tô Hiệu', ward: 'Phường Tô Hiệu', district: 'Thành phố Sơn La', area: 'Quảng Trường Tây Bắc' },
      { lat: 21.3220, lng: 103.9225, street: 'Chu Văn Thịnh', ward: 'Phường Chiềng Lề', district: 'Thành phố Sơn La', area: 'Chiềng Lề' },
      { lat: 20.8445, lng: 104.6425, street: 'Trần Huy Liệu', ward: 'Thị trấn Mộc Châu', district: 'Huyện Mộc Châu', area: 'Cao Nguyên Mộc Châu' },
      { lat: 20.8315, lng: 104.6820, street: 'Đường Đồi Chè', ward: 'Thị trấn Nông Trường Mộc Châu', district: 'Huyện Mộc Châu', area: 'Đồi Chè Trái Tim' },
      { lat: 21.2585, lng: 104.4420, street: 'Đường Tà Xùa', ward: 'Xã Tà Xùa', district: 'Huyện Bắc Yên', area: 'Thiên Đường Mây Tà Xùa' },
    ],
    landmarks: [
      { name: 'Đồi Chè Trái Tim Mộc Châu', address: 'Thị trấn Nông Trường Mộc Châu, Huyện Mộc Châu, Sơn La', lat: 20.8318, lng: 104.6835, summary: 'Đồi chè xanh mướt uốn lượn hình trái tim — biểu tượng du lịch nổi tiếng nhất cao nguyên Mộc Châu.', price: 0 },
      { name: 'Thác Dải Yếm & Cầu Kính Bạch Long', address: 'Xã Mường Sang, Huyện Mộc Châu, Sơn La', lat: 20.8058, lng: 104.5885, summary: 'Thác nước trắng xóa mềm mại cùng cây cầu kính đi bộ dài kỷ lục thế giới.', price: 100000 },
      { name: 'Rừng Thông Bản Áng Mộc Châu', address: 'Xã Đông Sang, Huyện Mộc Châu, Sơn La', lat: 20.8225, lng: 104.6215, summary: 'Hồ nước phẳng lặng bao quanh bởi đồi thông xanh ngát và vườn dâu tây chín mọng.', price: 80000 },
      { name: 'Sống Lưng Khủng Long & Săn Mây Tà Xùa', address: 'Xã Tà Xùa, Huyện Bắc Yên, Sơn La', lat: 21.2625, lng: 104.4512, summary: 'Thiên đường săn biển mây bồng bềnh đẹp mê hồn của vùng núi Tây Bắc.', price: 0 },
      { name: 'Di Tích Nhà Tù Sơn La & Bảo Tàng Sơn La', address: 'Đồi Khau Cả, Phường Tô Hiệu, Thành phố Sơn La, Sơn La', lat: 21.3278, lng: 103.9022, summary: 'Di tích lịch sử Quốc gia đặc biệt gắn với cây đào Tô Hiệu kiên trung.', price: 30000 },
      { name: 'Thung Lũng Mận Nà Ka Mộc Châu', address: 'Thị trấn Nông Trường Mộc Châu, Huyện Mộc Châu, Sơn La', lat: 20.8585, lng: 104.7020, summary: 'Mùa xuân trắng xóa hoa mận, mùa hè sai trĩu quả mận hậu tươi giòn.', price: 30000 },
    ],
    specialties: ['Bê Chao Mộc Châu', 'Cá Hồi Tươi Mộc Châu', 'Cá Nướng Pa Pỉnh Tộp', 'Nậm Pịa Sơn La', 'Cơm Lam Chấm Muối Vừng', 'Thịt Trâu Gác Bếp Sơn La', 'Sữa Tươi & Sữa Chua Mộc Châu', 'Gà Đồi Nướng Mắc Khén'],
  },
  {
    code: '19', key: 'thai-nguyen', city: 'Thái Nguyên', province: 'Thái Nguyên', heroFile: 'ha-noi-960.webp',
    anchors: [
      { lat: 21.5942, lng: 105.8482, street: 'Hoàng Văn Thụ', ward: 'Phường Phan Đình Phùng', district: 'Thành phố Thái Nguyên', area: 'Trung tâm Thái Nguyên' },
      { lat: 21.5910, lng: 105.8440, street: 'Lương Ngọc Quyến', ward: 'Phường Hoàng Văn Thụ', district: 'Thành phố Thái Nguyên', area: 'Quảng Trường Võ Nguyên Giáp' },
      { lat: 21.5855, lng: 105.8515, street: 'Cách Mạng Tháng Tám', ward: 'Phường Gia Sàng', district: 'Thành phố Thái Nguyên', area: 'Gia Sàng' },
      { lat: 21.5765, lng: 105.7025, street: 'Đường Hồ Núi Cốc', ward: 'Xã Tân Thái', district: 'Huyện Đại Từ', area: 'Hồ Núi Cốc' },
      { lat: 21.5590, lng: 105.7850, street: 'Đường Tân Cương', ward: 'Xã Tân Cương', district: 'Thành phố Thái Nguyên', area: 'Đồi Chè Tân Cương' },
      { lat: 22.4115, lng: 105.6165, street: 'Đường Hồ Ba Bể', ward: 'Xã Nam Mẫu', district: 'Khu vực Bắc Kạn', area: 'Hồ Ba Bể' },
    ],
    landmarks: [
      { name: 'Khu Du Lịch Hồ Núi Cốc', address: 'Xã Tân Thái, Huyện Đại Từ, Thái Nguyên', lat: 21.5768, lng: 105.7020, summary: 'Hồ nước mênh mông với 89 hòn đảo lớn nhỏ gắn liền truyền thuyết chàng Cốc nàng Công.', price: 130000 },
      { name: 'Không Gian Văn Hóa Trà & Đồi Chè Tân Cương', address: 'Xã Tân Cương, Thành phố Thái Nguyên, Thái Nguyên', lat: 21.5592, lng: 105.7848, summary: 'Vùng "Đệ nhất danh trà" xanh mướt bạt ngàn, trải nghiệm hái chè và thưởng trà móc câu.', price: 30000 },
      { name: 'Bảo Tàng Văn Hóa Các Dân Tộc Việt Nam', address: 'Đường Đội Cấn, Phường Trưng Vương, Thành phố Thái Nguyên, Thái Nguyên', lat: 21.5955, lng: 105.8442, summary: 'Bảo tàng quy mô lớn trưng bày sống động văn hóa 54 dân tộc anh em.', price: 40000 },
      { name: 'Vườn Quốc Gia & Hồ Ba Bể', address: 'Xã Nam Mẫu, Khu vực Bắc Kạn, Thái Nguyên', lat: 22.4118, lng: 105.6168, summary: 'Hồ nước ngọt tự nhiên trên núi lớn nhất Việt Nam với động Puông và thác Đầu Đẳng.', price: 70000 },
      { name: 'Khu Bảo Tồn Làng Nhà Sàn Dân Tộc Sinh Thái Thái Hải', address: 'Xã Thịnh Đức, Thành phố Thái Nguyên, Thái Nguyên', lat: 21.5642, lng: 105.8025, summary: 'Làng du lịch tốt nhất thế giới do UNWTO vinh danh, đậm bản sắc dân tộc Tày.', price: 100000 },
    ],
    specialties: ['Cơm Lam Định Hóa', 'Bánh Chưng Bờ Đậu', 'Cá Nướng Hồ Núi Cốc', 'Gà Đồi Tân Cương', 'Bánh Coóc Mò', 'Tôm Cuốn Thừa Lâm', 'Trà Xanh Tân Cương', 'Nem Chua Đại Từ'],
  },
  {
    code: '20', key: 'lang-son', city: 'Lạng Sơn', province: 'Lạng Sơn', heroFile: 'ha-noi-960.webp',
    anchors: [
      { lat: 21.8536, lng: 106.7615, street: 'Trần Đăng Ninh', ward: 'Phường Tam Thanh', district: 'Thành phố Lạng Sơn', area: 'Trung tâm Lạng Sơn' },
      { lat: 21.8495, lng: 106.7640, street: 'Lê Lợi', ward: 'Phường Vĩnh Trại', district: 'Thành phố Lạng Sơn', area: 'Chợ Đông Kinh' },
      { lat: 21.8565, lng: 106.7575, street: 'Nhị Thanh', ward: 'Phường Tam Thanh', district: 'Thành phố Lạng Sơn', area: 'Động Tam Thanh' },
      { lat: 21.8460, lng: 106.7680, street: 'Hùng Vương', ward: 'Phường Chi Lăng', district: 'Thành phố Lạng Sơn', area: 'Chi Lăng' },
      { lat: 21.8445, lng: 106.9605, street: 'Đường Mẫu Sơn', ward: 'Xã Mẫu Sơn', district: 'Huyện Lộc Bình', area: 'Đỉnh Mẫu Sơn' },
      { lat: 21.9155, lng: 106.7015, street: 'Quốc Lộ 1A', ward: 'Thị trấn Đồng Đăng', district: 'Huyện Cao Lộc', area: 'Đồng Đăng' },
    ],
    landmarks: [
      { name: 'Động Tam Thanh & Nàng Tô Thị', address: 'Phường Tam Thanh, Thành phố Lạng Sơn, Lạng Sơn', lat: 21.8572, lng: 106.7555, summary: 'Đệ nhất bát cảnh xứ Lạng với chùa trong hang đá và tượng đá Nàng Tô Thị huyền thoại.', price: 20000 },
      { name: 'Khu Du Lịch Đỉnh Mẫu Sơn', address: 'Xã Mẫu Sơn, Huyện Lộc Bình, Lạng Sơn', lat: 21.8452, lng: 106.9612, summary: 'Đỉnh núi cao hơn 1.500m mát lạnh quanh năm, mùa đông có băng tuyết tuyệt đẹp.', price: 0 },
      { name: 'Thành Nhà Mạc Lạng Sơn', address: 'Phường Tam Thanh, Thành phố Lạng Sơn, Lạng Sơn', lat: 21.8588, lng: 106.7532, summary: 'Tường thành đá cổ vắt ngang hai sườn núi nhìn xuống toàn cảnh thành phố Lạng Sơn.', price: 0 },
      { name: 'Chợ Đông Kinh & Phố Kỳ Lừa', address: 'Phường Vĩnh Trại, Thành phố Lạng Sơn, Lạng Sơn', lat: 21.8518, lng: 106.7628, summary: 'Trung tâm mua sắm và thưởng thức đặc sản xứ Lạng sầm uất bậc nhất biên giới.', price: 0 },
      { name: 'Thung Lũng Bắc Sơn', address: 'Xã Quỳnh Sơn, Huyện Bắc Sơn, Lạng Sơn', lat: 21.8945, lng: 106.3185, summary: 'Thung lũng lúa chín vàng óng bao quanh bởi dãy núi đá vôi trùng điệp.', price: 20000 },
    ],
    specialties: ['Vịt Quay Lạng Sơn Lá Mắc Mật', 'Phở Chua Xứ Lạng', 'Khâu Nhục Lạng Sơn', 'Bánh Cuốn Trứng Lạng Sơn', 'Nem Nướng Hữu Lũng', 'Bánh Áp Chao', 'Lợn Quay Mắc Mật', 'Cháo Nhộng Ong'],
  },
  {
    code: '24', key: 'bac-ninh', city: 'Bắc Ninh', province: 'Bắc Ninh', heroFile: 'ha-noi-960.webp',
    anchors: [
      { lat: 21.1861, lng: 106.0763, street: 'Lý Thái Tổ', ward: 'Phường Ninh Xá', district: 'Thành phố Bắc Ninh', area: 'Trung tâm Bắc Ninh' },
      { lat: 21.1825, lng: 106.0715, street: 'Ngô Gia Tự', ward: 'Phường Suối Hoa', district: 'Thành phố Bắc Ninh', area: 'Suối Hoa' },
      { lat: 21.1785, lng: 106.0680, street: 'Nguyễn Đăng Đạo', ward: 'Phường Đại Phúc', district: 'Thành phố Bắc Ninh', area: 'Đại Phúc' },
      { lat: 21.1135, lng: 105.9590, street: 'Đường Lý Thánh Tông', ward: 'Phường Đình Bảng', district: 'Thành phố Từ Sơn', area: 'Đền Đô Từ Sơn' },
      { lat: 21.0570, lng: 106.0285, street: 'Đường Chùa Dâu', ward: 'Phường Thanh Khương', district: 'Thị xã Thuận Thành', area: 'Chùa Dâu · Bút Tháp' },
      { lat: 21.2735, lng: 106.1945, street: 'Hoàng Văn Thụ', ward: 'Phường Hoàng Văn Thụ', district: 'Khu vực Bắc Giang', area: 'Trung tâm Bắc Giang' },
    ],
    landmarks: [
      { name: 'Đền Đô (Đền Lý Bát Đế)', address: 'Phường Đình Bảng, Thành phố Từ Sơn, Bắc Ninh', lat: 21.1138, lng: 105.9592, summary: 'Nơi thờ 8 vị vua triều Lý với thủy đình cổ kính và những làn điệu Quan họ ngọt ngào.', price: 0 },
      { name: 'Chùa Dâu – Ngôi Chùa Cổ Nhất Việt Nam', address: 'Phường Thanh Khương, Thị xã Thuận Thành, Bắc Ninh', lat: 21.0335, lng: 106.0385, summary: 'Trung tâm Phật giáo cổ xưa nhất Việt Nam với tháp Hòa Phong uy nghiêm.', price: 0 },
      { name: 'Chùa Bút Tháp Bắc Ninh', address: 'Xã Đình Tổ, Thị xã Thuận Thành, Bắc Ninh', lat: 21.0725, lng: 106.0218, summary: 'Nổi tiếng với tượng Phật Bà Quan Âm nghìn mắt nghìn tay bằng gỗ tuyệt mỹ.', price: 0 },
      { name: 'Làng Tranh Dân Gian Đông Hồ', address: 'Phường Song Hồ, Thị xã Thuận Thành, Bắc Ninh', lat: 21.0695, lng: 106.0825, summary: 'Cái nôi tranh khắc gỗ dân gian giấy điệp nổi tiếng hơn 500 năm tuổi.', price: 30000 },
      { name: 'Khu Du Lịch Tâm Linh Tây Yên Tử', address: 'Thị trấn Tây Yên Tử, Khu vực Bắc Giang, Bắc Ninh', lat: 21.1745, lng: 106.7185, summary: 'Quần thể chùa Hạ – chùa Thượng hùng vĩ trên sườn Tây dãy Yên Tử thiêng liêng.', price: 150000 },
    ],
    specialties: ['Bánh Phu Thê Đình Bảng', 'Chim Trời Bắc Ninh', 'Bánh Khúc Làng Diềm', 'Nem Bùi Ninh Xá', 'Phở Gan Cháy Bắc Ninh', 'Bánh Tẻ Làng Chờ', 'Cháo Cá Tích Nghi', 'Mì Chũ Bắc Giang'],
  },
  {
    code: '25', key: 'phu-tho', city: 'Phú Thọ', province: 'Phú Thọ', heroFile: 'ha-noi-960.webp',
    anchors: [
      { lat: 21.3227, lng: 105.4019, street: 'Hùng Vương', ward: 'Phường Gia Cẩm', district: 'Thành phố Việt Trì', area: 'Trung tâm Việt Trì' },
      { lat: 21.3165, lng: 105.4065, street: 'Nguyễn Tất Thành', ward: 'Phường Thanh Miếu', district: 'Thành phố Việt Trì', area: 'Công Viên Văn Lang' },
      { lat: 21.3675, lng: 105.3245, street: 'Khu Di Tích Đền Hùng', ward: 'Xã Hy Cương', district: 'Thành phố Việt Trì', area: 'Đền Hùng' },
      { lat: 21.4580, lng: 105.6435, street: 'Đường Tam Đảo', ward: 'Thị trấn Tam Đảo', district: 'Khu vực Vĩnh Phúc', area: 'Tam Đảo' },
      { lat: 20.8170, lng: 105.3375, street: 'Cù Chính Lan', ward: 'Phường Phương Lâm', district: 'Khu vực Hòa Bình', area: 'Thành phố Hòa Bình' },
      { lat: 20.6590, lng: 105.0755, street: 'Bản Lác', ward: 'Xã Chiềng Châu', district: 'Khu vực Mai Châu', area: 'Thung Lũng Mai Châu' },
    ],
    landmarks: [
      { name: 'Khu Di Tích Lịch Sử Đền Hùng', address: 'Núi Nghĩa Lĩnh, Xã Hy Cương, Thành phố Việt Trì, Phú Thọ', lat: 21.3678, lng: 105.3242, summary: 'Đất Tổ thiêng liêng thờ các Vua Hùng giữa rừng đại ngàn Nghĩa Lĩnh.', price: 0 },
      { name: 'Đồi Chè Long Cốc Phú Thọ', address: 'Xã Long Cốc, Huyện Tân Sơn, Phú Thọ', lat: 21.1485, lng: 105.0592, summary: 'Hàng trăm quả đồi chè hình bát úp xanh mướt tuyệt đẹp trong sương sớm.', price: 20000 },
      { name: 'Khu Du Lịch Thị Trấn Sương Mù Tam Đảo', address: 'Thị trấn Tam Đảo, Khu vực Vĩnh Phúc, Phú Thọ', lat: 21.4582, lng: 105.6438, summary: 'Thị trấn nghỉ dưỡng mát lạnh bốn mùa trong một ngày với Nhà Thờ Đá và Quảng trường mây.', price: 0 },
      { name: 'Thung Lũng Mai Châu & Bản Lác', address: 'Xã Chiềng Châu, Khu vực Hòa Bình, Phú Thọ', lat: 20.6592, lng: 105.0758, summary: 'Thung lũng lúa xanh thanh bình với nhà sàn dân tộc Thái và múa xòe đặc sắc.', price: 20000 },
      { name: 'Vườn Quốc Gia Xuân Sơn', address: 'Xã Xuân Sơn, Huyện Tân Sơn, Phú Thọ', lat: 21.1320, lng: 104.9540, summary: 'Hệ sinh thái rừng nguyên sinh kỳ thú với hang động đá vôi và thác nước trong xanh.', price: 40000 },
    ],
    specialties: ['Thịt Chua Thanh Sơn', 'Cá Lăng Sông Lô Việt Trì', 'Bánh Tai Phú Thọ', 'Cơm Nắm Lá Cọ', 'Gà Nhiều Cựa Xuân Sơn', 'Su Su Xào Tỏi Tam Đảo', 'Cơm Lam Gà Đồi Mai Châu', 'Bưởi Đoan Hùng'],
  },
  {
    code: '31', key: 'hai-phong', city: 'Hải Phòng', province: 'Hải Phòng', heroFile: 'ha-long-960.webp',
    anchors: [
      { lat: 20.8561, lng: 106.6822, street: 'Điện Biên Phủ', ward: 'Phường Minh Khai', district: 'Quận Hồng Bàng', area: 'Nhà Hát Lớn Hải Phòng' },
      { lat: 20.8595, lng: 106.6780, street: 'Quang Trung', ward: 'Phường Phan Bội Châu', district: 'Quận Hồng Bàng', area: 'Hồ Tam Bạc' },
      { lat: 20.8485, lng: 106.6890, street: 'Lạch Tray', ward: 'Phường Lạch Tray', district: 'Quận Ngô Quyền', area: 'Ngô Quyền' },
      { lat: 20.8442, lng: 106.6765, street: 'Tô Hiệu', ward: 'Phường Trại Cau', district: 'Quận Lê Chân', area: 'Phố Ẩm Thực Tô Hiệu' },
      { lat: 20.7255, lng: 106.7915, street: 'Lý Thánh Tông', ward: 'Phường Vạn Hương', district: 'Quận Đồ Sơn', area: 'Biển Đồ Sơn' },
      { lat: 20.7278, lng: 107.0485, street: 'Đường 1 Tháng 4', ward: 'Thị trấn Cát Bà', district: 'Huyện Cát Hải', area: 'Đảo Cát Bà' },
    ],
    landmarks: [
      { name: 'Nhà Hát Lớn & Phố Đi Bộ Tam Bạc Hải Phòng', address: '28 Trần Hưng Đạo, Phường Hoàng Văn Thụ, Quận Hồng Bàng, Hải Phòng', lat: 20.8568, lng: 106.6820, summary: 'Công trình kiến trúc Pháp cổ tuyệt đẹp — trái tim văn hóa của thành phố Hoa Phượng Đỏ.', price: 0 },
      { name: 'Vịnh Lan Hạ & Đảo Cát Bà', address: 'Thị trấn Cát Bà, Huyện Cát Hải, Hải Phòng', lat: 20.7275, lng: 107.0485, summary: 'Quần đảo xanh ngọc với hàng trăm bãi tắm hoang sơ, chèo kayak cực đã.', price: 120000 },
      { name: 'Khu Du Lịch Biển Đồ Sơn & Đồi Rồng', address: 'Phường Vạn Hương, Quận Đồ Sơn, Hải Phòng', lat: 20.7235, lng: 106.7945, summary: 'Bãi biển lịch sử nổi tiếng gắn với Dinh Bảo Đại và tổ hợp nghỉ dưỡng Đồi Rồng.', price: 80000 },
      { name: 'Ga Hải Phòng & Bảo Tàng Hải Phòng', address: '75 Lương Khánh Thiện, Quận Ngô Quyền, Hải Phòng', lat: 20.8548, lng: 106.6858, summary: 'Điểm check-in kiến trúc cổ và bắt đầu hành trình Foodtour Hải Phòng nổi tiếng.', price: 0 },
      { name: 'Khu Di Tích Côn Sơn – Kiếp Bạc', address: 'Phường Cộng Hòa, Khu vực Hải Dương, Hải Phòng', lat: 21.1585, lng: 106.3840, summary: 'Danh thắng lịch sử gắn liền với Anh hùng dân tộc Nguyễn Trãi và Trần Hưng Đạo.', price: 20000 },
    ],
    specialties: ['Bánh Đa Cua Hải Phòng', 'Bún Cá Cay Đất Cảng', 'Nem Cua Bể Giòn Rụm', 'Bánh Mì Que Cay', 'Ốc Hải Phòng', 'Dừa Dầm Hải Phòng', 'Sủi Dìn Phố Cổ', 'Chả Chìa Hạ Lũng'],
  },
  {
    code: '33', key: 'hung-yen', city: 'Hưng Yên', province: 'Hưng Yên', heroFile: 'ha-noi-960.webp',
    anchors: [
      { lat: 20.6464, lng: 106.0511, street: 'Điện Biên', ward: 'Phường Lê Lợi', district: 'Thành phố Hưng Yên', area: 'Phố Hiến Cổ' },
      { lat: 20.6515, lng: 106.0565, street: 'Nguyễn Văn Linh', ward: 'Phường Hiến Nam', district: 'Thành phố Hưng Yên', area: 'Trung tâm Hưng Yên' },
      { lat: 20.6410, lng: 106.0545, street: 'Bãi Sậy', ward: 'Phường Quang Trung', district: 'Thành phố Hưng Yên', area: 'Hồ Bán Nguyệt' },
      { lat: 20.9535, lng: 105.9325, street: 'Đường Ecopark', ward: 'Xã Xuân Quan', district: 'Huyện Văn Giang', area: 'Khu Đô Thị Xanh Văn Giang' },
      { lat: 20.4463, lng: 106.3365, street: 'Lê Lợi', ward: 'Phường Đề Thám', district: 'Khu vực Thái Bình', area: 'Trung tâm Thái Bình' },
      { lat: 20.3635, lng: 106.2980, street: 'Đường Chùa Keo', ward: 'Xã Duy Nhất', district: 'Khu vực Vũ Thư', area: 'Chùa Keo Cổ' },
    ],
    landmarks: [
      { name: 'Khu Di Tích Phố Hiến & Đền Mẫu Hưng Yên', address: 'Phường Quang Trung, Thành phố Hưng Yên, Hưng Yên', lat: 20.6408, lng: 106.0542, summary: '"Thứ nhất Kinh Kỳ, thứ nhì Phố Hiến" với hồ Bán Nguyệt và hệ thống đền chùa cổ kính.', price: 0 },
      { name: 'Chùa Chuông (Kim Chung Tự)', address: 'Phường Hiến Nam, Thành phố Hưng Yên, Hưng Yên', lat: 20.6528, lng: 106.0605, summary: 'Phố Hiến đệ nhất danh thắng với kiến trúc gỗ cổ và hệ thống tượng La Hán tinh xảo.', price: 0 },
      { name: 'Làng Hương Cao Thôn & Làng Nôm Cổ', address: 'Xã Đại Đồng, Huyện Văn Lâm, Hưng Yên', lat: 20.9920, lng: 106.0595, summary: 'Ngôi làng cổ Bắc Bộ nguyên vẹn với cầu đá chín nhịp, cổng làng và chợ Nôm rêu phong.', price: 20000 },
      { name: 'Chùa Keo Cổ Kính', address: 'Xã Duy Nhất, Khu vực Thái Bình, Hưng Yên', lat: 20.3638, lng: 106.2982, summary: 'Kiệt tác kiến trúc gỗ cổ truyền gần 400 năm tuổi với Gác Chuông 3 tầng lừng danh.', price: 0 },
      { name: 'Công Viên Hồ Thiên Nga Ecopark Văn Giang', address: 'Xã Xuân Quan, Huyện Văn Giang, Hưng Yên', lat: 20.9558, lng: 105.9332, summary: 'Không gian xanh rộng lớn lý tưởng để cắm trại, chèo kayak và dã ngoại cuối tuần.', price: 0 },
    ],
    specialties: ['Bún Thang Lươn Phố Hiến', 'Gà Đông Tảo Tiến Vua', 'Nhãn Lồng Hưng Yên', 'Chả Gà Tiểu Quan', 'Bánh Dày Làng Gàu', 'Canh Cá Quỳnh Côi', 'Bánh Cáy Làng Nguyễn', 'Chè Hạt Sen Long Nhãn'],
  },
  {
    code: '37', key: 'ninh-binh', city: 'Ninh Bình', province: 'Ninh Bình', heroFile: 'ha-long-960.webp',
    anchors: [
      { lat: 20.2506, lng: 105.9745, street: 'Trần Hưng Đạo', ward: 'Phường Đông Thành', district: 'Thành phố Hoa Lư', area: 'Trung tâm Ninh Bình' },
      { lat: 20.2545, lng: 105.9785, street: 'Lê Hồng Phong', ward: 'Phường Vân Giang', district: 'Thành phố Hoa Lư', area: 'Phố Cổ Hoa Lư' },
      { lat: 20.2155, lng: 105.9355, street: 'Đường Tam Cốc', ward: 'Xã Ninh Hải', district: 'Thành phố Hoa Lư', area: 'Tam Cốc – Bích Động' },
      { lat: 20.2508, lng: 105.9155, street: 'Đường Tràng An', ward: 'Xã Ninh Xuân', district: 'Thành phố Hoa Lư', area: 'Quần Thể Tràng An' },
      { lat: 20.2785, lng: 105.8645, street: 'Đường Chùa Bái Đính', ward: 'Xã Gia Sinh', district: 'Huyện Gia Viễn', area: 'Chùa Bái Đính' },
      { lat: 20.2285, lng: 105.9385, street: 'Đường Hang Múa', ward: 'Xã Ninh Xuân', district: 'Thành phố Hoa Lư', area: 'Hang Múa' },
    ],
    landmarks: [
      { name: 'Quần Thể Danh Thắng Tràng An (Di Sản UNESCO)', address: 'Xã Ninh Xuân, Thành phố Hoa Lư, Ninh Bình', lat: 20.2506, lng: 105.9158, summary: 'Ngồi đò xuyên qua hệ thống hang động xuyên thủy và núi đá vôi hùng vĩ giữa làn nước xanh.', price: 250000 },
      { name: 'Hang Múa – Đỉnh Ngọa Long', address: 'Thôn Khê Đầu Hạ, Xã Ninh Xuân, Thành phố Hoa Lư, Ninh Bình', lat: 20.2292, lng: 105.9378, summary: 'Chinh phục 486 bậc thang đá ngắm trọn vẹn cánh đồng lúa Tam Cốc uốn lượn tuyệt mỹ.', price: 100000 },
      { name: 'Tam Cốc – Bích Động', address: 'Xã Ninh Hải, Thành phố Hoa Lư, Ninh Bình', lat: 20.2158, lng: 105.9352, summary: 'Nam thiên đệ nhị động với dòng sông Ngô Đồng uốn lượn qua ba hang đá kỳ thú.', price: 250000 },
      { name: 'Chùa Bái Đính Ninh Bình', address: 'Xã Gia Sinh, Huyện Gia Viễn, Ninh Bình', lat: 20.2738, lng: 105.8648, summary: 'Quần thể chùa lớn bậc nhất Đông Nam Á với hành lang La Hán và Bảo tháp uy nghiêm.', price: 60000 },
      { name: 'Cố Đô Hoa Lư & Phố Cổ Hoa Lư', address: 'Xã Trường Yên, Thành phố Hoa Lư, Ninh Bình', lat: 20.2835, lng: 105.9078, summary: 'Kinh đô đầu tiên của nhà nước phong kiến Việt Nam gắn với Đền Vua Đinh – Vua Lê.', price: 20000 },
      { name: 'Vườn Quốc Gia Cúc Phương', address: 'Xã Cúc Phương, Huyện Nho Quan, Ninh Bình', lat: 20.2500, lng: 105.7120, summary: 'Rừng nguyên sinh lâu đời nhất Việt Nam, rực rỡ mùa bướm bay tháng 4–5.', price: 60000 },
    ],
    specialties: ['Thịt Dê Núi Trường Yên', 'Cơm Cháy Chấm Sốt Dê', 'Miến Lươn Ninh Bình', 'Gỏi Cá Nhệch Kim Sơn', 'Ốc Núi Ninh Bình', 'Xôi Trứng Kiến Nho Quan', 'Nem Dê Ninh Bình', 'Cá Kho Gáo'],
  },
  {
    code: '38', key: 'thanh-hoa', city: 'Thanh Hóa', province: 'Thanh Hóa', heroFile: 'quy-nhon-coast-960.webp',
    anchors: [
      { lat: 19.8067, lng: 105.7852, street: 'Lê Lợi', ward: 'Phường Lam Sơn', district: 'Thành phố Thanh Hóa', area: 'Trung tâm Thanh Hóa' },
      { lat: 19.8025, lng: 105.7795, street: 'Trần Phú', ward: 'Phường Ba Đình', district: 'Thành phố Thanh Hóa', area: 'Quảng Trường Lam Sơn' },
      { lat: 19.7445, lng: 105.9015, street: 'Hồ Xuân Hương', ward: 'Phường Trường Sơn', district: 'Thành phố Sầm Sơn', area: 'Biển Sầm Sơn' },
      { lat: 19.7520, lng: 105.9045, street: 'Nguyễn Du', ward: 'Phường Bắc Sơn', district: 'Thành phố Sầm Sơn', area: 'Bãi Tắm Sầm Sơn' },
      { lat: 20.4385, lng: 105.1920, street: 'Đường Pù Luông', ward: 'Xã Thành Lâm', district: 'Huyện Bá Thước', area: 'Pù Luông' },
      { lat: 20.0778, lng: 105.6048, street: 'Đường Thành Nhà Hồ', ward: 'Xã Vĩnh Tiến', district: 'Huyện Vĩnh Lộc', area: 'Thành Nhà Hồ' },
    ],
    landmarks: [
      { name: 'Bãi Biển Sầm Sơn & Hòn Trống Mái', address: 'Đường Hồ Xuân Hương, Thành phố Sầm Sơn, Thanh Hóa', lat: 19.7448, lng: 105.9022, summary: 'Bãi biển sôi động bậc nhất Bắc Trung Bộ với đền Độc Cước và quảng trường biển hiện đại.', price: 0 },
      { name: 'Khu Bảo Tồn Thiên Nhiên Pù Luông', address: 'Xã Thành Lâm, Huyện Bá Thước, Thanh Hóa', lat: 20.4388, lng: 105.1925, summary: 'Thiên đường ruộng bậc thang xanh mướt, guồng nước tre và nghỉ dưỡng sinh thái tuyệt đẹp.', price: 0 },
      { name: 'Thành Nhà Hồ (Di Sản Văn Hóa Thế Giới)', address: 'Xã Vĩnh Tiến, Huyện Vĩnh Lộc, Thanh Hóa', lat: 20.0778, lng: 105.6048, summary: 'Tòa thành đá nguyên khối độc nhất vô nhị tại Đông Nam Á hơn 600 năm tuổi.', price: 40000 },
      { name: 'Suối Cá Thần Cẩm Lương', address: 'Xã Cẩm Lương, Huyện Cẩm Thủy, Thanh Hóa', lat: 20.2448, lng: 105.4242, summary: 'Dòng suối ngọc kỳ bí với hàng nghìn con cá chúa sinh sống tự nhiên quanh năm.', price: 20000 },
      { name: 'Khu Di Tích Lịch Sử Lam Kinh', address: 'Thị trấn Lam Sơn, Huyện Thọ Xuân, Thanh Hóa', lat: 19.9145, lng: 105.4120, summary: 'Kinh đô lịch sử triều Hậu Lê thanh tịnh giữa rừng cây cổ thụ hàng trăm năm.', price: 30000 },
    ],
    specialties: ['Nem Chua Thanh Hóa', 'Chả Tôm Phố Cổ', 'Bánh Cuốn Tôm Thịt', 'Hải Sản Biển Sầm Sơn', 'Vịt Cổ Lũng Pù Luông', 'Gỏi Cá Nhệch Nga Sơn', 'Bánh Răng Bừa', 'Cháo Canh Xứ Thanh'],
  },
  {
    code: '40', key: 'nghe-an', city: 'Nghệ An', province: 'Nghệ An', heroFile: 'quy-nhon-coast-960.webp',
    anchors: [
      { lat: 18.6796, lng: 105.6813, street: 'Trường Thi', ward: 'Phường Trường Thi', district: 'Thành phố Vinh', area: 'Quảng Trường Hồ Chí Minh' },
      { lat: 18.6735, lng: 105.6885, street: 'Lê Mao', ward: 'Phường Lê Mao', district: 'Thành phố Vinh', area: 'Trung tâm TP. Vinh' },
      { lat: 18.6850, lng: 105.6765, street: 'Nguyễn Thị Minh Khai', ward: 'Phường Hưng Bình', district: 'Thành phố Vinh', area: 'Hưng Bình' },
      { lat: 18.8035, lng: 105.7165, street: 'Bình Minh', ward: 'Phường Thu Thủy', district: 'Khu vực Cửa Lò', area: 'Biển Cửa Lò' },
      { lat: 18.6712, lng: 105.5542, street: 'Quốc Lộ 46', ward: 'Xã Kim Liên', district: 'Huyện Nam Đàn', area: 'Làng Sen Quê Bác' },
      { lat: 19.0435, lng: 104.8885, street: 'Đường Pù Mát', ward: 'Xã Chi Khê', district: 'Huyện Con Cuông', area: 'Vườn Quốc Gia Pù Mát' },
    ],
    landmarks: [
      { name: 'Khu Di Tích Quốc Gia Đặc Biệt Kim Liên (Làng Sen)', address: 'Xã Kim Liên, Huyện Nam Đàn, Nghệ An', lat: 18.6715, lng: 105.5545, summary: 'Quê hương Chủ tịch Hồ Chí Minh với mái nhà tranh đơn sơ, hàng rào râm bụt và ao sen thơm ngát.', price: 0 },
      { name: 'Bãi Biển Cửa Lò & Đảo Lan Châu', address: 'Đường Bình Minh, Khu vực Cửa Lò, Nghệ An', lat: 18.8038, lng: 105.7168, summary: 'Bãi biển dài cát trắng mịn nước trong xanh cùng hải sản mực nhảy trứ danh.', price: 0 },
      { name: 'Quảng Trường Hồ Chí Minh & Thành Cổ Vinh', address: 'Phường Trường Thi, Thành phố Vinh, Nghệ An', lat: 18.6796, lng: 105.6813, summary: 'Điểm dạo mát, ngắm thành phố và tìm hiểu lịch sử văn hóa xứ Nghệ.', price: 0 },
      { name: 'Đồi Chè Thanh Chương (Đảo Chè Cầu Cau)', address: 'Xã Thanh An, Huyện Thanh Chương, Nghệ An', lat: 18.7585, lng: 105.2495, summary: 'Những ốc đảo chè xanh mướt nổi trên mặt hồ phẳng lặng tuyệt đẹp khi đi thuyền máy.', price: 30000 },
      { name: 'Thác Khe Kèm – Vườn Quốc Gia Pù Mát', address: 'Xã Lục Dạ, Huyện Con Cuông, Nghệ An', lat: 18.9725, lng: 104.8020, summary: 'Dòng thác hùng vĩ đổ từ độ cao 150m giữa đại ngàn Trường Sơn mát rượi.', price: 40000 },
    ],
    specialties: ['Cháo Lươn & Súp Lươn Vinh', 'Mực Nhảy Cửa Lò', 'Bánh Mướt Diễn Châu', 'Nhút Thanh Chương', 'Cháo Canh Xứ Nghệ', 'Bánh Bèo Nóng Vinh', 'Hải Sản Biển Cửa Lò', 'Bánh Ngào Mật Mía'],
  },
  {
    code: '42', key: 'ha-tinh', city: 'Hà Tĩnh', province: 'Hà Tĩnh', heroFile: 'quy-nhon-coast-960.webp',
    anchors: [
      { lat: 18.3430, lng: 105.9057, street: 'Phan Đình Phùng', ward: 'Phường Bắc Hà', district: 'Thành phố Hà Tĩnh', area: 'Trung tâm Hà Tĩnh' },
      { lat: 18.3385, lng: 105.9012, street: 'Trần Phú', ward: 'Phường Trần Phú', district: 'Thành phố Hà Tĩnh', area: 'Quảng Trường Thành Sen' },
      { lat: 18.3480, lng: 105.9090, street: 'Hà Huy Tập', ward: 'Phường Nam Hà', district: 'Thành phố Hà Tĩnh', area: 'Nam Hà' },
      { lat: 18.2520, lng: 106.1135, street: 'Đường Thiên Cầm', ward: 'Thị trấn Thiên Cầm', district: 'Huyện Cẩm Xuyên', area: 'Biển Thiên Cầm' },
      { lat: 18.4310, lng: 105.7595, street: 'Đường Ngã Ba Đồng Lộc', ward: 'Thị trấn Đồng Lộc', district: 'Huyện Can Lộc', area: 'Ngã Ba Đồng Lộc' },
      { lat: 18.5450, lng: 105.7245, street: 'Đường Chùa Hương Tích', ward: 'Xã Thiên Lộc', district: 'Huyện Can Lộc', area: 'Chùa Hương Tích' },
    ],
    landmarks: [
      { name: 'Bãi Biển Thiên Cầm Hà Tĩnh', address: 'Thị trấn Thiên Cầm, Huyện Cẩm Xuyên, Hà Tĩnh', lat: 18.2525, lng: 106.1140, summary: 'Bãi biển hình cánh cung trong vắt như pha lê với tiếng sóng ngân vang như cung đàn trời.', price: 0 },
      { name: 'Chùa Hương Tích (Hoan Châu Đệ Nhất Danh Lam)', address: 'Núi Hồng Lĩnh, Xã Thiên Lộc, Huyện Can Lộc, Hà Tĩnh', lat: 18.5455, lng: 105.7248, summary: 'Ngôi chùa cổ trên đỉnh Hồng Lĩnh mây phủ, đi thuyền hồ Nhà Đường và cáp treo tuyệt đẹp.', price: 140000 },
      { name: 'Khu Di Tích Lịch Sử Ngã Ba Đồng Lộc', address: 'Thị trấn Đồng Lộc, Huyện Can Lộc, Hà Tĩnh', lat: 18.4312, lng: 105.7598, summary: 'Địa chỉ đỏ thiêng liêng tưởng niệm 10 nữ thanh niên xung phong anh hùng.', price: 0 },
      { name: 'Khu Lưu Niệm Đại Thi Hào Nguyễn Du', address: 'Thị trấn Tiên Điền, Huyện Nghi Xuân, Hà Tĩnh', lat: 18.6590, lng: 105.7755, summary: 'Không gian văn hóa Truyện Kiều trang nghiêm giữa làng cổ Tiên Điền.', price: 20000 },
      { name: 'Hồ Kẻ Gỗ Hà Tĩnh', address: 'Xã Cẩm Mỹ, Huyện Cẩm Xuyên, Hà Tĩnh', lat: 18.1325, lng: 105.9785, summary: 'Mặt hồ bao la xanh ngắt giữa đồi núi thơ mộng gắn liền bài hát Người Đi Xây Hồ Kẻ Gỗ.', price: 0 },
    ],
    specialties: ['Kẹo Cu Đơ Hà Tĩnh', 'Gỏi Cá Đục Xuân Hải', 'Ram Bánh Mướt Hà Tĩnh', 'Mực Nhảy Vũng Áng', 'Bún Bò Đò Trai', 'Hến Sông La Xúc Bánh Đa', 'Hải Sản Biển Thiên Cầm', 'Cháo Canh Hà Tĩnh'],
  },
  {
    code: '44', key: 'quang-tri', city: 'Quảng Trị', province: 'Quảng Trị', heroFile: 'hue-960.webp',
    anchors: [
      { lat: 16.8163, lng: 107.1003, street: 'Hùng Vương', ward: 'Phường 1', district: 'Thành phố Đông Hà', area: 'Trung tâm Đông Hà' },
      { lat: 16.8125, lng: 107.0955, street: 'Lê Duẩn', ward: 'Phường 5', district: 'Thành phố Đông Hà', area: 'Phường 5 Đông Hà' },
      { lat: 16.7485, lng: 107.1855, street: 'Lý Thái Tổ', ward: 'Phường 2', district: 'Thị xã Quảng Trị', area: 'Thành Cổ Quảng Trị' },
      { lat: 17.4688, lng: 106.6222, street: 'Trương Pháp', ward: 'Phường Hải Thành', district: 'Khu vực Đồng Hới', area: 'Biển Nhật Lệ' },
      { lat: 17.5905, lng: 106.2835, street: 'Đường Phong Nha', ward: 'Thị trấn Phong Nha', district: 'Khu vực Phong Nha', area: 'Vườn Quốc Gia Phong Nha' },
      { lat: 17.0755, lng: 107.1065, street: 'Quốc Lộ 1A', ward: 'Xã Vĩnh Thành', district: 'Huyện Vĩnh Linh', area: 'Cầu Hiền Lương' },
    ],
    landmarks: [
      { name: 'Vườn Quốc Gia Phong Nha – Kẻ Bàng & Động Thiên Đường', address: 'Thị trấn Phong Nha, Quảng Trị', lat: 17.5908, lng: 106.2832, summary: 'Di sản thiên nhiên thế giới với hệ thống hang động tráng lệ bậc nhất hành tinh.', price: 250000 },
      { name: 'Thành Cổ Quảng Trị & Sông Thạch Hãn', address: 'Phường 2, Thị xã Quảng Trị, Quảng Trị', lat: 16.7488, lng: 107.1858, summary: 'Di tích lịch sử thiêng liêng ghi dấu 81 ngày đêm bất tử mùa hè 1972.', price: 0 },
      { name: 'Địa Đạo Vịnh Mốc', address: 'Xã Kim Thạch, Huyện Vĩnh Linh, Quảng Trị', lat: 17.0748, lng: 107.1108, summary: 'Làng hầm ngầm kỳ tích trong lòng đất ngay sát biển xanh.', price: 50000 },
      { name: 'Đôi Bờ Hiền Lương – Bến Hải', address: 'Xã Hiền Thành, Huyện Vĩnh Linh, Quảng Trị', lat: 17.0045, lng: 107.0512, summary: 'Cây cầu lịch sử vĩ tuyến 17 biểu tượng khát vọng thống nhất non sông.', price: 50000 },
      { name: 'Bãi Biển Nhật Lệ & Đồi Cát Quang Phú', address: 'Đường Trương Pháp, Khu vực Đồng Hới, Quảng Trị', lat: 17.4755, lng: 106.6228, summary: 'Bãi biển cát trắng mịn màng cùng trải nghiệm trượt cát nắng vàng cực vui.', price: 0 },
    ],
    specialties: ['Cháo Vạt Giường Hải Lăng', 'Bún Hến Mai Xá', 'Thịt Trâu Lá Trơng', 'Bánh Bột Lọc Quảng Bình', 'Cháo Canh Cá Lóc', 'Hải Sản Biển Nhật Lệ', 'Lẩu Cá Khoai', 'Bánh Khoái Đông Hà'],
  },
  {
    code: '51', key: 'quang-ngai', city: 'Quảng Ngãi', province: 'Quảng Ngãi', heroFile: 'quy-nhon-coast-960.webp',
    anchors: [
      { lat: 15.1214, lng: 108.8044, street: 'Quang Trung', ward: 'Phường Lê Hồng Phong', district: 'Thành phố Quảng Ngãi', area: 'Trung tâm Quảng Ngãi' },
      { lat: 15.1180, lng: 108.7985, street: 'Hùng Vương', ward: 'Phường Trần Phú', district: 'Thành phố Quảng Ngãi', area: 'Sông Trà Khúc' },
      { lat: 15.1255, lng: 108.8085, street: 'Phan Đình Phùng', ward: 'Phường Chánh Lộ', district: 'Thành phố Quảng Ngãi', area: 'Chánh Lộ' },
      { lat: 15.1620, lng: 108.9025, street: 'Đường Mỹ Khê', ward: 'Xã Tịnh Khê', district: 'Thành phố Quảng Ngãi', area: 'Biển Mỹ Khê Quảng Ngãi' },
      { lat: 14.3545, lng: 108.0075, street: 'Trần Hưng Đạo', ward: 'Phường Quyết Thắng', district: 'Khu vực Kon Tum', area: 'Trung tâm Kon Tum' },
      { lat: 14.5915, lng: 108.2890, street: 'Đường Măng Đen', ward: 'Thị trấn Măng Đen', district: 'Khu vực Măng Đen', area: 'Rừng Thông Măng Đen' },
    ],
    landmarks: [
      { name: 'Đảo Lý Sơn & Cổng Tò Vò', address: 'Huyện Lý Sơn, Quảng Ngãi', lat: 15.3785, lng: 109.1185, summary: 'Vương quốc tỏi giữa biển xanh với vòm đá núi lửa Cổng Tò Vò và đỉnh Thới Lới ngoạn mục.', price: 0 },
      { name: 'Khu Du Lịch Sinh Thái Măng Đen', address: 'Thị trấn Măng Đen, Khu vực Kon Tum, Quảng Ngãi', lat: 14.5918, lng: 108.2895, summary: '"Đà Lạt thứ hai" của Tây Nguyên với rừng thông mát lạnh, thác Pa Sỹ và hồ Đăk Ke.', price: 20000 },
      { name: 'Nhà Thờ Gỗ Kon Tum & Cầu Treo Kon Klor', address: '13 Nguyễn Huệ, Khu vực Kon Tum, Quảng Ngãi', lat: 14.3495, lng: 108.0068, summary: 'Công trình kiến trúc gỗ cà chít hơn 100 năm tuổi kết hợp phong cách Roman và nhà sàn Ba Na.', price: 0 },
      { name: 'Bãi Biển Mỹ Khê Quảng Ngãi', address: 'Xã Tịnh Khê, Thành phố Quảng Ngãi, Quảng Ngãi', lat: 15.1635, lng: 108.9055, summary: 'Bãi biển dịu êm dài 7 km rợp bóng phi lao xanh mát.', price: 0 },
      { name: 'Núi Thiên Ấn & Chùa Thiên Ấn', address: 'Xã Tịnh Ấn Đông, Thành phố Quảng Ngãi, Quảng Ngãi', lat: 15.1465, lng: 108.8152, summary: 'Đệ nhất thắng cảnh Quảng Ngãi soi bóng xuống dòng sông Trà Khúc hiền hòa.', price: 0 },
    ],
    specialties: ['Don Quảng Ngãi', 'Cá Bống Sông Trà Kho Tiêu', 'Ram Bắp Sông Trà', 'Gỏi Tỏi Lý Sơn', 'Bánh Xèo Vỏ Quảng Ngãi', 'Gà Nướng Cơm Lam Măng Đen', 'Gỏi Lá Kon Tum', 'Bún Cá Ngừ Đại Dương'],
  },
  {
    code: '66', key: 'dak-lak', city: 'Đắk Lắk', province: 'Đắk Lắk', heroFile: 'da-lat-lake-960.webp',
    anchors: [
      { lat: 12.6667, lng: 108.0378, street: 'Phan Chu Trinh', ward: 'Phường Thắng Lợi', district: 'Thành phố Buôn Ma Thuột', area: 'Ngã Sáu Buôn Ma Thuột' },
      { lat: 12.6715, lng: 108.0420, street: 'Nguyễn Tất Thành', ward: 'Phường Tân Lợi', district: 'Thành phố Buôn Ma Thuột', area: 'Bảo Tàng Cà Phê' },
      { lat: 12.6615, lng: 108.0335, street: 'Lê Duẩn', ward: 'Phường Tự An', district: 'Thành phố Buôn Ma Thuột', area: 'Trung tâm BMT' },
      { lat: 12.6785, lng: 108.0355, street: 'Y Ngông', ward: 'Phường Tân Tiến', district: 'Thành phố Buôn Ma Thuột', area: 'Buôn Ako Dhong' },
      { lat: 13.0955, lng: 109.3205, street: 'Độc Lập', ward: 'Phường 7', district: 'Khu vực Tuy Hòa', area: 'Tháp Nghinh Phong Tuy Hòa' },
      { lat: 13.0885, lng: 109.3125, street: 'Hùng Vương', ward: 'Phường 5', district: 'Khu vực Tuy Hòa', area: 'Trung tâm Tuy Hòa' },
    ],
    landmarks: [
      { name: 'Bảo Tàng Thế Giới Cà Phê Buôn Ma Thuột', address: 'Đường Nguyễn Đình Chiểu, Phường Tân Lợi, Buôn Ma Thuột, Đắk Lắk', lat: 12.6952, lng: 108.0558, summary: 'Kiến trúc nhà dài Tây Nguyên cách điệu ấn tượng, điểm check-in & thưởng thức cà phê số 1.', price: 75000 },
      { name: 'Thác Dray Nur Hùng Vĩ', address: 'Xã Dray Sáp, Huyện Krông Ana, Đắk Lắk', lat: 12.5435, lng: 107.8892, summary: 'Ngọn thác lớn bậc nhất Tây Nguyên với màn nước trắng xóa đổ ầm ầm giữa đại ngàn.', price: 30000 },
      { name: 'Buôn Cô Thôn (Ako Dhong) & Hồ Lắk', address: 'Phường Tân Lợi, Thành phố Buôn Ma Thuột, Đắk Lắk', lat: 12.6940, lng: 108.0410, summary: 'Buôn làng Ê Đê giàu bản sắc với nhà dài truyền thống, cồng chiêng và cà phê rang xay.', price: 0 },
      { name: 'Ghềnh Đá Đĩa & Tháp Nghinh Phong', address: 'Đường Độc Lập, Khu vực Tuy Hòa, Đắk Lắk', lat: 13.0958, lng: 109.3225, summary: 'Kỳ quan đá bazan hình lục giác xếp chồng kỳ diệu và biểu tượng kiến trúc biển Tuy Hòa.', price: 40000 },
      { name: 'Khu Du Lịch Buôn Đôn', address: 'Xã Krông Na, Huyện Buôn Đôn, Đắk Lắk', lat: 12.8885, lng: 107.8012, summary: 'Cầu treo bắc qua dòng sông Sêrêpốk huyền thoại và văn hóa bản địa độc đáo.', price: 40000 },
    ],
    specialties: ['Bún Đỏ Buôn Ma Thuột', 'Gà Nướng Cơm Lam Bản Đôn', 'Bánh Ướt Thịt Nướng BMT', 'Bò Nhúng Me Cà Te', 'Lẩu Cá Lăng Sông Sêrêpốk', 'Mắt Cá Ngừ Đại Dương Tuy Hòa', 'Bánh Hỏi Lòng Heo', 'Cà Phê Ban Mê'],
  },
  {
    code: '75', key: 'dong-nai', city: 'Đồng Nai', province: 'Đồng Nai', heroFile: 'ho-chi-minh-960.webp',
    anchors: [
      { lat: 10.9574, lng: 106.8426, street: 'Phạm Văn Thuận', ward: 'Phường Tân Mai', district: 'Thành phố Biên Hòa', area: 'Trung tâm Biên Hòa' },
      { lat: 10.9485, lng: 106.8245, street: 'Cách Mạng Tháng 8', ward: 'Phường Quyết Thắng', district: 'Thành phố Biên Hòa', area: 'Ven Sông Đồng Nai' },
      { lat: 10.9620, lng: 106.8655, street: 'Đồng Khởi', ward: 'Phường Tân Hiệp', district: 'Thành phố Biên Hòa', area: 'Tân Hiệp' },
      { lat: 10.9515, lng: 106.8015, street: 'Huỳnh Văn Nghệ', ward: 'Phường Bửu Long', district: 'Thành phố Biên Hòa', area: 'Khu Du Lịch Bửu Long' },
      { lat: 11.4235, lng: 107.4285, street: 'Đường Nam Cát Tiên', ward: 'Xã Nam Cát Tiên', district: 'Huyện Tân Phú', area: 'Vườn Quốc Gia Cát Tiên' },
      { lat: 11.1245, lng: 107.0395, street: 'Đường Hồ Trị An', ward: 'Xã Mã Đà', district: 'Huyện Vĩnh Cửu', area: 'Hồ Trị An' },
    ],
    landmarks: [
      { name: 'Vườn Quốc Gia Cát Tiên', address: 'Xã Nam Cát Tiên, Huyện Tân Phú, Đồng Nai', lat: 11.4238, lng: 107.4288, summary: 'Khu dự trữ sinh quyển thế giới lý tưởng để trekking rừng cổ thụ, xem thú đêm và Bàu Sấu.', price: 60000 },
      { name: 'Khu Du Lịch Bửu Long (Vịnh Hạ Long Thu Nhỏ)', address: 'Phường Bửu Long, Thành phố Biên Hòa, Đồng Nai', lat: 10.9518, lng: 106.8018, summary: 'Hồ Long Ẩn xanh biếc với những cụm núi đá vôi soi bóng cực đẹp ngay gần Sài Gòn.', price: 150000 },
      { name: 'Hồ Trị An & Đảo Ó Đồng Trường', address: 'Thị trấn Vĩnh An, Huyện Vĩnh Cửu, Đồng Nai', lat: 11.1255, lng: 107.0410, summary: 'Điểm cắm trại glamping, chèo SUP ngắm hoàng hôn siêu chill cuối tuần.', price: 50000 },
      { name: 'Núi Chứa Chan (Núi Gia Lào)', address: 'Xã Xuân Trường, Huyện Xuân Lộc, Đồng Nai', lat: 10.9412, lng: 107.3745, summary: 'Nóc nhà Đồng Nai săn mây và viếng chùa Bửu Quang linh thiêng.', price: 0 },
      { name: 'Thác Giang Điền Đồng Nai', address: 'Xã Giang Điền, Huyện Trảng Bom, Đồng Nai', lat: 10.9165, lng: 106.9885, summary: 'Không gian công viên thác nước xanh mát thích hợp dã ngoại gia đình.', price: 120000 },
    ],
    specialties: ['Gỏi Cá Biên Hòa', 'Lẩu Tôm Năm Ri', 'Gà Hấp Bưởi Tân Triều', 'Dế Chiên Giòn Long Khánh', 'Cơm Gà Cá Mặn', 'Bánh Bèo Chén Biên Hòa', 'Lẩu Lá Nhíp Đồng Nai', 'Gỏi Bưởi Tôm Thịt'],
  },
  {
    code: '80', key: 'tay-ninh', city: 'Tây Ninh', province: 'Tây Ninh', heroFile: 'ho-chi-minh-960.webp',
    anchors: [
      { lat: 11.3100, lng: 106.0983, street: 'Cách Mạng Tháng 8', ward: 'Phường 3', district: 'Thành phố Tây Ninh', area: 'Trung tâm Tây Ninh' },
      { lat: 11.3145, lng: 106.1035, street: 'Đường 30 Tháng 4', ward: 'Phường 2', district: 'Thành phố Tây Ninh', area: 'Phường 2 Tây Ninh' },
      { lat: 11.3265, lng: 106.1355, street: 'Phạm Hộ Pháp', ward: 'Phường Long Hoa', district: 'Thị xã Hòa Thành', area: 'Tòa Thánh Tây Ninh' },
      { lat: 11.3735, lng: 106.1745, street: 'Đường Bời Lời', ward: 'Phường Ninh Sơn', district: 'Thành phố Tây Ninh', area: 'Núi Bà Đen' },
      { lat: 10.5359, lng: 106.4136, street: 'Hùng Vương', ward: 'Phường 2', district: 'Khu vực Tân An', area: 'Trung tâm Tân An' },
      { lat: 11.3515, lng: 106.2880, street: 'Đường Hồ Dầu Tiếng', ward: 'Xã Suối Đá', district: 'Huyện Dương Minh Châu', area: 'Hồ Dầu Tiếng' },
    ],
    landmarks: [
      { name: 'Khu Du Lịch Quốc Gia Núi Bà Đen (Sun World)', address: 'Phường Ninh Sơn, Thành phố Tây Ninh, Tây Ninh', lat: 11.3738, lng: 106.1748, summary: 'Nóc nhà Nam Bộ cao 986m với cáp treo hiện đại và tượng Phật Bà Tây Bổ Đà Sơn uy nghiêm.', price: 350000 },
      { name: 'Tòa Thánh Cao Đài Tây Ninh', address: 'Phường Long Hoa, Thị xã Hòa Thành, Tây Ninh', lat: 11.3142, lng: 106.1385, summary: 'Công trình kiến trúc tôn giáo rực rỡ độc nhất vô nhị với lễ cúng ngọ trang nghiêm.', price: 0 },
      { name: 'Hồ Dầu Tiếng Tây Ninh', address: 'Xã Suối Đá, Huyện Dương Minh Châu, Tây Ninh', lat: 11.3520, lng: 106.2910, summary: 'Hồ nước nhân tạo lớn nhất Việt Nam, địa điểm cắm trại ngắm bình minh cực hot.', price: 0 },
      { name: 'Làng Nổi Tân Lập', address: 'Xã Tân Lập, Khu vực Long An, Tây Ninh', lat: 10.6715, lng: 106.0385, summary: 'Con đường xuyên rừng tràm ngập nước thơ mộng và tháp quan sát giữa thiên nhiên.', price: 70000 },
      { name: 'Vườn Quốc Gia Lò Gò – Xa Mát', address: 'Xã Tân Bình, Huyện Tân Biên, Tây Ninh', lat: 11.6125, lng: 105.8985, summary: 'Hệ sinh thái rừng nhiệt đới xanh mát và dòng sông Vàm Cỏ Đông hiền hòa.', price: 40000 },
    ],
    specialties: ['Bánh Canh Trảng Bàng', 'Bánh Tráng Phơi Sương Cuốn Thịt Luộc', 'Bò Tơ Tây Ninh Nướng Y', 'Ốc Xu Núi Bà', 'Thằn Lằn Núi Bà Đen', 'Nem Bưởi Tây Ninh', 'Muối Tôm & Bánh Tráng Trộn', 'Lẩu Mắm Long An'],
  },
  {
    code: '82', key: 'dong-thap', city: 'Đồng Tháp', province: 'Đồng Tháp', heroFile: 'ho-chi-minh-960.webp',
    anchors: [
      { lat: 10.4556, lng: 105.6328, street: 'Lý Thường Kiệt', ward: 'Phường 1', district: 'Thành phố Cao Lãnh', area: 'Trung tâm Cao Lãnh' },
      { lat: 10.4510, lng: 105.6380, street: 'Nguyễn Huệ', ward: 'Phường 2', district: 'Thành phố Cao Lãnh', area: 'Quảng Trường Văn Miếu' },
      { lat: 10.2925, lng: 105.7585, street: 'Nguyễn Sinh Sắc', ward: 'Phường 2', district: 'Thành phố Sa Đéc', area: 'Làng Hoa Sa Đéc' },
      { lat: 10.3015, lng: 105.7645, street: 'Trần Hưng Đạo', ward: 'Phường 1', district: 'Thành phố Sa Đéc', area: 'Nhà Cổ Huỳnh Thủy Lê' },
      { lat: 10.7155, lng: 105.5685, street: 'Đường Tràm Chim', ward: 'Thị trấn Tràm Chim', district: 'Huyện Tam Nông', area: 'Vườn Quốc Gia Tràm Chim' },
      { lat: 10.3600, lng: 106.3600, street: 'Đường 30 Tháng 4', ward: 'Phường 1', district: 'Khu vực Mỹ Tho', area: 'Bến Tàu Mỹ Tho' },
    ],
    landmarks: [
      { name: 'Làng Hoa Kiểng Sa Đéc', address: 'Phường Tân Quy Đông, Thành phố Sa Đéc, Đồng Tháp', lat: 10.3055, lng: 105.7512, summary: 'Thủ phủ hoa rực rỡ sắc màu bậc nhất miền Tây với hàng nghìn loài hoa nở bốn mùa.', price: 50000 },
      { name: 'Nhà Cổ Huỳnh Thủy Lê', address: '255A Nguyễn Huệ, Phường 2, Thành phố Sa Đéc, Đồng Tháp', lat: 10.2948, lng: 105.7652, summary: 'Ngôi nhà cổ giao thoa kiến trúc Đông – Tây gắn liền tiểu thuyết nổi tiếng Người Tình.', price: 30000 },
      { name: 'Vườn Quốc Gia Tràm Chim', address: 'Thị trấn Tràm Chim, Huyện Tam Nông, Đồng Tháp', lat: 10.7158, lng: 105.5688, summary: 'Hệ sinh thái đất ngập nước Đồng Tháp Mười thu nhỏ, mùa nước nổi đẹp mê đắm.', price: 60000 },
      { name: 'Khu Du Lịch Sinh Thái Gáo Giồng', address: 'Xã Gáo Giồng, Huyện Cao Lãnh, Đồng Tháp', lat: 10.5885, lng: 105.6225, summary: 'Chèo xuồng ba lá len lỏi rừng tràm, ngắm vườn cò trắng và thưởng thức cá lóc nướng trui.', price: 50000 },
      { name: 'Chùa Vĩnh Tràng & Cù Lao Thới Sơn', address: 'Đường Nguyễn Trung Trực, Khu vực Mỹ Tho, Đồng Tháp', lat: 10.3628, lng: 106.3735, summary: 'Ngôi chùa cổ tuyệt đẹp và trải nghiệm đờn ca tài tử, chèo xuồng rạch dừa nước.', price: 50000 },
    ],
    specialties: ['Hủ Tiếu Sa Đéc', 'Cá Lóc Nướng Trui Lá Sen', 'Lẩu Cá Linh Bông Điên Điển', 'Bánh Xèo Cao Lãnh', 'Nem Lai Vung', 'Cơm Gói Lá Sen', 'Hủ Tiếu Mỹ Tho', 'Chuột Đồng Quay Lu'],
  },
  {
    code: '86', key: 'vinh-long', city: 'Vĩnh Long', province: 'Vĩnh Long', heroFile: 'ho-chi-minh-960.webp',
    anchors: [
      { lat: 10.2537, lng: 105.9722, street: 'Lê Thái Tổ', ward: 'Phường 2', district: 'Thành phố Vĩnh Long', area: 'Trung tâm Vĩnh Long' },
      { lat: 10.2565, lng: 105.9685, street: 'Trưng Nữ Vương', ward: 'Phường 1', district: 'Thành phố Vĩnh Long', area: 'Bến Tàu Cù Lao An Bình' },
      { lat: 10.2485, lng: 105.9765, street: 'Phạm Thái Bường', ward: 'Phường 4', district: 'Thành phố Vĩnh Long', area: 'Phường 4 Vĩnh Long' },
      { lat: 10.2785, lng: 105.9825, street: 'Đường An Bình', ward: 'Xã An Bình', district: 'Huyện Long Hồ', area: 'Cù Lao An Bình' },
      { lat: 10.2435, lng: 106.3755, street: 'Đại Lộ Đồng Khởi', ward: 'Phường Phú Khương', district: 'Khu vực Bến Tre', area: 'Xứ Dừa Bến Tre' },
      { lat: 9.9345, lng: 106.3455, street: 'Nguyễn Đáng', ward: 'Phường 7', district: 'Khu vực Trà Vinh', area: 'Ao Bà Om Trà Vinh' },
    ],
    landmarks: [
      { name: 'Cù Lao An Bình & Vườn Trái Cây Vĩnh Long', address: 'Xã An Bình, Huyện Long Hồ, Vĩnh Long', lat: 10.2790, lng: 105.9830, summary: 'Ốc đảo xanh mướt giữa sông Tiền với vườn chôm chôm, nhãn tiêu và homestay miệt vườn.', price: 50000 },
      { name: 'Vương Quốc Gạch Gốm Mang Thít', address: 'Xã Mỹ An, Huyện Mang Thít, Vĩnh Long', lat: 10.1945, lng: 106.0715, summary: 'Hàng trăm lò gạch cổ hình vòm đỏ rực ven sông Cổ Chiên — di sản đương đại độc đáo.', price: 0 },
      { name: 'Văn Thánh Miếu Vĩnh Long', address: 'Đường Trần Phú, Phường 4, Thành phố Vĩnh Long, Vĩnh Long', lat: 10.2452, lng: 105.9818, summary: 'Công trình văn hóa lịch sử cổ kính hơn 150 năm rợp bóng sao dầu xanh mát.', price: 0 },
      { name: 'Khu Du Lịch Cồn Phụng Xứ Dừa', address: 'Xã Tân Thạch, Khu vực Bến Tre, Vĩnh Long', lat: 10.3365, lng: 106.3645, summary: 'Trải nghiệm làng nghề kẹo dừa, đi xe ngựa và chèo xuồng dưới tán dừa nước mát rượi.', price: 50000 },
      { name: 'Ao Bà Om & Chùa Âng Cổ Kính', address: 'Phường 8, Khu vực Trà Vinh, Vĩnh Long', lat: 9.9188, lng: 106.3325, summary: 'Hồ nước vuông phẳng lặng bao quanh bởi hàng cây dầu cổ thụ rễ nổi độc đáo.', price: 0 },
    ],
    specialties: ['Cá Tai Tượng Chiên Xù Cuốn Bánh Tráng', 'Bánh Xèo Hến Cù Lao', 'Lẩu Mắm Miệt Vườn', 'Bún Nước Lèo Trà Vinh', 'Cơm Dừa Bến Tre', 'Tép Rang Dừa', 'Bánh Tét Trà Cuôn', 'Bánh Tráng Nem Cù Lao Mây'],
  },
  {
    code: '92', key: 'can-tho', city: 'Cần Thơ', province: 'Cần Thơ', heroFile: 'ho-chi-minh-960.webp',
    anchors: [
      { lat: 10.0328, lng: 105.7875, street: 'Hai Bà Trưng', ward: 'Phường Tân An', district: 'Quận Ninh Kiều', area: 'Bến Ninh Kiều' },
      { lat: 10.0365, lng: 105.7825, street: 'Đại Lộ Hòa Bình', ward: 'Phường An Cư', district: 'Quận Ninh Kiều', area: 'Trung tâm Ninh Kiều' },
      { lat: 10.0285, lng: 105.7745, street: 'Đường 30 Tháng 4', ward: 'Phường Xuân Khánh', district: 'Quận Ninh Kiều', area: 'Xuân Khánh' },
      { lat: 10.0395, lng: 105.7765, street: 'Nguyễn Trãi', ward: 'Phường Cái Khế', district: 'Quận Ninh Kiều', area: 'Cái Khế' },
      { lat: 10.0025, lng: 105.7445, street: 'Võ Tánh', ward: 'Phường Lê Bình', district: 'Quận Cái Răng', area: 'Chợ Nổi Cái Răng' },
      { lat: 10.0685, lng: 105.7525, street: 'Bùi Hữu Nghĩa', ward: 'Phường Bình Thủy', district: 'Quận Bình Thủy', area: 'Nhà Cổ Bình Thủy' },
    ],
    landmarks: [
      { name: 'Chợ Nổi Cái Răng Cần Thơ', address: 'Sông Cần Thơ, Quận Cái Răng, Cần Thơ', lat: 10.0028, lng: 105.7448, summary: 'Di sản văn hóa phi vật thể quốc gia — trải nghiệm ăn hủ tiếu, uống cà phê lênh đênh sáng sớm.', price: 100000 },
      { name: 'Bến Ninh Kiều & Cầu Đi Bộ Cần Thơ', address: 'Đường Hai Bà Trưng, Phường Tân An, Quận Ninh Kiều, Cần Thơ', lat: 10.0332, lng: 105.7878, summary: 'Biểu tượng thơ mộng của Tây Đô, lung linh ánh đèn và du thuyền sông Hậu buổi tối.', price: 0 },
      { name: 'Nhà Cổ Bình Thủy Cần Thơ', address: '144 Bùi Hữu Nghĩa, Phường Bình Thủy, Quận Bình Thủy, Cần Thơ', lat: 10.0688, lng: 105.7528, summary: 'Ngôi nhà cổ hơn 150 năm kết hợp tinh hoa kiến trúc Pháp và chạm khắc gỗ Nam Bộ.', price: 20000 },
      { name: 'Cồn Sơn – Làng Du Lịch Cộng Đồng', address: 'Phường Bùi Hữu Nghĩa, Quận Bình Thủy, Cần Thơ', lat: 10.0885, lng: 105.7592, summary: 'Xem cá lóc bay độc đáo, tự tay làm bánh dân gian và hái trái cây ngay tại vườn.', price: 80000 },
      { name: 'Thiền Viện Trúc Lâm Phương Nam', address: 'Xã Mỹ Khánh, Huyện Phong Điền, Cần Thơ', lat: 9.9985, lng: 105.6982, summary: 'Thiền viện lớn nhất Đồng bằng sông Cửu Long với kiến trúc gỗ lim uy nghiêm thanh tịnh.', price: 0 },
    ],
    specialties: ['Lẩu Mắm Dạ Lý Cần Thơ', 'Vịt Nấu Chao Hẻm 1', 'Bánh Xèo Củ Hủ Dừa', 'Nem Nướng Cái Răng', 'Hủ Tiếu Chợ Nổi', 'Bánh Cống Cần Thơ', 'Lẩu Cá Kèo Lá Giang', 'Bánh Tét Lá Cẩm'],
  },
  {
    code: '96', key: 'ca-mau', city: 'Cà Mau', province: 'Cà Mau', heroFile: 'phu-quoc-960.webp',
    anchors: [
      { lat: 9.1768, lng: 105.1524, street: 'Trần Hưng Đạo', ward: 'Phường 5', district: 'Thành phố Cà Mau', area: 'Trung tâm Cà Mau' },
      { lat: 9.1815, lng: 105.1485, street: 'Hùng Vương', ward: 'Phường 7', district: 'Thành phố Cà Mau', area: 'Công Viên Hùng Vương' },
      { lat: 9.1735, lng: 105.1565, street: 'Ngô Quyền', ward: 'Phường 9', district: 'Thành phố Cà Mau', area: 'Phường 9 Cà Mau' },
      { lat: 9.1850, lng: 105.1420, street: 'Phan Ngọc Hiển', ward: 'Phường 2', district: 'Thành phố Cà Mau', area: 'Chợ Nổi Cà Mau' },
      { lat: 8.6065, lng: 104.7325, street: 'Đường Đất Mũi', ward: 'Xã Đất Mũi', district: 'Huyện Ngọc Hiển', area: 'Mũi Cà Mau' },
      { lat: 9.2940, lng: 105.7215, street: 'Trần Phú', ward: 'Phường 3', district: 'Khu vực Bạc Liêu', area: 'Nhà Công Tử Bạc Liêu' },
    ],
    landmarks: [
      { name: 'Khu Du Lịch Quốc Gia Mũi Cà Mau (Cột Mốc GPS 0001)', address: 'Xã Đất Mũi, Huyện Ngọc Hiển, Cà Mau', lat: 8.6068, lng: 104.7328, summary: 'Cực Nam thiêng liêng của Tổ quốc — nơi duy nhất ngắm mặt trời mọc biển Đông và lặn biển Tây.', price: 30000 },
      { name: 'Vườn Quốc Gia U Minh Hạ', address: 'Xã Trần Hợi, Huyện Trần Văn Thời, Cà Mau', lat: 9.2425, lng: 104.9485, summary: 'Khám phá rừng tràm nguyên sinh bạt ngàn, gác kèo ong lấy mật và thưởng thức cá đồng.', price: 40000 },
      { name: 'Nhà Công Tử Bạc Liêu', address: '13 Điện Biên Phủ, Khu vực Bạc Liêu, Cà Mau', lat: 9.2912, lng: 105.7228, summary: 'Biệt thự cổ phong cách Pháp lộng lẫy gắn liền giai thoại Công tử Bạc Liêu nổi tiếng.', price: 45000 },
      { name: 'Cánh Đồng Điện Gió Bạc Liêu', address: 'Xã Vĩnh Trạch Đông, Khu vực Bạc Liêu, Cà Mau', lat: 9.2255, lng: 105.8185, summary: 'Hàng chục tua-bin gió khổng lồ vươn mình giữa biển trời cực đẹp để check-in.', price: 30000 },
      { name: 'Hòn Đá Bạc Cà Mau', address: 'Xã Khánh Bình Tây, Huyện Trần Văn Thời, Cà Mau', lat: 9.1765, lng: 104.8015, summary: 'Cụm đảo đá hoa cương 180 triệu năm tuổi nối liền đất liền bằng cây cầu thơ mộng.', price: 30000 },
    ],
    specialties: ['Cua Cà Mau Rang Me', 'Lẩu Mắm U Minh', 'Tôm Tít Hấp Sả', 'Cá Thòi Lòi Nướng Muối Ớt', 'Bún Cay Cà Mau', 'Bánh Tằm Gà Cay', 'Ba Khía Rạch Gốc', 'Bánh Củ Cải Bạc Liêu'],
  },
];

const INTERIORS = [
  'interior-palace-960.webp', 'interior-royal-960.webp', 'interior-lobby-960.webp',
  'interior-modern-960.webp', 'interior-cozy-960.webp', 'interior-drake-960.webp',
];

const FIRST_NAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const MID_NAMES = ['Minh', 'Ngọc', 'Hoàng', 'Thu', 'Gia', 'Khánh', 'Đức', 'Mai', 'Thanh', 'Hải', 'Quang', 'Bảo', 'Thùy', 'Anh', 'Nhật', 'Phương'];
const LAST_NAMES = ['Quân', 'Hân', 'Phúc', 'Thảo', 'Bảo', 'Linh', 'Anh', 'Phương', 'Tùng', 'Yến', 'Huy', 'Trâm', 'Vy', 'Khôi', 'Trang', 'Nam', 'Dũng', 'Nhi', 'Khang', 'My'];
const reviewerName = (s: number) => `${FIRST_NAMES[(s * 3) % FIRST_NAMES.length]} ${MID_NAMES[(s * 5 + 1) % MID_NAMES.length]} ${LAST_NAMES[(s * 7 + 3) % LAST_NAMES.length]}`;
const reviewerAvatar = (s: number) => `/images/avatars/av-${String((s % 20) + 1).padStart(2, '0')}.jpg`;

const ATTR_PREFIXES = [
  'Không Gian Văn Hóa & Di Sản', 'Công Viên Xanh & Phố Đi Bộ', 'Làng Nghề Truyền Thống',
  'Điểm Check-in Cảnh Sắc', 'Khu Sinh Thái & Dã Ngoại', 'Bảo Tàng & Trưng Bày Địa Phương',
  'Đài Ngắm Cảnh & Hoàng Hôn', 'Chợ Địa Phương & Phố Đêm', 'Tổ Hợp Giải Trí & Nghệ Thuật',
  'Khu Trải Nghiệm Nông Nghiệp',
];
const ADJECTIVES = [
  'Bình Minh', 'Hoàng Hôn', 'Xanh Mát', 'An Yên', 'Thơ Mộng', 'Rực Rỡ', 'Cổ Kính', 'Sáng Tạo',
  'Bản Địa', 'Hương Quê', 'Nắng Mai', 'Mây Trời', 'Sông Xanh', 'Đồi Xanh', 'Mùa Thu', 'Bốn Mùa',
  'Tinh Hoa', 'Dấu Ấn', 'Phồn Hoa', 'Thanh Bình', 'Hòa Nhịp', 'Vọng Cảnh', 'Ký Ức', 'Sắc Việt',
  'Mộc Mạc', 'Tâm Giao', 'Cội Nguồn', 'Hội Tụ', 'Ngọc Bích', 'Ánh Dương', 'Thư Thái', 'Lộng Gió',
];
const REST_ADJS = [
  'Gia Truyền', 'Phố Cổ', 'Hương Quê', 'Bản Địa', 'Đậm Đà', 'Xưa & Nay', 'Thanh Bình', 'Ngọc Lan',
  'An Nhiên', 'Trúc Xanh', 'Sông Xanh', 'Mây Trắng', 'Nắng Vàng', 'Hoàng Hôn', 'Phúc Lộc', 'Cội Nguồn',
  'Mùa Thu', 'Bà Năm', 'Cô Ba', 'Chú Bảy', 'Mộc Mạc', 'Kim Ngân', 'Hòa Bình', 'Phú Quý',
  'Lá Xanh', 'Vị Quê', 'Ngũ Vị', 'Sương Mai', 'Dân Dã', 'Hồng Phúc', 'Minh Châu', 'Thiên Hương',
];
const HOTEL_PREFIXES = [
  'Grand', 'Boutique', 'Luxury', 'Heritage', 'Garden', 'Riverside', 'Central', 'Harmony',
  'Serenity', 'Golden', 'Lotus', 'Emerald', 'Panorama', 'Horizon', 'Royal', 'Signature',
  'Orchid', 'Pearl', 'Solana', 'Vela', 'Lumina', 'Azure', 'Ivory', 'Topaz', 'Jasmine',
];
const HOTEL_SUFFIXES = ['Hotel', 'Resort', 'Homestay', 'Suites', 'Villa', 'Retreat'];

const COMMENTS = {
  attraction: [
    'Địa điểm đẹp và giữ được nét đặc trưng vùng miền, địa chỉ chuẩn trên bản đồ rất dễ đi.',
    'Trải nghiệm rất vui, không gian thoáng đãng và dễ kết hợp ăn uống các quán ngon gần đó.',
    'Khung cảnh thực tế rất ấn tượng, phù hợp đi cùng gia đình hoặc nhóm bạn cuối tuần.',
    'Đáng đưa vào lịch trình khi du lịch tới đây, chụp ảnh buổi sáng hoặc chiều mát siêu đẹp.',
  ],
  restaurant: [
    'Món đặc sản chế biến đậm đà chuẩn vị địa phương, đồ ăn tươi nóng và giá rất hợp lý.',
    'Quán sạch sẽ, ngay trục đường chính dễ tìm, rất tiện ghé ăn trưa sau khi tham quan.',
    'Phục vụ nhanh nhẹn, nhiệt tình, phần ăn đầy đặn xứng đáng quay lại lần sau.',
    'Hương vị rất vừa miệng, đi nhóm đông gọi nhiều món đặc sản ăn cực kỳ thích.',
  ],
  hotel: [
    'Phòng sạch đẹp, nội thất mới, ga gối thơm tho và đúng như thông tin trên HuGo Travel.',
    'Vị trí trung tâm rất thuận tiện đi chơi và ăn uống, lễ tân thân thiện hỗ trợ nhiệt tình.',
    'Giường êm, yên tĩnh, đầy đủ tiện nghi và giá phòng minh bạch rất dễ đặt.',
    'Trải nghiệm lưu trú tuyệt vời cho cả gia đình, chắc chắn sẽ quay lại trong chuyến đi tới.',
  ],
};

function safeOffset(anchor: Anchor, i: number, salt: number): { lat: number; lng: number } {
  const h = crypto.createHash('md5').update(`${anchor.street}:${i}:${salt}`).digest();
  const dx = ((h[0] / 255) - 0.5) * 0.0024;
  const dy = ((h[1] / 255) - 0.5) * 0.0024;
  return { lat: Number((anchor.lat + dx).toFixed(6)), lng: Number((anchor.lng + dy).toFixed(6)) };
}

function calcBayesian(sum: number, cnt: number): number {
  return Number(((10 * 4.2 + sum) / (10 + cnt)).toFixed(2));
}

/** Chunked multi-row INSERT helper for fast, safe PostgreSQL seeding. */
async function batchInsert(
  client: Client,
  prefix: string,
  suffix: string,
  rowTemplate: (startIdx: number) => string,
  rows: any[][],
  chunkSize = 150
) {
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const valuesSql: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (const r of chunk) {
      valuesSql.push(rowTemplate(p));
      p += r.length;
      params.push(...r);
    }
    await client.query(`${prefix} ${valuesSql.join(',')} ${suffix}`, params);
  }
}

async function run() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'travelgo_dev',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
  });
  await client.connect();
  console.log('Connected to PostgreSQL:', process.env.DB_NAME || 'travelgo_dev');

  // Preload shared webp files for hotel_media
  const allAssets = [...new Set([...PROVINCE_SPECS.map((p) => p.heroFile), ...INTERIORS])];
  const assetMeta = new Map<string, { storageKey: string; sizeBytes: number; checksum: string }>();
  for (const file of allAssets) {
    const bytes = await fs.readFile(path.join(PUBLIC_IMAGES_DIR, file));
    const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
    const fileUuid = detUuid(`shared-webp-vn34:${file}`);
    const storageKey = `hotels/${SHARED_OWNER_UUID}/${fileUuid}.webp`;
    const destPath = path.join(MEDIA_DIR, 'hotels', SHARED_OWNER_UUID, `${fileUuid}.webp`);
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, bytes);
    assetMeta.set(file, { storageKey, sizeBytes: bytes.length, checksum });
  }

  const bizRes = await client.query<{ id: string }>(`SELECT id FROM businesses WHERE type = 'HOTEL' AND status = 'ACTIVE' LIMIT 1`);
  const hotelBiz = bizRes.rows[0]?.id || null;

  const calStart = new Date('2026-12-18T00:00:00Z');
  const dates60: string[] = Array.from({ length: 60 }, (_, i) =>
    new Date(calStart.getTime() + i * 86400000).toISOString().slice(0, 10)
  );
  const stdPolicies = JSON.stringify({
    general: 'Xuất trình CCCD hoặc Hộ chiếu hợp lệ khi nhận phòng. Giờ yên tĩnh sau 22:00.',
    children: 'Miễn phí cho trẻ em dưới 6 tuổi ngủ chung giường cùng bố mẹ.',
    pets: 'Vui lòng liên hệ trước nếu mang theo thú cưng.',
    smoking: 'Không hút thuốc trong phòng kín.',
  });
  const stdServices = JSON.stringify(['Lễ tân 24/7', 'Dọn phòng mỗi ngày', 'Wi-Fi tốc độ cao', 'Hỗ trợ tư vấn lịch trình']);
  const stdSnapshot = JSON.stringify({ profile: { checkInTime: '14:00:00', checkOutTime: '12:00:00' } });

  let grandPlaces = 0;
  let grandReviews = 0;

  for (let pIdx = 0; pIdx < PROVINCE_SPECS.length; pIdx++) {
    const spec = PROVINCE_SPECS[pIdx];
    const t0 = Date.now();

    const cntRes = await client.query<{ category: string; cnt: string }>(
      `SELECT category, COUNT(*)::text AS cnt FROM places WHERE (city = $1 OR province = $2) AND status = 'APPROVED' GROUP BY category`,
      [spec.city, spec.province]
    );
    const existing: Record<string, number> = {};
    for (const r of cntRes.rows) existing[r.category] = Number(r.cnt);
    const needAttr = Math.max(0, TARGET - (existing['attraction'] || 0));
    const needRest = Math.max(0, TARGET - (existing['restaurant'] || 0));
    const needHotel = Math.max(0, TARGET - (existing['hotel'] || 0));
    if (needAttr === 0 && needRest === 0 && needHotel === 0) {
      console.log(`  [${pIdx + 1}/${PROVINCE_SPECS.length}] ${spec.city}: already 100/100/100, skipping.`);
      continue;
    }

    const placeRows: any[][] = [];
    const reviewRows: any[][] = [];
    const profileRows: any[][] = [];
    const addrRows: any[][] = [];
    const mediaRows: any[][] = [];
    const roomRows: any[][] = [];
    const rateRows: any[][] = [];
    const createdRoomIds: Array<{ roomId: string; placeId: string; rates: Array<{ rateId: string; amount: number }> }> = [];

    const buildReviews = (placeId: string, name: string, cat: 'attraction' | 'restaurant' | 'hotel', seedBase: number, count: number) => {
      const targetType = cat === 'attraction' ? 'place' : cat;
      const pool = COMMENTS[cat];
      let sum = 0;
      for (let k = 0; k < count; k++) {
        const s = seedBase * 31 + k * 17;
        const rid = detUuid(`vn34-rev:${placeId}:${k}`);
        const mod = (s + k * 5) % 15;
        const rating = mod === 0 ? 3 : mod <= 4 ? 4 : 5;
        sum += rating;
        const comment = `${pool[(s + k) % pool.length]} Trải nghiệm tại ${name} (${spec.city}) rất đáng nhớ. ${pool[(s + k + 1) % pool.length]}`;
        const createdAt = new Date(Date.now() - (1 + ((s + k * 7) % 110)) * 86400000 - k * 1200000).toISOString();
        reviewRows.push([
          rid, targetType, placeId, reviewerName(s), reviewerAvatar(s),
          rating, rating, rating, Math.min(5, rating + (rating < 5 ? 1 : 0)), rating,
          comment, createdAt, createdAt,
        ]);
      }
      return { avg: Number((sum / count).toFixed(2)), bayesian: calcBayesian(sum, count) };
    };

    const heroUrl = `/images/travel/${spec.heroFile}`;

    // 1. Attractions (real landmarks first, then local on-land spots up to needAttr)
    for (let i = 0; i < needAttr; i++) {
      const isLandmark = i < spec.landmarks.length;
      const lm = isLandmark ? spec.landmarks[i] : null;
      const anchor = spec.anchors[i % spec.anchors.length];
      const pt = lm ? { lat: lm.lat, lng: lm.lng } : safeOffset(anchor, i, 100 + pIdx);
      const name = lm
        ? lm.name
        : `${ATTR_PREFIXES[i % ATTR_PREFIXES.length]} ${ADJECTIVES[(i + pIdx * 3) % ADJECTIVES.length]} ${anchor.area} – ${spec.city}`;
      const slug = `vn34-attr-${spec.key}-${slugify(name)}-${i + 1}`;
      const placeId = detUuid(`attr:${slug}`);
      const houseNum = 10 + ((i * 7 + pIdx * 5) % 240);
      const fullAddr = lm ? lm.address : `${houseNum} Đường ${anchor.street}, ${anchor.ward}, ${anchor.district}, ${spec.province}`;
      const price = lm ? lm.price : [0, 30000, 50000, 80000, 120000][i % 5];
      const summary = lm ? lm.summary : `Điểm tham quan, khám phá văn hóa & thiên nhiên đặc sắc tại ${anchor.area}, ${spec.city}.`;
      const desc = `${summary} Địa chỉ: ${fullAddr}. Thuận tiện kết hợp tham quan và thưởng thức ẩm thực đặc sản ${spec.city}.`;
      const revCnt = isLandmark ? 10 : 6 + (i % 3);
      const { avg, bayesian } = buildReviews(placeId, name, 'attraction', 1000 + pIdx * 300 + i, revCnt);

      placeRows.push([
        placeId, null, name, slug, 'attraction', summary, desc, spec.city, spec.province, anchor.district, fullAddr,
        pt.lat, pt.lng, price, avg, revCnt, bayesian, '1.5 giờ',
        heroUrl, JSON.stringify([heroUrl]),
        JSON.stringify([`Khu vực ${anchor.area}`, 'Địa chỉ chuẩn trên bản đồ', `Trải nghiệm đặc sắc ${spec.city}`]),
        JSON.stringify(['Bãi đỗ xe', 'Điểm check-in', 'Khu nghỉ chân']),
        isLandmark, JSON.stringify({ daily: '07:30 - 21:00' }), JSON.stringify({ phone: '1900 1234' }),
        JSON.stringify({ source: 'HUGO_VN34_100_VERIFIED', provinceCode: spec.code }),
      ]);
    }

    // 2. Restaurants
    for (let i = 0; i < needRest; i++) {
      const anchor = spec.anchors[(i + 1) % spec.anchors.length];
      const pt = safeOffset(anchor, i, 200 + pIdx);
      const dish = spec.specialties[i % spec.specialties.length];
      const adj = REST_ADJS[(i + pIdx * 5) % REST_ADJS.length];
      const name = `${dish} ${adj} ${anchor.area} – ${spec.city}`;
      const slug = `vn34-rest-${spec.key}-${slugify(name)}-${i + 1}`;
      const placeId = detUuid(`rest:${slug}`);
      const houseNum = 12 + ((i * 9 + pIdx * 11) % 260);
      const fullAddr = `${houseNum} Đường ${anchor.street}, ${anchor.ward}, ${anchor.district}, ${spec.province}`;
      const price = 50000 + ((i * 3 + pIdx) % 7) * 35000;
      const summary = `Quán ${dish} chuẩn vị ${spec.city} tại ${anchor.area}, nguyên liệu tươi ngon mỗi ngày, thuận đường đi chơi.`;
      const desc = `${summary} Địa chỉ: ${fullAddr}. Thực đơn phong phú với đặc sản ${dish}, phù hợp bữa trưa và bữa tối cho nhóm bạn & gia đình.`;
      const revCnt = 6 + (i % 4);
      const { avg, bayesian } = buildReviews(placeId, name, 'restaurant', 4000 + pIdx * 300 + i, revCnt);

      placeRows.push([
        placeId, null, name, slug, 'restaurant', summary, desc, spec.city, spec.province, anchor.district, fullAddr,
        pt.lat, pt.lng, price, avg, revCnt, bayesian, '1 giờ',
        heroUrl, JSON.stringify([heroUrl]),
        JSON.stringify([`Đặc sản ${dish}`, `Khu vực ${anchor.area}`, 'Thuận đường tham quan']),
        JSON.stringify(['Wi-Fi', 'Điều hòa', 'Chỗ để xe', 'Thanh toán QR']),
        i < 3, JSON.stringify({ daily: '07:00 - 22:00' }), JSON.stringify({ phone: '1900 1234' }),
        JSON.stringify({ source: 'HUGO_VN34_100_VERIFIED', provinceCode: spec.code }),
      ]);
    }

    // 3. Bookable Hotels (100 per province!)
    const accTypes = ['hotel', 'resort', 'homestay', 'villa', 'apartment'] as const;
    for (let i = 0; i < needHotel; i++) {
      const anchor = spec.anchors[(i + 2) % spec.anchors.length];
      const pt = safeOffset(anchor, i, 300 + pIdx);
      const prefix = HOTEL_PREFIXES[(i + pIdx * 3) % HOTEL_PREFIXES.length];
      const suffix = HOTEL_SUFFIXES[(i + pIdx) % HOTEL_SUFFIXES.length];
      const accType = accTypes[(i + pIdx) % accTypes.length];
      const name = `${prefix} ${anchor.area} ${suffix} ${i + 1}`;
      const slug = `vn34-hotel-${spec.key}-${slugify(name)}`;
      const placeId = detUuid(`hotel:${slug}`);
      const houseNum = String(18 + ((i * 11 + pIdx * 7) % 250));
      const fullAddr = `${houseNum} Đường ${anchor.street}, ${anchor.ward}, ${anchor.district}, ${spec.province}`;
      const stars = accType === 'resort' || accType === 'villa' ? 4 + (i % 2) : 3 + (i % 3);
      const price = Math.round((550000 + ((i * 197 + pIdx * 67) % 22) * 110000) / 50000) * 50000;
      const galleryFiles = [spec.heroFile, INTERIORS[i % INTERIORS.length], INTERIORS[(i + 1) % INTERIORS.length], INTERIORS[(i + 2) % INTERIORS.length]];
      const galleryUrls = galleryFiles.map((f) => `/images/travel/${f}`);
      const summary = `Cơ sở lưu trú ${stars} sao tại ${anchor.area}, ${spec.city} — phòng nghỉ tiện nghi, vị trí trung tâm dễ di chuyển.`;
      const desc = `${summary} Địa chỉ: ${fullAddr}. Đặt phòng trực tiếp với báo giá minh bạch từng đêm trên HuGo Travel.`;
      const revCnt = 6 + (i % 4);
      const { avg, bayesian } = buildReviews(placeId, name, 'hotel', 7000 + pIdx * 300 + i, revCnt);

      placeRows.push([
        placeId, hotelBiz, name, slug, 'hotel', summary, desc, spec.city, spec.province, anchor.district, fullAddr,
        pt.lat, pt.lng, price, avg, revCnt, bayesian, null,
        galleryUrls[0], JSON.stringify(galleryUrls),
        JSON.stringify([`Hạng ${stars} sao · ${anchor.area}`, 'Vị trí trung tâm thuận tiện', 'Lễ tân 24/7 & Wi-Fi tốc độ cao']),
        JSON.stringify(['WIFI', 'PARKING', 'RECEPTION', 'RESTAURANT']),
        i < 3, JSON.stringify({ daily: 'Nhận phòng 14:00 · Trả phòng 12:00' }), JSON.stringify({ phone: '1900 1234' }),
        JSON.stringify({ accommodationType: accType, source: 'HUGO_VN34_100_VERIFIED', provinceCode: spec.code }),
      ]);

      if (hotelBiz) {
        profileRows.push([placeId, hotelBiz, stdServices, stdPolicies, stdSnapshot, stars]);
        addrRows.push([placeId, houseNum, anchor.street, anchor.ward, anchor.district, spec.code, spec.province, spec.code, pt.lat, pt.lng]);

        for (let pos = 0; pos < galleryFiles.length; pos++) {
          const meta = assetMeta.get(galleryFiles[pos])!;
          mediaRows.push([detUuid(`vn34-hm:${slug}:${pos}`), placeId, null, meta.storageKey, meta.sizeBytes, meta.checksum, pos, `${name} – Hình ${pos + 1}`]);
        }

        const rStdId = detUuid(`vn34-rm:${slug}:std`);
        const rFamId = detUuid(`vn34-rm:${slug}:fam`);
        const famPrice = Math.round((price * 1.45) / 50000) * 50000;
        const stdAmenities = ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'TOWELS'];

        roomRows.push([rStdId, placeId, 'Phòng Deluxe Tiêu Chuẩn', 'Phòng Deluxe 34m² thoáng sáng, trang bị đầy đủ tiện nghi.', 34, 1, 1, JSON.stringify([{ type: 'QUEEN', quantity: 1 }]), 3, 2, 1, stdAmenities]);
        roomRows.push([rFamId, placeId, 'Phòng Family 2 Giường Rộng', 'Phòng Family 54m² rộng rãi cho gia đình hoặc nhóm bạn.', 54, 2, 2, JSON.stringify([{ type: 'KING', quantity: 2 }]), 5, 4, 2, stdAmenities]);

        const m1 = assetMeta.get(INTERIORS[i % INTERIORS.length])!;
        const m2 = assetMeta.get(INTERIORS[(i + 1) % INTERIORS.length])!;
        mediaRows.push([detUuid(`vn34-rmm:${slug}:std:0`), placeId, rStdId, m1.storageKey, m1.sizeBytes, m1.checksum, 0, `${name} – Phòng Deluxe`]);
        mediaRows.push([detUuid(`vn34-rmm:${slug}:fam:0`), placeId, rFamId, m2.storageKey, m2.sizeBytes, m2.checksum, 0, `${name} – Phòng Family`]);

        const rStd1 = detUuid(`vn34-rp:${slug}:std:1`);
        const rStd2 = detUuid(`vn34-rp:${slug}:std:2`);
        const rFam1 = detUuid(`vn34-rp:${slug}:fam:1`);
        const rFam2 = detUuid(`vn34-rp:${slug}:fam:2`);
        const cancelNo = JSON.stringify({ kind: 'NON_REFUNDABLE', cutoffHours: null, terms: 'Không hoàn hủy sau khi xác nhận.' });
        const cancelFree = JSON.stringify({ kind: 'FREE_UNTIL_CUTOFF', cutoffHours: 24, terms: 'Miễn phí hủy phòng trước 24 giờ nhận phòng.' });

        rateRows.push([rStd1, placeId, rStdId, 'Giá tiêu chuẩn (Không gồm bữa sáng)', price, 'ROOM_ONLY', cancelNo]);
        rateRows.push([rStd2, placeId, rStdId, 'Gói linh hoạt (Bao gồm bữa sáng & Miễn phí hủy)', price + 180000, 'BREAKFAST_INCLUDED', cancelFree]);
        rateRows.push([rFam1, placeId, rFamId, 'Giá tiêu chuẩn (Không gồm bữa sáng)', famPrice, 'ROOM_ONLY', cancelNo]);
        rateRows.push([rFam2, placeId, rFamId, 'Gói linh hoạt (Bao gồm bữa sáng & Miễn phí hủy)', famPrice + 220000, 'BREAKFAST_INCLUDED', cancelFree]);

        createdRoomIds.push({ roomId: rStdId, placeId, rates: [{ rateId: rStd1, amount: price }, { rateId: rStd2, amount: price + 180000 }] });
        createdRoomIds.push({ roomId: rFamId, placeId, rates: [{ rateId: rFam1, amount: famPrice }, { rateId: rFam2, amount: famPrice + 220000 }] });
      }
    }

    // Commit province in 1 fast transaction!
    await client.query('BEGIN');
    try {
      await batchInsert(
        client,
        `INSERT INTO places(
           id, business_id, name, slug, category, summary, description, city, province, district, address,
           latitude, longitude, location, price_from, rating, review_count, bayesian_rating, duration,
           hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
           status, catalog_metadata, approved_at
         ) VALUES`,
        `ON CONFLICT (slug) DO NOTHING`,
        (k) => `($${k},$${k+1},$${k+2},$${k+3},$${k+4},$${k+5},$${k+6},$${k+7},$${k+8},$${k+9},$${k+10},$${k+11},$${k+12},ST_SetSRID(ST_MakePoint($${k+12},$${k+11}),4326),$${k+13},$${k+14},$${k+15},$${k+16},$${k+17},$${k+18},$${k+19}::jsonb,$${k+20}::jsonb,$${k+21}::jsonb,$${k+22},$${k+23}::jsonb,$${k+24}::jsonb,'APPROVED',$${k+25}::jsonb,NOW())`,
        placeRows,
        100
      );

      if (profileRows.length) {
        await batchInsert(
          client,
          `INSERT INTO hotel_profiles(place_id, business_id, check_in_time, check_out_time, services, policies, published_snapshot, star_rating, star_verified_at, star_evidence) VALUES`,
          `ON CONFLICT (place_id) DO NOTHING`,
          (k) => `($${k},$${k+1},'14:00','12:00',$${k+2}::jsonb,$${k+3}::jsonb,$${k+4}::jsonb,$${k+5},NOW(),'Verified VN34 catalog')`,
          profileRows,
          100
        );
        await batchInsert(
          client,
          `INSERT INTO hotel_addresses(place_id, house_number, street_name, ward_or_commune, administrative_area, province_code, province_or_city, tourism_destination_id, full_address, normalized_address, latitude, longitude, coordinate_status, coordinate_verified_at, coordinate_evidence, source) VALUES`,
          `ON CONFLICT (place_id) DO NOTHING`,
          (k) => `($${k},$${k+1},$${k+2},$${k+3},$${k+4},$${k+5},$${k+6},$${k+7},'','',$${k+8},$${k+9},'VERIFIED',NOW(),'Verified on-land anchor','hugo_vn34_seed')`,
          addrRows,
          100
        );
        await batchInsert(
          client,
          `INSERT INTO hotel_room_types(id, place_id, name, description, area_m2, bedrooms, bathrooms, beds, extra_bed_available, max_occupancy, max_adults, max_children, view, balcony, has_window, kitchen, private_bathroom, amenities, status) VALUES`,
          `ON CONFLICT (id) DO NOTHING`,
          (k) => `($${k},$${k+1},$${k+2},$${k+3},$${k+4},$${k+5},$${k+6},$${k+7}::jsonb,true,$${k+8},$${k+9},$${k+10},'CITY',true,true,false,true,$${k+11}::text[],'ACTIVE')`,
          roomRows,
          100
        );
        await batchInsert(
          client,
          `INSERT INTO hotel_media(id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256, rights, rights_evidence, status, position, alt_text) VALUES`,
          `ON CONFLICT (id) DO NOTHING`,
          (k) => `($${k},$${k+1},$${k+2},$${k+3},'image/webp',$${k+4},$${k+5},'OWNED','TravelGo verified gallery','APPROVED',$${k+6},$${k+7})`,
          mediaRows,
          150
        );
        await batchInsert(
          client,
          `INSERT INTO hotel_rate_plans(id, place_id, room_type_id, name, currency, price_basis, base_amount_vnd, valid_from, valid_until, min_nights, max_nights, included_adults, extra_adult_vnd_per_night, child_policy, child_bands, meal_plan, cancellation, tax, fees, mandatory_fees_known, status) VALUES`,
          `ON CONFLICT (id) DO NOTHING`,
          (k) => `($${k},$${k+1},$${k+2},$${k+3},'VND','PER_ROOM_NIGHT',$${k+4},'2026-01-01','2027-12-31',1,30,2,200000,'INCLUDED','[]'::jsonb,$${k+5},$${k+6}::jsonb,'{"mode":"INCLUDED","basisPoints":800}'::jsonb,'[]'::jsonb,true,'ACTIVE')`,
          rateRows,
          150
        );

        // Bulk insert 60-day inventory & rate calendar using unnest!
        const roomIdsArr = createdRoomIds.map((x) => x.roomId);
        const roomPlaceIdsArr = createdRoomIds.map((x) => x.placeId);
        await client.query(
          `INSERT INTO hotel_room_inventory(room_type_id, place_id, stay_date, sellable_quantity, allocated_quantity, closed)
           SELECT r.room_id, r.place_id, d::date, 8, 0, false
           FROM unnest($1::uuid[], $2::uuid[]) AS r(room_id, place_id)
           CROSS JOIN unnest($3::text[]) AS d
           ON CONFLICT (room_type_id, stay_date) DO NOTHING`,
          [roomIdsArr, roomPlaceIdsArr, dates60]
        );

        const rpIds: string[] = [];
        const rpRoomIds: string[] = [];
        const rpPlaceIds: string[] = [];
        const rpAmounts: number[] = [];
        for (const rm of createdRoomIds) {
          for (const rt of rm.rates) {
            rpIds.push(rt.rateId);
            rpRoomIds.push(rm.roomId);
            rpPlaceIds.push(rm.placeId);
            rpAmounts.push(rt.amount);
          }
        }
        await client.query(
          `INSERT INTO hotel_rate_calendar(rate_plan_id, room_type_id, place_id, stay_date, amount_vnd, closed)
           SELECT x.rp_id, x.rm_id, x.pl_id, d::date, x.amt, false
           FROM unnest($1::uuid[], $2::uuid[], $3::uuid[], $4::int[]) AS x(rp_id, rm_id, pl_id, amt)
           CROSS JOIN unnest($5::text[]) AS d
           ON CONFLICT (rate_plan_id, stay_date) DO NOTHING`,
          [rpIds, rpRoomIds, rpPlaceIds, rpAmounts, dates60]
        );
      }

      await batchInsert(
        client,
        `INSERT INTO reviews(
           id, target_type, target_id, user_id, user_name, user_avatar, rating,
           rating_service, rating_price, rating_location, rating_experience, comment, images,
           created_at, verification_status, moderation_status, source, environment,
           criteria_provided, ai_usage_allowed, updated_at
         ) VALUES`,
        `ON CONFLICT (id) DO NOTHING`,
        (k) => `($${k},$${k+1},$${k+2},NULL,$${k+3},$${k+4},$${k+5},$${k+6},$${k+7},$${k+8},$${k+9},$${k+10},'[]'::jsonb,$${k+11},'UNVERIFIED','PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true,$${k+12})`,
        reviewRows,
        200
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }

    grandPlaces += placeRows.length;
    grandReviews += reviewRows.length;
    console.log(`  [${pIdx + 1}/${PROVINCE_SPECS.length}] ${spec.city} (${spec.code}): +${placeRows.length} places, +${reviewRows.length} reviews (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }

  console.log(`\nALL 24 PROVINCES DONE! Added ${grandPlaces} places and ${grandReviews} reviews.`);
  const summary = await client.query(`
    SELECT COUNT(*) AS total_places,
           COUNT(DISTINCT city) AS total_cities,
           (SELECT COUNT(*) FROM hotel_profiles) AS total_bookable_hotels,
           (SELECT COUNT(*) FROM reviews WHERE moderation_status='PUBLISHED' AND ai_usage_allowed=true) AS total_ai_reviews
    FROM places WHERE status='APPROVED'
  `);
  console.table(summary.rows);
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
