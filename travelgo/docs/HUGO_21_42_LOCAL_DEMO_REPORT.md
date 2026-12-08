# TASK21.42-LOCAL-DEMO — bàn giao để sử dụng ngay

29/11/2026 ICT. Website local đang chạy: **https://demo.localhost:18445/**. Chứng chỉ máy chủ local được ký bởi HuGo Local Demo Development CA 2026 đã cài riêng vào `Cert:\CurrentUser\Root` của user `Danh`. Gateway chỉ bind `127.0.0.1`. Giữ stack và database chạy cho owner kiểm thử; không tự cleanup.

HTTPS: leaf SAN `DNS:demo.localhost, IP:127.0.0.1`, `CA:FALSE`, EKU `serverAuth`, hiệu lực đến 29/11/2027. Leaf SHA-256 `A3:01:05:BC:0C:14:E1:06:63:C7:FC:11:1E:99:CC:03:F7:24:1D:8D:FC:AD:32:1A:7F:23:9E:84:67:E0:E9:F6`. Root CA SHA-256 `96:04:45:DA:78:A4:29:F6:2C:27:61:91:BF:65:78:8B:E3:32:BE:FD:75:78:29:37:6B:F0:83:57:6C:72:C8:6C`. Khóa ký CA đã xóa sau khi phát hành leaf; private leaf key chỉ user Danh có quyền đọc. Windows machine-wide Root store không đổi. Gateway reload riêng, không restart DB. Windows curl Schannel cần `--ssl-revoke-best-effort` do CA development không có endpoint revocation; flag này vẫn kiểm tra chain và hostname. HTTP 200 với flag đó; Chrome UI do owner kiểm tra thủ công theo browser policy.

## Lệnh từ DACN chính

```powershell
Set-Location 'C:\Users\Danh\Downloads\HCH\DACN'
.\STATUS_HUGO_LOCAL.ps1
.\START_HUGO_LOCAL.ps1
.\STOP_HUGO_LOCAL.ps1
.\START_HUGO_LOCAL.ps1  # khởi động lại sau khi dừng
```

`START` kiểm Docker Engine, exact project/identity và HTTP 200. `STOP` chỉ dừng bốn service demo, giữ volumes; đừng chạy khi muốn website tiếp tục hoạt động. `STATUS` hiển thị containers và HTTP.

**File tài khoản/mật khẩu đầy đủ:** `C:\Users\Danh\Downloads\HCH\DACN\_task2142_local_demo_20261129\private\ACCOUNTS_README.md`. JSON ở cùng thư mục: `accounts.json`. Thư mục private được Git ignore, ACL chỉ cấp user `Danh`. 5/5 tài khoản login HTTP 200, đúng ID/role và JWT. URL login chung: **https://demo.localhost:18445/login**. Mật khẩu synthetic chỉ có trong file private.

| Cách dùng | Role thật | Email | Quyền chính |
|---|---|---|---|
| Customer | CUSTOMER | customer.a@demo.invalid | Booking, trip, review, Agent |
| Customer B | CUSTOMER | customer.b@demo.invalid | Booking, trip, review, Agent |
| Partner | PARTNER | partner.a@demo.invalid | Quản lý business/3 hotel của mình |
| Partner B | PARTNER | partner.b@demo.invalid | Quản lý business/3 hotel của mình |
| Admin và Super Admin | SUPER_ADMIN | admin@demo.invalid | Dashboard, kiểm duyệt |

Source có đúng ba role `CUSTOMER`, `PARTNER`, `SUPER_ADMIN`; Admin dùng `SUPER_ADMIN`, không có role `ADMIN` riêng. Partner B bị chặn HTTP 403 khi đọc hotel của Partner A.

## URL giao diện

Base `https://demo.localhost:18445`; HTTP 200 đã kiểm tra cho các path chính. Browser automation vẫn `BLOCKED_POLICY`, nên owner kiểm tra giao diện desktop/mobile thủ công.

| Chức năng | Path |
|---|---|
| Trang chủ, khám phá | `/`, `/explore` |
| Hotel search, detail, checkout | `/hotels`, `/hotels/search`, `/hotels/<hotel-id>`, `/hotels/<hotel-id>/checkout` |
| Nhà hàng, tour, vé, blog | `/restaurants`, `/tours`, `/tickets`, `/blog` |
| Planner, saved trips, booking | `/tour-planner`, `/my-trips`, `/bookings` |
| Hồ sơ, yêu thích, Agent | `/profile`, `/favorites`, `/assistant` |
| Partner | `/partner`, `/partner/hotels`, `/partner/bookings`, `/partner/reviews` |
| Admin/Super Admin | `/admin`, `/admin/hotels`, `/admin/reviews`, `/admin/cms` |
| Gateway API health proxy | `/api/hotels?limit=1` (HTTP 200) |

