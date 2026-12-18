export interface DestinationGuideInfo {
  slug: string;
  name: string;
  province: string;
  locationId: string;
  cityQuery: string;
  intro: string;
  gallery: { url: string; caption: string }[];
  gettingThere: string;
  gettingAround: string;
  foodIntro: string;
  shopping: string;
  bestTime: string;
  tips: string[];
}

export const DESTINATION_GUIDES: DestinationGuideInfo[] = [
  {
    slug: 'da-lat',
    name: 'Đà Lạt',
    province: 'Lâm Đồng',
    locationId: 'destination:da-lat',
    cityQuery: 'Đà Lạt',
    intro:
      'Đà Lạt là một thành phố du lịch xinh đẹp thuộc tỉnh Lâm Đồng, khách du lịch thường gọi nơi đây là thành phố ngàn hoa hay thành phố ngàn sương. Đà Lạt là một nơi lý tưởng với bầu không khí trong lành, mát mẻ quanh năm; du khách khi đến đây sẽ cảm nhận được những ngày bình yên cùng khung cảnh thiên nhiên mộc mạc, gần gũi, thưởng thức những món ăn nóng hổi đặc trưng miền núi và khám phá vô vàn điểm du lịch hấp dẫn.',
    gallery: [
      { url: '/images/travel/da-lat-lake-1920.webp', caption: 'Hồ Tuyền Lâm & rừng thông Đà Lạt buổi sớm' },
      { url: '/images/travel/interior-cozy-1600.webp', caption: 'Không gian nghỉ dưỡng ấm cúng giữa cao nguyên' },
      { url: '/images/travel/interior-drake-1600.webp', caption: 'Góc thưởng trà & cà phê giữa thành phố sương mù' },
      { url: '/images/travel/interior-royal-1600.webp', caption: 'Biệt thự phong cách Pháp cổ đặc trưng Đà Lạt' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khu nghỉ dưỡng cao cấp bên đồi thông xanh' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh đón tiếp ấm áp giữa tiết trời se lạnh' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng nghỉ hướng thung lũng mờ sương' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Không gian thư giãn đọc sách chiều cao nguyên' },
      { url: '/images/travel/interior-london-1600.webp', caption: 'Góc lưu trú tinh tế gần trung tâm Chợ Đà Lạt' },
      { url: '/images/travel/sa-pa-1920.webp', caption: 'Biển mây buổi bình minh trên vùng núi cao' },
    ],
    gettingThere:
      'Bạn có thể bay thẳng tới sân bay Liên Khương (cách trung tâm Đà Lạt khoảng 30km, đi taxi hoặc xe bus sân bay mất 40 phút). Từ TP.HCM, nhiều du khách chọn xe limousine giường nằm hoặc cabin đôi chạy khoảng 6–7 giờ, rất tiện lợi khi đi chuyến đêm để sáng sớm đón bình minh tại phố núi.',
    gettingAround:
      'Thuê xe máy (khoảng 100.000 – 150.000đ/ngày) là cách linh hoạt nhất để len lỏi qua các con dốc, đồi thông và quán cà phê săn mây. Nếu đi theo gia đình hoặc nhóm đông, bạn có thể gọi taxi/xe công nghệ hoặc thuê ô tô tự lái/có tài xế theo ngày.',
    foodIntro:
      'Ẩm thực Đà Lạt nổi tiếng với những món nóng hổi hợp khí hậu se lạnh như lẩu gà lá é, bánh căn xíu mại, nem nướng, bánh tráng nướng chợ đêm, sữa đậu nành nóng và hàng loạt tiệm cà phê view thung lũng thơ mộng.',
    shopping:
      'Chợ Đà Lạt và khu vực đường Nguyễn Thị Minh Khai là nơi lý tưởng để mua đặc sản làm quà: hồng treo gió, dâu tây tươi, trà atiso, mứt hoa quả sấy dẻo, cà phê Cầu Đất và các sản phẩm len thủ công.',
    bestTime:
      'Đà Lạt đẹp quanh năm nhưng lý tưởng nhất là mùa khô từ tháng 11 đến tháng 4 năm sau: tháng 11–12 có mùa hoa dã quỳ và cỏ hồng; tháng 1–2 rực rỡ hoa mai anh đào; tháng 3–4 trời nắng nhẹ rất thích hợp săn mây sáng sớm.',
    tips: [
      'Mang theo áo khoác ấm, khăn choàng vì nhiệt độ sáng sớm và ban đêm thường xuống 13–17°C.',
      'Nếu muốn săn mây tại Đồi Chè Cầu Đất hoặc đồi Đa Phú, nên xuất phát từ 4h45 – 5h15 sáng.',
      'Các cung đường đèo ngoại ô khá dốc và nhiều sương mù, cần kiểm tra phanh xe kỹ khi tự chạy xe máy.',
    ],
  },
  {
    slug: 'phu-quoc',
    name: 'Phú Quốc',
    province: 'An Giang',
    locationId: 'destination:phu-quoc',
    cityQuery: 'Phú Quốc',
    intro:
      'Phú Quốc – Đảo Ngọc lớn nhất Việt Nam – nổi tiếng với những bãi cát trắng mịn như kem, làn nước biển xanh ngọc bích, hệ sinh thái san hô rực rỡ ở quần đảo An Thới và những buổi chiều hoàng hôn đỏ rực đẹp bậc nhất Đông Nam Á.',
    gallery: [
      { url: '/images/travel/phu-quoc-1920.webp', caption: 'Bãi Sao cát trắng nước trong xanh tại Phú Quốc' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khu nghỉ dưỡng hướng biển đảo Ngọc' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Không gian thư giãn nhiệt đới Phú Quốc' },
      { url: '/images/travel/nha-trang-1920.webp', caption: 'Làn nước xanh ngọc bích lý tưởng lặn ngắm san hô' },
      { url: '/images/travel/quy-nhon-coast-1600.webp', caption: 'Bãi biển hoang sơ & ghềnh đá đón nắng chiều' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng hướng biển mở cửa đón gió đại dương' },
      { url: '/images/travel/interior-aria-04-1600.webp', caption: 'Khu biệt thự nghỉ dưỡng riêng tư gần Bãi Trường' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Nội thất hiện đại chuẩn resort 5 sao' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Không gian lounge & nhà hàng hải sản ven biển' },
      { url: '/images/travel/vung-tau-1920.webp', caption: 'Hoàng hôn rực rỡ trên cung đường ven biển đảo Ngọc' },
    ],
    gettingThere:
      'Sân bay Quốc tế Phú Quốc có đường bay thẳng mỗi ngày từ Hà Nội, TP.HCM, Đà Nẵng và Cần Thơ. Ngoài ra, du khách từ miền Tây có thể đi tàu cao tốc từ Rạch Giá hoặc Hà Tiên ra cảng Bãi Vòng trong khoảng 1,5 – 2,5 giờ.',
    gettingAround:
      'Đảo khá rộng (Bắc đảo và Nam đảo cách nhau ~50km). Bạn nên thuê xe máy nếu thích khám phá tự do quanh Dương Đông, hoặc đặt xe 4–7 chỗ/taxi công nghệ khi đi các điểm xa như Grand World, Safari, Hòn Thơm hay Bãi Sao.',
    foodIntro:
      'Đừng bỏ lỡ món bún quậy tôm mực tươi ép tại chỗ, gỏi cá trích cuốn rau rừng, ghẹ Hàm Ninh hấp bia, nhum biển nướng mỡ hành và hải sản tươi sống tại Chợ Đêm Dương Đông.',
    shopping:
      'Đặc sản nổi tiếng nhất Phú Quốc gồm nước mắm cốt truyền thống, tiêu sọ đỏ Phú Quốc, rượu sim rừng, ngọc trai nuôi cấy và đậu phộng Chou Chou nhiều vị.',
    bestTime:
      'Mùa đẹp nhất đi Phú Quốc là mùa khô từ tháng 11 đến tháng 4 năm sau: biển lặng, nắng đẹp, nước trong xanh rất thích hợp đi tour cano 4 đảo và lặn ngắm san hô.',
    tips: [
      'Nên chia lịch trình 1 ngày cho Nam Đảo (4 đảo, cáp treo Hòn Thơm, Cầu Hôn) và 1 ngày cho Bắc Đảo hoặc Đông Đảo.',
      'Mang kem chống nắng, kính râm, túi chống nước điện thoại khi đi tour cano lặn biển.',
      'Chiều từ 17h00 – 18h00 là khung giờ vàng ngắm hoàng hôn tại Bãi Trường, Dinh Cậu hoặc Thị trấn Hoàng Hôn.',
    ],
  },
  {
    slug: 'nha-trang',
    name: 'Nha Trang',
    province: 'Khánh Hòa',
    locationId: 'destination:nha-trang',
    cityQuery: 'Nha Trang',
    intro:
      'Nha Trang là thành phố biển sôi động của tỉnh Khánh Hòa, sở hữu một trong những vịnh biển đẹp nhất thế giới với bờ cát dài ngay trung tâm đường Trần Phú, hàng chục hòn đảo hoang sơ, di sản Chăm Pa cổ kính và suối khoáng nóng thiên nhiên.',
    gallery: [
      { url: '/images/travel/nha-trang-1920.webp', caption: 'Toàn cảnh vịnh biển Nha Trang xanh biếc' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng nghỉ view vịnh biển Nha Trang' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Không gian ẩm thực & cà phê trung tâm' },
      { url: '/images/travel/phu-quoc-1920.webp', caption: 'Bãi cát mịn & nước trong vắt khu vực Hòn Mun' },
      { url: '/images/travel/da-nang-1920.webp', caption: 'Cung đường biển Trần Phú rực nắng sớm' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khách sạn 5 sao dọc tuyến đường biển trung tâm' },
      { url: '/images/travel/interior-aria-04-1600.webp', caption: 'Phòng Suite rộng rãi hướng vịnh Nha Trang' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Không gian nghỉ dưỡng chuẩn resort Bãi Dài' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh lễ tân sang trọng & khu vực buffet sáng' },
      { url: '/images/travel/interior-riff-1600.webp', caption: 'Góc thư giãn buổi tối sau chuyến du ngoạn đảo' },
    ],
    gettingThere:
      'Bay đến sân bay Quốc tế Cam Ranh (cách trung tâm Nha Trang khoảng 35km qua cung đường biển Bãi Dài tuyệt đẹp). Du khách cũng có thể đi tàu hỏa Bắc – Nam dừng ngay tại Ga Nha Trang ở trung tâm hoặc xe giường nằm cao tốc từ TP.HCM (chỉ khoảng 6 giờ).',
    gettingAround:
      'Trung tâm Nha Trang rất dễ đi lại bằng xe máy thuê, taxi/xe công nghệ hoặc xe buýt điện chạy dọc đường Trần Phú – Phạm Văn Đồng. Để tham quan Hòn Mun, Bãi Tranh, Con Sẻ Tre, bạn xuất phát bằng cano từ bến tàu Vĩnh Trường.',
    foodIntro:
      'Nha Trang là thiên đường ẩm thực biển với nem nướng Ninh Hòa, bánh canh chả cá, bún cá sứa, bánh căn hải sản, bò nướng Lạc Cảnh cùng rất nhiều quán hải sản tươi sống bình dân và cà phê sân vườn cực đẹp.',
    shopping:
      'Đặc sản mua về làm quà: yến sào Khánh Hòa, chả cá thu Nha Trang, mực một nắng, bánh xoài Cam Ranh, muối ớt xanh chấm hải sản tại Chợ Đầm.',
    bestTime:
      'Từ tháng 2 đến tháng 9 là khoảng thời gian nắng đẹp, biển êm và trong xanh nhất. Tháng 10 – 12 có thể có mưa rào nhẹ nhưng không khí dịu mát, ít đông đúc.',
    tips: [
      'Đi tour đảo Hòn Mun nên đi buổi sáng sớm để nước trong nhất và ít sóng.',
      'Kết hợp tắm bùn khoáng nóng tại I-Resort vào buổi chiều sau khi đi biển sẽ giúp thư giãn rất tốt.',
      'Tối nên tản bộ dọc công viên biển Trần Phú và ghé Chợ đêm Nha Trang.',
    ],
  },
  {
    slug: 'quy-nhon',
    name: 'Quy Nhơn',
    province: 'Gia Lai',
    locationId: 'destination:quy-nhon',
    cityQuery: 'Quy Nhơn',
    intro:
      'Quy Nhơn chinh phục du khách bằng vẻ đẹp hoang sơ yên bình của những vách đá dựng đứng ôm trọn biển xanh ngọc bích tại Kỳ Co – Eo Gió, những cụm tháp Chăm cổ kính và nền ẩm thực xứ Nẫu dân dã, thơm ngon với chi phí vô cùng dễ chịu.',
    gallery: [
      { url: '/images/travel/quy-nhon-coast-1600.webp', caption: 'Bờ biển xanh ngọc & ghềnh đá Quy Nhơn' },
      { url: '/images/travel/interior-aria-04-1600.webp', caption: 'Không gian nghỉ dưỡng ven biển Quy Nhơn' },
      { url: '/images/travel/interior-riff-1600.webp', caption: 'Góc thư giãn sau ngày khám phá biển đảo' },
      { url: '/images/travel/phu-quoc-1920.webp', caption: 'Làn nước hai màu trong vắt như Kỳ Co – Eo Gió' },
      { url: '/images/travel/nha-trang-1920.webp', caption: 'Toàn cảnh vịnh biển miền Trung bình yên' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng nghỉ thoáng mát đón gió biển Xuân Diệu' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Tiện nghi hiện đại tại trung tâm phố biển' },
      { url: '/images/travel/interior-cozy-1600.webp', caption: 'Homestay ấm cúng gần làng chài Nhơn Lý' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Khu nghỉ dưỡng cao cấp tại Ghềnh Ráng' },
      { url: '/images/travel/vung-tau-1920.webp', caption: 'Cung đường ven biển tuyệt đẹp xứ Nẫu' },
    ],
    gettingThere:
      'Bay thẳng đến sân bay Phù Cát (cách trung tâm Quy Nhơn khoảng 30km), đi xe buýt sân bay hoặc taxi khoảng 40 phút. Ngoài ra có thể đi tàu hỏa đến Ga Diêu Trì rồi di chuyển vào thành phố (15 phút).',
    gettingAround:
      'Thuê xe máy chạy qua cầu vượt biển Thị Nại sang bán đảo Phương Mai (Eo Gió – Kỳ Co – Đồi Cát) là trải nghiệm cực kỳ đáng thử. Nhóm đông hoặc gia đình nên thuê xe 4–7 chỗ trọn ngày.',
    foodIntro:
      'Ẩm thực Quy Nhơn nổi tiếng với bánh xèo tôm nhảy giòn tan, bún chả cá Phượng Tèo, bánh hỏi cháo lòng, gỏi cá mai, ốc biển và hải sản tươi ngon ngay làng chài Nhơn Lý.',
    shopping:
      'Quà đặc sản Quy Nhơn: bánh ít lá gai, nem Chợ Huyện, tré rơm Bình Định, mực ngào ớt tỏi và bánh hồng Tam Quan.',
    bestTime:
      'Từ tháng 3 đến tháng 9 là mùa khô nắng đẹp, nước biển Kỳ Co xanh trong hai màu tuyệt đẹp. Tránh mùa mưa bão tháng 10 – 11.',
    tips: [
      'Đi Eo Gió đẹp nhất vào buổi sáng sớm (6h–8h) hoặc chiều muộn (15h30–17h30) để tránh nắng gắt.',
      'Nhớ ghé Tịnh Xá Ngọc Hòa ngay sát Eo Gió và Đồi Cát Phương Mai trên cùng một cung đường.',
    ],
  },
  {
    slug: 'da-nang',
    name: 'Đà Nẵng',
    province: 'Đà Nẵng',
    locationId: 'destination:da-nang',
    cityQuery: 'Đà Nẵng',
    intro:
      'Đà Nẵng – thành phố đáng sống bên bờ sông Hàn – hội tụ đủ biển xanh Mỹ Khê, bán đảo Sơn Trà nguyên sinh, đỉnh núi Chúa Bà Nà Hills với Cầu Vàng biểu tượng và những cây cầu hiện đại rực rỡ ánh đèn mỗi đêm.',
    gallery: [
      { url: '/images/travel/da-nang-1920.webp', caption: 'Bãi biển Mỹ Khê & bán đảo Sơn Trà, Đà Nẵng' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Khách sạn & không gian hiện đại ven sông Hàn' },
      { url: '/images/travel/interior-london-1600.webp', caption: 'Nghỉ dưỡng tiện nghi tại trung tâm Đà Nẵng' },
      { url: '/images/travel/hoi-an-1920.webp', caption: 'Dễ dàng kết nối di sản Phố cổ Hội An gần kề' },
      { url: '/images/travel/nha-trang-1920.webp', caption: 'Bãi biển cát mịn dọc tuyến Võ Nguyên Giáp' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khu nghỉ dưỡng cao cấp ven biển Mỹ Khê' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng hướng biển đón bình minh Đà Nẵng' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Không gian tiếp khách & phòng Suite sông Hàn' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh khách sạn sang trọng quận Hải Châu' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Khu thư giãn & ẩm thực cao cấp về đêm' },
    ],
    gettingThere:
      'Sân bay Quốc tế Đà Nẵng nằm ngay trong nội đô (chỉ mất 10 phút di chuyển ra biển Mỹ Khê hoặc Cầu Rồng). Tàu hỏa Bắc – Nam cũng dừng ngay Ga Đà Nẵng ở trung tâm quận Hải Châu.',
    gettingAround:
      'Đường phố Đà Nẵng rộng rãi, ít kẹt xe. Bạn có thể thuê xe máy, đi Grab/taxi rất tiện lợi và dễ dàng kết hợp đi Hội An (30km) hoặc vượt đèo Hải Vân ra Huế.',
    foodIntro:
      'Đừng bỏ qua Mì Quảng Bà Mua, bánh tráng cuốn thịt heo Trần, bún chả cá, bánh xèo nem lụi và hải sản tươi sống dọc tuyến đường biển Võ Nguyên Giáp.',
    shopping:
      'Chợ Hàn và Chợ Cồn là 2 khu chợ nổi tiếng nhất để mua chả bò Đà Nẵng, mực rim me, cá bò khô, bánh khô mè Bà Liễu và rong biển Mỹ Khê.',
    bestTime:
      'Tháng 3 đến tháng 8 trời nắng đẹp, biển êm, rất phù hợp tắm biển Mỹ Khê và vui chơi Bà Nà Hills. Tháng 6–7 thường có Lễ hội Pháo hoa Quốc tế Đà Nẵng (DIFF).',
    tips: [
      'Cầu Rồng phun lửa và nước vào 21h00 tối Thứ 6, Thứ 7 và Chủ nhật hàng tuần.',
      'Đi Bà Nà Hills nên khởi hành sớm từ 7h30 – 8h00 để đón thời tiết đẹp và chụp ảnh Cầu Vàng ít đông.',
    ],
  },
  {
    slug: 'hoi-an',
    name: 'Hội An',
    province: 'Đà Nẵng',
    locationId: 'destination:hoi-an',
    cityQuery: 'Hội An',
    intro:
      'Phố cổ Hội An – Di sản Văn hóa Thế giới UNESCO – lưu giữ gần như nguyên vẹn quần thể kiến trúc thương cảng cổ thế kỷ XVI–XVIII với những dãy nhà tường vàng, mái ngói rêu phong, Chùa Cầu biểu tượng và đêm đèn lồng lung linh bên sông Hoài.',
    gallery: [
      { url: '/images/travel/hoi-an-1920.webp', caption: 'Phố cổ Hội An rực rỡ sắc màu bên sông Hoài' },
      { url: '/images/travel/interior-royal-1600.webp', caption: 'Kiến trúc Đông Dương tinh tế tại Phố Hội' },
      { url: '/images/travel/interior-cozy-1600.webp', caption: 'Góc nghỉ dưỡng yên bình gần Phố cổ' },
      { url: '/images/travel/da-nang-1920.webp', caption: 'Biển An Bàng & Cửa Đại xanh mát cách phố cổ 4km' },
      { url: '/images/travel/hue-1920.webp', caption: 'Nét kiến trúc di sản cổ kính miền Trung' },
      { url: '/images/travel/interior-drake-1600.webp', caption: 'Không gian trà chiều & cà phê phố cổ' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Resort xanh mát bên dòng sông Thu Bồn' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Phòng nghỉ ấm cúng mang hơi thở truyền thống' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh boutique hotel tinh tế gần Chùa Cầu' },
      { url: '/images/travel/interior-riff-1600.webp', caption: 'Góc thư giãn buổi tối sau khi ngắm đèn lồng' },
    ],
    gettingThere:
      'Hội An cách sân bay Đà Nẵng khoảng 30km (di chuyển khoảng 45 phút bằng taxi, xe ghép hoặc xe buýt du lịch). Rất thuận tiện kết hợp trong hành trình Đà Nẵng – Hội An – Huế.',
    gettingAround:
      'Trong khu phố cổ ưu tiên đi bộ và xe đạp (hầu hết khách sạn/homestay đều cho mượn xe đạp miễn phí). Để ra biển An Bàng, Rừng Dừa Bảy Mẫu hay Làng rau Trà Quế có thể đạp xe hoặc đi xe máy.',
    foodIntro:
      'Hội An là thiên đường ẩm thực miền Trung với Cao Lầu Thanh, Bánh Mì Phượng, Cơm Gà Bà Buội, hoành thánh chiên, bánh bao bánh vạc, nước Mót thảo mộc và chè bắp Cẩm Nam.',
    shopping:
      'Hội An nổi tiếng với nghề may đo lấy nhanh trong ngày, đèn lồng lụa thủ công, đồ da, gốm Thanh Hà và bánh đậu xanh nướng.',
    bestTime:
      'Từ tháng 2 đến tháng 7 thời tiết khô ráo, nắng nhẹ. Đặc biệt ngày 14 Âm lịch hàng tháng có đêm phố cổ tắt đèn điện thắp sáng toàn bộ bằng đèn lồng và thả hoa đăng trên sông Hoài.',
    tips: [
      'Nên dạo phố cổ lúc 6h30 – 8h00 sáng để tận hưởng sự tĩnh lặng và chụp ảnh đẹp không vướng người.',
      'Trải nghiệm chèo thuyền thúng Rừng Dừa Bảy Mẫu nên đi vào buổi sáng hoặc chiều mát sau 15h30.',
    ],
  },
  {
    slug: 'hue',
    name: 'Huế',
    province: 'Huế',
    locationId: 'destination:hue',
    cityQuery: 'Huế',
    intro:
      'Cố đô Huế mang vẻ đẹp trầm mặc, thơ mộng bên dòng sông Hương hiền hòa với quần thể Di tích Hoàng Thành – Đại Nội, hệ thống lăng tẩm triều Nguyễn uy nghi, chùa Thiên Mụ cổ kính cùng nền ẩm thực cung đình và dân gian tinh tế bậc nhất Việt Nam.',
    gallery: [
      { url: '/images/travel/hue-1920.webp', caption: 'Cố đô Huế uy nghi & thơ mộng bên dòng sông Hương' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Kiến trúc di sản sang trọng tại trung tâm Huế' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Không gian lưu trú thanh lịch xứ Huế' },
      { url: '/images/travel/hoi-an-1920.webp', caption: 'Hành trình con đường di sản miền Trung' },
      { url: '/images/travel/ha-noi-1920.webp', caption: 'Không gian văn hóa – lịch sử cổ kính thanh bình' },
      { url: '/images/travel/interior-royal-1600.webp', caption: 'Nội thất hoàng gia lấy cảm hứng cung đình Nguyễn' },
      { url: '/images/travel/interior-drake-1600.webp', caption: 'Góc thưởng trà cung đình & cà phê muối Huế' },
      { url: '/images/travel/interior-cozy-1600.webp', caption: 'Phòng nghỉ ấm cúng hướng dòng Hương Giang' },
      { url: '/images/travel/interior-london-1600.webp', caption: 'Khách sạn trung tâm thuận tiện đi Đại Nội' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Không gian nghỉ dưỡng yên tĩnh bên vườn xanh' },
    ],
    gettingThere:
      'Bay thẳng tới sân bay Phú Bài (cách trung tâm Huế 15km), hoặc đi tàu hỏa "Kết nối Di sản Miền Trung" từ Đà Nẵng qua đèo Hải Vân – Vịnh Lăng Cô ngắm cảnh biển núi tuyệt đẹp.',
    gettingAround:
      'Thuê xe máy hoặc đi xích lô dạo quanh Kinh Thành Huế rất thú vị. Để đi các lăng tẩm ở phía Tây Nam (Lăng Khải Định, Tự Đức, Minh Mạng) và Làng hương Thủy Xuân, bạn có thể đi xe máy hoặc thuê ô tô nửa ngày.',
    foodIntro:
      'Huế được mệnh danh là kinh đô ẩm thực Việt: Bún bò Huế Bà Tuyết, Cơm hến Hoa Đông, bánh bèo nậm lọc Bà Đỏ, bánh ép, nem lụi, chè hẻm 20 món và Cà phê muối trứ danh.',
    shopping:
      'Chợ Đông Ba là điểm mua sắm đặc sản nổi tiếng nhất: mè xửng Thiên Hương, tôm chua Cô Ri, trà cung đình Đức Phượng, dầu tràm nguyên chất và nón lá bài thơ.',
    bestTime:
      'Mùa xuân (tháng 1 – tháng 4) tiết trời dịu mát, có lễ hội Festival Huế; mùa hè (tháng 5 – tháng 8) nắng ráo đẹp cho việc tham quan lăng tẩm và biển Thuận An, Lăng Cô.',
    tips: [
      'Mua vé combo Đại Nội + 2 hoặc 3 Lăng sẽ tiết kiệm đáng kể chi phí tham quan.',
      'Trang phục lịch sự khi vào Đại Nội, Chùa Thiên Mụ và các Lăng tẩm; nhớ mang mũ/ô vì khuôn viên Đại Nội rất rộng.',
    ],
  },
  {
    slug: 'ha-long',
    name: 'Hạ Long',
    province: 'Quảng Ninh',
    locationId: 'destination:ha-long',
    cityQuery: 'Hạ Long',
    intro:
      'Vịnh Hạ Long – Kỳ quan Thiên nhiên Thế giới được UNESCO hai lần công nhận – quyến rũ du khách với gần 2.000 hòn đảo đá vôi kỳ vĩ nhô lên giữa làn nước xanh ngọc bích, các hang động nhũ đá lộng lẫy và trải nghiệm ngủ đêm trên du thuyền 5 sao đẳng cấp.',
    gallery: [
      { url: '/images/travel/ha-long-1920.webp', caption: 'Vịnh Hạ Long hùng vĩ giữa biển trời Quảng Ninh' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Không gian nghỉ dưỡng sang trọng hướng vịnh' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Tiện nghi chuẩn 5 sao gần cảng du thuyền' },
      { url: '/images/travel/quy-nhon-coast-1600.webp', caption: 'Khung cảnh biển đảo và vách đá kỳ vĩ' },
      { url: '/images/travel/nha-trang-1920.webp', caption: 'Làn nước xanh ngọc lý tưởng chèo kayak trên vịnh' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng nghỉ ban công rộng nhìn ra Vịnh Hạ Long' },
      { url: '/images/travel/interior-aria-04-1600.webp', caption: 'Cabin & suite sang trọng cho hành trình nghỉ dưỡng' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Khu lưu trú hiện đại trung tâm Bãi Cháy' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Không gian nhà hàng hải sản & lounge hướng vịnh' },
      { url: '/images/travel/interior-royal-1600.webp', caption: 'Trải nghiệm nghỉ dưỡng đẳng cấp tại Tuần Châu' },
    ],
    gettingThere:
      'Từ Hà Nội di chuyển theo cao tốc Hà Nội – Hải Phòng – Hạ Long bằng xe limousine hoặc ô tô cá nhân chỉ mất 2 – 2,5 giờ. Du khách miền Trung/Nam có thể bay đến sân bay Vân Đồn hoặc Cát Bi (Hải Phòng).',
    gettingAround:
      'Hai khu vực chính là Bãi Cháy (khu du lịch, cảng tàu, Sun World) và Hòn Gai (trung tâm hành chính, Bảo tàng Quảng Ninh, ẩm thực bản địa), nối nhau qua Cầu Bãi Cháy, rất dễ di chuyển bằng taxi hoặc xe máy.',
    foodIntro:
      'Ẩm thực Hạ Long nức tiếng với chả mực giã tay, bánh cuốn chả mực Gốc Bàng, bún bề bề, sá sùng, sam biển, sữa chua trân châu Hạ Long và hải sản tươi tại Nhà hàng Hồng Hạnh.',
    shopping:
      'Đặc sản mua làm quà: chả mực giã tay Thoan / Bá Kiến, mực khô Cô Tô, ruốc tôm Hạ Long và hải sản khô tại Chợ Hạ Long 1.',
    bestTime:
      'Tháng 4 – tháng 6 và tháng 9 – tháng 11 thời tiết nắng nhẹ, trời trong xanh, rất lý tưởng để đi du thuyền tham quan vịnh, chèo kayak Hang Luồn và leo đảo Ti Tốp.',
    tips: [
      'Nên chọn tour du thuyền trong ngày (6 tiếng) hoặc ngủ đêm trên vịnh (2N1Đ) xuất phát từ cảng Tuần Châu / Cảng tàu quốc tế Hạ Long.',
      'Dành buổi chiều tham quan Bảo tàng Quảng Ninh và ăn tối hải sản bên khu vực Hòn Gai.',
    ],
  },
  {
    slug: 'ha-noi',
    name: 'Hà Nội',
    province: 'Hà Nội',
    locationId: 'destination:ha-noi',
    cityQuery: 'Hà Nội',
    intro:
      'Thủ đô Hà Nội hơn nghìn năm văn hiến là sự hòa quyện tinh tế giữa 36 phố phường cổ kính, Hồ Hoàn Kiếm yên bình, những di tích lịch sử biểu tượng như Văn Miếu – Quốc Tử Giám, Hoàng Thành Thăng Long cùng nền ẩm thực đường phố nổi tiếng khắp thế giới.',
    gallery: [
      { url: '/images/travel/ha-noi-1920.webp', caption: 'Thủ đô Hà Nội nghìn năm văn hiến' },
      { url: '/images/travel/interior-london-1600.webp', caption: 'Khách sạn boutique thanh lịch trung tâm Phố Cổ' },
      { url: '/images/travel/interior-royal-1600.webp', caption: 'Góc thưởng trà & ẩm thực Hà Thành' },
      { url: '/images/travel/hue-1920.webp', caption: 'Nét kiến trúc di sản trầm mặc cổ kính' },
      { url: '/images/travel/ha-long-1920.webp', caption: 'Dễ dàng kết hợp tour trong ngày đi Vịnh Hạ Long' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Không gian lưu trú 5 sao gần Hồ Hoàn Kiếm' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh đón tiếp phong cách Đông Dương tinh tế' },
      { url: '/images/travel/interior-drake-1600.webp', caption: 'Quán cà phê & không gian trò chuyện phố cổ' },
      { url: '/images/travel/interior-cozy-1600.webp', caption: 'Phòng nghỉ ấm áp giữa 36 phố phường' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Khách sạn hướng Hồ Tây yên tĩnh, thoáng đãng' },
    ],
    gettingThere:
      'Sân bay Quốc tế Nội Bài cách trung tâm Hoàn Kiếm khoảng 28km (đi taxi/xe buýt 86 hết 35–45 phút). Ga Hà Nội nằm ngay trung tâm thành phố kết nối toàn tuyến đường sắt Bắc – Nam.',
    gettingAround:
      'Đi bộ quanh Hồ Gươm & Phố Cổ, trải nghiệm xe buýt 2 tầng City Tour ngắm các di tích, hoặc dùng Grab/xe máy điện để di chuyển giữa Hoàn Kiếm – Ba Đình – Hồ Tây.',
    foodIntro:
      'Ẩm thực Hà Nội tinh tế với Phở Gia Truyền Bát Đàn, Bún Chả Hương Liên, Chả Cá Lã Vọng, bún thang, phở cuốn Ngũ Xã, cốm Làng Vòng và ly Cà phê trứng Giảng huyền thoại.',
    shopping:
      'Mua đặc sản Hà Nội tại phố Hàng Đường (ô mai), cốm Mễ Trì / Hàng Than, trà sen Tây Hồ, lụa Vạn Phúc và gốm sứ Bát Tràng.',
    bestTime:
      'Mùa thu Hà Nội (tháng 9 – tháng 11) là khoảng thời gian đẹp nhất năm với nắng vàng nhẹ, gió heo may và hương hoa sữa. Mùa xuân (tháng 2 – tháng 4) cũng rất dễ chịu.',
    tips: [
      'Phố đi bộ Hồ Hoàn Kiếm hoạt động từ tối Thứ 6 đến hết Chủ nhật hàng tuần với nhiều hoạt động văn hóa đường phố.',
      'Nên kết hợp đi trong ngày tới Ninh Bình (Tràng An – Hang Múa) hoặc Vịnh Hạ Long rất tiện lợi.',
    ],
  },
  {
    slug: 'ho-chi-minh',
    name: 'TP. Hồ Chí Minh',
    province: 'Hồ Chí Minh',
    locationId: 'destination:ho-chi-minh',
    cityQuery: 'Thành phố Hồ Chí Minh',
    intro:
      'Thành phố Hồ Chí Minh (Sài Gòn) là trung tâm kinh tế – văn hóa sôi động bậc nhất cả nước, nơi các công trình kiến trúc Pháp cổ hơn trăm năm như Bưu điện Trung tâm, Nhà thờ Đức Bà, Dinh Độc Lập đứng cạnh những tòa nhà chọc trời hiện đại và thiên đường ẩm thực hoạt động suốt 24/7.',
    gallery: [
      { url: '/images/travel/ho-chi-minh-1920.webp', caption: 'Sài Gòn năng động & rực rỡ sắc màu' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Không gian lưu trú sang trọng tại Quận 1' },
      { url: '/images/travel/interior-aria-04-1600.webp', caption: 'View trung tâm thành phố về đêm' },
      { url: '/images/travel/vung-tau-1920.webp', caption: 'Thuận tiện kết hợp chuyến đi biển Vũng Tàu cuối tuần' },
      { url: '/images/travel/ha-noi-1920.webp', caption: 'Công trình kiến trúc lịch sử giữa lòng đô thị' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khách sạn 5 sao dọc trục Đồng Khởi – Nguyễn Huệ' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh lễ tân đẳng cấp quốc tế trung tâm Sài Gòn' },
      { url: '/images/travel/interior-london-1600.webp', caption: 'Phòng Executive tiện nghi cho khách công tác & du lịch' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Không gian ẩm thực rooftop & café trung tâm' },
      { url: '/images/travel/interior-riff-1600.webp', caption: 'Lounge thư giãn sau ngày khám phá Sài Gòn 24/7' },
    ],
    gettingThere:
      'Sân bay Quốc tế Tân Sơn Nhất nằm ngay nội thành (chỉ mất 20–30 phút di chuyển vào Quận 1). Ga Sài Gòn và các bến xe Miền Đông/Miền Tây kết nối mọi tỉnh thành.',
    gettingAround:
      'Di chuyển cực kỳ thuận tiện bằng taxi công nghệ, xe buýt 2 tầng Hop-On Hop-Off, buýt đường sông (Saigon Waterbus) trên sông Sài Gòn hoặc đi bộ quanh trục Đồng Khởi – Nguyễn Huệ – Lê Lợi.',
    foodIntro:
      'Sài Gòn hội tụ tinh hoa ẩm thực khắp mọi miền: Cơm tấm Ba Ghiền, Phở Hòa Pasteur, Bánh mì Huỳnh Hoa, hủ tiếu Nam Vang, ốc đêm, cà phê sữa đá và những quán cà phê chung cư cổ độc đáo.',
    shopping:
      'Chợ Bến Thành, Đường Sách Nguyễn Văn Bình, các trung tâm thương mại Vincom Đồng Khởi, Saigon Centre (Takashimaya) và các con phố thời trang local brand tại Quận 1 & Quận 3.',
    bestTime:
      'Mùa khô từ tháng 12 đến tháng 4 năm sau trời nắng đẹp, không mưa, rất thuận tiện dạo phố và đi du thuyền sông Sài Gòn. Mùa mưa (tháng 5 – 11) thường chỉ có mưa rào ngắn buổi chiều.',
    tips: [
      'Đi Saigon Waterbus từ Bến Bạch Đằng lúc 16h30 – 17h30 để ngắm hoàng hôn trên sông Sài Gòn.',
      'Dành nửa ngày tham quan Địa đạo Củ Chi để hiểu sâu hơn về lịch sử Việt Nam.',
    ],
  },
  {
    slug: 'sa-pa',
    name: 'Sa Pa',
    province: 'Lào Cai',
    locationId: 'destination:sa-pa',
    cityQuery: 'Sa Pa',
    intro:
      'Thị xã Sa Pa nằm ở độ cao 1.600m giữa dãy Hoàng Liên Sơn hùng vĩ, nổi tiếng với đỉnh Fansipan nóc nhà Đông Dương (3.143m), những thửa ruộng bậc thang Mường Hoa tầng tầng lớp lớp, bản làng văn hóa H’Mông – Dao Đỏ và khí hậu bốn mùa trong một ngày.',
    gallery: [
      { url: '/images/travel/sa-pa-1920.webp', caption: 'Ruộng bậc thang & biển mây Sa Pa hùng vĩ' },
      { url: '/images/travel/interior-cozy-1600.webp', caption: 'Homestay & resort gỗ ấm cúng giữa núi rừng Tây Bắc' },
      { url: '/images/travel/interior-drake-1600.webp', caption: 'Không gian ngắm mây trôi tại Sa Pa' },
      { url: '/images/travel/da-lat-lake-1920.webp', caption: 'Khí hậu núi cao trong lành, sương sớm mờ ảo' },
      { url: '/images/travel/interior-royal-1600.webp', caption: 'Kiến trúc châu Âu sang trọng giữa trung tâm thị xã' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khu nghỉ dưỡng cao cấp hướng thung lũng Mường Hoa' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng nghỉ cửa kính lớn săn mây ngay tại giường' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Không gian nghỉ ngơi ấm áp sau chuyến chinh phục Fansipan' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Sảnh đón tiếp đậm bản sắc văn hóa Tây Bắc' },
      { url: '/images/travel/interior-riff-1600.webp', caption: 'Góc thưởng trà nóng & đặc sản vùng cao buổi tối' },
    ],
    gettingThere:
      'Từ Hà Nội đi xe giường nằm cabin đôi theo cao tốc Nội Bài – Lào Cai thẳng tới trung tâm thị xã Sa Pa chỉ mất 5 – 5,5 giờ, hoặc đi tàu hỏa đêm đến Ga Lào Cai rồi bắt xe trung chuyển lên Sa Pa (45 phút).',
    gettingAround:
      'Trong thị xã có thể đi bộ quanh Nhà Thờ Đá, Hồ Sa Pa, phố Cầu Mây. Đi Bản Cát Cát, Tả Van, Đèo Ô Quy Hồ nên thuê xe máy hoặc đi taxi/xe điện địa phương.',
    foodIntro:
      'Đừng bỏ lỡ lẩu cá hồi – cá tầm tươi nuôi suối lạnh, thắng cố tại Nhà hàng A Phủ, đồ nướng xiên que chợ đêm, lợn cắp nách nướng mắc khén và thưởng thức cà phê ngắm tàu hỏa leo núi tại Viettrekking.',
    shopping:
      'Chợ Văn hóa Sa Pa có thịt trâu gác bếp, hạt dẻ nướng, nấm hương rừng, mận/đào Sa Pa theo mùa, rượu táo mèo và đồ thổ cẩm thêu tay của người H’Mông, Dao Đỏ.',
    bestTime:
      'Tháng 3 – 5 có hoa đỗ quyên, mận đào và mùa nước đổ; tháng 8 – 9 là mùa lúa chín vàng rực trên ruộng bậc thang; tháng 11 – 1 dễ săn biển mây dày và không khí mùa đông lạnh giá.',
    tips: [
      'Mang áo giữ nhiệt, áo gió chống thấm và giày thể thao bám tốt vì đỉnh Fansipan lạnh hơn thị xã 8–10°C.',
      'Trải nghiệm tắm lá thuốc người Dao Đỏ buổi tối giúp xua tan mệt mỏi sau khi đi bộ tham quan bản làng.',
    ],
  },
  {
    slug: 'vung-tau',
    name: 'Vũng Tàu',
    province: 'Hồ Chí Minh',
    locationId: 'destination:vung-tau',
    cityQuery: 'Vũng Tàu',
    intro:
      'Vũng Tàu là điểm nghỉ dưỡng biển cuối tuần lý tưởng chỉ cách trung tâm TP.HCM khoảng 2 giờ di chuyển, nổi bật với cung đường ven biển Bãi Trước – Bãi Sau thơ mộng, Ngọn Hải Đăng cổ trên Núi Nhỏ, Tượng Chúa Kitô Vua và thiên đường hải sản tươi ngon.',
    gallery: [
      { url: '/images/travel/vung-tau-1920.webp', caption: 'Cung đường biển & bãi tắm Vũng Tàu xanh mát' },
      { url: '/images/travel/interior-modern-1600.webp', caption: 'Căn hộ & khách sạn hướng biển Bãi Sau' },
      { url: '/images/travel/interior-aria-03-1600.webp', caption: 'Không gian nghỉ dưỡng cuối tuần cùng gia đình' },
      { url: '/images/travel/quy-nhon-coast-1600.webp', caption: 'Ghềnh đá & góc sống ảo tuyệt đẹp ven Mũi Nghinh Phong' },
      { url: '/images/travel/nha-trang-1920.webp', caption: 'Toàn cảnh bờ biển lộng gió nhìn từ Núi Nhỏ' },
      { url: '/images/travel/interior-aria-02-1600.webp', caption: 'Phòng nghỉ ban công hướng biển đường Thùy Vân' },
      { url: '/images/travel/interior-aria-04-1600.webp', caption: 'Biệt thự & resort nghỉ dưỡng gần Bãi Trước' },
      { url: '/images/travel/interior-palace-1600.webp', caption: 'Khách sạn 5 sao sang trọng trung tâm Vũng Tàu' },
      { url: '/images/travel/interior-lobby-1600.webp', caption: 'Khu vực tiếp đón & nhà hàng hải sản tươi sống' },
      { url: '/images/travel/interior-aria-09-1600.webp', caption: 'Hồ bơi & không gian thư giãn cuối tuần' },
    ],
    gettingThere:
      'Từ TP.HCM di chuyển rất nhanh theo cao tốc Long Thành – Dầu Giây bằng ô tô cá nhân hoặc xe limousine (khoảng 2 – 2,5 giờ). Bạn cũng có thể đi tàu cánh ngầm từ Bến Bạch Đằng (Quận 1) ra Bãi Trước trong 2 giờ.',
    gettingAround:
      'Thuê xe máy chạy dọc cung đường biển Hạ Long – Quang Trung – Trần Phú – Thùy Vân để ngắm biển và leo lên Ngọn Hải Đăng rất thuận tiện và mát mẻ.',
    foodIntro:
      'Vũng Tàu nổi tiếng với Bánh Khọt Gốc Vú Sữa giòn tan, Lẩu Cá Đuối Hoàng Minh, hải sản tươi sống Chợ Xóm Lưới & Nhà hàng Gành Hào, sữa chua trứng lòng đào Cô Tiên và bánh bông lan trứng muối.',
    shopping:
      'Mua đặc sản Vũng Tàu về làm quà: bánh bông lan trứng muối Gốc Cột Điện, mực một nắng, cá thu một nắng, mắm trí hải và hải sản tươi đóng thùng xốp tại Chợ Xóm Lưới.',
    bestTime:
      'Khí hậu Vũng Tàu ôn hòa quanh năm, nắng đẹp nhất từ tháng 11 đến tháng 4. Nên đi vào sáng Thứ 6 hoặc Thứ 7 sớm để tránh kẹt xe cửa ngõ.',
    tips: [
      'Buổi sáng tắm biển Bãi Sau, buổi chiều chạy cung đường Bãi Trước – Trần Phú ngắm hoàng hôn cực đẹp.',
      'Leo Tượng Chúa Kitô Vua nhớ mặc trang phục kín đáo qua gối và mang theo nước uống.',
    ],
  },
];

export function findDestinationGuide(slugOrId?: string): DestinationGuideInfo | undefined {
  if (!slugOrId) return undefined;
  const clean = slugOrId.replace(/^destination:/, '').toLowerCase().trim();
  const aliasMap: Record<string, string> = {
    'da-lat-lake': 'da-lat',
    'quy-nhon-coast': 'quy-nhon',
    'sapa': 'sa-pa',
    'hcm': 'ho-chi-minh',
  };
  const key = aliasMap[clean] || clean;
  return DESTINATION_GUIDES.find((d) => d.slug === key);
}
