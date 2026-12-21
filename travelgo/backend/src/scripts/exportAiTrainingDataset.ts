import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const OUT_DIR = path.resolve(process.cwd(), '../ai-training');

const SYSTEM_PROMPT =
  'Bạn là HuGo Travel AI — trợ lý du lịch Việt Nam. Trả lời bằng tiếng Việt tự nhiên, rõ ràng, chỉ dựa trên dữ liệu đã kiểm chứng của HuGo Travel (khách sạn, địa danh, nhà hàng, lịch trình và kiến thức du lịch). Không bịa giá hay thông tin chưa xác minh.';

type Sample = {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  meta: { category: string; city: string };
};

function fmtVnd(v: number): string {
  return Math.round(v).toLocaleString('vi-VN') + ' VND';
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

  const samples: Sample[] = [];

  // 1. From verified_travel_knowledge (59 articles -> 2 Q&A variations each = ~118 samples)
  const knowledgeRes = await client.query(`
    SELECT location_id, topic, title, content FROM verified_travel_knowledge WHERE status = 'APPROVED' ORDER BY location_id, topic
  `);
  const locNames: Record<string, string> = {
    'destination:da-lat': 'Đà Lạt',
    'destination:phu-quoc': 'Phú Quốc',
    'destination:nha-trang': 'Nha Trang',
    'destination:da-nang': 'Đà Nẵng',
    'destination:hoi-an': 'Hội An',
    'destination:hue': 'Huế',
    'destination:quy-nhon': 'Quy Nhơn',
    'destination:ha-long': 'Hạ Long',
    'destination:ha-noi': 'Hà Nội',
    'destination:ho-chi-minh': 'TP. Hồ Chí Minh',
    'destination:sa-pa': 'Sa Pa',
    'destination:vung-tau': 'Vũng Tàu',
    '01': 'Hà Nội', '04': 'Cao Bằng', '08': 'Tuyên Quang', '11': 'Điện Biên', '12': 'Lai Châu',
    '14': 'Sơn La', '19': 'Thái Nguyên', '20': 'Lạng Sơn', '22': 'Hạ Long', '24': 'Bắc Ninh',
    '25': 'Phú Thọ', '31': 'Hải Phòng', '33': 'Hưng Yên', '37': 'Ninh Bình', '38': 'Thanh Hóa',
    '40': 'Nghệ An', '42': 'Hà Tĩnh', '44': 'Quảng Trị', '46': 'Huế', '48': 'Đà Nẵng',
    '51': 'Quảng Ngãi', '66': 'Đắk Lắk', '75': 'Đồng Nai', '79': 'TP. Hồ Chí Minh',
    '80': 'Tây Ninh', '82': 'Đồng Tháp', '86': 'Vĩnh Long', '92': 'Cần Thơ', '96': 'Cà Mau',
  };
  const topicPrompts: Record<string, string[]> = {
    overview: ['Giới thiệu tổng quan du lịch {city} giúp mình với.', '{city} có gì nổi bật để đi du lịch không?'],
    experience: ['Đi {city} có gì chơi và ăn gì ngon?', 'Gợi ý các trải nghiệm và đặc sản nổi tiếng tại {city}.'],
    culture: ['Văn hóa và di sản lịch sử ở {city} có gì đặc sắc?', 'Mình thích tìm hiểu văn hóa – lịch sử tại {city}, nên xem gì?'],
    family: ['Gia đình mình có trẻ nhỏ đi {city} thì nên chơi gì cho phù hợp?', 'Tư vấn du lịch {city} cho gia đình nhiều thế hệ.'],
    visit: ['Nên đi du lịch {city} vào tháng mấy là đẹp nhất?', 'Chia sẻ kinh nghiệm và lưu ý khi đi {city}.'],
    preparation: ['Đi du lịch {city} cần chuẩn bị hành lý gì?', 'Mình sắp đi {city}, nên mang theo những gì?'],
    cost: ['Chi phí du lịch {city} tự túc khoảng bao nhiêu tiền?', 'Dự trù ngân sách cho chuyến đi {city} giúp mình.'],
  };

  for (const row of knowledgeRes.rows) {
    const city = locNames[row.location_id] || row.location_id;
    const prompts = topicPrompts[row.topic] || [`Tư vấn về ${row.title}`];
    for (const tpl of prompts) {
      samples.push({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: tpl.replace('{city}', city) },
          { role: 'assistant', content: `**${row.title}**\n\n${row.content}\n\nBạn muốn mình gợi ý thêm khách sạn, nhà hàng hay lên lịch trình chi tiết tại ${city} không?` },
        ],
        meta: { category: 'knowledge', city },
      });
    }
  }

  // 2. From hotels (top real hotels per city + individual hotel details)
  const hotelsRes = await client.query(`
    SELECT p.name, p.city, p.address, p.price_from, p.rating, p.review_count, p.summary, p.amenities, hp.star_rating
    FROM places p
    JOIN hotel_profiles hp ON hp.place_id = p.id
    WHERE p.category = 'hotel' AND p.status = 'APPROVED'
    ORDER BY p.city,
             COALESCE((p.catalog_metadata->>'isCuratedReal')::boolean, false) DESC,
             (COALESCE((p.catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) <= 25) DESC,
             p.bayesian_rating DESC, p.name
  `);
  const hotelsByCity = new Map<string, any[]>();
  for (const h of hotelsRes.rows) {
    if (!hotelsByCity.has(h.city)) hotelsByCity.set(h.city, []);
    hotelsByCity.get(h.city)!.push(h);

    samples.push({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Cho mình thông tin về khách sạn ${h.name} ở ${h.city}.` },
        {
          role: 'assistant',
          content: `${h.name} là cơ sở lưu trú hạng ${h.star_rating || 4} sao tại ${h.city} (địa chỉ: ${h.address}).\n- Điểm đánh giá tham khảo: ${Number(h.rating).toFixed(1)}/5 (${h.review_count} đánh giá)\n- Giá phòng tham khảo từ: ${fmtVnd(Number(h.price_from))}/đêm (tổng giá chính xác phụ thuộc ngày nhận – trả phòng)\n- Mô tả: ${h.summary}\nBạn hãy chọn ngày nhận phòng và trả phòng để kiểm tra phòng trống và báo giá chi tiết nhé.`,
        },
      ],
      meta: { category: 'hotel_detail', city: h.city },
    });
  }

  for (const [city, list] of hotelsByCity.entries()) {
    const top5 = list.slice(0, 5);
    const fiveStar = list.filter((x) => Number(x.star_rating) >= 5).slice(0, 4);
    const budget = [...list].sort((a, b) => Number(a.price_from) - Number(b.price_from)).slice(0, 4);

    samples.push({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Gợi ý một số khách sạn tốt tại ${city} giúp mình.` },
        {
          role: 'assistant',
          content: `Tại ${city}, HuGo Travel hiện có ${list.length} khách sạn đã duyệt. Một số lựa chọn nổi bật:\n` +
            top5.map((h, i) => `${i + 1}. **${h.name}** (${h.star_rating || 4}★, đánh giá ${Number(h.rating).toFixed(1)}/5) – Giá tham khảo từ ${fmtVnd(Number(h.price_from))}/đêm · ${h.address}`).join('\n') +
            `\n\nBạn đi vào ngày nào và mấy người để mình kiểm tra phòng còn trống chính xác?`,
        },
      ],
      meta: { category: 'hotel_list', city },
    });

    if (fiveStar.length >= 2) {
      samples.push({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Tìm resort hoặc khách sạn 5 sao nghỉ dưỡng ở ${city}.` },
          {
            role: 'assistant',
            content: `Các khu nghỉ dưỡng và khách sạn 5 sao nổi bật tại ${city} trên HuGo Travel gồm:\n` +
              fiveStar.map((h, i) => `${i + 1}. **${h.name}** – Giá tham khảo từ ${fmtVnd(Number(h.price_from))}/đêm · ${h.address}`).join('\n') +
              `\n\nBạn muốn lọc thêm theo hồ bơi, ăn sáng miễn phí hay chính sách miễn phí hủy phòng không?`,
          },
        ],
        meta: { category: 'hotel_luxury', city },
      });
    }

    if (budget.length >= 2) {
      samples.push({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Có khách sạn nào giá tốt, hợp lý ở ${city} không?` },
          {
            role: 'assistant',
            content: `Một số khách sạn giá mềm, được đánh giá tốt tại ${city}:\n` +
              budget.map((h, i) => `${i + 1}. **${h.name}** (${h.star_rating || 3}★, ${Number(h.rating).toFixed(1)}/5) – Giá tham khảo từ ${fmtVnd(Number(h.price_from))}/đêm · ${h.address}`).join('\n') +
              `\n\nLưu ý: giá trên là giá tham khảo mỗi đêm; hãy chọn ngày lưu trú cụ thể để xem tổng giá chính xác.`,
          },
        ],
        meta: { category: 'hotel_budget', city },
      });
    }
  }

  // 3. From attractions (landmarks)
  const spotsRes = await client.query(`
    SELECT name, city, address, rating, summary
    FROM places
    WHERE category = 'attraction' AND status = 'APPROVED'
    ORDER BY city,
             COALESCE((catalog_metadata->>'isCuratedReal')::boolean, false) DESC,
             (COALESCE((catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) <= 25) DESC,
             bayesian_rating DESC, name
  `);
  const spotsByCity = new Map<string, any[]>();
  for (const s of spotsRes.rows) {
    if (!spotsByCity.has(s.city)) spotsByCity.set(s.city, []);
    spotsByCity.get(s.city)!.push(s);
  }
  for (const [city, list] of spotsByCity.entries()) {
    const firstBatch = list.slice(0, 8);
    const secondBatch = list.slice(8, 16);
    samples.push({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Các địa điểm tham quan nổi tiếng nhất ở ${city} là gì?` },
        {
          role: 'assistant',
          content: `Tại ${city}, bạn có thể tham khảo ${list.length} địa danh du lịch nổi bật trên HuGo Travel, tiêu biểu gồm:\n` +
            firstBatch.map((s, i) => `${i + 1}. **${s.name}** (${s.address || city}) – ${s.summary}`).join('\n') +
            `\n\nBạn có thể thêm trực tiếp các điểm này vào Lịch trình cá nhân trên HuGo Travel!`,
        },
      ],
      meta: { category: 'attractions', city },
    });
    if (secondBatch.length >= 4) {
      samples.push({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Ngoài các điểm quen thuộc, ở ${city} còn chỗ nào đẹp để check-in không?` },
          {
            role: 'assistant',
            content: `Thêm các điểm tham quan và check-in hấp dẫn khác tại ${city} dành cho bạn:\n` +
              secondBatch.map((s, i) => `${i + 1}. **${s.name}** (${s.address || city}) – ${s.summary}`).join('\n'),
          },
        ],
        meta: { category: 'attractions_more', city },
      });
    }
  }

  // 4. From restaurants (famous real restaurants)
  const restRes = await client.query(`
    SELECT name, city, address, rating, summary
    FROM places
    WHERE category = 'restaurant' AND status = 'APPROVED'
    ORDER BY city,
             COALESCE((catalog_metadata->>'isCuratedReal')::boolean, false) DESC,
             (COALESCE((catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) <= 25) DESC,
             bayesian_rating DESC, name
  `);
  const restByCity = new Map<string, any[]>();
  for (const r of restRes.rows) {
    if (!restByCity.has(r.city)) restByCity.set(r.city, []);
    restByCity.get(r.city)!.push(r);
  }
  for (const [city, list] of restByCity.entries()) {
    samples.push({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Ở ${city} có quán ăn đặc sản nào ngon, nổi tiếng không?` },
        {
          role: 'assistant',
          content: `Các quán ăn đặc sản nổi tiếng tại ${city} được cộng đồng HuGo Travel khuyên thử:\n` +
            list.slice(0, 6).map((r, i) => `${i + 1}. **${r.name}** – Địa chỉ: ${r.address} · Đánh giá ${Number(r.rating).toFixed(1)}/5\n   ${r.summary}`).join('\n') +
            `\n\nCác quán ăn này là thông tin tham khảo hoàn toàn miễn phí, bạn có thể lưu vào lịch trình chuyến đi của mình.`,
        },
      ],
      meta: { category: 'restaurants', city },
    });
  }

  // 5. From tours
  const toursRes = await client.query(`
    SELECT title, destination_city, duration_days, duration_nights, summary, rating FROM tours WHERE status = 'APPROVED' ORDER BY destination_city, title
  `);
  for (const t of toursRes.rows) {
    const dur = `${t.duration_days} ngày ${t.duration_nights} đêm`;
    samples.push({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Gợi ý lịch trình tour mẫu tại ${t.destination_city} (${dur}).` },
        {
          role: 'assistant',
          content: `Bạn có thể tham khảo lịch trình mẫu **${t.title}** (${dur}) tại ${t.destination_city} (đánh giá ${Number(t.rating || 4.8).toFixed(1)}/5):\n${t.summary}\n\nBạn có thể mở mục **Lịch trình** trên HuGo Travel để kéo-thả sắp xếp thứ tự điểm đến, thêm điểm mới và tải file PDF/HTML lịch trình về máy.`,
        },
      ],
      meta: { category: 'tour', city: t.destination_city },
    });
  }

  // Deterministic shuffle & 90/10 train/eval split
  samples.sort((a, b) => {
    const ka = a.meta.city + ':' + a.meta.category + ':' + a.messages[1].content;
    const kb = b.meta.city + ':' + b.meta.category + ':' + b.messages[1].content;
    return ka.localeCompare(kb);
  });

  const train: Sample[] = [];
  const evalSet: Sample[] = [];
  samples.forEach((s, idx) => {
    if (idx % 10 === 9) evalSet.push(s);
    else train.push(s);
  });

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(
    path.join(OUT_DIR, 'hugotravel_train_chatml.jsonl'),
    train.map((s) => JSON.stringify({ messages: s.messages })).join('\n') + '\n',
    'utf8'
  );
  await fs.writeFile(
    path.join(OUT_DIR, 'hugotravel_eval_chatml.jsonl'),
    evalSet.map((s) => JSON.stringify({ messages: s.messages })).join('\n') + '\n',
    'utf8'
  );

  const summary = {
    generatedAt: new Date().toISOString(),
    totalSamples: samples.length,
    trainSamples: train.length,
    evalSamples: evalSet.length,
    categories: samples.reduce<Record<string, number>>((acc, s) => {
      acc[s.meta.category] = (acc[s.meta.category] || 0) + 1;
      return acc;
    }, {}),
    baseModel: 'Qwen/Qwen3-4B-Instruct-2507',
    ollamaModel: 'hugotravel-ai:v1',
  };
  await fs.writeFile(path.join(OUT_DIR, 'dataset_stats.json'), JSON.stringify(summary, null, 2), 'utf8');

  console.log(`Exported ${samples.length} total training samples (train=${train.length}, eval=${evalSet.length}) to ${OUT_DIR}`);
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
