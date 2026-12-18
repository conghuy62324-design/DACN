# Báo Cáo Cơ Sở Dữ Liệu SQL – Hệ Thống Du Lịch Thông Minh HuGo Travel

- **Hệ quản trị CSDL:** PostgreSQL 15 + PostGIS 3.4 (chạy trên Docker container `travelgo_postgres`)
- **Tên Database:** `travelgo_dev`
- **Tổng số bảng ứng dụng (schema `public`):** 67 bảng
- **Tổng số bản ghi dữ liệu thực tế:** > 60.700 bản ghi (phủ đủ 12 điểm đến du lịch Việt Nam)

---

## 1. Các file SQL đã xuất sẵn để nộp thầy

| File | Dung lượng | Mục đích sử dụng |
| :--- | :--- | :--- |
| `travelgo_schema_only.sql` | ~177 KB | Chỉ chứa cấu trúc bảng SQL (`CREATE TABLE`, khóa chính, khóa ngoại, ràng buộc, index) — rất gọn để thầy đọc thiết kế CSDL. |
| `travelgo_full_backup.sql` | ~13.1 MB | Chứa **toàn bộ cấu trúc bảng + toàn bộ dữ liệu thực tế** (> 60.700 dòng) để khôi phục sang máy khác bằng 1 lệnh. |

### Lệnh khôi phục (Restore) sang máy khác khi cần:
```bash
psql -U postgres -d travelgo_dev -f travelgo_full_backup.sql
```

---

## 2. Cách mở trực tiếp các bảng SQL trên pgAdmin 4 để trình bày với thầy

Hệ thống đã chạy sẵn giao diện **pgAdmin 4** trong Docker:
- **Đường dẫn:** `http://localhost:5050`
- **Tài khoản đăng nhập pgAdmin (nếu được hỏi):** `admin@hugotravel.vn` / `admin123`
- **Thông tin kết nối PostgreSQL:**
  - Host: `postgres` (trong pgAdmin Docker) hoặc `localhost` (nếu dùng DBeaver/DataGrip bên ngoài)
  - Port: `5432`
  - Database: `travelgo_dev`
  - Username: `postgres`
  - Password: `travelgo2026`
- **Đường dẫn xem các bảng trong pgAdmin:**
  `Servers` → `TravelGo` → `Databases` → `travelgo_dev` → `Schemas` → `public` → `Tables`
  (Bấm chuột phải vào từng bảng → **View/Edit Data** → **All Rows** để xem dữ liệu thực tế, hoặc bấm **Query Tool** để chạy lệnh SQL trực tiếp).

---

## 3. Phân nhóm các bảng SQL chính & Số liệu thực tế

### Nhóm 1: Người dùng, Phân quyền & Đối tác
| Tên bảng | Số bản ghi | Mô tả vai trò |
| :--- | :---: | :--- |
| `users` | 7 | Thông tin tài khoản (Khách hàng, Đối tác, Quản trị viên). |
| `user_roles` | 12 | Phân quyền đa vai trò (`CUSTOMER`, `PARTNER`, `ADMIN`, `SUPER_ADMIN`). |
| `businesses` | 4 | Hồ sơ doanh nghiệp / đối tác cung cấp dịch vụ. |
| `business_members` | 4 | Thành viên quản lý thuộc từng doanh nghiệp. |
| `audit_logs` | 14 | Nhật ký thao tác kiểm duyệt và thay đổi dữ liệu quan trọng. |

### Nhóm 2: Địa điểm, Khách sạn, Phòng & Đặt phòng (Core Domain)
| Tên bảng | Số bản ghi | Mô tả vai trò |
| :--- | :---: | :--- |
| `places` | 617 | Toàn bộ **258 khách sạn**, **306 địa danh tham quan** và **53 quán ăn nổi tiếng** tại 12 điểm đến (có tọa độ, mô tả, thư viện 7–10 ảnh). |
| `hotel_profiles` | 257 | Hồ sơ chi tiết khách sạn (hạng sao, giờ nhận/trả phòng, tiện nghi, chính sách). |
| `hotel_addresses` | 257 | Địa chỉ chuẩn hóa theo tỉnh/thành và khu vực du lịch. |
| `hotel_media` | 3.598 | Ảnh khách sạn và hạng phòng đã kiểm duyệt (mỗi khách sạn đủ 10 ảnh). |
| `hotel_room_types` | 514 | Các hạng phòng của từng khách sạn (diện tích, số khách tối đa, view, giường). |
| `hotel_rate_plans` | 1.028 | Các gói giá theo hạng phòng (bao gồm bữa sáng, chính sách hủy). |
| `hotel_rate_calendar` | 32.880 | Bảng giá chi tiết theo từng ngày lưu trú cho từng gói giá. |
| `hotel_room_inventory` | 16.440 | Tồn phòng thực tế theo ngày cho từng hạng phòng. |
| `hotel_promotions` | 68 | Chương trình khuyến mãi và ưu đãi đặt phòng. |
| `bookings` | 44 | Đơn đặt phòng khách sạn, tour và dịch vụ. |
| `hotel_booking_stays` / `hotel_booking_items` / `hotel_room_allocations` | 5 / 5 / 10 | Chi tiết kỳ lưu trú, phân bổ phòng và giá khóa theo đơn đặt phòng. |
| `booking_status_history` | 10 | Lịch sử chuyển trạng thái đơn đặt phòng. |