Backend `/api/health` bị gateway ẩn theo A1; dùng STATUS hoặc `/api/hotels?limit=1`. Hotel IDs ở private `accounts.json`, hoặc mở từ `/hotels`.

## Dataset và kiểm tra chức năng

Project `hugo_2142_local_demo_20261129`, DB mới `hugo_2142_local_demo`, sentinel `hugotravel-2142-local-demo-v1`; 22/22 migration trong DB mới. Không ghi protected DB. Synthetic fixture: 6 hotel ở Hà Nội/Đà Nẵng/Hội An, 12 room types, nhiều giá/tiện nghi, tồn phòng và nightly price 01–30/12/2026, 6 promotions ban đầu và 1 promotion test, 2 tours, 5 địa điểm nhà hàng/tham quan thêm, 2 completed bookings lịch sử, 2 verified reviews (5 sao và 2 sao), 1 saved itinerary Hà Nội 2 ngày cho Customer B. Public HTTP catalog: 6 hotel, 2 tour, 11 place (2 restaurant). Ảnh hotel là synthetic SVG/PNG placeholders. Thống kê mutation của các bảng fixture kiểm tra: 1.587, dưới mức 3.000 lúc seed; các thao tác HTTP acceptance sau seed thuộc quyền demo tương tác đã duyệt.

Nên thử stay **05/12/2026–06/12/2026** hoặc **10/12/2026–11/12/2026**, 2 người lớn. Customer A để owner tự booking. Customer B: prepare 200, confirm 201 (PENDING, chưa thanh toán), cancel 200 (CANCELLED). Reviews HTTP 201 với `verificationStatus=VERIFIED`; planner 200, save trip 201. Partner A sửa nightly rate 200, inventory 200, tạo promotion 200; public hotel detail sau đó 200 và có 2 offers. Super Admin duyệt hotel 200/APPROVED. Partner/Admin/Customer GET theo role cũng 200.

## AI và giới hạn

**Agent Core ON; Qwen OFF; Review Worker OFF.** Shared PostgreSQL quota, `persisted:false`, không reset quota. Privacy API 200. Câu `Tìm khách sạn ở Hà Nội từ 05/12/2026 đến 06/12/2026, 2 người lớn` trả `completed`, tool `native_hotel_search`, `modelInvoked=false`, nêu hai hotel và giá/tồn hiện tại. Ba câu đa điều kiện/ngân sách phức tạp trả `needs_input`; không coi Agent Core là Qwen thật. Hội thoại tự do, so sánh/phân tích review sâu và tư vấn đa dịch vụ có thể bị giới hạn khi Qwen OFF. Review Worker OFF nên review insight tự cập nhật/invalidation chưa chạy; review cơ bản và verified review hoạt động. Payment thật, production Worker, external knowledge refresh và public deploy OFF.

Preflight cuối: Windows còn khoảng 3,63 GiB RAM trống; GPU còn 6.104/8.188 MiB VRAM. RAM dưới ngưỡng 6 GiB đã đặt cho Qwen; giữ Qwen OFF. Không bật Worker tùy chọn để tránh làm giảm tài nguyên của ba container được bảo vệ; cả ba vẫn running với ID cũ.

Gợi ý thử với Customer A tại `/assistant`:

1. `Tìm khách sạn ở Hà Nội từ 05/12/2026 đến 06/12/2026, 2 người lớn` (đã verified completed).
2. `Tìm khách sạn ở Đà Nẵng từ 10/12/2026 đến 11/12/2026, 2 người lớn`.
3. `Tìm khách sạn ở Hội An từ 10/12/2026 đến 11/12/2026, 2 người lớn`.
4. `So sánh HuGo Lotus Hanoi và HuGo Old Quarter Inn ngày 10/12/2026 cho 2 người lớn` (có thể needs_input).
5. `Tìm khách sạn Hà Nội dưới 1 triệu đồng mỗi đêm, 05/12/2026 đến 06/12/2026, 2 người lớn` (kiểm tra giới hạn ngân sách).
6. Sau khi Partner A đổi giá 10/12/2026 tại HuGo Old Quarter Inn, hỏi lại cùng ngày rồi so với trang hotel.
7. `Lập lịch trình Hà Nội 2 ngày, có nhà hàng và điểm tham quan` (đối chiếu `/tour-planner`; không hứa Agent hoàn tất khi model OFF).
8. `Bạn có thể nhớ sở thích gì của tôi?` rồi thử consent/reset privacy trên UI.

PR #2 đã merged: commit `7312c5f376e30e59cb1dad8274606a3fb9edb39f`, tree `3dd34ff28fd5493a3c7b1405c238baf05fbf6068`; main local đã fast-forward, 22 migration SQL blobs khớp HEAD. Local demo source/launchers chưa commit. API image scan: 0 Critical/High, 1 Medium; frontend: 0 Critical/High/Medium. Không VPS/domain/public deployment trước khi owner nghiệm thu local.
