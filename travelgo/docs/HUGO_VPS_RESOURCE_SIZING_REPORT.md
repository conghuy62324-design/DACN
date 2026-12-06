# TASK21.48-VPS-SIZING — đo tài nguyên trước khi thuê VPS

Ngày đo: **03/12/2026 ICT**. Phạm vi: kiểm tra chỉ đọc trên DACN và Docker Desktop hiện có. Không build, chạy Qwen, mở container, truy vấn bảng của database được bảo vệ, thay đổi source hoặc thuê dịch vụ. Báo cáo AUTH-C-FINAL và RELEASE-HANDOFF hiện vẫn ghi release candidate **chưa được scan/stage/push và chưa được nghiệm thu native**; số liệu dưới đây là sizing, không phải chứng nhận sẵn sàng triển khai.

## 1. Cách đọc số liệu

Các số MB/GB dùng hệ thập phân (1 GB = 1.000 MB). Đã đo byte file bằng duyệt filesystem chỉ đọc, `docker system df`, `docker stats --no-stream`, `docker ps`, `ollama list`, `ollama ps` và `nvidia-smi`. Số Docker image `SIZE` riêng lẻ là kích thước ảo có shared layers, **không được cộng trực tiếp**; tổng Docker Engine được lấy từ `docker system df` theo [Docker documentation](https://docs.docker.com/reference/cli/docker/system/df/). RAM `docker stats` là một ảnh chụp lúc nhàn rỗi, không đại diện peak hoặc nhiều người dùng.

| Hạng mục trên máy hiện tại | Đã đo | Có cần đưa nguyên trạng lên VPS? |
| --- | ---: | --- |
| Toàn DACN (61.598 file) | **6.844 MB / 6,84 GB** | Không |
| `travelgo/` toàn bộ | **1.300 MB / 1,30 GB** | Không; chứa docs/evidence/dependencies |
| Source/config/assets triển khai, đã loại `node_modules`, `dist`, docs, tests, private `.local`, backup và env riêng | **19,90 MB** | Có, theo exact release candidate; frontend static asset nằm trong số này |
| `.git/` | **1.425 MB / 1,43 GB** | Không cần trên runtime host; clone sạch có thể nhỏ hơn, chưa đo |
| `_task2142a1_build_20261129/` (tool/build phát triển) | **4.079 MB / 4,08 GB** | Không |
| `travelgo/docs/` | **970,29 MB** | Không cần runtime |
| Trong docs: `travelgo/docs/evidence/` | **965,89 MB** | Không cộng thêm vào docs |
| `travelgo/.local/` | **53,17 MB** | Không |
| Frontend toàn thư mục | **188,00 MB** | Không chuyển nguyên thư mục |
| Frontend source `src/` / static `public/` / `dist/` hiện có | **1,83 / 13,71 / 15,35 MB** | `dist` chỉ là build local hiện tại, phải build lại từ commit cuối |
| Frontend `node_modules/` | **154,58 MB** | Không copy; build/container sẽ cài theo lockfile |
| Backend toàn thư mục | **87,20 MB** | Không chuyển nguyên thư mục |
| Backend source `src/` / `dist/` hiện có | **2,98 / 3,55 MB** | `dist` hiện tại không chứng minh image cuối |
| Backend `node_modules/` | **79,89 MB** | Không copy |
| Static files theo đuôi ảnh/font/video/PDF trên **toàn** DACN | **1.022,76 MB** | Số này chủ yếu nằm trong evidence; không phải media production. Frontend `public/` 13,71 MB là số thích hợp hơn |
| File `.log` trong DACN | **25,32 MB** | Không copy; chưa đo Docker container logs |
| Ollama Windows install folder | **3.533,61 MB** | Không chuyển; VPS dùng container Linux khác, kích thước chưa đo |
| Ollama model store `C:\Users\Danh\.ollama\models` | **2.497,30 MB** | Chỉ model Qwen cần có trên host AI; bản Linux/pull có thể khác chút |

Model local `qwen3:4b-instruct-2507-q4_K_M` có digest bắt đầu `0edcdef34593`, `ollama list` báo 2,5 GB; [Ollama model catalog](https://ollama.com/library/qwen3/tags) cũng ghi 2,5 GB. `ollama ps` rỗng: **Qwen OFF**, nên không có số VRAM/RAM inference thực tế. RTX 4060 local có 8.188 MiB VRAM, lúc đo dùng 1.357 MiB bởi các tác vụ hiện có; đây không phải bài kiểm tra khả năng chạy model.

| Docker Engine hiện có | Đã đo | Cách dùng khi sizing |
| --- | ---: | --- |
| **42 images**, tổng layer tính một lần | **5.975 MB** | Gồm nhiều đời image dev; không mang hết lên VPS |
| 14 container writable layers | **6,19 MB** | Không gồm database volumes/logs |
| 13 volumes | **1.097 MB** | Gồm demo, protected và test; không migrate nguyên bộ |
| Build cache 310 records | **9.671 MB** | Cache lịch sử dev, **không** phải footprint chạy ổn định; fresh build vẫn cần chỗ trống |
| Demo PostgreSQL volume | **111,6 MB** | Đã đo volume vật lý, **không** phải `pg_database_size()` |
| Protected staging / original DB volumes | **116,4 / 178,9 MB** | Chỉ đọc metadata Docker; không truy vấn hoặc copy dữ liệu |
| Hai AUTH-B test volumes | Khoảng **1,02 / 0,99 GB** | Chỉ phục vụ test, không đem lên VPS |

Bốn image ứng viên gần nhất có kích thước ảo: API **338 MB**, frontend **136 MB**, gateway **116 MB**, PostGIS **703 MB**; tổng kích thước ảo **1.293 MB** là **cận trên thô**, không phải số byte vật lý do shared layers. Ollama Linux image chưa có trên máy nên **không có actual image size**. Image AUTH/Admin cuối phải build/scan từ commit cuối; các image hiện tại không chứa mọi source mới.

## 2. RAM/CPU runtime

| Service | RAM đang dùng khi idle, đã đo | Limit cấu hình hiện có | Nhu cầu cần kiểm chứng |
| --- | ---: | ---: | --- |
| Frontend Nginx | **11,64 MiB** | **256 MiB** | Traffic/connections chưa benchmark |
| Backend API (gồm Hotel, Booking, Auth OTP, Admin Team, Agent Core khi bật) | **35,3 MiB** | Demo **768 MiB**; GPU profile **1.536 MiB** | Peak Node, requests, image/media và các DB pool chưa đo |
| Gateway Nginx/TLS | **12,3 MiB** | **256 MiB** | TLS/connections chưa đo |
| PostgreSQL/PostGIS demo | **33,84 MiB** | Demo **768 MiB**; GPU profile **4 GiB** | Cache, nhiều kết nối, migration/restore chưa đo |
| Review Worker | **OFF** | Optional **768 MiB** | Không đưa vào cấu hình demo tối thiểu |
| Ollama + Qwen | **OFF; không có actual RAM/VRAM inference** | GPU profile **10 GiB RAM**, một model/one parallel request | Đo `ollama ps`, `nvidia-smi`, latency và OOM trên host được duyệt |
| Auth SMTP | Không có process riêng; nằm trong API | Theo API | Network timeout/concurrency chưa đo |

Tổng limit của GPU Compose khi bật Worker là khoảng **16,8 GiB**, chưa gồm OS/Docker và cache; limit là trần, **không phải RAM được đặt trước**. Với Worker OFF, tổng trần khoảng 16,1 GiB. Qwen được cấu hình một request song song; context trial dự kiến 16.384 tokens. Context dài và song song hơn làm tăng bộ nhớ KV, nên kích thước model 2,5 GB **không đủ** để suy ra VRAM tối thiểu. [Ollama mô tả cơ chế đo bộ nhớ lúc nạp model](https://ollama.com/blog/new-model-scheduling); host cuối vẫn cần đo native. Không có benchmark peak, latency, throughput hay số người dùng đồng thời; không đưa ra con số giả.

## 3. Bốn kiến trúc VPS (ước tính, chưa benchmark)

Các khoảng SSD dưới đây gồm OS, một release image set, Qwen nếu self-host, database nhỏ ban đầu, logs và khoảng trống để vận hành. Backup nên có **bản ngoài VPS**; dung lượng backup phải tăng theo DB/media thật. Build trên VPS cần chỗ trống riêng, không cộng cache dev 9,671 GB vào runtime.

| Phương án | Tối thiểu có điều kiện | Khuyến nghị | Build trống / chạy ổn định / dự phòng (ước tính) | 24/7, giới hạn và chi phí tương đối |
| --- | --- | --- | --- | --- |
| **A. Một GPU VPS chạy website + Qwen** | 4 vCPU, 16 GB RAM, NVIDIA **8 GB VRAM**, SSD **80 GB**; build ngoài host, Worker OFF, một model call tại một thời điểm; phải đo Qwen 16k context trước khi thuê dài hạn | 8 vCPU, **24–32 GB RAM**, **12–16 GB VRAM**, SSD **120–160 GB**; 32 GB/16 GB nếu đồng thời hai stack hoặc build tại host | 20–35 GB trống khi build; 10–20 GB dùng khi ổn định ban đầu; giữ **30–50 GB** trống và backup ngoài host | Có thể 24/7 sau native acceptance; AI queue/concurrency 1, web concurrency chưa đo. Chi phí GPU cao nhưng đơn giản nhất |
| **B. CPU web VPS + GPU AI host riêng** | Web 4 vCPU/8 GB/60 GB; AI 4 vCPU/12–16 GB/8 GB VRAM/60 GB | Web 4–8 vCPU/8–16 GB/80–120 GB; AI 8 vCPU/16–24 GB/12–16 GB VRAM/80–120 GB | Web build 10–20 GB trống, AI 10–20 GB; ổn định mỗi host 5–15 GB; backup DB ngoài web host | Có thể 24/7 nếu cả hai host và private link ổn; thêm network latency và hai hóa đơn; concurrency chưa đo |
| **C. CPU-only chạy website + Qwen** | 8 vCPU/24 GB/100 GB là **mức thử nghiệm**, không phải cam kết latency | 16 vCPU/32 GB/120 GB chỉ để benchmark trước quyết định | Build 20–35 GB; ổn định 10–20 GB; dự phòng 30–50 GB | Có thể chạy process 24/7 nhưng trải nghiệm chat chưa chứng minh; CPU inference dễ thành nút cổ chai. **Không khuyến nghị thuê theo phương án này trước benchmark** |
| **D. CPU web VPS + AI API bên ngoài** | 4 vCPU/8 GB/60 GB, không GPU | 4–8 vCPU/8–16 GB/80–120 GB | Build 10–20 GB; ổn định 5–15 GB; dự phòng 20–40 GB | Hạ chi phí hạ tầng AI nhưng phát sinh phí API theo lượt/token, phụ thuộc bên thứ ba và hợp đồng dữ liệu; cần thay provider/security/quality contract. Chỉ là phân tích, **không thay source/provider** |

Các khoảng này là **ước tính kỹ thuật**, không phải báo giá. Không có benchmark để định mức số người dùng đồng thời hay tốc độ token; bài thử trên VPS phải quyết định số cuối. Hai DB tách rời hiện chưa có luồng Partner hotel → AI thống nhất, không tính tính năng đó là đã hoạt động.

## 4. Bốn gói CPU owner đang xem

Giá và thông số dưới đây **do owner cung cấp**, chưa xác minh nhà cung cấp. Cả bốn đều không ghi GPU và ghi **không có backup**.

| Gói | Website + DB cùng máy | Toàn TravelGo + Qwen thật | Build/deploy, OOM, backup | Quyết định |
| --- | --- | --- | --- | --- |
| KM: 1 vCPU / 999 MB / 25 GB / 30.000đ/tháng | Không đáng tin cậy kể cả API+DB; OS đã chiếm phần lớn RAM | **Không** | OOM rất cao; 25 GB không có chỗ an toàn cho build/backup | **Không thuê** |
| 01: 1 vCPU / 1,2 GB / 25 GB / 40.000đ/tháng | Có thể phục vụ static site; API+PostGIS+TLS trên cùng host không an toàn | **Không** | OOM cao; không backup | **Không thuê cho TravelGo** |
| 02: 1 vCPU / 2 GB / 25 GB / 70.000đ/tháng | Chỉ có thể thử bản rất thu hẹp, prebuilt, tải thấp; không đủ margin cho DB/OTP/AI | **Không** | Build và restore dễ hết RAM/disk; không backup | **Không thuê cho mục tiêu này** |
| 04: 2 vCPU / 4 GB / 25 GB / 105.000đ/tháng | Có thể thử website+API+DB nhỏ với image prebuilt và backup ngoài host, nhưng thấp hơn mức tối thiểu 8 GB đề xuất và chưa kiểm chứng 24/7 | **Không có GPU; Qwen CPU chưa benchmark** | 25 GB hạn chế build/DB growth/backup; nguy cơ OOM khi peak | Chỉ cân nhắc làm **frontend/API nhẹ với DB ở host khác** trong phương án B/D, sau khi tăng SSD và có backup; **không thuê làm all-in-one** |

Thiếu backup của provider không thể thay bằng việc chỉ giữ volume trên cùng VPS. Cần bản sao ngoài host, thử restore, theo dõi free disk, và chính sách giữ/xóa backup trước khi dùng dữ liệu thực.

## 5. Chốt ba mức để owner chọn

| Mức | Cấu hình đề xuất | Điều kiện |
| --- | --- | --- |
| **Tiết kiệm để demo đầy đủ Hotel-first AI** | **4 vCPU / 16 GB RAM / NVIDIA 8–12 GB VRAM / SSD 80 GB** | Một stack, Worker OFF, model concurrency 1, build image ngoài host hoặc có thêm chỗ trống; kiểm tra native Qwen 16k context và OOM trước thuê dài hạn |
| **Khuyến nghị cho toàn TravelGo** | **8 vCPU / 24–32 GB RAM / NVIDIA 12–16 GB VRAM / SSD 120–160 GB** | Một GPU host cho website, DB, Auth/Admin và Qwen; backup ngoài host; ưu tiên 32 GB nếu build/scan tại host hoặc chạy thêm stack |
| **Nâng cấp lâu dài** | **8–12 vCPU / 32–48 GB RAM / NVIDIA 16–24 GB VRAM / SSD 200 GB+** | Chỉ sau benchmark tải, DB/media growth và nhu cầu nhiều phiên AI; có backup/restore và giám sát |

Đề xuất cũ **8 vCPU / 32 GB / 16–24 GB VRAM / 150–200 GB** là **dư cho một demo nhỏ chỉ một stack**, nhưng có cơ sở nếu cùng host chạy hai stack, build/scan image và dự phòng tăng dữ liệu. Chưa có bằng chứng để bắt buộc **24 GB VRAM** cho Qwen 4B một phiên; 8 GB là mức thử có điều kiện, 12–16 GB là lựa chọn giảm rủi ro hơn. Không nên mua một trong bốn gói CPU trên với kỳ vọng có AI Qwen thật.

## 6. Việc kiểm tra trước khi trả tiền

Yêu cầu nhà cung cấp xác nhận **GPU NVIDIA thực, VRAM khả dụng, Docker GPU passthrough, RAM không oversell, SSD usable, tốc độ snapshot/backup, băng thông và quyền tạo backup ngoài host**. Chọn gói có thể nâng cấp hoặc thuê ngắn hạn để thử. Trên host được duyệt, đo RAM/VRAM khi Qwen nạp ở context 16.384, một request; đo peak API/PostGIS và free disk trong build/scan/restore. Release candidate hiện còn các gate native ACL/Admin, secret scan và image security trong AUTH-C-FINAL/RELEASE-HANDOFF; sizing không đóng các gate đó.

Mở báo cáo: `explorer.exe /select,"C:\Users\Danh\Downloads\HCH\DACN\travelgo\docs\HUGO_VPS_RESOURCE_SIZING_REPORT.md"`.