### Nhóm 3: Tour, Lịch trình cá nhân & Cẩm nang du lịch
| Tên bảng | Số bản ghi | Mô tả vai trò |
| :--- | :---: | :--- |
| `tours` | 13 | Các tour du lịch mẫu kèm lịch trình chi tiết từng ngày (`itinerary_days`) và tọa độ bản đồ. |
| `trip_sessions` | 2 | Lịch trình chuyến đi cá nhân do người dùng tạo từ Planner hoặc Trợ lý AI. |
| `tickets` | 9 | Vé tham quan, sự kiện và trải nghiệm địa phương. |
| `blog_posts` | 13 | 13 bài Cẩm nang du lịch / nhật ký hành trình phủ đủ 12 điểm đến. |
| `blog_comments` | 53 | Bình luận cộng đồng lưu trữ lâu dài theo từng bài cẩm nang. |

### Nhóm 4: Đánh giá cộng đồng & Tri thức Trợ lý AI
| Tên bảng | Số bản ghi | Mô tả vai trò |
| :--- | :---: | :--- |
| `reviews` | 2.219 | Đánh giá & bình luận thực tế của khách hàng cho khách sạn, địa danh, quán ăn và tour (3–4 đánh giá/nơi). |
| `review_insights` | 29 | Kết quả tổng hợp điểm mạnh/yếu từ đánh giá để AI tư vấn. |
| `review_insight_jobs` / `review_processing_events` | 617 / 2.167 | Hàng đợi và log xử lý phân tích đánh giá tự động. |
| `verified_travel_knowledge` | 59 | Kho tri thức du lịch đã duyệt cho 12 điểm đến (mùa đẹp, ăn uống, di chuyển, chi phí). |
| `shared_language_lexicon` / `language_contributions` | 20 / 20 | Từ điển ngữ nghĩa tiếng Việt du lịch giúp AI hiểu câu hỏi tự nhiên. |
| `user_events` | 30 | Dữ liệu tương tác người dùng phục vụ gợi ý thông minh. |

---

## 4. Sơ đồ quan hệ các bảng cốt lõi (ERD)

```mermaid
erDiagram
    users ||--o{ user_roles : "co_vai_tro"
    users ||--o{ bookings : "dat_dich_vu"
    users ||--o{ reviews : "viet_danh_gia"
    users ||--o{ blog_posts : "dang_cam_nang"
    users ||--o{ blog_comments : "binh_luan_blog"
    users ||--o{ trip_sessions : "luu_lich_trinh"

    businesses ||--o{ places : "so_huu"
    places ||--o| hotel_profiles : "ho_so_khach_san"
    places ||--o| hotel_addresses : "dia_chi"
    places ||--o{ hotel_media : "hinh_anh"
    places ||--o{ hotel_room_types : "hang_phong"
    hotel_room_types ||--o{ hotel_rate_plans : "goi_gia"
    hotel_rate_plans ||--o{ hotel_rate_calendar : "gia_theo_ngay"
    hotel_room_types ||--o{ hotel_room_inventory : "ton_phong_theo_ngay"

    places ||--o{ bookings : "duoc_dat"
    tours ||--o{ bookings : "duoc_dat"
    bookings ||--o{ booking_status_history : "lich_su_trang_thai"
    bookings ||--o| hotel_booking_stays : "ky_luu_tru"

    blog_posts ||--o{ blog_comments : "co_binh_luan"
    places ||--o{ reviews : "co_danh_gia"
    tours ||--o{ reviews : "co_danh_gia"
```

---

## 5. Một số câu lệnh SQL mẫu để chạy demo trực tiếp cho thầy xem

```sql
-- 1. Thống kê số lượng khách sạn, địa danh, nhà hàng tại 12 điểm đến
SELECT city,
       COUNT(*) FILTER (WHERE category = 'hotel')      AS khach_san,
       COUNT(*) FILTER (WHERE category = 'attraction') AS dia_danh,
       COUNT(*) FILTER (WHERE category = 'restaurant') AS nha_hang
FROM places
WHERE status = 'APPROVED'
GROUP BY city
ORDER BY city;

-- 2. Xem danh sách khách sạn kèm số lượng ảnh đã duyệt và số hạng phòng
SELECT p.name, p.city, hp.star_rating, p.price_from,
       (SELECT COUNT(*) FROM hotel_media m WHERE m.place_id = p.id AND m.room_type_id IS NULL) AS so_anh,
       (SELECT COUNT(*) FROM hotel_room_types rt WHERE rt.place_id = p.id) AS so_hang_phong
FROM places p
JOIN hotel_profiles hp ON hp.place_id = p.id
ORDER BY p.city, p.name
LIMIT 20;

-- 3. Xem danh sách Cẩm nang du lịch kèm số lượng bình luận
SELECT b.title, b.destination_name, b.trip_duration, b.cost_estimate,
       COUNT(c.id) AS so_binh_luan
FROM blog_posts b
LEFT JOIN blog_comments c ON c.blog_id = b.id
GROUP BY b.id
ORDER BY b.destination_name;
```
