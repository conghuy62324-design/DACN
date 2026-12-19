# HuGo Travel · Bản B

Web du lịch dùng React, Vite, Express và PostgreSQL. Bản này có trình lập lịch theo ngày, kéo thả điểm tham quan, bản đồ MapLibre và xuất lịch trình HTML hoặc PDF.

## Chuẩn bị

Cài Git, Node.js 22 LTS kèm npm, PostgreSQL 15 và PostGIS 3.4. Các lệnh dưới đây dùng PowerShell từ thư mục gốc. Dùng một máy chủ PostgreSQL cục bộ riêng cho thử nghiệm. Gói mã nguồn không kèm cơ sở dữ liệu, tài khoản sẵn có hay khóa dịch vụ.

Dùng `psql` với quyền tạo database và cài PostGIS. Chỉ thực hiện trên database thử mới. Nếu tên này đã tồn tại, chọn tên mới có thành phần `_dev` hoặc `_test` và thay đồng bộ trong hướng dẫn.

```sql
CREATE DATABASE hugo_b_dev;
COMMENT ON DATABASE hugo_b_dev IS 'hugotravel-isolated-test-database-v1';
```

## API và tài khoản quản trị thử

```powershell
cd travelgo/backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Điền `travelgo/backend/.env` trên máy chạy. Không đưa tệp này vào Git.

| Biến | Giá trị cho máy thử |
| --- | --- |
| `NODE_ENV`, `PORT`, `APP_ORIGINS` | `development`, `5000`, `http://localhost:3002` |
| `DB_HOST`, `DB_PORT`, `DB_SSL` | `127.0.0.1`, `5432` hoặc cổng riêng, `false` |
| `DB_NAME`, `TEST_DATABASE_NAME` | Cả hai cùng là `hugo_b_dev` |
| `DB_USER`, `DB_PASSWORD` | Tài khoản PostgreSQL cục bộ có quyền tạo bảng và bật PostGIS |
| `JWT_SECRET` | Chuỗi ngẫu nhiên riêng cho máy này, tối thiểu 32 byte ngẫu nhiên |
| `ALLOW_TEST_DB_WRITES` | Đặt `true` trong lúc khởi tạo database thử |
| `SEED_PASSWORD` | Mật khẩu ngẫu nhiên riêng cho tài khoản mẫu, tối thiểu 12 ký tự |

Chạy `npm run db:migrate` để xem đích và danh sách migration. Khi đã xác nhận đúng database thử mới, chạy lần lượt các lệnh sau.

```powershell
npm run db:migrate:apply
npm run seed
```

Seed tạo cả nhóm tài khoản mẫu, gồm quản trị viên `admin@hugotravel.vn` với quyền `SUPER_ADMIN`. Chạy lại sẽ đặt lại mật khẩu nhóm mẫu. Sau khi seed, đặt `ALLOW_TEST_DB_WRITES=false`, bỏ `SEED_PASSWORD` khỏi môi trường chạy và giữ mật khẩu trong nơi lưu riêng. Chạy `npm run dev` và kiểm tra [API](http://localhost:5000/api/health).

## Web

Mở cửa sổ PowerShell thứ hai từ thư mục gốc.

```powershell
cd travelgo/frontend
npm ci
$env:VITE_PROXY_TARGET = 'http://127.0.0.1:5000'
npm run dev -- --port 3002 --strictPort
```

[Mở web](http://localhost:3002), [đăng nhập](http://localhost:3002/login) bằng tài khoản mẫu và mật khẩu đã đặt khi seed, rồi vào [quản trị](http://localhost:3002/admin). Vite chuyển tiếp `/api` đến backend. Nếu đổi cổng, cập nhật cả `APP_ORIGINS` và đích proxy tương ứng. Không đặt bí mật trong các biến `VITE_*` vì trình duyệt đọc được chúng.

Cấu hình trên chạy ứng dụng với dữ liệu mẫu. Để tái hiện máy demo cần cung cấp riêng dữ liệu địa điểm, nền bản đồ, dịch vụ HuGo, GraphHopper và cấu hình khách sạn tương ứng. Khi thiếu dịch vụ tìm đường, lịch trình nối thẳng các điểm có tọa độ.

## Kiểm tra

Trong từng thư mục `travelgo/backend` và `travelgo/frontend`, chạy `npx --no-install tsc --noEmit`. Trong thư mục frontend, chạy thêm `npm run build`. Nếu dùng Docker Compose thay cho PostgreSQL cài trực tiếp, điền `DB_PASSWORD` và `PGADMIN_PASSWORD` riêng trong `travelgo/.env`, đồng bộ kết nối với backend và chuẩn bị hai volume ngoài được khai báo trong `travelgo/docker-compose.yml`.
