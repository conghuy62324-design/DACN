import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

type Slot = {
  time: string;
  period: 'Sáng' | 'Trưa' | 'Chiều' | 'Tối';
  title: string;
  detail: string;
  location: string;
};

type RichDay = {
  day: number;
  title: string;
  description: string;
  places: string[];
  schedule: Slot[];
};

const RICH_ITINERARIES: Record<string, RichDay[]> = {
  'sapa-fansipan-ban-cat-cat-3n2d': [
    {
      day: 1,
      title: 'Hà Nội – Thị xã Sa Pa – Bản Cát Cát – Nhà Thờ Đá',
      description: 'Hành trình xuyên cao tốc Nội Bài – Lào Cai lên phố núi sương mù, khám phá văn hóa người H’Mông cổ tại Bản Cát Cát, thưởng thức đồ nướng Tây Bắc bên quảng trường Nhà Thờ Đá.',
      places: ['Thị xã Sa Pa', 'Bản Cát Cát', 'Thác Tiên Sa', 'Cầu Si & Cối xay nước', 'Nhà Thờ Đá Sa Pa', 'Chợ Đêm Sa Pa'],
      schedule: [
        { time: '06:30', period: 'Sáng', title: 'Khởi hành từ Hà Nội đi Sa Pa bằng xe cabin VIP', detail: 'Xe đón tại khu vực Phố Cổ Hà Nội, chạy cao tốc Nội Bài – Lào Cai ngắm cảnh núi rừng Tây Bắc.', location: 'Hà Nội – Lào Cai' },
        { time: '12:00', period: 'Trưa', title: 'Nhận phòng khách sạn & ăn trưa đặc sản Tây Bắc', detail: 'Thưởng thức cơm lam, gà bản nướng mắc khén, rau cải mèo xào tỏi tại trung tâm thị xã.', location: 'Trung tâm Sa Pa' },
        { time: '14:30', period: 'Chiều', title: 'Khám phá Bản Cát Cát – Thác Tiên Sa – Làng nghề thổ cẩm', detail: 'Dạo bộ con đường đá bậc thang, tham quan nhà trình tường người H’Mông, check-in cầu Si, cối xay nước và xem biểu diễn múa khèn truyền thống.', location: 'Bản Cát Cát' },
        { time: '17:30', period: 'Chiều', title: 'Check-in Quảng Trường & Nhà Thờ Đá Sa Pa lúc hoàng hôn', detail: 'Tản bộ quanh Hồ Sa Pa, ngắm Nhà Thờ Đá cổ xây dựng từ năm 1895 trong làn sương chiều bảng lảng.', location: 'Nhà Thờ Đá Sa Pa' },
        { time: '19:30', period: 'Tối', title: 'Ăn tối lẩu cá tầm & dạo Chợ Đêm Sa Pa', detail: 'Thưởng thức lẩu cá tầm nóng hổi, trứng nướng, xiên thịt cuốn cải mèo và dạo chợ tình cuối tuần.', location: 'Chợ Đêm Sa Pa' },
      ],
    },
    {
      day: 2,
      title: 'Chinh phục Đỉnh Fansipan 3.143m – Moana Sa Pa – Đèo Ô Quy Hồ',
      description: 'Trải nghiệm cáp treo 3 dây hiện đại lên nóc nhà Đông Dương, chiêm bái quần thể tâm linh trên mây, check-in tiểu cảnh Moana và săn hoàng hôn cực phẩm tại Cổng Trời Ô Quy Hồ.',
      places: ['Ga Tàu Hỏa Mường Hoa', 'Cáp treo Fansipan Legend', 'Đỉnh Fansipan 3.143m', 'Kim Sơn Bảo Thắng Tự', 'Moana Sa Pa', 'Cổng Trời Đèo Ô Quy Hồ'],
      schedule: [
        { time: '07:30', period: 'Sáng', title: 'Đi tàu hỏa leo núi Mường Hoa & Cáp treo Fansipan Legend', detail: 'Ngắm trọn thung lũng Mường Hoa và ruộng bậc thang uốn lượn từ cabin cáp treo vượt mây.', location: 'Sun World Fansipan Legend' },
        { time: '09:30', period: 'Sáng', title: 'Chạm tay Cột mốc 3.143m & Chiêm bái quần thể tâm linh', detail: 'Check-in đỉnh Fansipan nóc nhà Đông Dương, viếng Đại Tượng Phật A Di Đà, Bích Vân Thiền Tự và đường La Hán.', location: 'Đỉnh Fansipan 3.143m' },
        { time: '12:30', period: 'Trưa', title: 'Buffet trưa trên đỉnh mây & nghỉ ngơi tại thị xã', detail: 'Thưởng thức hơn 60 món ẩm thực vùng cao tại nhà hàng Vân Sam.', location: 'Nhà hàng Vân Sam' },
        { time: '14:30', period: 'Chiều', title: 'Check-in Tổ hợp nghệ thuật Moana Sa Pa', detail: 'Chụp ảnh tại Cổng Trời Bali, Bàn Tay Vàng, Tượng cô gái Moana và Hồ Vô Cực nhìn thẳng dãy Hoàng Liên Sơn.', location: 'Moana Sa Pa' },
        { time: '16:30', period: 'Chiều', title: 'Săn mây & đón hoàng hôn tại Cổng Trời Đèo Ô Quy Hồ', detail: 'Chiêm ngưỡng một trong Tứ Đại Đỉnh Đèo hùng vĩ nhất Việt Nam và thưởng thức cà phê nóng trên mây.', location: 'Đèo Ô Quy Hồ' },
        { time: '19:30', period: 'Tối', title: 'Tiệc lẩu cá hồi tươi Sa Pa & tắm lá thuốc Dao Đỏ', detail: 'Thưởng thức gỏi cá hồi, cá hồi nhúng lẩu và thư giãn ngâm bồn lá thuốc Dao Đỏ truyền thống.', location: 'Phố Cầu Mây, Sa Pa' },
      ],
    },
    {
      day: 3,
      title: 'Núi Hàm Rồng – Thung Lũng Mường Hoa – Bản Tả Van – Chợ Sa Pa',
      description: 'Đón bình minh trên đỉnh Sân Mây Hàm Rồng, dạo bước giữa bãi đá cổ và ruộng bậc thang Mường Hoa – Tả Van trước khi mua đặc sản vùng cao trở về.',
      places: ['Khu du lịch Núi Hàm Rồng', 'Vườn Lan Đông Dương & Sân Mây', 'Bãi Đá Cổ Sa Pa', 'Thung Lũng Mường Hoa', 'Bản Tả Van', 'Chợ Văn Hóa Sa Pa'],
      schedule: [
        { time: '07:30', period: 'Sáng', title: 'Leo Núi Hàm Rồng – Vườn Lan – Cổng Trời – Sân Mây', detail: 'Tản bộ qua vườn hoa cẩm tú cầu, vườn đá Thạch Lâm và ngắm toàn cảnh thị xã Sa Pa từ độ cao 1.800m.', location: 'Núi Hàm Rồng' },
        { time: '10:00', period: 'Sáng', title: 'Tham quan Thung Lũng Mường Hoa & Bản Tả Van bình yên', detail: 'Check-in Cầu Mây Tả Van, ngắm ruộng bậc thang xanh mướt và thưởng thức cà phê view thung lũng.', location: 'Bản Tả Van' },
        { time: '12:00', period: 'Trưa', title: 'Trả phòng & dùng bữa trưa lợn bản nướng', detail: 'Thưởng thức bữa trưa địa phương với thịt lợn cắp nách, măng rừng và rượu táo mèo.', location: 'Trung tâm Sa Pa' },
        { time: '13:30', period: 'Chiều', title: 'Mua sắm đặc sản tại Chợ Sa Pa & khởi hành về Hà Nội', detail: 'Chọn mua thịt trâu gác bếp, nấm hương rừng, hạt dẻ nướng, thổ cẩm rồi lên xe về Hà Nội lúc 15:00.', location: 'Chợ Văn Hóa Sa Pa' },
      ],
    },
  ],

  'di-san-co-do-hue-2n1d': [
    {
      day: 1,
      title: 'Đèo Hải Vân – Vịnh Lăng Cô – Đại Nội Huế – Chùa Thiên Mụ – Ca Huế',
      description: 'Chinh phục cung đường biển đẹp nhất miền Trung, bước vào không gian uy nghi của Hoàng Thành triều Nguyễn và lắng nghe Nhã nhạc trên dòng sông Hương thơ mộng.',
      places: ['Đèo Hải Vân & Hải Vân Quan', 'Đầm Lập An – Vịnh Lăng Cô', 'Đại Nội Huế (Ngọ Môn & Điện Thái Hòa)', 'Chùa Thiên Mụ', 'Phố đi bộ Nguyễn Đình Chiểu', 'Thuyền Rồng Sông Hương'],
      schedule: [
        { time: '07:30', period: 'Sáng', title: 'Vượt Đèo Hải Vân – Check-in Hải Vân Quan & Đầm Lập An', detail: 'Dừng chân ngắm toàn cảnh vịnh biển Đà Nẵng và đầm Lập An xanh ngọc dưới chân núi Bạch Mã.', location: 'Đèo Hải Vân – Lăng Cô' },
        { time: '11:30', period: 'Trưa', title: 'Thưởng thức Bún bò Huế & Bánh bèo nậm lọc Cố đô', detail: 'Dùng bữa trưa đặc sản xứ Huế và nhận phòng khách sạn ven sông Hương nghỉ ngơi.', location: 'Trung tâm Huế' },
        { time: '14:00', period: 'Chiều', title: 'Tham quan Đại Nội Huế – Hoàng Thành – Tử Cấm Thành', detail: 'Khám phá Ngọ Môn, Điện Thái Hòa, Thế Miếu, Hiển Lâm Các, Cửu Đỉnh và vườn Cơ Hạ.', location: 'Đại Nội Huế' },
        { time: '16:30', period: 'Chiều', title: 'Viếng Chùa Thiên Mụ & đón hoàng hôn sông Hương', detail: 'Tham quan tháp Phước Duyên 7 tầng biểu tượng xứ Huế và ngắm mặt trời lặn nhuộm vàng mặt sông.', location: 'Chùa Thiên Mụ' },
        { time: '19:30', period: 'Tối', title: 'Ẩm thực cung đình, nghe Ca Huế trên thuyền rồng & thả hoa đăng', detail: 'Thưởng thức nhã nhạc và Ca Huế truyền thống trên sông Hương, sau đó dạo phố đi bộ & uống cà phê muối.', location: 'Bến Tòa Khâm – Sông Hương' },
      ],
    },
    {
      day: 2,
      title: 'Làng Hương Thủy Xuân – Đồi Vọng Cảnh – Lăng Khải Định – Lăng Tự Đức – Chợ Đông Ba',
      description: 'Khám phá nghệ thuật kiến trúc lăng tẩm tinh xảo, lưu giữ ảnh sắc màu tại làng hương trăm tuổi và khám phá thiên đường ẩm thực chợ Đông Ba.',
      places: ['Làng Hương Thủy Xuân', 'Đồi Vọng Cảnh', 'Lăng Vua Tự Đức', 'Lăng Vua Khải Định', 'Cầu Trường Tiền', 'Chợ Đông Ba'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Check-in Làng Hương Thủy Xuân & Đồi Vọng Cảnh', detail: 'Trải nghiệm tự tay se hương trầm thủ công bên những bó hương rực rỡ sắc màu và ngắm khúc uốn sông Hương từ Đồi Vọng Cảnh.', location: 'Thủy Xuân, Huế' },
        { time: '09:30', period: 'Sáng', title: 'Tham quan Lăng Vua Tự Đức & Lăng Vua Khải Định', detail: 'Chiêm ngưỡng sự thơ mộng của Khiêm Lăng và nghệ thuật khảm sành sứ, thủy tinh tinh xảo bậc nhất tại Ứng Lăng.', location: 'Lăng Khải Định' },
        { time: '12:30', period: 'Trưa', title: 'Cơm hến, bánh khoái & chè hẻm cung đình', detail: 'Thưởng thức thực đơn trưa dân dã chuẩn vị Huế với bánh khoái cá kình, nem lụi và chè bột lọc heo quay.', location: 'Phố ẩm thực Huế' },
        { time: '14:30', period: 'Chiều', title: 'Dạo Cầu Trường Tiền & mua đặc sản Chợ Đông Ba', detail: 'Mua mè xửng, tôm chua, trà cung đình và nón lá bài thơ làm quà trước khi khởi hành về lại Đà Nẵng.', location: 'Chợ Đông Ba' },
      ],
    },
  ],

  'da-nang-ba-na-hoi-an-3n2d': [
    {
      day: 1,
      title: 'Bán Đảo Sơn Trà – Chùa Linh Ứng – Ngũ Hành Sơn – Phố Cổ Hội An',
      description: 'Hành trình kết nối biển trời Sơn Trà, danh thắng đá cẩm thạch Ngũ Hành Sơn và đêm đèn lồng lung linh tại Phố cổ Hội An.',
      places: ['Bán đảo Sơn Trà', 'Chùa Linh Ứng Bãi Bụt', 'Danh thắng Ngũ Hành Sơn', 'Làng đá Non Nước', 'Chùa Cầu Hội An', 'Sông Hoài & Phố Đèn Lồng'],
      schedule: [
        { time: '09:00', period: 'Sáng', title: 'Đón khách & tham quan Bán đảo Sơn Trà – Chùa Linh Ứng', detail: 'Chiêm bái tượng Phật Quan Âm cao 67m hướng biển, ngắm toàn cảnh vịnh Đà Nẵng từ Bãi Bụt.', location: 'Bán đảo Sơn Trà' },
        { time: '12:00', period: 'Trưa', title: 'Ăn trưa Mì Quảng & Bánh tráng cuốn thịt heo', detail: 'Thưởng thức đặc sản trứ danh Đà Nẵng và nhận phòng khách sạn gần biển Mỹ Khê.', location: 'Quận Sơn Trà' },
        { time: '14:30', period: 'Chiều', title: 'Khám phá Ngũ Hành Sơn – Động Huyền Không – Làng Đá Non Nước', detail: 'Chinh phục ngọn Thủy Sơn, chiêm ngưỡng hang động tự nhiên kỳ vĩ và nghệ thuật điêu khắc đá mỹ nghệ.', location: 'Ngũ Hành Sơn' },
        { time: '17:30', period: 'Chiều', title: 'Khám phá Phố Cổ Hội An – Chùa Cầu – Nhà Cổ Tấn Ký', detail: 'Dạo phố cổ tường vàng, uống nước Mót thảo mộc và ngắm hoàng hôn buông xuống bên sông Hoài.', location: 'Phố Cổ Hội An' },
        { time: '19:30', period: 'Tối', title: 'Ăn tối Cao Lầu, đi thuyền thả đèn hoa đăng & dạo chợ đêm', detail: 'Thưởng thức Cao lầu, cơm gà phố Hội và trải nghiệm thả đèn hoa đăng cầu bình an trên sông Hoài.', location: 'Sông Hoài, Hội An' },
      ],
    },
    {
      day: 2,
      title: 'Bà Nà Hills – Cầu Vàng – Làng Pháp – Fantasy Park – Cầu Rồng Đà Nẵng',
      description: 'Trọn ngày vui chơi trên đỉnh núi Chúa độ cao 1.487m với Cầu Vàng biểu tượng, vườn hoa Le Jardin D’Amour, Làng Pháp cổ kính và ngắm Cầu Rồng về đêm.',
      places: ['Cáp treo Bà Nà Hills', 'Cầu Vàng (Golden Bridge)', 'Vườn hoa Le Jardin D’Amour', 'Hầm rượu cổ Debay', 'Làng Pháp & Fantasy Park', 'Cầu Rồng & Cầu Tình Yêu'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Khởi hành đi Sun World Bà Nà Hills & đi cáp treo kỷ lục', detail: 'Ngồi tuyến cáp treo 1 dây dài nhất thế giới xuyên qua tầng mây và thác Tóc Tiên.', location: 'Bà Nà Hills' },
        { time: '09:30', period: 'Sáng', title: 'Check-in Cầu Vàng – Vườn hoa Le Jardin – Hầm rượu Debay', detail: 'Chụp ảnh tại Cầu Vàng nâng đỡ bởi đôi bàn tay khổng lồ, dạo 9 khu vườn hoa châu Âu và Chùa Linh Ứng Bà Nà.', location: 'Cầu Vàng Bà Nà' },
        { time: '12:00', period: 'Trưa', title: 'Buffet trưa 80 món Á – Âu tại Làng Pháp', detail: 'Thưởng thức ẩm thực đa quốc gia và xem các màn biểu diễn đường phố carnival sôi động.', location: 'Làng Pháp, Bà Nà' },
        { time: '14:00', period: 'Chiều', title: 'Vui chơi thỏa thích tại Fantasy Park & Quảng trường Nhật Thực', detail: 'Trải nghiệm máng trượt tốc độ, tháp rơi tự do, rạp phim 4D-5D và Lâu đài Mặt Trăng.', location: 'Fantasy Park' },
        { time: '19:00', period: 'Tối', title: 'Tiệc hải sản biển Mỹ Khê & dạo Cầu Rồng – Chợ đêm Sơn Trà', detail: 'Ăn hải sản tươi sống ven biển, check-in Cá Chép Hóa Rồng, Cầu Tình Yêu và xem Cầu Rồng phun lửa (cuối tuần).', location: 'Cầu Rồng, Đà Nẵng' },
      ],
    },
    {
      day: 3,
      title: 'Bình minh Biển Mỹ Khê – Bảo Tàng Chăm – Chợ Hàn – Tiễn sân bay',
      description: 'Tận hưởng buổi sáng thư thái bên bãi biển Mỹ Khê top đẹp nhất hành tinh, tìm hiểu văn hóa Chăm Pa và mua đặc sản miền Trung.',
      places: ['Bãi biển Mỹ Khê', 'Công viên Biển Đông', 'Bảo tàng Điêu khắc Chăm', 'Cầu Sông Hàn', 'Chợ Hàn Đà Nẵng'],
      schedule: [
        { time: '06:30', period: 'Sáng', title: 'Tắm biển đón bình minh Mỹ Khê & cà phê ven biển', detail: 'Tản bộ trên bãi cát trắng mịn, chụp ảnh đàn bồ câu tại Công viên Biển Đông và dùng buffet sáng.', location: 'Biển Mỹ Khê' },
        { time: '09:30', period: 'Sáng', title: 'Tham quan Bảo tàng Điêu khắc Chăm & Nhà thờ Con Gà', detail: 'Chiêm ngưỡng bộ sưu tập hiện vật Chăm Pa lớn nhất thế giới ngay bên bờ sông Hàn.', location: 'Hải Châu, Đà Nẵng' },
        { time: '11:30', period: 'Trưa', title: 'Mua sắm đặc sản Chợ Hàn & ăn trưa hải sản', detail: 'Mua chả bò Đà Nẵng, mực rim me, bánh khô mè Bà Liễu trước khi ra sân bay kết thúc chuyến đi.', location: 'Chợ Hàn' },
      ],
    },
  ],

  'da-lat-san-may-thung-lung-3n2d': [
    {
      day: 1,
      title: 'Hồ Xuân Hương – Quảng Trường Lâm Viên – Dinh Bảo Đại – Chợ Đêm Đà Lạt',
      description: 'Chào đón cao nguyên ngàn hoa với không khí mát lạnh, check-in biểu tượng Nụ Hoa Atiso, thăm kiến trúc Pháp cổ và ăn tối lẩu gà lá é nóng hổi.',
      places: ['Quảng Trường Lâm Viên', 'Hồ Xuân Hương', 'Dinh III Bảo Đại', 'Nhà Thờ Con Gà', 'Chợ Đêm Đà Lạt'],
      schedule: [
        { time: '09:00', period: 'Sáng', title: 'Đến Đà Lạt – Check-in Quảng Trường Lâm Viên & Hồ Xuân Hương', detail: 'Chụp ảnh tại khối Hoa Dã Quỳ, Nụ Hoa Atiso khổng lồ và thưởng thức cà phê sáng bên mặt hồ yên ả.', location: 'Hồ Xuân Hương' },
        { time: '12:00', period: 'Trưa', title: 'Cơm niêu Đà Lạt & nhận phòng khách sạn nghỉ ngơi', detail: 'Thưởng thức rau củ hữu cơ Đà Lạt, canh atiso hầm giò heo và thịt kho tộ ấm bụng.', location: 'Trung tâm Đà Lạt' },
        { time: '14:30', period: 'Chiều', title: 'Tham quan Dinh III Bảo Đại – Nhà Thờ Con Gà – Ga Đà Lạt', detail: 'Khám phá biệt điện mùa hè của vua Bảo Đại giữa rừng thông và nhà ga cổ đẹp nhất Đông Dương.', location: 'Ga Đà Lạt & Dinh III' },
        { time: '18:30', period: 'Tối', title: 'Ăn tối Lẩu Gà Lá É & khám phá Chợ Đêm Âm Phủ', detail: 'Thưởng thức bánh tráng nướng, sữa đậu nành nóng, khoai lang nướng và dâu lắc giữa tiết trời 16°C.', location: 'Chợ Đêm Đà Lạt' },
      ],
    },
    {
      day: 2,
      title: 'Săn Mây Đồi Chè Cầu Đất – Thác Datanla – Thiền Viện Trúc Lâm – Hồ Tuyền Lâm',
      description: 'Ngày trải nghiệm trọn vẹn thiên nhiên Đà Lạt từ biển mây bình minh Cầu Đất, trượt máng xuyên rừng Datanla đến hoàng hôn lãng mạn bên Hồ Tuyền Lâm.',
      places: ['Cầu Gỗ Săn Mây Cầu Đất', 'Đồi Chè Cầu Đất & Tuabin gió', 'Thác Datanla (Máng trượt Alpine Coaster)', 'Thiền Viện Trúc Lâm', 'Hồ Tuyền Lâm', 'Đồi thông BBQ'],
      schedule: [
        { time: '05:00', period: 'Sáng', title: 'Săn mây bình minh tại Cầu Đất Farm & Đồi Chè xanh mướt', detail: 'Đón ánh nắng đầu ngày trên biển mây bồng bềnh cùng cánh đồng điện gió khổng lồ, ăn sáng bánh căn xíu mại.', location: 'Đồi Chè Cầu Đất' },
        { time: '10:00', period: 'Sáng', title: 'Trải nghiệm máng trượt xuyên rừng tại Thác Datanla', detail: 'Tự điều khiển xe trượt dài 2.400m xuyên rừng thông xuống chiêm ngưỡng dòng thác hùng vĩ.', location: 'Thác Datanla' },
        { time: '12:30', period: 'Trưa', title: 'Buffet rau không giới hạn trên Đồi Robin', detail: 'Thưởng thức lẩu 2 ngăn với hơn 30 loại rau tươi đặc sản Đà Lạt ngắm toàn cảnh thành phố từ trên cao.', location: 'Đồi Robin' },
        { time: '14:30', period: 'Chiều', title: 'Viếng Thiền Viện Trúc Lâm & chèo thuyền/ngắm hoàng hôn Hồ Tuyền Lâm', detail: 'Tận hưởng không gian thanh tịnh giữa rừng thông và check-in bến thuyền gỗ bên mặt hồ xanh ngọc.', location: 'Hồ Tuyền Lâm' },
        { time: '18:30', period: 'Tối', title: 'Tiệc nướng BBQ đồi thông & nghe nhạc Acoustic', detail: 'Thưởng thức đồ nướng than hoa, rượu vang Đà Lạt bên ánh lửa ấm cúng.', location: 'Phường 3, Đà Lạt' },
      ],
    },
    {
      day: 3,
      title: 'Vườn Dâu Tây Công Nghệ Cao – Làng Hoa Vạn Thành – Quán Cà Phê View Thung Lũng',
      description: 'Tự tay hái dâu tây chín mọng, dạo bước giữa ngàn hoa và thưởng thức cà phê ngắm thung lũng trước khi tạm biệt thành phố sương mù.',
      places: ['Vườn Dâu Tây Nhật Đà Lạt', 'Làng Hoa Vạn Thành', 'Mongo Land / Cà phê Túi Mơ To', 'Chợ Đà Lạt'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Trải nghiệm hái dâu tây tại vườn & tham quan Làng Hoa Vạn Thành', detail: 'Hái dâu tây giống Nhật, tham quan vườn bí ngô khổng lồ và hàng trăm loài hoa rực rỡ.', location: 'Làng Hoa Vạn Thành' },
        { time: '10:30', period: 'Sáng', title: 'Thư giãn tại quán cà phê view thung lũng đồi thông', detail: 'Check-in không gian hoa cúc họa mi, thưởng thức trà atiso và chụp ảnh kỷ niệm.', location: 'Trại Mát, Đà Lạt' },
        { time: '12:30', period: 'Trưa', title: 'Mua đặc sản mứt, hồng treo gió, trà ô long & khởi hành về', detail: 'Ghé Chợ Đà Lạt mua hồng treo gió, dâu sấy giòn, trà atiso và lên xe limousine trở về.', location: 'Chợ Đà Lạt' },
      ],
    },
  ],

  'phu-quoc-4-dao-hon-thom-3n2d': [
    {
      day: 1,
      title: 'Đón sân bay – Suối Tranh – Làng Chài Hàm Ninh – Dinh Cậu – Chợ Đêm Phú Quốc',
      description: 'Khám phá vẻ đẹp mộc mạc Đông đảo với làng chài cổ Hàm Ninh, ngắm hoàng hôn rực rỡ tại Dinh Cậu và oanh tạc hải sản Chợ Đêm.',
      places: ['Khu du lịch Suối Tranh', 'Làng chài cổ Hàm Ninh', 'Vườn tiêu Phú Quốc', 'Dinh Cậu – Bãi Trường', 'Chợ Đêm Phú Quốc'],
      schedule: [
        { time: '10:00', period: 'Sáng', title: 'Đón sân bay Phú Quốc & tham quan Vườn tiêu – Suối Tranh', detail: 'Khám phá vườn tiêu xanh bạt ngàn, tìm hiểu nghề làm rượu sim rừng đặc sản đảo ngọc.', location: 'Dương Tơ, Phú Quốc' },
        { time: '12:00', period: 'Trưa', title: 'Ăn trưa ghẹ Hàm Ninh & gỏi cá trích tại Làng Chài', detail: 'Thưởng thức ghẹ tươi hấp bia chấm muối tiêu chanh ngay trên nhà bè lộng gió.', location: 'Làng Chài Hàm Ninh' },
        { time: '14:30', period: 'Chiều', title: 'Nhận phòng resort ven biển & tự do tắm hồ bơi vô cực', detail: 'Nghỉ ngơi, tắm biển riêng và thư giãn dưới hàng dừa xanh mát.', location: 'Bãi Trường, Phú Quốc' },
        { time: '17:30', period: 'Chiều', title: 'Ngắm hoàng hôn biểu tượng tại Dinh Cậu', detail: 'Chiêm ngưỡng mặt trời lặn đỏ rực xuống biển Tây từ ghềnh đá Dinh Cậu cổ kính.', location: 'Dinh Cậu' },
        { time: '19:00', period: 'Tối', title: 'Dạo Chợ Đêm Phú Quốc & thưởng thức Bún Quậy Kiến Xây', detail: 'Ăn nhum nướng mỡ hành, kem cuộn Thái, đậu phộng Chou Chou và mua sắm quà lưu niệm.', location: 'Chợ Đêm Phú Quốc' },
      ],
    },
    {
      day: 2,
      title: 'Tour Cano 4 Đảo Nam Phú Quốc – Lặn San Hô – Cáp Treo Hòn Thơm – Cầu Hôn',
      description: 'Ngày rực rỡ nhất chuyến đi với cano lướt sóng qua 4 hòn đảo đẹp nhất An Thới, lặn ngắm rạn san hô tự nhiên, vui chơi Aquatopia và ngắm pháo hoa Sunset Town.',
      places: ['Cảng An Thới', 'Hòn Móng Tay', 'Hòn Gầm Ghì (Lặn san hô)', 'Hòn Mây Rút Trong', 'Công viên nước Aquatopia & Cáp treo Hòn Thơm', 'Cầu Hôn – Thị trấn Hoàng Hôn'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Lên cano cao tốc khám phá Hòn Móng Tay & Hòn Gầm Ghì', detail: 'Tắm biển làn nước xanh ngọc, trang bị kính lặn ngắm rạn san hô đa sắc màu tự nhiên.', location: 'Quần đảo An Thới' },
        { time: '11:30', period: 'Trưa', title: 'Check-in Hòn Mây Rút Trong & quay flycam miễn phí', detail: 'Chụp ảnh xích đu vô cực, chèo SUP nước trong vắt và dùng bữa trưa hải sản 8 món trên đảo.', location: 'Hòn Mây Rút' },
        { time: '14:00', period: 'Chiều', title: 'Vui chơi Công viên nước Aquatopia & đi Cáp treo Hòn Thơm vượt biển', detail: 'Trải nghiệm hơn 20 trò chơi nước hiện đại và ngắm toàn cảnh biển đảo từ cáp treo 3 dây dài nhất thế giới.', location: 'Sun World Hòn Thơm' },
        { time: '17:30', period: 'Chiều', title: 'Check-in Cầu Hôn (Kiss Bridge) & dạo Thị Trấn Hoàng Hôn', detail: 'Chụp ảnh kiến trúc Địa Trung Hải rực rỡ sắc màu, thưởng thức ẩm thực ven biển và xem show Kiss of the Sea.', location: 'Sunset Town, An Thới' },
      ],
    },
    {
      day: 3,
      title: 'Bãi Sao Cát Trắng – Chùa Hộ Quốc – Nhà Thùng Nước Mắm – Cơ Sở Ngọc Trai',
      description: 'Tắm biển tại bãi cát trắng mịn bậc nhất Phú Quốc, viếng ngôi chùa tựa sơn hướng thủy uy nghi và tham quan làng nghề truyền thống.',
      places: ['Bãi Sao Phú Quốc', 'Thiền Viện Trúc Lâm Hộ Quốc', 'Nhà thùng nước mắm truyền thống', 'Cơ sở nuôi cấy ngọc trai'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Tắm biển & check-in cây dừa nghiêng tại Bãi Sao', detail: 'Đắm mình trong làn nước êm dịu, cát trắng mịn như kem và chụp ảnh tại các tiểu cảnh bãi biển.', location: 'Bãi Sao' },
        { time: '10:30', period: 'Sáng', title: 'Viếng Chùa Hộ Quốc (Thiền Viện Trúc Lâm)', detail: 'Ngôi chùa lớn nhất Phú Quốc lưng tựa núi, mặt hướng biển Đông cực kỳ thanh tịnh.', location: 'Chùa Hộ Quốc' },
        { time: '12:30', period: 'Trưa', title: 'Tham quan Nhà thùng nước mắm, Ngọc trai & tiễn sân bay', detail: 'Tìm hiểu quy trình ủ chượp nước mắm cốt trứ danh, mua đặc sản và ra sân bay về nhà.', location: 'Dương Đông, Phú Quốc' },
      ],
    },
  ],

  'du-thuyen-vinh-ha-long-2n1d': [
    {
      day: 1,
      title: 'Hà Nội – Cảng Tuần Châu – Du Thuyền 5 Sao – Hang Sửng Sốt – Chèo Kayak Hang Luồn',
      description: 'Lên du thuyền 5 sao giữa lòng Di sản Thiên nhiên Thế giới, khám phá hang động kỳ vĩ nhất vịnh, chèo kayak xuyên núi đá vôi và dự tiệc hoàng hôn trên sundeck.',
      places: ['Cảng tàu quốc tế Tuần Châu', 'Hòn Chó Đá & Hòn Gà Chọi', 'Hang Sửng Sốt', 'Hang Luồn (Chèo Kayak)', 'Tiệc Sunset Party & Câu mực đêm'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Xe limousine đón tại Phố Cổ Hà Nội đi Hạ Long', detail: 'Di chuyển theo cao tốc Hà Nội – Hải Phòng – Hạ Long chỉ 2,5 giờ, dừng nghỉ 15 phút.', location: 'Hà Nội – Tuần Châu' },
        { time: '12:00', period: 'Trưa', title: 'Lên du thuyền 5 sao – Welcome Drink & Buffet hải sản thượng hạng', detail: 'Nhận phòng cabin có ban công riêng ngắm vịnh, thưởng thức bữa trưa khi tàu lướt qua Hòn Đỉnh Hương, Hòn Gà Chọi.', location: 'Vịnh Hạ Long' },
        { time: '14:30', period: 'Chiều', title: 'Khám phá Hang Sửng Sốt – Hang động rộng đẹp bậc nhất Vịnh', detail: 'Chiêm ngưỡng hệ thống nhũ đá hàng triệu năm tuổi lấp lánh trong 2 khoang hang khổng lồ.', location: 'Đảo Bồ Hòn' },
        { time: '16:15', period: 'Chiều', title: 'Chèo Kayak / Đò nan khám phá Hang Luồn yên bình', detail: 'Tự tay chèo kayak luồn qua vòm hang thấp vào hồ nước phẳng lặng bao quanh bởi vách đá và đàn khỉ vàng.', location: 'Hang Luồn' },
        { time: '17:45', period: 'Chiều', title: 'Sunset Party, lớp học nấu ăn nem cuốn & Bữa tối fine-dining', detail: 'Ngắm hoàng hôn trên sundeck với trà, hoa quả, tham gia lớp học làm nem truyền thống và thử vận may câu mực đêm.', location: 'Sundeck Du thuyền' },
      ],
    },
    {
      day: 2,
      title: 'Thái Cực Quyền Bình Minh – Đảo Ti Tốp 360° – Bãi Cháy – Hà Nội',
      description: 'Chào bình minh yên ả trên vịnh di sản, chinh phục 400 bậc đá đỉnh Ti Tốp ngắm toàn cảnh Hạ Long 360 độ và thưởng thức bữa brunch trước khi cập bến.',
      places: ['Tập Thái Cực Quyền trên boong tàu', 'Đảo Ti Tốp & Đỉnh ngắm cảnh 360°', 'Bãi tắm Trăng Khuyết', 'Cảng Tuần Châu', 'Chợ Hạ Long'],
      schedule: [
        { time: '06:15', period: 'Sáng', title: 'Tập Thái Cực Quyền đón bình minh & ăn sáng nhẹ', detail: 'Hít thở không khí trong lành giữa biển trời kỳ quan, nhâm nhi cà phê sáng và bánh ngọt.', location: 'Vịnh Hạ Long' },
        { time: '07:45', period: 'Sáng', title: 'Tham quan Đảo Ti Tốp – Tắm biển & leo đỉnh ngắm 360°', detail: 'Tắm biển tại bãi cát hình vầng trăng khuyết hoặc leo lên đài vọng cảnh chụp bức ảnh biểu tượng của Vịnh Hạ Long.', location: 'Đảo Ti Tốp' },
        { time: '09:30', period: 'Sáng', title: 'Trả phòng cabin & thưởng thức bữa Brunch tự chọn', detail: 'Du thuyền đưa quý khách đi qua các hòn đảo đá vôi kỳ thú trở về cảng Tuần Châu.', location: 'Vịnh Hạ Long' },
        { time: '12:00', period: 'Trưa', title: 'Mua đặc sản Chả mực giã tay Hạ Long & trở về Hà Nội', detail: 'Xe limousine đưa đoàn về lại trung tâm Hà Nội vào khoảng 15:00.', location: 'Hạ Long – Hà Nội' },
      ],
    },
  ],

  'nha-trang-binh-ba-hon-mun-3n2d': [
    {
      day: 1,
      title: 'Tháp Bà Po Nagar – Hòn Chồng – Tắm Bùn Khoáng Nóng – Biển Trần Phú',
      description: 'Khám phá dấu ấn văn hóa Chăm Pa nghìn năm, thư giãn tái tạo năng lượng với bùn khoáng nóng tự nhiên và dạo biển đêm Trần Phú sôi động.',
      places: ['Tháp Bà Po Nagar', 'Danh thắng Hòn Chồng', 'Chùa Long Sơn', 'Khu tắm bùn khoáng I-Resort / Tháp Bà', 'Quảng trường 2/4 & Chợ đêm Nha Trang'],
      schedule: [
        { time: '09:00', period: 'Sáng', title: 'Tham quan Chùa Long Sơn & Tháp Bà Po Nagar', detail: 'Chiêm bái tượng Kim Thân Phật Tổ trên đồi Trại Thủy và khám phá cụm đền tháp Chăm cổ bên cửa sông Cái.', location: 'Tháp Bà Po Nagar' },
        { time: '12:00', period: 'Trưa', title: 'Thưởng thức Nem nướng Ninh Hòa & Bún cá sứa', detail: 'Dùng bữa trưa đặc sản trứ danh Nha Trang và nhận phòng khách sạn mặt biển Trần Phú.', location: 'Trung tâm Nha Trang' },
        { time: '15:00', period: 'Chiều', title: 'Check-in Hòn Chồng & thư giãn Tắm Bùn Khoáng Nóng', detail: 'Ngắm quần thể đá tự nhiên xếp chồng kỳ thú bên biển, sau đó ngâm bùn khoáng và hồ khoáng nóng thảo dược.', location: 'Hòn Chồng – I-Resort' },
        { time: '19:00', period: 'Tối', title: 'Tiệc hải sản bờ biển & dạo Chợ đêm Nha Trang', detail: 'Thưởng thức tôm hùm, ốc hương, nhum biển và tản bộ dưới gió biển đường Trần Phú.', location: 'Đường Trần Phú' },
      ],
    },
    {
      day: 2,
      title: 'Tour Cano 3 Đảo Vịnh Nha Trang: Hòn Mun – Làng Chài – Bãi Tranh / Mini Beach',
      description: 'Hành trình khám phá biển đảo đẹp nhất vịnh Nha Trang với trải nghiệm lặn ngắm san hô sống động, thể thao biển và bữa trưa hải sản trên bè nổi.',
      places: ['Bến tàu Du lịch Vĩnh Trường', 'Khu bảo tồn biển Hòn Mun', 'Làng Chài Vịnh Nha Trang', 'Bãi Tranh / Mini Beach', 'Hải sản Tháp Bà'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Lên cano cao tốc ra Khu bảo tồn biển Hòn Mun', detail: 'Bơi lặn ngắm hơn 350 loài san hô và cá biển rực rỡ trong làn nước trong vắt nhìn thấy đáy.', location: 'Đảo Hòn Mun' },
        { time: '11:30', period: 'Trưa', title: 'Dùng bữa trưa hải sản tươi sống trên nhà bè Làng Chài', detail: 'Tham quan lồng nuôi tôm hùm, cá mú, cá chim và thưởng thức thực đơn hải sản 9 món đậm đà.', location: 'Làng Chài' },
        { time: '14:00', period: 'Chiều', title: 'Tắm biển & thể thao nước tại Bãi Tranh / Mini Beach', detail: 'Thư giãn trên ghế dài bãi biển, tùy chọn chơi dù bay, mô tô nước hoặc phao chuối cực vui.', location: 'Bãi Tranh' },
        { time: '18:30', period: 'Tối', title: 'Khám phá ẩm thực đêm & Sky Bar ngắm vịnh biển', detail: 'Thưởng thức bánh căn hải sản, bò nướng Lạc Cảnh và ngắm toàn cảnh thành phố biển về đêm.', location: 'Nha Trang' },
      ],
    },
    {
      day: 3,
      title: 'Viện Hải Dương Học – Nhà Hát Đó – Chợ Đầm – Tiễn khách',
      description: 'Khám phá thế giới đại dương kỳ thú, check-in công trình kiến trúc Nhà Hát Đó ấn tượng và mua đặc sản yến sào, chả cá, xoài sấy.',
      places: ['Viện Hải Dương Học Nha Trang', 'Nhà Hát Đó (Vega City)', 'Nhà Thờ Đá Nha Trang', 'Chợ Đầm'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Tham quan Viện Hải Dương Học & Nhà Thờ Đá', detail: 'Khám phá thủy cung sinh vật biển quý hiếm và bộ xương cá voi khổng lồ dài 18m.', location: 'Viện Hải Dương Học' },
        { time: '10:30', period: 'Sáng', title: 'Check-in Nhà Hát Đó & mua sắm đặc sản Chợ Đầm', detail: 'Chụp ảnh kiến trúc chiếc đó khổng lồ bên vịnh biển và chọn mua mực một nắng, bánh xoài, yến sào.', location: 'Chợ Đầm Nha Trang' },
        { time: '12:30', period: 'Trưa', title: 'Trả phòng & dùng bữa trưa nhẹ trước khi ra sân bay/ga', detail: 'Xe đưa tiễn đoàn ra sân bay Cam Ranh / ga Nha Trang kết thúc kỳ nghỉ.', location: 'Nha Trang' },
      ],
    },
  ],

  'quy-nhon-ky-co-eo-gio-3n2d': [
    {
      day: 1,
      title: 'Tháp Đôi Chăm Pa – Ghềnh Ráng Tiên Sa – Bãi Tắm Hoàng Hậu – Ẩm thực Xứ Nẫu',
      description: 'Làm quen với thành phố thi ca Quy Nhơn, ngắm những viên đá cuội khổng lồ hình trứng chim và thưởng thức bánh xèo tôm nhảy trứ danh.',
      places: ['Tháp Đôi Quy Nhơn', 'Khu du lịch Ghềnh Ráng Tiên Sa', 'Đồi Thi Nhân – Mộ Hàn Mặc Tử', 'Bãi Tắm Hoàng Hậu', 'Phố ẩm thực Ngô Văn Sở'],
      schedule: [
        { time: '09:30', period: 'Sáng', title: 'Tham quan Tháp Đôi Chăm Pa & Quảng trường Nguyễn Tất Thành', detail: 'Chiêm ngưỡng cụm 2 ngọn tháp Chăm cổ thế kỷ XII uy nghi giữa lòng thành phố.', location: 'Tháp Đôi, Quy Nhơn' },
        { time: '12:00', period: 'Trưa', title: 'Thưởng thức Bánh hỏi cháo lòng & nhận phòng resort', detail: 'Khám phá món ăn sáng – trưa đặc trưng của người Bình Định, sau đó nhận phòng nghỉ ngơi.', location: 'Trung tâm Quy Nhơn' },
        { time: '15:00', period: 'Chiều', title: 'Khám phá Ghềnh Ráng Tiên Sa – Bãi Đá Trứng Hoàng Hậu', detail: 'Viếng đồi thi nhân Hàn Mặc Tử, chụp ảnh bãi đá trứng độc đáo và tắm biển Quy Nhơn.', location: 'Ghềnh Ráng' },
        { time: '19:00', period: 'Tối', title: 'Oanh tạc Bánh xèo tôm nhảy & Phố ẩm thực Ngô Văn Sở', detail: 'Thưởng thức bánh xèo tôm đất giòn rụm, nem nướng, chè nhớ và dạo biển đêm mát rượi.', location: 'Ngô Văn Sở, Quy Nhơn' },
      ],
    },
    {
      day: 2,
      title: 'Cầu Thị Nại – Đảo Kỳ Co – Lặn San Hô Bãi Dứa – Eo Gió – Đồi Cát Phương Mai',
      description: 'Trọn ngày khám phá thiên đường biển xanh ngọc đẹp nhất miền Trung: Kỳ Co – Eo Gió và đón hoàng hôn vàng rực trên đồi cát trắng Phương Mai.',
      places: ['Cầu vượt biển Thị Nại', 'Bãi biển Kỳ Co', 'Bãi Dứa (Lặn san hô)', 'Eo Gió Nhơn Lý', 'Tịnh Xá Ngọc Hòa', 'Đồi Cát Phương Mai'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Vượt Cầu Thị Nại & đi cano ra thiên đường biển Kỳ Co', detail: 'Tắm biển nước trong xanh hai màu tuyệt đẹp, check-in Cầu Yến, hang đá tự nhiên và hồ bơi đá.', location: 'Bãi biển Kỳ Co' },
        { time: '10:30', period: 'Sáng', title: 'Lặn ngắm san hô tại Bãi Dứa', detail: 'Ngắm những rạn san hô đầy màu sắc và đàn cá nhỏ ngay sát mặt nước.', location: 'Bãi Dứa, Nhơn Lý' },
        { time: '12:00', period: 'Trưa', title: 'Tiệc hải sản Nhơn Lý tươi rói vừa đánh bắt', detail: 'Thưởng thức ốc biển hấp sả, mực lá nướng, cá bớp nấu lá giang và cháo hải sản.', location: 'Làng chài Nhơn Lý' },
        { time: '14:30', period: 'Chiều', title: 'Check-in Eo Gió & chiêm bái Tượng Phật Đôi Tịnh Xá Ngọc Hòa', detail: 'Tản bộ trên con đường đi bộ tay vịn đỏ ven vách núi ngắm sóng vỗ đẹp bậc nhất Việt Nam.', location: 'Eo Gió' },
        { time: '16:30', period: 'Chiều', title: 'Trượt cát & ngắm hoàng hôn trên Đồi Cát Phương Mai', detail: 'Chụp ảnh giữa những triền cát uốn lượn mênh mông trước khi về trung tâm ăn tối.', location: 'Đồi Cát Phương Mai' },
      ],
    },
    {
      day: 3,
      title: 'Nhà Thờ Mằng Lăng – Gành Đá Đĩa – Đầm Ô Loan – Bãi Xép Phú Yên',
      description: 'Hành trình khám phá kỳ quan địa chất Gành Đá Đĩa độc nhất vô nhị và phim trường "Tôi thấy hoa vàng trên cỏ xanh" tại Bãi Xép.',
      places: ['Nhà thờ Mằng Lăng cổ', 'Gành Đá Đĩa Phú Yên', 'Đầm Ô Loan (Sò huyết)', 'Bãi Xép – Gành Ông'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Tham quan Nhà thờ Mằng Lăng & Kỳ quan Gành Đá Đĩa', detail: 'Tìm hiểu cuốn sách chữ Quốc ngữ đầu tiên và chiêm ngưỡng hàng nghìn cột đá bazan lục giác xếp khít nhau bên bờ biển.', location: 'Gành Đá Đĩa' },
        { time: '12:00', period: 'Trưa', title: 'Ăn trưa Sò huyết Đầm Ô Loan & cá ngừ đại dương', detail: 'Thưởng thức sò huyết nướng mỡ hành, mắt cá ngừ tiềm thuốc bắc trứ danh Phú Yên.', location: 'Đầm Ô Loan' },
        { time: '14:00', period: 'Chiều', title: 'Check-in đồi cỏ xanh Bãi Xép – Gành Ông & trở về', detail: 'Ngắm biển trời xanh ngát từ vách đá xương rồng trước khi mua nem Chợ Huyện, bánh ít lá gai về làm quà.', location: 'Bãi Xép' },
      ],
    },
  ],

  'ha-noi-ninh-binh-trang-an-2n1d': [
    {
      day: 1,
      title: 'Hồ Hoàn Kiếm – Văn Miếu Quốc Tử Giám – Hoàng Thành Thăng Long – Food Tour Phố Cổ',
      description: 'Cảm nhận trọn vẹn chiều sâu nghìn năm văn hiến của Thủ đô Hà Nội kết hợp hành trình ẩm thực đường phố đặc sắc trong 36 phố phường.',
      places: ['Hồ Hoàn Kiếm & Đền Ngọc Sơn', 'Văn Miếu – Quốc Tử Giám', 'Hoàng Thành Thăng Long', 'Nhà Hát Lớn & Phố Phan Đình Phùng', 'Phố Đường Tàu & Phố Cổ Tạ Hiện'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Phở bò Hà Nội & dạo Hồ Hoàn Kiếm – Cầu Thê Húc – Đền Ngọc Sơn', detail: 'Khởi đầu ngày mới bằng tô phở gia truyền, chụp ảnh Tháp Rùa và tham quan Đền Ngọc Sơn.', location: 'Hồ Hoàn Kiếm' },
        { time: '10:00', period: 'Sáng', title: 'Tham quan Văn Miếu Quốc Tử Giám & Hoàng Thành Thăng Long', detail: 'Tìm hiểu trường đại học đầu tiên của Việt Nam, 82 bia Tiến sĩ và di sản Hoàng Thành.', location: 'Văn Miếu – Ba Đình' },
        { time: '12:30', period: 'Trưa', title: 'Bún chả Hà Nội & thưởng thức Cà phê trứng phố cổ', detail: 'Dùng bữa trưa bún chả nướng than hoa kèm nem cua bể, sau đó nhâm nhi cà phê trứng béo ngậy.', location: 'Quận Hoàn Kiếm' },
        { time: '15:30', period: 'Chiều', title: 'Check-in Phố Phan Đình Phùng, Chùa Trấn Quốc & hoàng hôn Hồ Tây', detail: 'Tản bộ dưới hàng sấu cổ thụ và ngắm hoàng hôn tuyệt đẹp bên mặt hồ Tây lộng gió.', location: 'Hồ Tây, Hà Nội' },
        { time: '19:00', period: 'Tối', title: 'Chả cá Lã Vọng & Food tour đêm Phố Cổ – Tạ Hiện', detail: 'Thưởng thức chả cá lăng truyền thống, kem Tràng Tiền và hòa mình vào không khí phố đi bộ về đêm.', location: 'Phố Cổ Hà Nội' },
      ],
    },
    {
      day: 2,
      title: 'Cố Đô Hoa Lư – Ngồi Đò Di Sản Tràng An – Chinh Phục Đỉnh Hang Múa',
      description: 'Hành trình về vùng đất non nước hữu tình Ninh Bình, ngồi thuyền xuyên hang động kỳ ảo Tràng An và ngắm toàn cảnh cánh đồng lúa Tam Cốc từ đỉnh Ngọa Long.',
      places: ['Cố đô Hoa Lư (Đền Vua Đinh – Vua Lê)', 'Quần thể Danh thắng Tràng An', 'Hang Sáng – Hang Tối – Hành Cung Vũ Lâm', 'Đỉnh Ngọa Long – Hang Múa', 'Ẩm thực Dê núi cơm cháy'],
      schedule: [
        { time: '07:30', period: 'Sáng', title: 'Khởi hành đi Ninh Bình & viếng Cố đô Hoa Lư', detail: 'Tham quan đền thờ Vua Đinh Tiên Hoàng và Vua Lê Đại Hành giữa thung lũng núi đá vôi.', location: 'Cố đô Hoa Lư' },
        { time: '10:00', period: 'Sáng', title: 'Ngồi đò khám phá Di sản Thế giới Tràng An (tuyến 3 giờ)', detail: 'Lênh đênh trên dòng sông Sào Khê xanh biếc, đi xuyên qua hệ thống hang động tự nhiên và phim trường Kong.', location: 'KDL Tràng An' },
        { time: '13:00', period: 'Trưa', title: 'Thưởng thức đặc sản Dê núi Ninh Bình & Cơm cháy sốt dê', detail: 'Dùng bữa trưa đậm đà hương vị cố đô với dê tái chanh, dê nướng tảng và cơm cháy giòn rụm.', location: 'Tràng An, Ninh Bình' },
        { time: '14:30', period: 'Chiều', title: 'Chinh phục 500 bậc đá Đỉnh Ngọa Long – Hang Múa', detail: 'Check-in tượng rồng đá trên đỉnh núi ngắm trọn dòng sông Ngô Đồng uốn lượn trước khi về lại Hà Nội lúc 19:00.', location: 'Hang Múa' },
      ],
    },
  ],

  'mien-trung-di-san-da-nang-hue-hoi-an-4n3d': [
    {
      day: 1,
      title: 'Đà Nẵng – Bán Đảo Sơn Trà – Chùa Linh Ứng – Biển Mỹ Khê',
      description: 'Chào đón thành phố đáng sống với khung cảnh biển trời Sơn Trà, tắm biển Mỹ Khê và thưởng thức hải sản tươi sống ven biển.',
      places: ['Bán đảo Sơn Trà', 'Chùa Linh Ứng Bãi Bụt', 'Biển Mỹ Khê', 'Cầu Rồng & Cầu Tình Yêu'],
      schedule: [
        { time: '10:00', period: 'Sáng', title: 'Đón sân bay Đà Nẵng & thưởng thức Mì Quảng đặc sản', detail: 'Xe đón đoàn tại sân bay, dùng bữa trưa địa phương và nhận phòng khách sạn.', location: 'Đà Nẵng' },
        { time: '14:30', period: 'Chiều', title: 'Tham quan Bán đảo Sơn Trà – Chùa Linh Ứng & tắm biển Mỹ Khê', detail: 'Ngắm toàn cảnh thành phố biển từ Sơn Trà rồi tự do đắm mình trong làn nước xanh mát.', location: 'Sơn Trà – Mỹ Khê' },
        { time: '19:00', period: 'Tối', title: 'Ăn tối hải sản & ngắm Cầu Rồng, Cầu Sông Hàn về đêm', detail: 'Dạo bộ ven sông Hàn, check-in Cầu Tình Yêu và thưởng thức không khí sôi động về đêm.', location: 'Sông Hàn, Đà Nẵng' },
      ],
    },
    {
      day: 2,
      title: 'Bà Nà Hills – Cầu Vàng – Làng Pháp – Phố Cổ Hội An Đêm Đèn Lồng',
      description: 'Chạm mây trên đỉnh Bà Nà Hills buổi sáng và đắm chìm trong vẻ đẹp hoài cổ rực rỡ đèn lồng tại Hội An buổi tối.',
      places: ['Cầu Vàng Bà Nà Hills', 'Làng Pháp & Vườn hoa Le Jardin', 'Ngũ Hành Sơn', 'Phố Cổ Hội An – Chùa Cầu', 'Sông Hoài'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Cáp treo Bà Nà Hills – Cầu Vàng – Vườn hoa Le Jardin', detail: 'Trải nghiệm 4 mùa trong một ngày, check-in Cầu Vàng và vui chơi Fantasy Park.', location: 'Bà Nà Hills' },
        { time: '12:00', period: 'Trưa', title: 'Buffet trưa tại Làng Pháp & dạo Quảng trường Nhật Thực', detail: 'Thưởng thức ẩm thực Âu – Á phong phú và xem biểu diễn nghệ thuật đường phố.', location: 'Làng Pháp' },
        { time: '16:30', period: 'Chiều', title: 'Di chuyển vào Phố Cổ Hội An – Chùa Cầu – Nhà Cổ Phùng Hưng', detail: 'Tản bộ giữa những mái ngói rêu phong, uống trà thảo mộc Mót và chụp ảnh hoàng hôn.', location: 'Phố Cổ Hội An' },
        { time: '19:00', period: 'Tối', title: 'Ăn tối đặc sản Cao Lầu, đi thuyền thả hoa đăng trên Sông Hoài', detail: 'Tận hưởng không gian lung linh đèn lồng và dạo chợ đêm Nguyễn Hoàng.', location: 'Sông Hoài, Hội An' },
      ],
    },
    {
      day: 3,
      title: 'Đèo Hải Vân – Vịnh Lăng Cô – Đại Nội Huế – Ca Huế Sông Hương',
      description: 'Băng qua Đèo Hải Vân hùng vĩ tiến về Cố đô Huế, tham quan Hoàng Thành triều Nguyễn và nghe Ca Huế trên dòng Hương Giang.',
      places: ['Đèo Hải Vân & Đầm Lập An', 'Đại Nội Huế', 'Ngọ Môn – Điện Thái Hòa', 'Phố đi bộ Huế', 'Thuyền rồng Ca Huế'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Vượt Đèo Hải Vân – Check-in Vịnh Lăng Cô & Đầm Lập An', detail: 'Dừng chân chụp ảnh cung đường đèo ven biển ngoạn mục bậc nhất Việt Nam.', location: 'Đèo Hải Vân' },
        { time: '12:00', period: 'Trưa', title: 'Thưởng thức Bún bò Huế, bánh nậm lọc & nhận phòng khách sạn', detail: 'Khám phá ẩm thực cố đô và nghỉ ngơi tại trung tâm thành phố Huế.', location: 'Trung tâm Huế' },
        { time: '14:30', period: 'Chiều', title: 'Khám phá Đại Nội Huế – Hoàng Thành – Tử Cấm Thành', detail: 'Tham quan các công trình kiến trúc cung đình Di sản Văn hóa Thế giới UNESCO.', location: 'Đại Nội Huế' },
        { time: '19:30', period: 'Tối', title: 'Cơm cung đình & lên thuyền rồng nghe Ca Huế trên Sông Hương', detail: 'Lắng nghe những làn điệu dân ca mượt mà và thả hoa đăng cầu bình an.', location: 'Sông Hương, Huế' },
      ],
    },
    {
      day: 4,
      title: 'Chùa Thiên Mụ – Làng Hương Thủy Xuân – Lăng Khải Định – Chợ Đông Ba',
      description: 'Khép lại hành trình di sản bằng nét thanh tịnh của Chùa Thiên Mụ, sắc màu rực rỡ làng hương và sự tinh xảo của Lăng Khải Định.',
      places: ['Chùa Thiên Mụ', 'Làng Hương Thủy Xuân', 'Lăng Vua Khải Định', 'Chợ Đông Ba'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Viếng Chùa Thiên Mụ & check-in Làng Hương Thủy Xuân', detail: 'Tham quan ngôi chùa cổ 400 năm tuổi và chụp ảnh bên hàng nghìn bó hương ngũ sắc.', location: 'Kim Long – Thủy Xuân' },
        { time: '10:00', period: 'Sáng', title: 'Tham quan Lăng Vua Khải Định', detail: 'Chiêm ngưỡng tuyệt tác nghệ thuật khảm sành sứ giao thoa kiến trúc Á – Âu.', location: 'Lăng Khải Định' },
        { time: '12:30', period: 'Trưa', title: 'Ăn trưa đặc sản Huế, mua sắm Chợ Đông Ba & tiễn sân bay', detail: 'Mua mè xửng, trà cung đình, tôm chua và khởi hành ra sân bay kết thúc hành trình 4N3Đ.', location: 'Chợ Đông Ba' },
      ],
    },
  ],

  'vung-tau-nghi-duong-cuoi-tuan-2n1d': [
    {
      day: 1,
      title: 'TP.HCM – Tượng Chúa Kitô Vua – Mũi Nghinh Phong – Tắm Biển Bãi Sau – Chợ Đêm',
      description: 'Chuyến đi biển thư giãn cuối tuần với cung đường ven biển Hạ Long – Thùy Vân lộng gió, check-in Cổng Trời Mũi Nghinh Phong và đại tiệc hải sản Xóm Lưới.',
      places: ['Tượng Chúa Kitô Vua Núi Nhỏ', 'Mũi Nghinh Phong & Cổng Trời', 'Bãi Sau (Đường Thùy Vân)', 'Chợ Hải Sản Xóm Lưới', 'Chợ Đêm Vũng Tàu'],
      schedule: [
        { time: '07:30', period: 'Sáng', title: 'Khởi hành từ Quận 1 đi Vũng Tàu bằng xe Limousine VIP', detail: 'Di chuyển êm ái theo cao tốc Long Thành – Dầu Giây, dừng ăn sáng bánh canh Long Hương.', location: 'TP.HCM – Vũng Tàu' },
        { time: '10:00', period: 'Sáng', title: 'Chinh phục Tượng Chúa Kitô Vua & Check-in Mũi Nghinh Phong', detail: 'Leo hơn 800 bậc thang ngắm toàn cảnh biển Đông bao la, chụp ảnh tại Cổng Trời Mũi Nghinh Phong.', location: 'Núi Nhỏ, Vũng Tàu' },
        { time: '12:30', period: 'Trưa', title: 'Thưởng thức Lẩu cá đuối Hoàng Minh & nhận phòng khách sạn', detail: 'Dùng bữa trưa đậm đà với lẩu cá đuối măng chua và nhận phòng view biển Bãi Sau.', location: 'Trung tâm Vũng Tàu' },
        { time: '15:30', period: 'Chiều', title: 'Tắm biển Bãi Sau & cà phê ngắm hoàng hôn Bãi Trước', detail: 'Thả mình trong sóng biển mát lạnh, sau đó nhâm nhi cà phê bên con đường biển Trần Phú.', location: 'Bãi Sau – Bãi Trước' },
        { time: '19:00', period: 'Tối', title: 'Thưởng thức hải sản tươi Xóm Lưới & dạo Chợ Đêm Vũng Tàu', detail: 'Ăn ốc hương, ghẹ hấp, bạch tuộc nướng sa tế và dạo công viên Bãi Trước mát rượi.', location: 'Chợ Đêm Vũng Tàu' },
      ],
    },
    {
      day: 2,
      title: 'Ngọn Hải Đăng Vũng Tàu – Bạch Dinh – Bánh Khọt Gốc Vú Sữa – Bến Du Thuyền Marina',
      description: 'Đón nắng sớm trên con đường hoa sứ lên Ngọn Hải Đăng, thưởng thức bánh khọt giòn rụm và ghé Bạch Dinh trước khi trở về Sài Gòn.',
      places: ['Ngọn Hải Đăng Vũng Tàu', 'Quán Sữa Chua Cô Tiên', 'Di tích Bạch Dinh', 'Bánh Khọt Gốc Vú Sữa', 'Bến Du Thuyền Marina'],
      schedule: [
        { time: '07:30', period: 'Sáng', title: 'Check-in Ngọn Hải Đăng cổ & ăn Sữa chua Cô Tiên', detail: 'Chạy qua cung đường cây bông gòn tuyệt đẹp, ngắm toàn cảnh Vũng Tàu từ độ cao 170m và ăn trứng lòng đào, sữa chua.', location: 'Ngọn Hải Đăng' },
        { time: '10:00', period: 'Sáng', title: 'Tham quan Dinh thự cổ Bạch Dinh & Bánh khọt trứ danh', detail: 'Khám phá kiến trúc Pháp cổ trên sườn Núi Lớn và thưởng thức bánh khọt tôm tươi giòn tan cuốn rau sống.', location: 'Bạch Dinh' },
        { time: '13:00', period: 'Trưa', title: 'Check-in Bến Du Thuyền Marina, mua Bông lan trứng muối & về TP.HCM', detail: 'Mua bánh bông lan trứng muối Gốc Cột Điện làm quà và lên xe limousine về Sài Gòn lúc 16:30.', location: 'Vũng Tàu – TP.HCM' },
      ],
    },
  ],

  'kham-pha-sai-gon-cu-chi-2n1d': [
    {
      day: 1,
      title: 'Dinh Độc Lập – Nhà Thờ Đức Bà – Bưu Điện Trung Tâm – Bảo Tàng – Du Thuyền Sông Sài Gòn',
      description: 'Trọn vẹn nét giao thoa kiến trúc Đông Dương cổ kính và nhịp sống hiện đại bậc nhất tại trung tâm Quận 1, kết thúc bằng bữa tối lãng mạn trên sông Sài Gòn.',
      places: ['Dinh Độc Lập', 'Nhà Thờ Đức Bà & Đường Sách', 'Bưu Điện Trung Tâm Sài Gòn', 'Bảo tàng Chứng tích Chiến tranh', 'Phố đi bộ Nguyễn Huệ', 'Du thuyền ăn tối Sông Sài Gòn'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Cà phê vợt Sài Gòn & tham quan Dinh Độc Lập', detail: 'Khám phá di tích lịch sử đặc biệt với phòng khánh tiết, hầm chỉ huy và khuôn viên xanh mát.', location: 'Dinh Độc Lập, Quận 1' },
        { time: '10:30', period: 'Sáng', title: 'Check-in Bưu Điện Trung Tâm – Nhà Thờ Đức Bà – Đường Sách', detail: 'Chiêm ngưỡng kiến trúc Pháp cổ hơn 130 năm tuổi và dạo bước trên con đường sách rợp bóng cây.', location: 'Công Xã Paris, Quận 1' },
        { time: '12:30', period: 'Trưa', title: 'Ăn trưa Cơm tấm Sài Gòn & nhận phòng khách sạn', detail: 'Thưởng thức cơm tấm sườn bì chả chuẩn vị và nghỉ ngơi buổi trưa.', location: 'Quận 1, TP.HCM' },
        { time: '15:00', period: 'Chiều', title: 'Tham quan Bảo tàng Chứng tích Chiến tranh & Nhà Hát Thành Phố', detail: 'Tìm hiểu tư liệu lịch sử quý giá, sau đó check-in Landmark 81 hoặc dạo phố đi bộ Nguyễn Huệ.', location: 'Trung tâm Quận 1' },
        { time: '19:00', period: 'Tối', title: 'Ăn tối trên Du thuyền 5 sao Sông Sài Gòn ngắm thành phố lên đèn', detail: 'Thưởng thức ẩm thực Việt – Âu kết hợp nhạc sống khi tàu lướt qua Bến Bạch Đằng và cầu Ba Son lung linh.', location: 'Bến Bạch Đằng' },
      ],
    },
    {
      day: 2,
      title: 'Địa Đạo Củ Chi – Bắn Súng Thể Thao – Chợ Bến Thành – Phố Ẩm Thực',
      description: 'Hành trình về vùng đất thép thành đồng khám phá mê cung lòng đất dài hơn 200km, thưởng thức khoai mì chấm muối vừng và mua sắm tại Chợ Bến Thành.',
      places: ['Khu di tích Địa Đạo Củ Chi (Bến Dược / Bến Đình)', 'Bếp Hoàng Cầm & Hầm Địa Đạo', 'Chợ Bến Thành', 'Chợ Hoa Hồ Thị Kỷ / Cà phê Chung cư 42 Nguyễn Huệ'],
      schedule: [
        { time: '08:00', period: 'Sáng', title: 'Khởi hành đi Địa Đạo Củ Chi – Khám phá mê cung dưới lòng đất', detail: 'Xem phim tư liệu, chui thử đoạn hầm địa đạo thực tế, tham quan bếp Hoàng Cầm không khói và thưởng thức khoai mì luộc muối mè.', location: 'Địa Đạo Củ Chi' },
        { time: '12:30', period: 'Trưa', title: 'Thưởng thức Bò tơ Củ Chi cuốn bánh tráng phơi sương', detail: 'Dùng bữa trưa đặc sản bò tơ nướng mọi, lẩu dựng bò và rau rừng Trảng Bàng.', location: 'Củ Chi' },
        { time: '15:00', period: 'Chiều', title: 'Mua sắm Chợ Bến Thành & Check-in Chung cư 42 Nguyễn Huệ', detail: 'Khám phá biểu tượng thương mại Sài Gòn, uống trà đào/cà phê ngắm phố đi bộ và kết thúc hành trình.', location: 'Chợ Bến Thành, Quận 1' },
      ],
    },
  ],

  'hugo-hoi-an-discovery-seed': [
    {
      day: 1,
      title: 'Rừng Dừa Bảy Mẫu – Làng Rau Trà Quế – Phố Cổ Hội An – Đêm Đèn Lồng Sông Hoài',
      description: 'Trải nghiệm ngồi thuyền thúng len lỏi rừng dừa nước, tham gia làm nông dân tại làng rau hữu cơ Trà Quế và đắm chìm trong vẻ đẹp cổ kính của Phố Hội về đêm.',
      places: ['Rừng Dừa Bảy Mẫu Cẩm Thanh', 'Làng Rau Hữu Cơ Trà Quế', 'Chùa Cầu Nhật Bản', 'Hội Quán Phúc Kiến & Nhà Cổ Tấn Ký', 'Sông Hoài & Chợ Đêm Nguyễn Hoàng'],
      schedule: [
        { time: '08:30', period: 'Sáng', title: 'Trải nghiệm thuyền thúng tại Rừng Dừa Bảy Mẫu', detail: 'Xem biểu diễn múa thúng xoay vòng ngoạn mục, quăng chài bắt cá và nghe hò khoan miền Trung.', location: 'Cẩm Thanh, Hội An' },
        { time: '11:00', period: 'Trưa', title: 'Tham quan Làng Rau Trà Quế & học nấu ăn đặc sản Hội An', detail: 'Tự tay chế biến và thưởng thức bánh xèo Hội An, tam hữu, mì Quảng với rau thơm hữu cơ hái tại vườn.', location: 'Làng Rau Trà Quế' },
        { time: '15:00', period: 'Chiều', title: 'Khám phá Phố Cổ Hội An – Chùa Cầu – Hội Quán Phúc Kiến', detail: 'Tản bộ qua những dãy nhà cổ tường vàng, thăm Nhà cổ Tấn Ký và thưởng thức cà phê sân thượng ngắm mái ngói âm dương.', location: 'Phố Cổ Hội An' },
        { time: '19:00', period: 'Tối', title: 'Thả đèn hoa đăng Sông Hoài & thưởng thức Cao Lầu – Cơm Gà', detail: 'Ngắm hàng nghìn chiếc đèn lồng rực rỡ phản chiếu xuống mặt sông, chơi bài chòi dân gian và dạo chợ đêm.', location: 'Sông Hoài, Hội An' },
      ],
    },
    {
      day: 2,
      title: 'Đạp Xe Làng Gốm Thanh Hà – Biển An Bàng – Lò Gạch Cũ – Tạm Biệt Phố Hội',
      description: 'Tận hưởng buổi sáng bình yên đạp xe qua cánh đồng lúa xanh mướt, tự tay nặn gốm truyền thống 500 năm tuổi và thư giãn bên bãi biển An Bàng.',
      places: ['Phố Cổ Hội An buổi sáng sớm', 'Làng Gốm Thanh Hà', 'Cánh đồng lúa & Lò Gạch Cũ', 'Bãi Biển An Bàng'],
      schedule: [
        { time: '07:00', period: 'Sáng', title: 'Uống cà phê sáng Phố Cổ bình yên & thưởng thức Bánh Mì Phượng', detail: 'Cảm nhận Hội An tĩnh lặng không ồn ã trong ánh nắng sớm mai và đạp xe ra ngoại ô.', location: 'Phố Cổ Hội An' },
        { time: '09:00', period: 'Sáng', title: 'Tham quan Làng Gốm Thanh Hà & Công viên Đất Nung', detail: 'Trải nghiệm tự xoay bàn gốm làm quà lưu niệm dưới sự hướng dẫn của các nghệ nhân địa phương.', location: 'Làng Gốm Thanh Hà' },
        { time: '11:30', period: 'Trưa', title: 'Tắm biển & ăn trưa hải sản tại Bãi Biển An Bàng', detail: 'Thư giãn tại một trong những bãi biển đẹp nhất châu Á trước khi xe đưa về Đà Nẵng.', location: 'Biển An Bàng' },
      ],
    },
  ],
};

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  let updated = 0;
  for (const [slug, days] of Object.entries(RICH_ITINERARIES)) {
    const res = await client.query(
      `UPDATE tours SET itinerary_days = $1::jsonb WHERE slug = $2 RETURNING title`,
      [JSON.stringify(days), slug]
    );
    if (res.rowCount && res.rowCount > 0) {
      updated++;
      console.log(`Enriched: ${res.rows[0].title} (${days.length} days, ${days.reduce((n, d) => n + d.schedule.length, 0)} timeline slots)`);
    }
  }

  await client.end();
  console.log(`Successfully enriched ${updated} tours!`);
}

main().catch((err) => {
  console.error('Failed to enrich tour itineraries:', err);
  process.exit(1);
});
