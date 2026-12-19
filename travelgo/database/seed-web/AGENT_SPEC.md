# Đặc tả dữ liệu web HuGo Travel (dành cho người/agent điền nội dung)

Khung cố định: `skeleton.json` (sinh bởi `build-skeleton.cjs`). **Không sửa skeleton.** Mỗi mục trong skeleton có `key`
(ví dụ `h01`, `r12`, `a30`, `t05`, `k44`, `b09`) và các thuộc tính đã chốt (điểm đến, loại, mức giá, tiện ích, số đánh giá…).
Nhiệm vụ: viết nội dung tiếng Việt tự nhiên cho từng `key`, lưu vào `data/*.json` đúng định dạng dưới đây.
Kiểm tra: `node travelgo/database/seed-web/validate.cjs` — phải ra `OK` mới xong.

## Quy tắc chung
- Tiếng Việt có dấu, văn phong tự nhiên như trang du lịch / người dùng thật. Không ghi chữ "demo", "mẫu", "giả lập", "test", "mock".
- **Tên khách sạn, nhà hàng, doanh nghiệp, hãng xe/hãng bay, công ty tour: HƯ CẤU**, không trùng thương hiệu có thật
  (không dùng Vinpearl, Mường Thanh, Vietnam Airlines, Vietjet, Phương Trang, Saigontourist…). Không dùng chữ "HuGo" trong tên.
- **Điểm tham quan: là địa danh công cộng CÓ THẬT, nổi tiếng** của đúng điểm đến (ví dụ Hồ Hoàn Kiếm, Chợ Bến Thành,
  Cầu Rồng). Không bịa giá vé, giờ mở cửa cụ thể.
- Địa chỉ: tên đường/phường có thật ở điểm đến đó là tốt; số nhà tự đặt. Tọa độ `lat`/`lng` nằm trong bán kính ~5 km quanh
  tâm điểm đến (xem `skeleton.json → destinations`).
- Không số điện thoại, email, link, tên người thật trong nội dung.
- File JSON phải hợp lệ (UTF-8, mảng ở cấp ngoài cùng, không comment, không dấu phẩy thừa).
- Giá: số nguyên VND, hợp lý với `priceTier` (budget / mid / upscale / luxury) và điểm đến.

## data/hotels.json — mảng 57 phần tử, đúng thứ tự h01…h57
```json
{
  "key": "h01",
  "name": "Khách sạn Lá Phong Hồ Tây",
  "businessName": "Công ty TNHH Lá Phong Hospitality",
  "summary": "1 câu giới thiệu (≤ 160 ký tự)",
  "description": "3–5 câu mô tả: vị trí, phong cách, điểm nổi bật",
  "houseNumber": "28", "streetName": "Quảng An", "ward": "Phường Tây Hồ",
  "lat": 21.0601, "lng": 105.8269,
  "starRating": 4,
  "amenities": ["Wi-Fi miễn phí", "Hồ bơi", "Bữa sáng", "Lễ tân 24/7"],
  "policies": { "children": "…", "pets": "…", "smoking": "…", "extraBed": "…" },
  "rooms": [
    { "name": "Phòng Deluxe Giường Đôi", "description": "1–2 câu", "areaM2": 28, "bedrooms": 1, "bathrooms": 1,
      "beds": [{ "type": "DOUBLE", "quantity": 1 }], "maxAdults": 2, "maxChildren": 1,
      "view": "CITY", "balcony": true, "kitchen": false,
      "amenities": ["WIFI", "TV", "AIR_CONDITIONING", "SHOWER", "TOWELS"], "baseVnd": 1250000, "roomCount": 12 }
  ],
  "promotion": { "name": "Đặt sớm giảm 10%", "description": "…", "kind": "PERCENT_BPS", "value": 1000, "maxDiscountVnd": 500000, "minNights": 2 }
}
```
- Số phần tử `rooms` = `roomTypes` trong skeleton. Tiện ích khách sạn phải khớp `features` (có "hồ bơi" thì có hồ bơi, không có thì đừng nhắc).
- `starRating`: 1–5 cho hotel/resort; `null` cho homestay, villa, apartment, guesthouse.
- `beds[].type` ∈ SINGLE, DOUBLE, QUEEN, KING, BUNK, SOFA, OTHER. `view` ∈ SEA, MOUNTAIN, CITY, GARDEN, LAKE, POOL, NONE.
  Chỉ dùng SEA khi skeleton có "gần biển"; MOUNTAIN khi có "view đồi núi"/"view thung lũng".
- `rooms[].amenities` chỉ dùng mã: WIFI, TV, AIR_CONDITIONING, REFRIGERATOR, MINIBAR, BATHTUB, SHOWER, HAIR_DRYER, KITCHEN,
  BALCONY, WORK_DESK, PRIVATE_POOL, SAFE, TOWELS, ACCESSIBLE_BATHROOM.
- `maxAdults` 1–8, `maxChildren` 0–4, `areaM2` 12–250, `roomCount` 2–40, `baseVnd` 250 000–15 000 000 (giá mỗi phòng mỗi đêm).
- `promotion`: có cho khoảng 1/3 số khách sạn, còn lại `null`. `kind` = `PERCENT_BPS` (value 500–3000 = 5–30%) hoặc `FIXED_STAY` (value 100 000–1 000 000).

