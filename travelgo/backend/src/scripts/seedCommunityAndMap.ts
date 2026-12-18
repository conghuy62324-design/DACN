import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config();

const detUuid = (seed: string): string => {
  const h = crypto.createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const SEED_POSTS = [
  {
    key: 'comm-pq-album',
    author: 'Nguyễn Dương Nguyên Thảo',
    type: 'ALBUM',
    destination: 'Phú Quốc',
    title: 'Album 3 ngày tự túc Phú Quốc – Hoàng hôn Bãi Trường & Cáp treo Hòn Thơm đẹp mê hồn',
    content:
      'Mình vừa đi Phú Quốc tự túc 3N2Đ về, thời tiết tháng này nắng đẹp biển êm cực kỳ! Sáng ngày đầu ăn bún quậy Kiến Xây rồi chạy thẳng xuống Ga An Thới đi cáp treo ra Hòn Thơm. Chiều ngắm hoàng hôn đỏ rực, tối dạo chợ đêm ăn hải sản tươi rói mà giá siêu hợp lý. Chia sẻ vài tấm ảnh để mọi người lấy động lực xách balo lên nhé!',
    images: ['/images/travel/phu-quoc-960.webp', '/images/travel/nha-trang-960.webp', '/images/travel/interior-palace-960.webp', '/images/travel/vung-tau-960.webp'],
    likes: 48,
    comments: [
      { author: 'Trần Minh Quân', text: 'Ảnh màu nước biển trong quá bạn ơi! Cho mình hỏi đi cáp treo Hòn Thơm nên đi lúc mấy giờ để đỡ nắng gắt vậy?' },
      { author: 'Lê Thu Hà', text: 'Mình cũng vừa ghé bún quậy Kiến Xây tuần trước, nước chấm tự pha đỉnh thật sự!' },
      { author: 'Phạm Hoàng Nam', text: 'Cảm ơn bài chia sẻ siêu có tâm, tháng sau mình cũng dẫn gia đình đi Phú Quốc theo lịch này luôn.' },
    ],
  },
  {
    key: 'comm-dl-exp',
    author: 'Trần Văn Sỹ',
    type: 'EXPERIENCE',
    destination: 'Đà Lạt',
    title: 'Trải nghiệm săn mây 5h sáng ở Đồi Chè Cầu Đất & ăn lẩu gà lá é giữa trời 14 độ',
    content:
      'Lần thứ 4 quay lại Đà Lạt nhưng vẫn mê cảm giác chạy xe máy xuyên màn sương lúc 5h sáng lên Cầu Đất săn biển mây. Trưa về trung tâm ghé Lẩu Gà Lá É Tao Ngộ làm nồi lẩu nóng hổi, chiều ngồi Tiệm Cà Phê Túi Mơ To ngắm hoàng hôn buông xuống nhà lồng sáng đèn. Ai sắp đi Đà Lạt nhớ mang áo phao mỏng và găng tay nha!',
    images: ['/images/travel/da-lat-lake-960.webp', '/images/travel/interior-cozy-960.webp'],
    likes: 64,
    comments: [
      { author: 'Võ Ngọc Lan', text: 'Tầm 5h30 sáng trên Cầu Đất còn nhiều mây không bạn hay phải đi từ 4h45?' },
      { author: 'Đặng Gia Huy', text: 'Quán Tao Ngộ ngon thật, thêm món bánh căn Lệ buổi sáng nữa là chuẩn bài Đà Lạt!' },
      { author: 'Nguyễn Khánh Linh', text: 'Nhìn ảnh Hồ Tuyền Lâm mà muốn xin nghỉ phép cuối tuần lên Đà Lạt liền luôn á.' },
    ],
  },
  {
    key: 'comm-sapa-album',
    author: 'Lê Thảo Vy',
    type: 'ALBUM',
    destination: 'Sa Pa',
    title: 'Chinh phục nóc nhà Đông Dương Fansipan & uống cà phê ngắm tàu hỏa leo núi Mường Hoa',
    content:
      'Trời Sa Pa đợt này sáng sương mờ chiều hửng nắng đẹp như châu Âu. Mình đi tàu hỏa Mường Hoa rồi lên cáp treo Fansipan, đứng trên đỉnh 3.143m nhìn mây trôi dưới chân thực sự choáng ngợp. Buổi tối nhớ thử lẩu cá hồi tươi ở Nhà hàng A Phủ và tắm lá thuốc người Dao Đỏ, bao hết mỏi chân luôn!',
    images: ['/images/travel/sa-pa-960.webp', '/images/travel/interior-drake-960.webp'],
    likes: 53,
    comments: [
      { author: 'Bùi Thanh Tùng', text: 'Bạn ở khách sạn nào gần ga tàu hỏa leo núi vậy? Mình đang tìm chỗ view thung lũng.' },
      { author: 'Hoàng Yến Nhi', text: 'Tắm lá thuốc Dao Đỏ siêu thư giãn, đi bộ bản Cát Cát về ngâm một phát ngủ ngon tới sáng.' },
      { author: 'Ngô Văn Hùng', text: 'Cảnh đẹp quá! Tuần sau nhóm mình cũng lên Sa Pa 3 ngày 2 đêm.' },
    ],
  },
  {
    key: 'comm-ha-review',
    author: 'Đỗ Hải Đăng',
    type: 'REVIEW',
    destination: 'Hội An',
    title: 'Review foodtour Phố cổ Hội An: Cao Lầu Thanh, Bánh Mì Phượng & Cơm Gà Bà Buội',
    content:
      'Dành trọn một ngày chỉ để đi bộ ăn sập Phố cổ Hội An. Ấn tượng nhất vẫn là Cao Lầu Thanh sợi mì dai thơm ăn kèm thịt xá xíu đậm đà, Bánh Mì Phượng vỏ giòn rụm nhiều nhân và ly nước Mót thơm mùi sả chanh cực mát. Buổi tối đi thuyền thả hoa đăng trên sông Hoài rất lãng mạn và yên bình.',
    images: ['/images/travel/hoi-an-960.webp', '/images/travel/da-nang-960.webp'],
    likes: 39,
    comments: [
      { author: 'Mai Phương Anh', text: 'Bánh Mì Phượng nên ghé tầm 9h sáng hoặc 3h chiều sẽ đỡ xếp hàng lâu hơn đó mọi người.' },
      { author: 'Trương Quốc Bảo', text: 'Mình mê món nước Mót Hội An cực kỳ, đi phố cổ hôm nào cũng phải làm 2 ly!' },
      { author: 'Nguyễn Thị Hương', text: 'Lưu ngay danh sách này để cuối tháng đi Đà Nẵng – Hội An ghé thử.' },
    ],
  },
  {
    key: 'comm-qn-qa',
    author: 'Phạm Tuấn Kiệt',
    type: 'QA',
    destination: 'Quy Nhơn',
    title: 'Hỏi kinh nghiệm đi Kỳ Co – Eo Gió tự túc cho gia đình có trẻ nhỏ 5 tuổi?',
    content:
      'Chào cả nhà! Cuối tháng này nhà mình 4 người lớn và 1 bé 5 tuổi dự định đi Quy Nhơn 3 ngày 2 đêm. Cho mình hỏi có nên đi cano ra Kỳ Co không hay đi đường bộ xuống bãi cho an toàn với bé? Ngoài ra buổi tối ở Quy Nhơn có quán bánh xèo tôm nhảy nào dễ ngồi cho gia đình không ạ?',
    images: ['/images/travel/quy-nhon-coast-960.webp'],
    likes: 21,
    comments: [
      { author: 'Lê Ngọc Anh', text: 'Có bé 5 tuổi bạn đi xe trung chuyển đường bộ từ cổng Kỳ Co xuống bãi rất êm và an toàn, cảnh nhìn từ trên đèo xuống còn đẹp hơn nữa!' },
      { author: 'Vũ Minh Đức', text: 'Bánh xèo tôm nhảy Gia Vỹ rộng rãi, phục vụ nhanh rất hợp gia đình có trẻ nhỏ nha bạn.' },
      { author: 'Trần Thu Trang', text: 'Nhớ ghé Eo Gió tầm 16h chiều cho mát, nắng dịu chụp hình cho bé cực xinh.' },
    ],
  },
  {
    key: 'comm-hl-exp',
    author: 'Hoàng Gia Bảo',
    type: 'EXPERIENCE',
    destination: 'Hạ Long',
    title: 'Ngủ đêm trên vịnh Hạ Long & chèo kayak Hang Luồn – trải nghiệm đáng đồng tiền nhất năm',
    content:
      'Đi cao tốc từ Hà Nội xuống Hạ Long chỉ mất hơn 2 tiếng. Mình chọn tour du thuyền 2N1Đ tham quan Hang Sửng Sốt, tự tay chèo kayak xuyên qua Hang Luồn và sáng sớm dậy tập Thái Cực Quyền trên boong tàu ngắm bình minh giữa hàng nghìn đảo đá vôi. Về bờ nhớ ghé ăn bánh cuốn chả mực Gốc Bàng nhé!',
    images: ['/images/travel/ha-long-960.webp', '/images/travel/interior-lobby-960.webp'],
    likes: 44,
    comments: [
      { author: 'Nguyễn Minh Châu', text: 'Chèo kayak ở Hang Luồn nước lặng nên người mới chèo lần đầu cũng dễ đi lắm.' },
      { author: 'Đinh Văn Sơn', text: 'Sữa chua trân châu Hạ Long buổi tối ăn bên khu Hòn Gai cũng ngon xuất sắc.' },
      { author: 'Phạm Quỳnh Như', text: 'Đọc xong bài của bạn chỉ muốn book ngay chuyến Hạ Long cuối tuần này!' },
    ],
  },
  {
    key: 'comm-hn-review',
    author: 'Duy Tân',
    type: 'REVIEW',
    destination: 'Hà Nội',
    title: 'Đi bộ quanh Hồ Gươm mùa thu: Phở Bát Đàn, Bún Chả Hương Liên & Cà phê trứng Giảng',
    content:
      'Hà Nội những ngày se lạnh đi bộ quanh 36 phố phường đúng chuẩn thơ mộng. Sáng làm bát phở tái chín nóng hổi ở Phở Gia Truyền Bát Đàn, trưa ghé Bún Chả Hương Liên rồi chiều len vào con ngõ nhỏ uống ly cà phê trứng béo ngậy tại Giảng. Không khí phố đi bộ cuối tuần vừa rộn ràng vừa thân thương.',
    images: ['/images/travel/ha-noi-960.webp', '/images/travel/interior-royal-960.webp'],
    likes: 57,
    comments: [
      { author: 'Thu Hiền Nguyễn', text: 'Cà phê trứng Giảng uống nóng vào ngày lạnh đúng là không gì sánh bằng!' },
      { author: 'Lê Hoàng Long', text: 'Tối bạn nhớ ra Tạ Hiện hoặc làm thêm đĩa chả cá Lã Vọng nữa là trọn vị Hà Thành.' },
      { author: 'Ngô Minh Tâm', text: 'Mình vừa dùng HuGo Planner ghép đúng mấy quán này vào lịch 2N1Đ Hà Nội luôn, siêu tiện.' },
    ],
  },
  {
    key: 'comm-hue-qa',
    author: 'Lý Thanh Mai',
    type: 'QA',
    destination: 'Huế',
    title: 'Đi tàu Kết nối Di sản Đà Nẵng – Huế có đẹp như lời đồn không mọi người?',
    content:
      'Mình thấy mọi người review chuyến tàu hỏa đi qua đèo Hải Vân và vịnh Lăng Cô giữa Đà Nẵng với Huế đẹp lắm. Bạn nào đi rồi cho mình xin kinh nghiệm nên ngồi bên trái hay bên phải chiều Đà Nẵng → Huế để ngắm biển trọn vẹn nhất ạ?',
    images: ['/images/travel/hue-960.webp'],
    likes: 33,
    comments: [
      { author: 'Nguyễn Quốc Anh', text: 'Chiều Đà Nẵng đi Huế bạn nhớ chọn ghế bên PHẢI (hướng tàu chạy) nhé, nhìn thẳng xuống vịnh Lăng Cô và biển xanh ngắt luôn!' },
      { author: 'Trần Bảo Ngọc', text: 'Rất đáng đi nha bạn, trên tàu còn có toa cộng đồng hát ca Huế và bán bánh lọc nữa.' },
      { author: 'Phan Văn Kiên', text: 'Đến ga Huế bạn chạy thẳng qua Bún bò Bà Tuyết ăn trưa rồi chiều vào Đại Nội cực kỳ hợp lý.' },
    ],
  },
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

  await client.query(`
    CREATE TABLE IF NOT EXISTS community_posts (
      id UUID PRIMARY KEY,
      user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      author_name VARCHAR(120) NOT NULL,
      post_type VARCHAR(30) NOT NULL DEFAULT 'EXPERIENCE',
      title VARCHAR(240) NOT NULL,
      content TEXT NOT NULL,
      destination_name VARCHAR(120) NULL,
      images JSONB NOT NULL DEFAULT '[]'::jsonb,
      tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      likes_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS community_post_comments (
      id UUID PRIMARY KEY,
      post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      author_name VARCHAR(120) NOT NULL,
      comment TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS user_travel_maps (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      visited_provinces JSONB NOT NULL DEFAULT '[]'::jsonb,
      wishlist_provinces JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes JSONB NOT NULL DEFAULT '{}'::jsonb,
      map_color VARCHAR(20) NOT NULL DEFAULT '#f97316',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  let postsInserted = 0;
  let commentsInserted = 0;

  for (let i = 0; i < SEED_POSTS.length; i++) {
    const p = SEED_POSTS[i];
    const postId = detUuid(p.key);
    const createdAt = new Date(Date.now() - (i + 1) * 18 * 3600 * 1000).toISOString();
    const ins = await client.query(
      `INSERT INTO community_posts(id, author_name, post_type, title, content, destination_name, images, tags, likes_count, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10)
       ON CONFLICT (id) DO NOTHING`,
      [
        postId,
        p.author,
        p.type,
        p.title,
        p.content,
        p.destination,
        JSON.stringify(p.images),
        JSON.stringify([p.destination, p.type]),
        p.likes,
        createdAt,
      ]
    );
    if (ins.rowCount) postsInserted++;

    for (let j = 0; j < p.comments.length; j++) {
      const c = p.comments[j];
      const cid = detUuid(`${p.key}:c:${j}`);
      const cTime = new Date(Date.now() - (i * 12 + j * 3 + 1) * 3600 * 1000).toISOString();
      const cIns = await client.query(
        `INSERT INTO community_post_comments(id, post_id, author_name, comment, created_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [cid, postId, c.author, c.text, cTime]
      );
      if (cIns.rowCount) commentsInserted++;
    }
  }

  console.log(`SEEDED community_posts (+${postsInserted}), community_post_comments (+${commentsInserted}), and ensured user_travel_maps table.`);
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
