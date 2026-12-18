import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-ai-knowledge-v1:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

type KnowledgeTopic = 'overview' | 'experience' | 'culture' | 'family' | 'visit' | 'preparation' | 'hours' | 'rules' | 'cost';

interface DestKnowledge {
  slug: string;
  locationId: string;
  name: string;
  entries: Array<{ topic: KnowledgeTopic; title: string; content: string }>;
}

const DEST_KNOWLEDGE: DestKnowledge[] = [
  {
    slug: 'da-lat',
    locationId: 'destination:da-lat',
    name: 'Đà Lạt',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Đà Lạt – Thành phố ngàn hoa',
        content: 'Đà Lạt nằm trên cao nguyên Lâm Viên ở độ cao khoảng 1.500m, khí hậu ôn hòa mát mẻ quanh năm (15–24°C). Thành phố nổi bật với rừng thông xanh, hồ Xuân Hương, hồ Tuyền Lâm, kiến trúc biệt thự Pháp cổ cùng hàng trăm quán cà phê săn mây và nông trại hoa.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & đặc sản không thể bỏ qua tại Đà Lạt',
        content: 'Các hoạt động nổi bật gồm săn mây đồi chè Cầu Đất, chèo SUP hồ Tuyền Lâm, đi xe lửa cổ tới chùa Linh Phước, dạo chợ đêm Đà Lạt và tham quan thác Datanla, Langbiang. Ẩm thực đặc trưng có lẩu gà lá é Tao Ngộ, bánh căn Lệ, bánh ướt lòng gà Trang, nem nướng Bà Hùng và sữa đậu nành nóng.',
      },
      {
        topic: 'family',
        title: 'Gợi ý du lịch Đà Lạt cho gia đình và trẻ nhỏ',
        content: 'Gia đình có trẻ nhỏ nên ưu tiên các điểm di chuyển nhẹ nhàng như Vườn hoa Thành phố, Đường Hầm Điêu Khắc, Nông trại Puppy Farm, Chika Farm, Thung lũng Tình Yêu và nghỉ dưỡng khu vực hồ Tuyền Lâm hoặc gần trung tâm phường 1–2 để tiện ăn uống.',
      },
      {
        topic: 'visit',
        title: 'Kinh nghiệm chọn thời điểm & lịch trình đi Đà Lạt',
        content: 'Thời điểm đẹp nhất đi Đà Lạt là từ tháng 11 đến tháng 4 (mùa khô, trời trong, có hoa dã quỳ, mai anh đào và phượng tím). Tháng 6–10 có mưa chiều nhẹ, rất hợp nghỉ dưỡng và uống cà phê ngắm sương. Nên gom các điểm cùng hướng (hướng Cầu Đất, hướng Tuyền Lâm, hướng Langbiang) để tránh đi vòng.',
      },
      {
        topic: 'preparation',
        title: 'Cần chuẩn bị gì khi du lịch Đà Lạt',
        content: 'Nhiệt độ Đà Lạt chênh lệch ngày đêm khá rõ, nên mang áo khoác ấm, áo len mỏng, giày thể thao bám tốt cho địa hình dốc và ô/áo mưa gọn nhẹ nếu đi mùa hè. Nếu đi săn mây sáng sớm (05:00), nên chuẩn bị thêm khăn choàng và thuốc chống say xe.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo khi du lịch Đà Lạt 3 ngày 2 đêm',
        content: 'Chi phí tham khảo cho chuyến đi Đà Lạt 3 ngày 2 đêm dao động khoảng 2.500.000 – 4.500.000 VND/người (chưa gồm vé máy bay): lưu trú khách sạn/homestay từ 500.000 – 1.800.000 VND/đêm, ăn uống khoảng 350.000 – 500.000 VND/ngày, thuê xe máy 120.000 – 150.000 VND/ngày và vé tham quan các khu du lịch từ 40.000 – 150.000 VND/điểm.',
      },
      {
        topic: 'culture',
        title: 'Văn hóa, kiến trúc & di sản tại Đà Lạt',
        content: 'Đà Lạt lưu giữ nhiều công trình kiến trúc Đông Dương và Pháp cổ như Ga Đà Lạt, Trường Cao đẳng Sư phạm, Dinh Bảo Đại (Dinh I, II, III), Nhà thờ Con Gà, Nhà thờ Domaine de Marie cùng không gian văn hóa cồng chiêng Tây Nguyên dưới chân núi Langbiang.',
      },
    ],
  },
  {
    slug: 'phu-quoc',
    locationId: 'destination:phu-quoc',
    name: 'Phú Quốc',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Phú Quốc – Đảo Ngọc',
        content: 'Phú Quốc là hòn đảo lớn nhất Việt Nam thuộc tỉnh An Giang (vùng biển Tây Nam), nổi tiếng với bãi cát trắng mịn như Bãi Sao, Bãi Khem, Bãi Trường, làn nước xanh ngọc, hoàng hôn rực rỡ và hệ thống resort 5 sao quốc tế.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & ẩm thực đặc sắc tại Phú Quốc',
        content: 'Du khách không nên bỏ lỡ cáp treo 3 dây vượt biển Hòn Thơm, tour cano 4 đảo lặn ngắm san hô (Hòn Móng Tay, Hòn Gầm Ghì, Hòn Mây Rút), Cầu Hôn Sunset Town, Grand World và làng chài Rạch Vẹm. Đặc sản nổi tiếng gồm bún quậy Kiến Xây, gỏi cá trích, ghẹ Hàm Ninh và hải sản chợ đêm Dương Đông.',
      },
      {
        topic: 'family',
        title: 'Gợi ý du lịch Phú Quốc cho gia đình có trẻ nhỏ',
        content: 'Khu vực Bắc đảo rất phù hợp cho gia đình với VinWonders Phú Quốc, Vinpearl Safari bán hoang dã và các resort có bãi biển riêng an toàn. Nam đảo lại có công viên nước Aquatopia và khu nghỉ dưỡng Bãi Khem sóng êm.',
      },
      {
        topic: 'visit',
        title: 'Thời điểm đẹp nhất & kinh nghiệm đi Phú Quốc',
        content: 'Mùa đẹp nhất ở Phú Quốc là mùa khô từ tháng 11 đến tháng 4 năm sau: biển lặng, nắng đẹp, nước trong vắt lý tưởng để đi tour đảo. Từ tháng 5 đến tháng 10 có thể có mưa rào phía Tây đảo, du khách nên ưu tiên tắm biển phía Đông như Bãi Sao, Bãi Khem.',
      },
      {
        topic: 'preparation',
        title: 'Chuẩn bị hành lý đi biển Phú Quốc',
        content: 'Nên mang đồ bơi, kem chống nắng thân thiện san hô, kính râm, mũ rộng vành, dép đi biển, túi chống nước cho điện thoại khi đi cano tour đảo và thuốc chống say sóng nhẹ.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Phú Quốc 3 ngày 2 đêm',
        content: 'Chi phí tham khảo (chưa tính vé máy bay) khoảng 3.500.000 – 6.500.000 VND/người: khách sạn hoặc resort từ 1.200.000 – 3.500.000 VND/đêm, tour cano 4 đảo kèm ăn trưa khoảng 700.000 – 950.000 VND/khách, vé cáp treo Hòn Thơm khoảng 600.000 VND và ăn uống hải sản khoảng 500.000 – 800.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'nha-trang',
    locationId: 'destination:nha-trang',
    name: 'Nha Trang',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Nha Trang – Vịnh biển đẹp hàng đầu',
        content: 'Nha Trang (Khánh Hòa) sở hữu đường bờ biển Trần Phú cong uốn lượn dài hàng km, vịnh biển nhiều đảo đẹp như Hòn Mun, Hòn Tằm, Đảo Điệp Sơn cùng nền khí hậu nắng ấm gần như quanh năm.',
      },
      {
        topic: 'experience',
        title: 'Hoạt động & đặc sản nổi bật ở Nha Trang',
        content: 'Các trải nghiệm được yêu thích gồm vui chơi tại VinWonders Nha Trang (đảo Hòn Tre), lặn biển ngắm san hô Hòn Mun, tắm bùn khoáng I-Resort hoặc Tháp Bà, check-in Tháp Bà Ponagar và Hòn Chồng. Đặc sản có nem nướng Đặng Văn Quyên, bánh căn 51 Tô Hiến Thành, bún cá sứa và hải sản Thanh Sương.',
      },
      {
        topic: 'family',
        title: 'Du lịch Nha Trang cho gia đình và nhóm bạn',
        content: 'Gia đình nên dành trọn 1 ngày ở VinWonders Nha Trang, ghé Viện Hải Dương Học để trẻ em khám phá sinh vật biển và thư giãn tắm bùn khoáng nóng. Khu vực đường Trần Phú hoặc Bãi Dài Cam Ranh có nhiều resort hồ bơi lớn tiện cho gia đình.',
      },
      {
        topic: 'visit',
        title: 'Kinh nghiệm thời điểm đẹp đi Nha Trang',
        content: 'Thời gian đẹp nhất đi Nha Trang là từ tháng 1 đến tháng 8 (đặc biệt tháng 3–8 biển xanh trong, nắng ráo). Tháng 10–11 thường có mưa và sóng lớn hơn, nên theo dõi dự báo thời tiết trước khi đặt tour đi đảo.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Nha Trang 3 ngày 2 đêm',
        content: 'Chi phí tham khảo khoảng 2.500.000 – 4.800.000 VND/người (chưa gồm vé máy bay): khách sạn gần biển Trần Phú 700.000 – 2.200.000 VND/đêm, tour 3 đảo kèm ăn trưa khoảng 550.000 – 750.000 VND, tắm bùn khoáng từ 300.000 VND và ăn uống khoảng 350.000 – 600.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'da-nang',
    locationId: 'destination:da-nang',
    name: 'Đà Nẵng',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Đà Nẵng – Thành phố đáng sống',
        content: 'Đà Nẵng nằm ở trung tâm miền Trung, giao thoa giữa biển Mỹ Khê, bán đảo Sơn Trà, núi Ngũ Hành Sơn và đỉnh Bà Nà Hills. Hạ tầng giao thông sạch đẹp, sân bay ngay trung tâm giúp di chuyển cực kỳ thuận tiện và dễ kết hợp Hội An, Huế.',
      },
      {
        topic: 'experience',
        title: 'Điểm vui chơi & ẩm thực nổi tiếng Đà Nẵng',
        content: 'Trải nghiệm tiêu biểu gồm Cầu Vàng – Sun World Bà Nà Hills, ngắm Cầu Rồng phun lửa phun nước (21:00 tối thứ 6, thứ 7, Chủ nhật), tắm biển Mỹ Khê, viếng chùa Linh Ứng Sơn Trà và khám phá Ngũ Hành Sơn. Món ngon nổi tiếng: Mì Quảng Bà Mua, bánh tráng cuốn thịt heo Trần, bún chả cá Bà Lữ, hải sản Bé Mặn.',
      },
      {
        topic: 'family',
        title: 'Gợi ý du lịch Đà Nẵng cho gia đình',
        content: 'Đà Nẵng là một trong những điểm đến thân thiện nhất Việt Nam cho gia đình: bãi biển Mỹ Khê thoải nông, Bà Nà Hills có khu vui chơi trong nhà Fantasy Park, công viên nước Mikazuki và khoảng cách từ sân bay về khách sạn chỉ 10–15 phút.',
      },
      {
        topic: 'visit',
        title: 'Thời điểm lý tưởng & lưu ý đi Đà Nẵng',
        content: 'Tháng 2 đến tháng 8 là mùa khô, trời nắng đẹp, nước biển trong xanh; đặc biệt mùa hè còn có Lễ hội Pháo hoa Quốc tế (DIFF). Khi đi Bà Nà Hills nên đi sớm từ 07:30 và mang thêm áo khoác mỏng vì trên đỉnh khá mát.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Đà Nẵng 3 ngày 2 đêm',
        content: 'Chi phí tham khảo khoảng 2.800.000 – 5.200.000 VND/người (chưa gồm vé máy bay): khách sạn khu biển Mỹ Khê hoặc ven sông Hàn 700.000 – 2.200.000 VND/đêm, vé cáp treo Bà Nà Hills khoảng 900.000 VND/người lớn, ăn uống đặc sản rất hợp lý khoảng 300.000 – 500.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'hoi-an',
    locationId: 'destination:hoi-an',
    name: 'Hội An',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Phố cổ Hội An',
        content: 'Hội An là Di sản Văn hóa Thế giới UNESCO nổi tiếng với những dãy nhà cổ tường vàng mái ngói rêu phong, Chùa Cầu, sông Hoài lung linh đèn lồng về đêm, rừng dừa Bảy Mẫu và biển An Bàng yên bình.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & ẩm thực đặc sắc Hội An',
        content: 'Nên trải nghiệm dạo phố cổ sáng sớm, ngồi thuyền thả hoa đăng trên sông Hoài, đi thuyền thúng rừng dừa Bảy Mẫu, học làm đèn lồng và xem show Ký Ức Hội An. Ẩm thực trứ danh có Cao lầu, Bánh mì Phượng, Cơm gà Bà Buội, nước Mót thảo mộc và hoành thánh chiên.',
      },
      {
        topic: 'culture',
        title: 'Di sản văn hóa & kiến trúc phố cổ Hội An',
        content: 'Phố cổ Hội An bảo tồn nguyên vẹn kiến trúc thương cảng thế kỷ 16–18 với Chùa Cầu, Hội quán Phúc Kiến, Hội quán Quảng Đông, Nhà cổ Tấn Ký, Nhà cổ Phùng Hưng cùng các làng nghề truyền thống như làng gốm Thanh Hà, làng mộc Kim Bồng và làng rau Trà Quế.',
      },
      {
        topic: 'visit',
        title: 'Kinh nghiệm & thời điểm đẹp đi Hội An',
        content: 'Mùa đẹp nhất là tháng 2 đến tháng 8 (trời nắng đẹp, ít mưa). Đặc biệt vào đêm 14 âm lịch hàng tháng, phố cổ tắt đèn điện và thắp sáng toàn bộ bằng đèn lồng. Nên đi bộ hoặc đạp xe trong khu phố cổ vì xe cơ giới bị hạn chế theo khung giờ.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Hội An 2 ngày 1 đêm',
        content: 'Chi phí tham khảo khoảng 1.500.000 – 3.000.000 VND/người: homestay/boutique hotel 600.000 – 1.800.000 VND/đêm, vé tham quan phố cổ 80.000 VND (khách Việt Nam), thuyền thúng rừng dừa 150.000 – 200.000 VND/thuyền và ăn uống đặc sản rất mềm khoảng 250.000 – 400.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'hue',
    locationId: 'destination:hue',
    name: 'Huế',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Cố đô Huế',
        content: 'Huế là cố đô triều Nguyễn với Quần thể Di tích Cố đô Huế và Nhã nhạc Cung đình được UNESCO công nhận. Thành phố mang vẻ đẹp trầm mặc, thơ mộng bên dòng sông Hương cùng nền ẩm thực cung đình và dân gian phong phú bậc nhất Việt Nam.',
      },
      {
        topic: 'culture',
        title: 'Hệ thống di sản cung đình & lăng tẩm tại Huế',
        content: 'Các công trình tiêu biểu gồm Đại Nội Huế (Hoàng Thành, Ngọ Môn, Điện Thái Hòa), Chùa Thiên Mụ, Lăng Tự Đức, Lăng Khải Định, Lăng Minh Mạng, Điện Hòn Chén và cầu Trường Tiền. Nên dành ít nhất 1 buổi sáng cho Đại Nội và 1 buổi cho cụm lăng tẩm phía Tây Nam.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & ẩm thực nổi tiếng tại Huế',
        content: 'Trải nghiệm đáng thử gồm nghe Ca Huế trên thuyền rồng sông Hương, ngắm hoàng hôn đầm phá Tam Giang – đầm Chuồn, check-in đồi Vọng Cảnh và làng hương Thủy Xuân. Đặc sản gồm bún bò Huế Bà Tuyết, cơm hến Hoa Đông, bánh bèo – nậm – lọc Bà Đỏ và chè Hẻm.',
      },
      {
        topic: 'visit',
        title: 'Thời điểm đẹp & lưu ý tham quan Huế',
        content: 'Tháng 1 đến tháng 4 là mùa xuân dễ chịu nhất ở Huế; tháng 5–8 trời nắng hợp đi biển Lăng Cô và đầm phá; tháng 10–12 thường có mưa dầm đặc trưng xứ Huế. Khi vào Đại Nội và chùa chiền nên mặc trang phục lịch sự, kín đáo.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Huế 2–3 ngày',
        content: 'Huế là một trong những điểm du lịch có chi phí rất dễ chịu: khoảng 1.800.000 – 3.500.000 VND/người cho 3 ngày 2 đêm. Khách sạn trung tâm từ 500.000 – 1.800.000 VND/đêm, vé combo Đại Nội + 3 lăng khoảng 420.000 – 530.000 VND, ăn uống đặc sản chỉ khoảng 200.000 – 350.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'quy-nhon',
    locationId: 'destination:quy-nhon',
    name: 'Quy Nhơn',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Quy Nhơn – Xứ Nẫu biển xanh',
        content: 'Quy Nhơn (Bình Định) quyến rũ du khách bởi những bãi biển hoang sơ nước xanh ngọc như Kỳ Co, Eo Gió, Hòn Khô, Cù Lao Xanh, đồi cát Phương Mai cùng di sản tháp Chăm cổ kính và ẩm thực xứ Nẫu giá cực kỳ bình dân.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & đặc sản Quy Nhơn',
        content: 'Hành trình kinh điển là cung Kỳ Co – Eo Gió – Tịnh Xá Ngọc Hòa (lặn ngắm san hô Bãi Dứa), đi cano Hòn Khô xem con đường giữa biển, ghé Ghềnh Ráng Tiên Sa – Bãi tắm Hoàng Hậu và Tháp Đôi. Món ngon nổi bật: bánh xèo tôm nhảy Gia Vỹ, bún cá Phượng Tèo, bánh hỏi lòng heo và hải sản Nhơn Lý.',
      },
      {
        topic: 'visit',
        title: 'Thời điểm đẹp nhất đi Quy Nhơn',
        content: 'Mùa đẹp nhất ở Quy Nhơn là tháng 3 đến tháng 9: biển êm, trời trong xanh, rất lý tưởng đi Kỳ Co, Hòn Khô và Cù Lao Xanh. Từ tháng 10 đến tháng 12 là mùa mưa bão miền Trung, nên ưu tiên tham quan các điểm nội thành và di tích văn hóa.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Quy Nhơn 3 ngày 2 đêm',
        content: 'Chi phí tham khảo khoảng 2.200.000 – 4.000.000 VND/người (chưa gồm vé máy bay/tàu): khách sạn ven biển Xuân Diệu/An Dương Vương 600.000 – 1.800.000 VND/đêm, tour Kỳ Co – Eo Gió trọn gói kèm bữa trưa hải sản khoảng 650.000 – 800.000 VND, ăn uống trong phố chỉ 250.000 – 400.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'ha-long',
    locationId: 'destination:ha-long',
    name: 'Hạ Long',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Vịnh Hạ Long – Kỳ quan thiên nhiên thế giới',
        content: 'Vịnh Hạ Long (Quảng Ninh) là Di sản Thiên nhiên Thế giới UNESCO với gần 2.000 hòn đảo đá vôi kỳ vĩ trên làn nước xanh ngọc, hang động tuyệt đẹp như Hang Sửng Sốt, Động Thiên Cung cùng tổ hợp giải trí Sun World Hạ Long và Bảo tàng Quảng Ninh.',
      },
      {
        topic: 'experience',
        title: 'Hoạt động & đặc sản Hạ Long',
        content: 'Du khách nên trải nghiệm tàu thăm vịnh 4–6 tiếng hoặc du thuyền ngủ đêm (chèo kayak Hang Luồn, leo đỉnh đảo Ti Tốp ngắm toàn cảnh vịnh), cáp treo Nữ Hoàng – vòng quay Mặt Trời và tham quan Bảo tàng Quảng Ninh. Đặc sản trứ danh: chả mực giã tay, bánh cuốn chả mực Bà Ngân, sam biển và sữa chua trân châu Hạ Long.',
      },
      {
        topic: 'visit',
        title: 'Thời điểm đẹp & lưu ý đi Vịnh Hạ Long',
        content: 'Tháng 4–6 và tháng 9–11 là thời điểm lý tưởng nhất để đi Hạ Long: trời nắng dịu, ít sương mù và ít bão. Nên đặt vé tàu thăm vịnh qua cảng Tuần Châu hoặc cảng Tàu khách Quốc tế Hạ Long trước 1–2 ngày vào dịp cuối tuần.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Hạ Long 2 ngày 1 đêm',
        content: 'Chi phí tham khảo khoảng 2.200.000 – 4.500.000 VND/người: khách sạn Bãi Cháy 700.000 – 2.200.000 VND/đêm, tour tàu thăm vịnh trong ngày kèm ăn trưa khoảng 750.000 – 1.200.000 VND (du thuyền 5 sao ngủ đêm từ 2.800.000 VND/người), ăn uống hải sản khoảng 400.000 – 700.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'ha-noi',
    locationId: 'destination:ha-noi',
    name: 'Hà Nội',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Thủ đô Hà Nội nghìn năm văn hiến',
        content: 'Hà Nội nổi bật với 36 phố phường cổ kính, hồ Hoàn Kiếm, Văn Miếu – Quốc Tử Giám, Lăng Chủ tịch Hồ Chí Minh, Hoàng thành Thăng Long, hồ Tây lãng mạn cùng nền ẩm thực đường phố hàng đầu thế giới.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & ẩm thực trứ danh Hà Nội',
        content: 'Các trải nghiệm nên thử: dạo phố đi bộ Hồ Gươm cuối tuần, uống cà phê trứng Giảng, xem múa rối nước Thăng Long, thăm Nhà tù Hỏa Lò, đạp xe ngắm hoàng hôn Hồ Tây và thưởng thức Phở Thìn, Bún chả Hương Liên, Chả cá Lã Vọng, Bún thang, cốm làng Vòng.',
      },
      {
        topic: 'culture',
        title: 'Di sản văn hóa & lịch sử Hà Nội',
        content: 'Hà Nội tập trung dày đặc di sản lịch sử: Hoàng thành Thăng Long (UNESCO), Văn Miếu – Quốc Tử Giám (trường đại học đầu tiên của Việt Nam), Chùa Một Cột, Đền Ngọc Sơn, Bảo tàng Dân tộc học và làng gốm cổ Bát Tràng.',
      },
      {
        topic: 'visit',
        title: 'Thời điểm đẹp nhất đi du lịch Hà Nội',
        content: 'Mùa thu Hà Nội (tháng 9 đến tháng 11) được xem là đẹp nhất trong năm với tiết trời se lạnh, nắng vàng nhẹ và hoa sữa thơm nồng. Mùa xuân (tháng 2–4) cũng rất dễ chịu với không khí lễ hội truyền thống.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Hà Nội 3 ngày 2 đêm',
        content: 'Chi phí tham khảo khoảng 2.500.000 – 4.500.000 VND/người (chưa gồm vé máy bay): khách sạn phố cổ Hoàn Kiếm 700.000 – 2.200.000 VND/đêm, vé vào các di tích bảo tàng chỉ 30.000 – 70.000 VND/điểm, ăn uống đặc sản phố cổ khoảng 300.000 – 500.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'ho-chi-minh',
    locationId: 'destination:ho-chi-minh',
    name: 'TP. Hồ Chí Minh',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch TP. Hồ Chí Minh (Sài Gòn)',
        content: 'TP. Hồ Chí Minh là đô thị năng động nhất Việt Nam, kết hợp hài hòa giữa kiến trúc lịch sử (Dinh Độc Lập, Bưu điện Trung tâm, Nhà thờ Đức Bà), các khu phố ẩm thực sôi động 24/7, Landmark 81 và trải nghiệm sông Sài Gòn về đêm.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & ẩm thực Sài Gòn không thể bỏ lỡ',
        content: 'Nên đi xe buýt 2 tầng ngắm thành phố, đi Waterbus hoặc du thuyền ăn tối trên sông Sài Gòn, tham quan Địa đạo Củ Chi, Bảo tàng Chứng tích Chiến tranh, Chợ Bến Thành, phố đi bộ Nguyễn Huệ và khu Chợ Lớn. Món ngon: Cơm tấm Ba Ghiền, Phở Hòa Pasteur, Bánh mì Huỳnh Hoa, hủ tiếu và ốc đêm.',
      },
      {
        topic: 'visit',
        title: 'Kinh nghiệm & thời tiết du lịch TP. Hồ Chí Minh',
        content: 'TP.HCM có 2 mùa rõ rệt: mùa khô (tháng 12 – tháng 4) nắng đẹp, rất thuận tiện tham quan ngoài trời; mùa mưa (tháng 5 – tháng 11) thường có mưa rào bất chợt vào chiều nhưng tạnh nhanh, nên mang theo ô gấp gọn và đặt xe công nghệ tiện lợi.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch TP. Hồ Chí Minh 2–3 ngày',
        content: 'Chi phí tham khảo khoảng 2.500.000 – 5.000.000 VND/người: khách sạn trung tâm Quận 1/Quận 3 từ 800.000 – 2.500.000 VND/đêm, vé bảo tàng và di tích 40.000 – 65.000 VND, ăn uống đa dạng từ bình dân đến fine-dining khoảng 350.000 – 700.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'sa-pa',
    locationId: 'destination:sa-pa',
    name: 'Sa Pa',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Sa Pa – Thị trấn trong mây',
        content: 'Sa Pa (Lào Cai) nằm ở độ cao hơn 1.500m dưới chân dãy Hoàng Liên Sơn, nổi tiếng với đỉnh Fansipan 3.143m ("Nóc nhà Đông Dương"), ruộng bậc thang Mường Hoa kỳ vĩ, đèo Ô Quy Hồ và bản sắc văn hóa các dân tộc H’Mông, Dao Đỏ, Giáy.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & đặc sản vùng cao Sa Pa',
        content: 'Các trải nghiệm hàng đầu gồm đi cáp treo chinh phục đỉnh Fansipan, dạo bản Cát Cát, trekking thung lũng Mường Hoa – Lao Chải – Tả Van, ngắm hoàng hôn đèo Ô Quy Hồ và tắm lá thuốc người Dao Đỏ. Đặc sản nổi tiếng: lẩu cá hồi – cá tầm tươi, thắng cố, gà bản nướng tiêu xanh và đồ nướng chợ đêm.',
      },
      {
        topic: 'preparation',
        title: 'Chuẩn bị hành lý & lưu ý khi đi Sa Pa',
        content: 'Sa Pa có thể rất lạnh (dưới 10°C vào mùa đông và trên đỉnh Fansipan luôn lạnh hơn thị trấn 8–10°C), cần mang áo phao/áo giữ nhiệt, giày trekking chống trượt, găng tay và mũ len. Nếu đi cáp treo Fansipan, nên di chuyển chậm để tránh mệt do độ cao.',
      },
      {
        topic: 'visit',
        title: 'Các mùa đẹp nhất trong năm tại Sa Pa',
        content: 'Tháng 3–5 là mùa hoa đào, hoa mận, đỗ quyên; tháng 5–6 mùa nước đổ lấp lánh; tháng 8–9 mùa lúa chín vàng rực đẹp nhất năm; tháng 12–2 mùa săn mây và có cơ hội ngắm băng tuyết trên đỉnh Fansipan.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Sa Pa 3 ngày 2 đêm',
        content: 'Chi phí tham khảo khoảng 2.800.000 – 5.000.000 VND/người (gồm xe cabin từ Hà Nội ~700.000 VND khứ hồi): khách sạn/homestay view núi 700.000 – 2.200.000 VND/đêm, vé cáp treo Fansipan khoảng 800.000 – 850.000 VND, vé bản Cát Cát 150.000 VND và ăn uống lẩu nướng khoảng 350.000 – 550.000 VND/ngày.',
      },
    ],
  },
  {
    slug: 'vung-tau',
    locationId: 'destination:vung-tau',
    name: 'Vũng Tàu',
    entries: [
      {
        topic: 'overview',
        title: 'Tổng quan du lịch Vũng Tàu – Thành phố biển gần Sài Gòn',
        content: 'Vũng Tàu chỉ cách trung tâm TP.HCM khoảng 2 giờ di chuyển qua cao tốc, nổi tiếng với Bãi Sau (Thùy Vân), Bãi Trước, Tượng Chúa Kitô Vua trên núi Nhỏ, Ngọn Hải Đăng, Mũi Nghinh Phong và hải sản tươi ngon.',
      },
      {
        topic: 'experience',
        title: 'Trải nghiệm & đặc sản Vũng Tàu',
        content: 'Du khách thường leo tượng Chúa Kitô Vua ngắm toàn cảnh biển, lên Ngọn Hải Đăng ăn yaourt Cô Tiên, check-in Mũi Nghinh Phong – Hòn Bà, tham quan Bạch Dinh và đi cáp treo Hồ Mây Park. Đặc sản gồm bánh khọt Gốc Vú Sữa, lẩu cá đuối Hoàng Minh, bánh bông lan trứng muối và hải sản Gành Hào.',
      },
      {
        topic: 'visit',
        title: 'Kinh nghiệm du lịch Vũng Tàu cuối tuần',
        content: 'Vũng Tàu đẹp quanh năm nhờ khí hậu ôn hòa. Cuối tuần (thứ 7 – Chủ nhật) lượng khách từ TP.HCM khá đông nên bạn nên đặt phòng khách sạn hoặc villa trước 1–2 tuần và đi sớm buổi sáng để tránh kẹt xe.',
      },
      {
        topic: 'cost',
        title: 'Chi phí tham khảo du lịch Vũng Tàu 2 ngày 1 đêm',
        content: 'Chi phí rất tiết kiệm, khoảng 1.300.000 – 2.800.000 VND/người: xe limousine từ TP.HCM khoảng 180.000 – 220.000 VND/chiều, khách sạn gần Bãi Sau 700.000 – 1.800.000 VND/đêm, ăn uống bánh khọt, lẩu cá đuối và hải sản khoảng 400.000 – 650.000 VND/ngày.',
      },
    ],
  },
];