## data/restaurants.json — 57 phần tử r01…r57
```json
{ "key": "r01", "name": "Quán Bếp Mẹ Ba", "businessName": "Hộ kinh doanh Bếp Mẹ Ba",
  "summary": "1 câu", "description": "2–4 câu: món đặc trưng, không gian, phù hợp ai",
  "houseNumber": "15", "streetName": "Hàng Buồm", "ward": "Phường Hoàn Kiếm", "lat": 21.035, "lng": 105.851,
  "priceFromVnd": 80000, "openingHours": "10:00–22:00",
  "highlights": ["Bún chả than hoa", "Nem cua bể"], "amenities": ["Máy lạnh", "Chỗ đỗ xe máy"] }
```
- Món ăn khớp `cuisines` trong skeleton. `priceFromVnd` = giá tối thiểu một người (30 000–1 500 000).

## data/attractions.json — 57 phần tử a01…a57
```json
{ "key": "a01", "name": "Hồ Hoàn Kiếm", "summary": "1 câu", "description": "3–4 câu: lịch sử/đặc điểm, nên đi lúc nào",
  "address": "Phường Hoàn Kiếm, Hà Nội", "lat": 21.0287, "lng": 105.8523, "duration": "1–2 giờ",
  "highlights": ["Tháp Rùa", "Cầu Thê Húc"], "amenities": ["Nhà vệ sinh công cộng"] }
```
- Địa danh thật, nổi tiếng, đúng điểm đến, khớp gợi ý `kindHint`; 57 địa danh không trùng nhau.

## data/tours.json — 57 phần tử t01…t57
```json
{ "key": "t01", "title": "Khám phá phố cổ Hà Nội 1 ngày", "operatorName": "Lữ hành Sen Việt",
  "departureCity": "Hà Nội", "summary": "1 câu", "description": "3–5 câu", "meetingPoint": "…",
  "priceVnd": 890000, "capacity": 20, "highlights": ["…"], "inclusions": ["…"], "exclusions": ["…"],
  "itineraryDays": [{ "day": 1, "title": "…", "description": "2–3 câu" }] }
```
- `itineraryDays` có đúng `durationDays` phần tử. Nội dung khớp `category` (beach / culture / nature / resort / adventure).
- `operatorName`: dùng khoảng 10–14 công ty tour hư cấu khác nhau cho cả 57 tour. `capacity` 8–40.

## data/tickets.json — 57 phần tử k01…k57
```json
{ "key": "k01", "title": "Vé máy bay Hà Nội – Đà Nẵng", "operator": "Hãng bay Cánh Sen",
  "departureTime": "07:30", "durationMinutes": 80, "priceVnd": 1450000,
  "features": ["Hành lý xách tay 7kg", "Chọn chỗ ngồi"] }
```
- Tuyến và loại (`type`) lấy theo skeleton. Thời gian bay/chạy hợp lý. Loại `sightseeing`/`tour`: vé tham quan / tour ngày tại thành phố đó.

## data/blogs.json — 57 phần tử b01…b57
```json
{ "key": "b01", "title": "…", "excerpt": "1–2 câu", "content": "4–7 đoạn, cách nhau bằng \n\n",
  "costEstimate": "3–5 triệu/người", "tripDuration": "3 ngày 2 đêm", "tags": ["Hà Nội", "ẩm thực"] }
```
- Viết như bài chia sẻ kinh nghiệm của người đi thật, theo `theme` trong skeleton.

## data/reviews-<dịch vụ>-NN.json — đánh giá
`<dịch vụ>` ∈ hotels, restaurants, attractions, tours; `NN` = 01, 02… (mỗi file tối đa 70 đánh giá). Mỗi phần tử:
```json
{ "target": "h01", "rating": 5, "service": 5, "price": 4, "location": 5, "experience": 5,
  "comment": "Phòng sạch, giường êm, nhân viên lễ tân hỗ trợ nhận phòng sớm. Ăn sáng hơi ít món nhưng ổn so với giá." }
```
- Mỗi `target` có **đúng** `reviewCount` đánh giá như skeleton. Người viết và ngày đăng do script tự gán.
- `rating`, `service`, `price`, `location`, `experience`: số nguyên 1–5; điểm phụ lệch `rating` tối đa 1.
- Phân bố toàn bộ: khoảng 45% 5 sao, 30% 4 sao, 13% 3 sao, 7% 2 sao, 5% 1 sao. Mỗi mục nên có cả khen lẫn góp ý, không phải mục nào cũng toàn 5 sao.
- `comment`: 20–600 ký tự, đa dạng độ dài (câu ngắn một dòng đến đoạn 4–5 câu), giọng văn khác nhau (trang trọng, thân mật,
  văn nói, đôi khi viết tắt như "ks", "nv", "ok"), nói đúng trải nghiệm của loại dịch vụ và khớp thông tin của mục
  (khách sạn có hồ bơi mới khen hồ bơi; nhà hàng hải sản thì nói về hải sản…). Không lặp nguyên câu giữa các đánh giá.
  Ít khi nêu tên cơ sở. Đánh giá thấp phải nêu lý do cụ thể, lịch sự, không xúc phạm.
