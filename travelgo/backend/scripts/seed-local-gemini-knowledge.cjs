// Local Gemini knowledge & destination enrichment fixture (TASK21.56+).
// Strictly guarded to run ONLY on local database hugo_2156_local_gemini.
const dotenv = require('dotenv');
const { createHash } = require('node:crypto');
const { Client } = require('pg');
const path = require('node:path');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const COHORT = 'local-gemini-knowledge-v1';
const uuid = (label) => {
  const h = createHash('sha256').update(COHORT + ':' + label).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

const KNOWLEDGE_ITEMS = [
  // Đà Nẵng
  {
    key: 'dn-overview', locationId: 'destination:da-nang', topic: 'overview',
    title: 'Tổng quan du lịch biển và thành phố Đà Nẵng',
    content: 'Đà Nẵng kết hợp hài hòa giữa bãi biển Mỹ Khê, bán đảo Sơn Trà xanh mát, danh thắng Ngũ Hành Sơn và nhịp sống đô thị ven sông Hàn. Mùa khô từ tháng 3 đến tháng 8 thuận lợi cho tắm biển và hoạt động ngoài trời.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/da-nang',
  },
  {
    key: 'dn-experience', locationId: 'destination:da-nang', topic: 'experience',
    title: 'Trải nghiệm thiên nhiên, biển và ẩm thực Đà Nẵng',
    content: 'Du khách thường đón bình minh tại biển Mỹ Khê, dạo cung đường ven biển Sơn Trà ngắm thiên nhiên yên tĩnh, thưởng thức mì Quảng, bánh tráng cuốn thịt heo và hải sản tươi sống, buổi tối dạo cầu Rồng ven sông Hàn.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/da-nang',
  },
  {
    key: 'dn-family', locationId: 'destination:da-nang', topic: 'family',
    title: 'Lưu ý khi đi Đà Nẵng cùng gia đình và trẻ nhỏ',
    content: 'Các bãi biển Mỹ Khê và Phạm Văn Đồng có bãi cát thoai thoải, thuận tiện cho gia đình có trẻ em. Nên ưu tiên khách sạn có hồ bơi, bữa sáng và đặt xe ô tô khi di chuyển lên bán đảo Sơn Trà hoặc Bà Nà.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/da-nang',
  },
  {
    key: 'dn-cost', locationId: 'destination:da-nang', topic: 'cost',
    title: 'Khung chi phí tham khảo khi du lịch Đà Nẵng',
    content: 'Khách sạn phổ thông tại Đà Nẵng thường dao động từ 500 nghìn đến 1,5 triệu VND mỗi đêm tham khảo; ăn uống đặc sản địa phương khoảng 150 đến 400 nghìn VND mỗi người mỗi ngày tùy lựa chọn hải sản.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/da-nang',
  },

  // Phú Quốc
  {
    key: 'pq-overview', locationId: 'destination:phu-quoc', topic: 'overview',
    title: 'Tổng quan nghỉ dưỡng đảo ngọc Phú Quốc',
    content: 'Phú Quốc nổi bật với làn nước biển trong xanh từ Bãi Sao, Bãi Kem ở Nam đảo đến rừng nguyên sinh Bắc đảo. Mùa khô từ tháng 11 đến tháng 4 năm sau biển êm, nắng ấm, rất lý tưởng để nghỉ dưỡng view biển.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam/phu-quoc',
  },
  {
    key: 'pq-experience', locationId: 'destination:phu-quoc', topic: 'experience',
    title: 'Hoạt động biển đảo và đặc sản Phú Quốc',
    content: 'Trải nghiệm được yêu thích tại Phú Quốc gồm ngắm hoàng hôn bên vịnh biển, lặn ngắm san hô quần đảo An Thới, thăm làng chài Hàm Ninh và thưởng thức bún quậy, gỏi cá trích cùng hải sản địa phương.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam/phu-quoc',
  },
  {
    key: 'pq-preparation', locationId: 'destination:phu-quoc', topic: 'preparation',
    title: 'Chuẩn bị hành lý và di chuyển tại Phú Quốc',
    content: 'Khoảng cách giữa Bắc đảo, thị trấn Dương Đông và Nam đảo khá xa nên cần sắp xếp lịch trình theo từng cụm khu vực mỗi ngày. Nhớ chuẩn bị kem chống nắng, mũ rộng vành và thuốc chống say sóng khi đi cano.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam/phu-quoc',
  },
  {
    key: 'pq-family', locationId: 'destination:phu-quoc', topic: 'family',
    title: 'Gợi ý nghỉ dưỡng gia đình tại Phú Quốc',
    content: 'Gia đình có trẻ nhỏ hoặc người lớn tuổi nên chọn khu lưu trú có bãi biển riêng hoặc hồ bơi, nhịp lịch trình thư giãn 1 đến 2 điểm mỗi ngày và ưu tiên di chuyển bằng ô tô giữa các khu tham quan.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam/phu-quoc',
  },

  // Đà Lạt
  {
    key: 'dl-overview', locationId: 'destination:da-lat', topic: 'overview',
    title: 'Tổng quan khí hậu cao nguyên và thiên nhiên Đà Lạt',
    content: 'Đà Lạt nằm trên cao nguyên Lâm Viên với khí hậu mát mẻ quanh năm, nổi tiếng với rừng thông, hồ Xuân Hương, hồ Tuyền Lâm và những khu nghỉ dưỡng yên tĩnh giữa thiên nhiên.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/dalat',
  },
  {
    key: 'dl-experience', locationId: 'destination:da-lat', topic: 'experience',
    title: 'Trải nghiệm thiên nhiên yên tĩnh và ẩm thực Đà Lạt',
    content: 'Buổi sáng ở Đà Lạt thích hợp săn mây trên đồi chè Cầu Đất hoặc dạo quanh hồ Tuyền Lâm yên tĩnh; buổi tối thưởng thức lẩu gà lá é, bánh căn nóng, sữa đậu nành và cà phê nhìn ra thung lũng thông.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/dalat',
  },
  {
    key: 'dl-preparation', locationId: 'destination:da-lat', topic: 'preparation',
    title: 'Chuẩn bị trang phục và lưu ý di chuyển ở Đà Lạt',
    content: 'Nhiệt độ Đà Lạt ban đêm và sáng sớm thường xuống thấp, du khách cần mang áo khoác ấm, giày đế bám tốt. Nếu tự lái xe máy qua các đoạn đèo dốc hoặc sương mù, nên đi chậm và kiểm tra phanh kỹ.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/dalat',
  },
  {
    key: 'dl-family', locationId: 'destination:da-lat', topic: 'family',
    title: 'Kinh nghiệm đi Đà Lạt cho gia đình và nhóm bạn',
    content: 'Gia đình đi Đà Lạt nên ưu tiên khách sạn có bãi đỗ xe rộng, nước nóng ổn định và phòng thoáng. Khu vực gần trung tâm thuận tiện ăn tối, trong khi khu hồ Tuyền Lâm và đồi thông phù hợp nghỉ ngơi yên tĩnh.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/dalat',
  },

  // Hội An
  {
    key: 'ha-culture', locationId: 'destination:hoi-an', topic: 'culture',
    title: 'Di sản văn hóa phố cổ Hội An và lễ hội đèn lồng',
    content: 'Phố cổ Hội An lưu giữ kiến trúc thương cảng cổ thế kỷ 16 đến 19 với Chùa Cầu, hội quán cổ và những dãy nhà tường vàng. Vào các tối rằm âm lịch, khu phố cổ thắp đèn lồng truyền thống rất thơ mộng.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/hoi-an',
  },
  {
    key: 'ha-experience', locationId: 'destination:hoi-an', topic: 'experience',
    title: 'Trải nghiệm đạp xe làng quê, biển An Bàng và ẩm thực Hội An',
    content: 'Ngoài dạo bộ phố cổ, du khách có thể đạp xe qua cánh đồng lúa Cẩm Thanh, tắm biển An Bàng, đi thuyền thúng rừng dừa Bảy Mẫu và thưởng thức cao lầu, cơm gà Hội An, bánh mì Phượng.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/hoi-an',
  },
  {
    key: 'ha-rules', locationId: 'destination:hoi-an', topic: 'rules',
    title: 'Quy định tuyến phố đi bộ và tham quan di tích Hội An',
    content: 'Khu lõi phố cổ Hội An hạn chế xe cơ giới theo khung giờ phố đi bộ hằng ngày để bảo đảm không gian yên tĩnh. Khi vào thăm hội quán, nhà cổ và chùa, du khách cần mặc trang phục lịch sự và giữ trật tự.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/hoi-an',
  },

  // Vũng Tàu
  {
    key: 'vt-overview', locationId: 'destination:vung-tau', topic: 'overview',
    title: 'Tổng quan du lịch biển Vũng Tàu gần TP. Hồ Chí Minh',
    content: 'Vũng Tàu là điểm nghỉ dưỡng biển ngắn ngày rất thuận tiện từ TP. Hồ Chí Minh với cung đường biển Thùy Vân (Bãi Sau) sôi động, Bãi Trước ngắm hoàng hôn, ngọn Hải đăng cổ và Mũi Nghinh Phong thoáng đãng.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam',
  },
  {
    key: 'vt-experience', locationId: 'destination:vung-tau', topic: 'experience',
    title: 'Trải nghiệm view biển và ẩm thực đặc sản Vũng Tàu',
    content: 'Du khách đến Vũng Tàu thường chọn khách sạn dọc đường Thùy Vân hoặc Hạ Long có ban công view biển, sáng tắm biển Bãi Sau, chiều lên Hải đăng ngắm toàn cảnh thành phố và thưởng thức bánh khọt, lẩu cá đuối.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam',
  },
  {
    key: 'vt-visit', locationId: 'destination:vung-tau', topic: 'visit',
    title: 'Kinh nghiệm chọn thời điểm và lưu ý tắm biển Vũng Tàu',
    content: 'Cuối tuần và dịp lễ Vũng Tàu thường đông khách nên cần kiểm tra giá phòng sớm. Khi tắm biển tại Bãi Sau, du khách chú ý cờ hiệu cứu hộ trên bãi biển và tránh bơi xa bờ tại khu vực có dòng chảy xoáy.',
    url: 'https://vietnam.travel/places-to-go/southern-vietnam',
  },

  // Hà Nội
  {
    key: 'hn-culture', locationId: 'destination:ha-noi', topic: 'culture',
    title: 'Văn hóa ngàn năm văn hiến và khu Phố Cổ Hà Nội',
    content: 'Hà Nội mang chiều sâu lịch sử với Hồ Hoàn Kiếm, Văn Miếu Quốc Tử Giám, Hoàng thành Thăng Long và 36 phố phường cổ kính. Mùa thu từ tháng 9 đến tháng 11 tiết trời dịu mát, nắng vàng rất đẹp để dạo phố.',
    url: 'https://vietnam.travel/places-to-go/northern-vietnam/ha-noi',
  },
  {
    key: 'hn-experience', locationId: 'destination:ha-noi', topic: 'experience',
    title: 'Ẩm thực truyền thống và trải nghiệm dạo bộ Hà Nội',
    content: 'Hành trình khám phá Hà Nội gắn liền với phở bò buổi sáng, bún chả trưa, cốm làng Vòng mùa thu, cà phê trứng trong ngõ cổ và không gian phố đi bộ quanh Hồ Gươm vào dịp cuối tuần.',
    url: 'https://vietnam.travel/places-to-go/northern-vietnam/ha-noi',
  },

  // Sa Pa
  {
    key: 'sp-overview', locationId: 'destination:sa-pa', topic: 'overview',
    title: 'Tổng quan thiên nhiên núi rừng và ruộng bậc thang Sa Pa',
    content: 'Sa Pa nằm ở vùng núi cao Lào Cai với thung lũng Mường Hoa, đỉnh Fansipan hùng vĩ và những thửa ruộng bậc thang trải dài. Tháng 9 là mùa lúa chín vàng, còn mùa đông và đầu xuân dễ săn biển mây.',
    url: 'https://vietnam.travel/places-to-go/northern-vietnam/sapa',
  },
  {
    key: 'sp-culture', locationId: 'destination:sa-pa', topic: 'culture',
    title: 'Văn hóa bản làng vùng cao và lưu ý ứng xử tại Sa Pa',
    content: 'Sa Pa là nơi sinh sống của đồng bào Mông, Dao Đỏ, Tày, Giáy với nghề dệt thổ cẩm và chợ phiên đặc sắc. Khi thăm bản Cát Cát hoặc Tả Van, du khách nên hỏi ý trước khi chụp ảnh cận cảnh và không phát kẹo cho trẻ nhỏ.',
    url: 'https://vietnam.travel/places-to-go/northern-vietnam/sapa',
  },
  {
    key: 'sp-preparation', locationId: 'destination:sa-pa', topic: 'preparation',
    title: 'Chuẩn bị trang phục giữ ấm và giày đi bộ tại Sa Pa',
    content: 'Thời tiết Sa Pa thay đổi nhanh, đặc biệt lạnh sâu trên đỉnh Fansipan và ban đêm. Du khách cần mang áo giữ nhiệt, áo khoác chắn gió chống ẩm và giày thể thao chống trượt để đi bộ qua địa hình dốc.',
    url: 'https://vietnam.travel/places-to-go/northern-vietnam/sapa',
  },

  // Nha Trang
  {
    key: 'nt-overview', locationId: 'destination:nha-trang', topic: 'overview',
    title: 'Tổng quan vịnh biển Nha Trang và mùa du lịch đẹp',
    content: 'Nha Trang sở hữu đường bờ biển Trần Phú dài thoáng đãng, vịnh biển êm cùng nhiều hòn đảo nước trong như Hòn Mun, Hòn Tằm và di tích văn hóa Tháp Bà Ponagar. Thời tiết nắng đẹp kéo dài từ tháng 2 đến tháng 8.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/nha-trang',
  },
  {
    key: 'nt-experience', locationId: 'destination:nha-trang', topic: 'experience',
    title: 'Trải nghiệm tắm bùn khoáng, tour đảo và ẩm thực Nha Trang',
    content: 'Đến Nha Trang, du khách có thể nghỉ khách sạn view biển đường Trần Phú, trải nghiệm tắm bùn khoáng nóng thư giãn, đi tàu tham quan vịnh và thưởng thức bún chả cá, bánh căn hải sản, nem nướng Ninh Hòa.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/nha-trang',
  },

  // Huế
  {
    key: 'hue-culture', locationId: 'destination:hue', topic: 'culture',
    title: 'Di sản cố đô Huế, Đại Nội và không gian trầm mặc bên sông Hương',
    content: 'Huế nổi tiếng với quần thể di tích Cố đô UNESCO gồm Đại Nội, các lăng tẩm triều Nguyễn, chùa Thiên Mụ và nhịp sống hiền hòa, yên tĩnh bên dòng sông Hương. Ẩm thực cung đình và bún bò Huế, các loại bánh bèo nậm lọc rất tinh tế.',
    url: 'https://vietnam.travel/places-to-go/central-vietnam/hue',
  },
];

const PARTNER_DEMO_HOTELS = [
  {
    key: 'vt-ocean',
    name: 'HuGo Thùy Vân Ocean Vũng Tàu',
    slug: 'hugo-thuy-van-ocean-vung-tau',
    city: 'Vũng Tàu',
    province: 'Bà Rịa - Vũng Tàu',
    provinceCode: '79',
    destinationId: 'destination:vung-tau',
    street: 'Thùy Vân',
    house: '168',
    ward: 'Phường Thắng Tam',
    fullAddress: '168 Thùy Vân, Phường Thắng Tam, Vũng Tàu',
    lat: 10.3415,
    lon: 107.0942,
    heroImage: '/images/travel/da-nang-960.webp',
    amenities: ['Wi-Fi', 'Bữa sáng', 'Hồ bơi', 'Bãi đỗ xe'],
    rooms: [
      {
        key: 'vt-room-sea',
        name: 'Oceanfront Suite Bãi Sau Ban Công',
        desc: 'Phòng rộng có ban công trực diện biển Bãi Sau Thùy Vân, phù hợp cặp đôi và gia đình.',
        area: 42,
        view: 'SEA',
        balcony: true,
        roomAmenities: ['WIFI', 'TV', 'AIR_CONDITIONING', 'MINIBAR', 'BATHTUB', 'BALCONY', 'SAFE', 'TOWELS'],
        rateName: 'Gói Nghỉ Dưỡng Biển Kèm Bữa Sáng',
        price: 1250000,
        mealPlan: 'BREAKFAST_INCLUDED',
      },
      {
        key: 'vt-room-city',
        name: 'Superior Hướng Phố Biển',
        desc: 'Phòng gọn gàng, sạch sẽ nhìn về khu phố trung tâm Vũng Tàu.',
        area: 28,
        view: 'CITY',
        balcony: false,
        roomAmenities: ['WIFI', 'TV', 'AIR_CONDITIONING', 'SHOWER', 'WORK_DESK', 'TOWELS'],
        rateName: 'Gói Tiết Kiệm Cuối Tuần',
        price: 780000,
        mealPlan: 'ROOM_ONLY',
      },
    ],
  },
  {
    key: 'nt-bay',
    name: 'HuGo Trần Phú Bay Nha Trang',
    slug: 'hugo-tran-phu-bay-nha-trang',
    city: 'Nha Trang',
    province: 'Khánh Hòa',
    provinceCode: '56',
    destinationId: 'destination:nha-trang',
    street: 'Trần Phú',
    house: '86',
    ward: 'Phường Lộc Thọ',
    fullAddress: '86 Trần Phú, Phường Lộc Thọ, Nha Trang',
    lat: 12.2388,
    lon: 109.1967,
    heroImage: '/images/travel/da-nang-960.webp',
    amenities: ['Wi-Fi', 'Bữa sáng', 'Hồ bơi', 'Bãi đỗ xe'],
    rooms: [
      {
        key: 'nt-room-sea',
        name: 'Panorama Sea View Deluxe',
        desc: 'Phòng hướng vịnh Nha Trang với ban công đón gió biển và bồn tắm thư giãn.',
        area: 38,
        view: 'SEA',
        balcony: true,
        roomAmenities: ['WIFI', 'TV', 'AIR_CONDITIONING', 'MINIBAR', 'BATHTUB', 'BALCONY', 'TOWELS'],
        rateName: 'Gói View Vịnh Kèm Buffet Sáng',
        price: 1190000,
        mealPlan: 'BREAKFAST_INCLUDED',
      },
    ],
  },
  {
    key: 'sp-cloud',
    name: 'HuGo Mường Hoa Cloud Sa Pa',
    slug: 'hugo-muong-hoa-cloud-sa-pa',
    city: 'Sa Pa',
    province: 'Lào Cai',
    provinceCode: '15',
    destinationId: 'destination:sa-pa',
    street: 'Mường Hoa',
    house: '45',
    ward: 'Phường Cầu Mây',
    fullAddress: '45 Mường Hoa, Phường Cầu Mây, Sa Pa',
    lat: 22.3314,
    lon: 103.8482,
    heroImage: '/images/travel/da-lat-lake-960.webp',
    amenities: ['Wi-Fi', 'Bữa sáng', 'Bãi đỗ xe', 'Sân vườn'],
    rooms: [
      {
        key: 'sp-room-mtn',
        name: 'Bungalow Săn Mây Hướng Núi Fansipan',
        desc: 'Bungalow gỗ ấm cúng có ban công nhìn thẳng thung lũng Mường Hoa và dãy Hoàng Liên Sơn.',
        area: 40,
        view: 'MOUNTAIN',
        balcony: true,
        roomAmenities: ['WIFI', 'AIR_CONDITIONING', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'TOWELS'],
        rateName: 'Gói Săn Mây Kèm Ăn Sáng',
        price: 1320000,
        mealPlan: 'BREAKFAST_INCLUDED',
      },
    ],
  },
  {
    key: 'hn-heritage',
    name: 'HuGo Hồ Gươm Heritage Hà Nội',
    slug: 'hugo-ho-guom-heritage-ha-noi',
    city: 'Hà Nội',
    province: 'Hà Nội',
    provinceCode: '01',
    destinationId: 'destination:ha-noi',
    street: 'Hàng Trống',
    house: '28',
    ward: 'Phường Hàng Trống',
    fullAddress: '28 Hàng Trống, Quận Hoàn Kiếm, Hà Nội',
    lat: 21.0285,
    lon: 105.8512,
    heroImage: '/images/travel/da-lat-lake-960.webp',
    amenities: ['Wi-Fi', 'Bữa sáng', 'Thang máy'],
    rooms: [
      {
        key: 'hn-room-city',
        name: 'Executive Old Quarter Balcony',
        desc: 'Phòng phong cách Đông Dương yên tĩnh có ban công nhìn ra khu Phố Cổ Hà Nội.',
        area: 34,
        view: 'CITY',
        balcony: true,
        roomAmenities: ['WIFI', 'TV', 'AIR_CONDITIONING', 'MINIBAR', 'BATHTUB', 'BALCONY', 'WORK_DESK', 'TOWELS'],
        rateName: 'Gói Phố Cổ Kèm Bữa Sáng',
        price: 1280000,
        mealPlan: 'BREAKFAST_INCLUDED',
      },
    ],
  },
];

const EXTRA_PLACES = [
  // Vũng Tàu attractions & restaurants
  { key: 'vt-att-1', category: 'attraction', name: 'Hải đăng Vũng Tàu', slug: 'hai-dang-vung-tau-demo', city: 'Vũng Tàu', province: 'Bà Rịa - Vũng Tàu', address: 'Đỉnh núi Nhỏ, Phường 2, Vũng Tàu', lat: 10.3361, lon: 107.0768, price: 30000, amenities: ['Điểm ngắm cảnh', 'Bãi đỗ xe'] },
  { key: 'vt-att-2', category: 'attraction', name: 'Mũi Nghinh Phong Vũng Tàu', slug: 'mui-nghinh-phong-vung-tau-demo', city: 'Vũng Tàu', province: 'Bà Rịa - Vũng Tàu', address: 'Số 1 Hạ Long, Phường 2, Vũng Tàu', lat: 10.3248, lon: 107.0844, price: 0, amenities: ['Điểm ngắm biển', 'Chụp ảnh'] },
  { key: 'vt-rest-1', category: 'restaurant', name: 'Nhà hàng Hải Sản & Bánh Khọt Cô Ba Vũng Tàu', slug: 'banh-khot-hai-san-vung-tau-demo', city: 'Vũng Tàu', province: 'Bà Rịa - Vũng Tàu', address: '12 Hoàng Hoa Thám, Vũng Tàu', lat: 10.3401, lon: 107.0825, price: 180000, cuisine: 'seafood', amenities: ['Hải sản', 'Đặc sản địa phương', 'Bãi đỗ xe'] },
  // Restaurants across other destinations so TourPlanner & dining recommendations have rich options
  { key: 'pq-rest-1', category: 'restaurant', name: 'Nhà hàng Làng Chài Hải Sản Phú Quốc', slug: 'nha-hang-lang-chai-phu-quoc-demo', city: 'Phú Quốc', province: 'Kiên Giang', address: 'Trần Hưng Đạo, Dương Đông, Phú Quốc', lat: 10.2112, lon: 103.9618, price: 260000, cuisine: 'seafood', amenities: ['Hải sản', 'Ngắm hoàng hôn', 'Bãi đỗ xe'] },
  { key: 'dl-rest-1', category: 'restaurant', name: 'Bếp Khói Thông — Lẩu Gà Lá É & Nướng Đà Lạt', slug: 'bep-khoi-thong-da-lat-demo', city: 'Đà Lạt', province: 'Lâm Đồng', address: '18 Ba Tháng Tư, Đà Lạt', lat: 11.9362, lon: 108.4415, price: 190000, cuisine: 'local', amenities: ['Đặc sản địa phương', 'Không gian ấm cúng', 'Bãi đỗ xe'] },
  { key: 'ha-rest-1', category: 'restaurant', name: 'Quán Cao Lầu & Cơm Gà Phố Hội', slug: 'cao-lau-com-ga-hoi-an-demo', city: 'Hội An', province: 'Quảng Nam', address: '42 Phan Chu Trinh, Hội An', lat: 15.8784, lon: 108.3282, price: 140000, cuisine: 'local', amenities: ['Đặc sản Hội An', 'Phố cổ'] },
  { key: 'hn-rest-1', category: 'restaurant', name: 'Quán Vị Xưa — Phở & Bún Chả Hà Thành', slug: 'vi-xua-bun-cha-ha-noi-demo', city: 'Hà Nội', province: 'Hà Nội', address: '19 Hàng Mành, Hoàn Kiếm, Hà Nội', lat: 21.0315, lon: 105.8488, price: 120000, cuisine: 'vietnamese', amenities: ['Ẩm thực truyền thống', 'Phố cổ'] },
  { key: 'sp-rest-1', category: 'restaurant', name: 'Nhà hàng Bản Mây — Lẩu Cá Hồi Tây Bắc', slug: 'ban-may-ca-hoi-sa-pa-demo', city: 'Sa Pa', province: 'Lào Cai', address: '22 Xuân Viên, Sa Pa', lat: 22.3358, lon: 103.8421, price: 240000, cuisine: 'local', amenities: ['Đặc sản Tây Bắc', 'Không gian ấm'] },
  { key: 'nt-rest-1', category: 'restaurant', name: 'Nhà hàng Hải Sản Gió Vịnh Nha Trang', slug: 'hai-san-gio-vinh-nha-trang-demo', city: 'Nha Trang', province: 'Khánh Hòa', address: '54 Trần Phú, Nha Trang', lat: 12.2412, lon: 109.1959, price: 230000, cuisine: 'seafood', amenities: ['Hải sản', 'Gần biển'] },
];

async function main() {
  if (
    process.env.TRAVELGO_DEPLOYMENT_MODE !== 'local-gemini-2156' ||
    process.env.TRAVELGO_COMPOSE_PROJECT !== 'hugo_2156_local_gemini' ||
    process.env.DB_HOST !== '127.0.0.1' ||
    process.env.DB_NAME !== 'hugo_2156_local_gemini' ||
    process.env.DB_USER !== 'local_gemini_runtime'
  ) {
    throw new Error('LOCAL_GEMINI_KNOWLEDGE_SEED_TARGET_REJECTED');
  }

  const client = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectionTimeoutMillis: 4000,
  });

  await client.connect();
  try {
    const idCheck = await client.query(
      "SELECT current_database() db, session_user role, shobj_description(oid,'pg_database') sentinel FROM pg_database WHERE datname=current_database()"
    );
    if (
      idCheck.rows[0]?.db !== 'hugo_2156_local_gemini' ||
      idCheck.rows[0]?.role !== 'local_gemini_runtime' ||
      idCheck.rows[0]?.sentinel !== 'hugotravel-2156-local-gemini-v1'
    ) {
      throw new Error('LOCAL_GEMINI_KNOWLEDGE_IDENTITY_REJECTED');
    }

    const reviewerRes = await client.query("SELECT id FROM users ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at LIMIT 1");
    if (!reviewerRes.rows.length) throw new Error('NO_REVIEWER_USER_FOUND');
    const reviewerId = reviewerRes.rows[0].id;

    await client.query('BEGIN');

    // 1. Seed verified_travel_knowledge
    let knowledgeUpserted = 0;
    for (const item of KNOWLEDGE_ITEMS) {
      const id = uuid('knowledge-' + item.key);
      const provenance = {
        method: 'MANUAL_OFFICIAL_REVIEW',
        retrievedAt: '2026-12-01T00:00:00.000Z',
        evidenceHash: sha256(item.content),
      };
      await client.query(
        `INSERT INTO verified_travel_knowledge(
           id, location_id, place_id, topic, title, content, source_type, source_url,
           internal_source_id, provenance, status, public_use, reviewed_at, reviewed_by, version
         ) VALUES ($1,$2,NULL,$3,$4,$5,'OFFICIAL',$6,NULL,$7::jsonb,'APPROVED',true,'2026-12-01T08:00:00Z',$8,1)
         ON CONFLICT (id) DO UPDATE SET
           location_id = EXCLUDED.location_id,
           topic = EXCLUDED.topic,
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           source_url = EXCLUDED.source_url,
           provenance = EXCLUDED.provenance,
           status = 'APPROVED',
           public_use = true,
           updated_at = now()`,
        [id, item.locationId, item.topic, item.title, item.content, item.url, JSON.stringify(provenance), reviewerId]
      );
      knowledgeUpserted++;
    }

    // 2. Seed Partner-grade DEMO hotels with hotel_profiles, hotel_addresses, hotel_room_types & hotel_rate_plans
    let hotelsCreated = 0;
    for (const h of PARTNER_DEMO_HOTELS) {
      const bizId = uuid('biz-' + h.key);
      const placeId = uuid('place-' + h.key);
      const existing = await client.query('SELECT id FROM places WHERE slug=$1', [h.slug]);
      if (!existing.rows.length) {
        await client.query(
          "INSERT INTO businesses(id,name,type,email,phone,address,city,status) VALUES($1,$2,'HOTEL',$3,'0000000000',$4,$5,'ACTIVE') ON CONFLICT(id) DO NOTHING",
          [bizId, h.name + ' (DEMO)', `${h.key}@example.test`, h.fullAddress, h.city]
        );
        const minPrice = Math.min(...h.rooms.map((r) => r.price));
        const metadata = {
          source: 'DEMO',
          cohort: COHORT,
          testOnly: true,
          accommodationType: 'hotel',
          priceBasis: 'ASSUMED_DEMO_VND',
          coordinateBasis: 'SYNTHETIC_SCENARIO',
        };
        await client.query(
          `INSERT INTO places(id,business_id,name,slug,category,summary,description,city,province,address,latitude,longitude,location,price_from,rating,review_count,bayesian_rating,hero_image,amenities,status,catalog_metadata,approved_at)
           VALUES($1,$2,$3,$4,'hotel',$5,$6,$7,$8,$9,$10,$11,ST_SetSRID(ST_MakePoint($11,$10),4326),$12,4.5,18,4.4,$13,$14::jsonb,'APPROVED',$15::jsonb,now())`,
          [
            placeId, bizId, h.name, h.slug,
            `Khách sạn đối tác DEMO tại ${h.city} với hạng phòng và gói giá chi tiết.`,
            'Dữ liệu mô phỏng phục vụ kiểm thử tư vấn AI; chưa phải báo giá hay tồn phòng thực tế.',
            h.city, h.province, h.fullAddress, h.lat, h.lon, minPrice,
            h.heroImage, JSON.stringify(h.amenities), JSON.stringify(metadata),
          ]
        );
        await client.query(
          `INSERT INTO hotel_profiles(place_id,business_id,content_version,approved_content_version,commercial_version,services,policies)
           VALUES($1,$2,1,1,1,'["WIFI","BREAKFAST"]'::jsonb,'{"petsAllowed":false}'::jsonb)`,
          [placeId, bizId]
        );
        await client.query(
          `INSERT INTO hotel_addresses(place_id,house_number,street_name,ward_or_commune,province_code,province_or_city,tourism_destination_id,full_address,normalized_address,latitude,longitude,coordinate_status,source)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'PARTNER_PROVIDED','PARTNER_ONBOARDING')`,
          [placeId, h.house, h.street, h.ward, h.provinceCode, h.province, h.destinationId, h.fullAddress, h.fullAddress.toLowerCase(), h.lat, h.lon]
        );
        for (const rm of h.rooms) {
          const roomId = uuid('room-' + rm.key);
          const rateId = uuid('rate-' + rm.key);
          await client.query(
            `INSERT INTO hotel_room_types(id,place_id,name,description,area_m2,bedrooms,bathrooms,beds,max_occupancy,max_adults,max_children,view,balcony,has_window,private_bathroom,amenities,status)
             VALUES($1,$2,$3,$4,$5,1,1,'[{"type":"KING","count":1}]'::jsonb,3,2,1,$6,$7,true,true,$8::text[],'ACTIVE')`,
            [roomId, placeId, rm.name, rm.desc, rm.area, rm.view, rm.balcony, rm.roomAmenities]
          );
          await client.query(
            `INSERT INTO hotel_rate_plans(id,place_id,room_type_id,name,currency,price_basis,base_amount_vnd,valid_from,valid_until,min_nights,max_nights,included_adults,child_policy,meal_plan,cancellation,tax,status)
             VALUES($1,$2,$3,$4,'VND','PER_ROOM_NIGHT',$5,'2026-01-01','2030-12-31',1,30,2,'INCLUDED',$6,'{"type":"FREE_UNTIL_DAYS","daysBeforeCheckIn":3}'::jsonb,'{"included":true}'::jsonb,'ACTIVE')`,
            [rateId, placeId, roomId, rm.rateName, rm.price, rm.mealPlan]
          );
        }
        await client.query(
          'UPDATE hotel_profiles SET approved_content_version = content_version WHERE place_id = $1',
          [placeId]
        );
        hotelsCreated++;
      }
    }

    // 3. Seed approved restaurants & Vũng Tàu attractions
    let placesCreated = 0;
    for (const p of EXTRA_PLACES) {
      const placeId = uuid('extra-' + p.key);
      const existing = await client.query('SELECT id FROM places WHERE slug=$1', [p.slug]);
      if (!existing.rows.length) {
        let bizId = null;
        if (p.category === 'restaurant') {
          bizId = uuid('biz-extra-' + p.key);
          await client.query(
            "INSERT INTO businesses(id,name,type,email,phone,address,city,status) VALUES($1,$2,'RESTAURANT',$3,'0000000000',$4,$5,'ACTIVE') ON CONFLICT(id) DO NOTHING",
            [bizId, p.name + ' (DEMO)', `${p.key}@example.test`, p.address, p.city]
          );
        }
        const metadata = {
          source: 'DEMO',
          cohort: COHORT,
          testOnly: true,
          ...(p.cuisine ? { cuisine: p.cuisine } : {}),
          priceBasis: 'ASSUMED_DEMO_VND',
          coordinateBasis: 'SYNTHETIC_SCENARIO',
        };
        await client.query(
          `INSERT INTO places(id,business_id,name,slug,category,summary,description,city,province,address,latitude,longitude,location,price_from,rating,review_count,bayesian_rating,hero_image,amenities,status,catalog_metadata,approved_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,ST_SetSRID(ST_MakePoint($12,$11),4326),$13,4.4,15,4.3,'/images/travel/da-nang-960.webp',$14::jsonb,'APPROVED',$15::jsonb,now())`,
          [
            placeId, bizId, p.name, p.slug, p.category,
            `${p.category === 'restaurant' ? 'Nhà hàng đặc sản' : 'Điểm tham quan'} DEMO tại ${p.city}.`,
            'Dữ liệu mô phỏng phục vụ tư vấn và lập lịch trình AI trên TravelGo.',
            p.city, p.province, p.address, p.lat, p.lon, p.price,
            JSON.stringify(p.amenities), JSON.stringify(metadata),
          ]
        );
        placesCreated++;
      }
    }

    await client.query('COMMIT');
    console.log(JSON.stringify({ knowledgeUpserted, hotelsCreated, placesCreated }));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