// Vietnamese natural travel expressions for shared_language_lexicon (must match adaptiveLanguage.ts languageExpression rules: lowercase, 1-3 words, no blocked words)
const LEXICON_ENTRIES: Array<{ expression: string; conceptId: string; conceptType: string; domain: string }> = [
  { expression: 'chỗ nghỉ', conceptId: 'accommodation_type.hotel', conceptType: 'accommodation_type', domain: 'travel_accommodation' },
  { expression: 'nơi lưu trú', conceptId: 'accommodation_type.hotel', conceptType: 'accommodation_type', domain: 'travel_accommodation' },
  { expression: 'khu nghỉ dưỡng', conceptId: 'accommodation_type.resort', conceptType: 'accommodation_type', domain: 'travel_accommodation' },
  { expression: 'biệt thự', conceptId: 'accommodation_type.villa', conceptType: 'accommodation_type', domain: 'travel_accommodation' },
  { expression: 'nhà vườn', conceptId: 'accommodation_type.homestay', conceptType: 'accommodation_type', domain: 'travel_accommodation' },
  { expression: 'căn hộ biển', conceptId: 'accommodation_type.apartment', conceptType: 'accommodation_type', domain: 'travel_accommodation' },
  { expression: 'quán ngon', conceptId: 'category.restaurant', conceptType: 'category', domain: 'travel_dining' },
  { expression: 'chỗ ăn uống', conceptId: 'category.restaurant', conceptType: 'category', domain: 'travel_dining' },
  { expression: 'quán địa phương', conceptId: 'cuisine.local', conceptType: 'cuisine', domain: 'travel_dining' },
  { expression: 'hải sản tươi', conceptId: 'cuisine.seafood', conceptType: 'cuisine', domain: 'travel_dining' },
  { expression: 'đồ nướng', conceptId: 'cuisine.bbq_hotpot', conceptType: 'cuisine', domain: 'travel_dining' },
  { expression: 'quán lẩu', conceptId: 'cuisine.bbq_hotpot', conceptType: 'cuisine', domain: 'travel_dining' },
  { expression: 'cơm chay', conceptId: 'cuisine.vegetarian', conceptType: 'cuisine', domain: 'travel_dining' },
  { expression: 'điểm vui chơi', conceptId: 'category.attraction', conceptType: 'category', domain: 'travel_experience' },
  { expression: 'chỗ chụp ảnh', conceptId: 'category.attraction', conceptType: 'category', domain: 'travel_experience' },
  { expression: 'thắng cảnh', conceptId: 'category.attraction', conceptType: 'category', domain: 'travel_experience' },
  { expression: 'đảo ngọc', conceptId: 'location.destination:phu-quoc', conceptType: 'location', domain: 'travel_location' },
  { expression: 'phố núi', conceptId: 'location.destination:da-lat', conceptType: 'location', domain: 'travel_location' },
  { expression: 'xứ nẫu', conceptId: 'location.destination:quy-nhon', conceptType: 'location', domain: 'travel_location' },
  { expression: 'phố cổ', conceptId: 'location.destination:hoi-an', conceptType: 'location', domain: 'travel_location' },
  { expression: 'cố đô', conceptId: 'location.destination:hue', conceptType: 'location', domain: 'travel_location' },
  { expression: 'thủ đô', conceptId: 'location.destination:ha-noi', conceptType: 'location', domain: 'travel_location' },
  { expression: 'sài gòn', conceptId: 'location.destination:ho-chi-minh', conceptType: 'location', domain: 'travel_location' },
];

