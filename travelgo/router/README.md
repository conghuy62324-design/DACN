# Máy chủ tìm đường (GraphHopper)

Trình lập lịch AI và bản đồ dẫn đường cần máy chủ này ở `127.0.0.1:8989`. Không bật thì web vẫn chạy: lịch dùng ước lượng đường chim bay và bản đồ nối thẳng các điểm.

## Cài một lần

1. Cần Java 17 trở lên.
2. Tạo thư mục `C:\HUGO-AI\router` và tải vào đó:
   - `graphhopper-web-11.0.jar`: https://repo1.maven.org/maven2/com/graphhopper/graphhopper-web/11.0/graphhopper-web-11.0.jar
   - `vietnam-latest.osm.pbf`: https://download.geofabrik.de/asia/vietnam-latest.osm.pbf

## Chạy

```powershell
powershell -ExecutionPolicy Bypass -File router\start-router.ps1
```

Lần đầu máy nhập dữ liệu đường cả nước vào `C:\HUGO-AI\router\graph-vn`. Muốn cập nhật đường mới: tải lại file `.pbf`, xóa thư mục `graph-vn`, chạy lại.

## Biến môi trường

| Biến | Dùng ở | Ý nghĩa |
|---|---|---|
| `HUGO_ROUTER_DIR` | script | Thư mục chứa jar và dữ liệu, nếu không phải `C:\HUGO-AI\router` |
| `HUGO_JAVA` | script | Đường dẫn `java.exe` (17+) |
| `HUGO_ROUTER_PORT` | backend | Cổng của máy chủ tìm đường, mặc định 8989 |
| `HUGO_PLANNER_ROADS` | backend | Đặt `0` để trình lập lịch không dùng đường thật |

## Giới hạn

- Thời gian đi là ước tính theo loại đường, **chưa tính kẹt xe**. Tốc độ chỉnh ở `custom_models/car_vn.json` và `motorbike_vn.json` (sửa xong phải xóa `graph-vn` để nhập lại).
- Dữ liệu đường: © OpenStreetMap contributors, giấy phép ODbL.

## Nền bản đồ Việt Nam và tên 34 tỉnh, thành

- Giải nén `HuGo_BanDo_VietNam.zip` vào `C:\HUGO-AI\map` (hoặc đặt `HUGO_MAP_DIR` trong `backend/.env`). Backend phục vụ qua `/api/map`. Chưa có file thì web tự dùng ảnh nền trực tuyến.
- Ranh giới và tên 34 tỉnh, thành nằm ở `frontend/src/components/maps/provinces34.json`, lấy từ OpenStreetMap ngày 19/12/2026.
- Sau khi seed, trong thư mục `backend` chạy `npm run db:coordinates` rồi `npm run db:provinces` để có tọa độ thật và tên tỉnh hiện hành.