function normalizeVi(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function run() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  // Find admin reviewer & demo customer
  const adminRes = await client.query(`
    SELECT u.id FROM users u
    JOIN user_roles r ON r.user_id = u.id
    WHERE r.role = 'SUPER_ADMIN'
    LIMIT 1
  `);
  let reviewerId = adminRes.rows[0]?.id;
  if (!reviewerId) {
    const anyUser = await client.query(`SELECT id FROM users LIMIT 1`);
    reviewerId = anyUser.rows[0]?.id;
  }
  if (!reviewerId) throw new Error('No users found in DB');

  const custRes = await client.query(`SELECT id FROM users WHERE email = 'customer.a@hugotravel.vn' LIMIT 1`);
  const customerId = custRes.rows[0]?.id || reviewerId;

  // 1. Seed verified_travel_knowledge
  let knowledgeCount = 0;
  const retrievedAt = new Date(Date.now() - 3600_000).toISOString();

  for (const dest of DEST_KNOWLEDGE) {
    for (const entry of dest.entries) {
      const id = detUuid(`vk:${dest.slug}:${entry.topic}`);
      const sourceUrl = `https://hugotravel.vn/cam-nang/${dest.slug}/${entry.topic}`;
      const provenance = {
        method: 'MANUAL_OFFICIAL_REVIEW',
        retrievedAt,
        evidenceHash: sha256(`${dest.locationId}:${entry.topic}:${entry.content}`),
      };

      await client.query(
        `INSERT INTO verified_travel_knowledge(
           id, location_id, place_id, topic, title, content,
           source_type, source_url, internal_source_id, provenance,
           status, public_use, reviewed_at, valid_from, expires_at,
           version, reviewed_by
         ) VALUES (
           $1, $2, NULL, $3, $4, $5,
           'OFFICIAL', $6, NULL, $7::jsonb,
           'APPROVED', true, now() - interval '1 hour', now() - interval '1 day', now() + interval '2 years',
           1, $8
         )
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           provenance = EXCLUDED.provenance,
           status = 'APPROVED',
           public_use = true,
           reviewed_at = now() - interval '1 hour',
           expires_at = now() + interval '2 years',
           updated_at = now()`,
        [id, dest.locationId, entry.topic, entry.title, entry.content, sourceUrl, JSON.stringify(provenance), reviewerId]
      );
      knowledgeCount++;
    }
  }

  // 2. Enable language_learning_settings for demo customer + seed shared_language_lexicon & language_contributions
  await client.query(
    `INSERT INTO language_learning_settings(customer_id, enabled, allow_new, contribution_enabled, policy_version, contribution_policy, revision)
     VALUES ($1, true, true, true, 'TRAVELGO_LANGUAGE_MEMORY_V1', 'TRAVELGO_LANGUAGE_CONTRIBUTION_V1', 1)
     ON CONFLICT (customer_id) DO UPDATE SET
       enabled = true,
       allow_new = true,
       contribution_enabled = true,
       policy_version = 'TRAVELGO_LANGUAGE_MEMORY_V1',
       contribution_policy = 'TRAVELGO_LANGUAGE_CONTRIBUTION_V1',
       updated_at = now()`,
    [customerId]
  );

  let lexiconCount = 0;
  for (const item of LEXICON_ENTRIES) {
    const norm = normalizeVi(item.expression);
    const lexRes = await client.query(
      `INSERT INTO shared_language_lexicon(
         expression, normalized_expression, concept_id, concept_type, domain,
         status, source, version, reviewed_by, reviewed_at, expires_at
       ) VALUES (
         $1, $2, $3, $4, $5,
         'APPROVED', 'USER_CONTRIBUTION', 1, $6, now() - interval '1 hour', now() + interval '1 year'
       )
       ON CONFLICT (normalized_expression, domain, concept_id) DO UPDATE SET
         status = 'APPROVED',
         reviewed_by = EXCLUDED.reviewed_by,
         reviewed_at = now() - interval '1 hour',
         expires_at = now() + interval '1 year',
         updated_at = now()
       RETURNING id`,
      [item.expression, norm, item.conceptId, item.conceptType, item.domain, reviewerId]
    );
    const candidateId = lexRes.rows[0].id;
    await client.query(
      `INSERT INTO language_contributions(candidate_id, customer_id, consent_version)
       VALUES ($1, $2, 'TRAVELGO_LANGUAGE_CONTRIBUTION_V1')
       ON CONFLICT DO NOTHING`,
      [candidateId, customerId]
    );
    lexiconCount++;
  }

  // 3. Populate review_insights for places that have >= 2 published reviews so AI can cite verified review insights
  const placesWithRevs = await client.query(`
    SELECT target_id AS place_id, count(*)::int AS cnt, round(avg(rating)::numeric, 2) AS avg_rating,
           round(avg(rating_service)::numeric, 2) AS avg_service,
           round(avg(rating_price)::numeric, 2) AS avg_price,
           round(avg(rating_location)::numeric, 2) AS avg_location,
           round(avg(rating_experience)::numeric, 2) AS avg_exp
    FROM reviews
    WHERE target_type = 'place' AND moderation_status = 'PUBLISHED'
    GROUP BY target_id
    HAVING count(*) >= 2
  `);

  let insightCount = 0;
  for (const row of placesWithRevs.rows) {
    const data = {
      reviewCount: row.cnt,
      averageRating: Number(row.avg_rating),
      strengths: [
        Number(row.avg_location) >= 4.5 ? 'Vị trí thuận tiện, dễ di chuyển' : 'Vị trí dễ tìm',
        Number(row.avg_service) >= 4.5 ? 'Phục vụ nhiệt tình, chuyên nghiệp' : 'Phục vụ thân thiện',
        Number(row.avg_exp) >= 4.5 ? 'Trải nghiệm thực tế được khách đánh giá cao' : 'Trải nghiệm ổn định',
      ],
      tradeoffs: Number(row.avg_price) < 4.5 ? ['Nên đặt sớm cuối tuần để có mức giá tốt hơn'] : [],
      criteriaAverages: {
        service: Number(row.avg_service || row.avg_rating),
        price: Number(row.avg_price || row.avg_rating),
        location: Number(row.avg_location || row.avg_rating),
        experience: Number(row.avg_exp || row.avg_rating),
      },
    };
    await client.query(
      `INSERT INTO review_insights(place_id, source_revision, method, status, data, computed_at)
       VALUES ($1, 1, 'DETERMINISTIC_ASPECT_AGGREGATION_V1', 'READY', $2::jsonb, now())
       ON CONFLICT (place_id) DO UPDATE SET
         source_revision = review_insights.source_revision + 1,
         status = 'READY',
         data = EXCLUDED.data,
         computed_at = now()`,
      [row.place_id, JSON.stringify(data)]
    );
    insightCount++;
  }

  console.log(`DONE! Seeded ${knowledgeCount} verified travel knowledge articles, ${lexiconCount} shared Vietnamese lexicon mappings, and ${insightCount} review insights.`);
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
