# TASK21.53 — Kiểm toán mã nguồn hiện tại và lộ trình phát triển TravelGo

Ngày: 06/12/2026 (ICT). Phạm vi: kiểm tra Git, mã nguồn, SQL, cấu hình và báo cáo; không chạy dịch vụ, không gọi API trả phí, không sửa mã sản phẩm. **Không kết luận LIVE READY.** Trong tài liệu này, **SOURCE** nghĩa là đã thấy trong mã; **HISTORY** nghĩa là kết quả được báo cáo từ lần trước; **RUNTIME NOT RUN** nghĩa là chưa kiểm tra vận hành với bản hiện tại.

## CHAPTER 1 — Tóm tắt điều hành

Nguồn làm chuẩn để tiếp tục phát triển là nhánh `backup/travelgo-full-source-20261206`, HEAD `be4b98cdbba8f4fdfa040b59fd2fed1d2c0699eb`, tree `7d027639ef32d328d00353c0a01b48fad02f3969`. Đây là bản sao mã nguồn độc lập, không phải bản phát hành. So với `main` được duyệt (`9a2bd8e90b99f6b1004a6f8ba07c4b95862aab0b`, tree `7c08f35897d966d0c590a7ec72b7f883bebe7b26`), thay đổi chức năng tập trung ở OTP/email và phục hồi mật khẩu, Admin Team/Principal Owner, migration 23–25, hợp đồng triển khai và các sửa lỗi quyền PostgreSQL. AI Core/Qwen hiện có vẫn là nền tảng; OpenAI Knowledge Graph Vector Agent **không có nguồn để kiểm chứng**. Việc kết nối AI với cơ sở dữ liệu website cho hồ sơ triển khai Local mới chỉ được thiết kế, chưa có bằng chứng nghiệm thu chuỗi Partner → Admin → AI.

Hướng tiếp theo: hoàn tất chuỗi website–AI trên **một PostgreSQL có phân quyền đọc riêng**, giữ Qwen làm provider hiện tại; xây giao diện provider để có thể bổ sung OpenAI sau khi nhận được nhánh thực, kiểm toán chi phí và quyền gửi dữ liệu. Ưu tiên P0 là ranh giới quyền dữ liệu và các cổng Auth/worker/browser còn mở.

## CHAPTER 2 — Git và baseline nguồn

| Mục | Bằng chứng / kết luận |
|---|---|
| Nhánh hiện tại | `backup/travelgo-full-source-20261206`, theo dõi `origin/backup/travelgo-full-source-20261206`; HEAD nêu trên. |
| `origin/main` | `9a2bd8e`; `main` cục bộ `7312c5f`, chậm hơn remote 13 commit. |
| Remote | `origin = https://github.com/conghuy62324-design/DACN.git`; các nhánh release, integration, `feature/web-ui-admin-partner`, backup và main được liệt kê; không có nhánh OpenAI. |
| Kiểm tra lại OpenAI | `git ls-remote --heads origin feature/openai-kg-vector-agent` trả về rỗng, exit 0. Không fetch/merge vì ref không tồn tại. Prefix dự kiến `3df82de` **NOT VERIFIED**. |
| Cây làm việc trước báo cáo | `TRAVELGO_AI_AGENT_CORE_MASTER_REPORT.md` đã sửa; ba tài liệu `HUGO_21_42_*` chưa theo dõi. Giữ nguyên các sửa đổi của chủ dự án. |
| Quan hệ lịch sử | `git merge-base 9a2bd8e be4b98c` không có kết quả: backup có gốc độc lập `4480b59`. Dùng `git diff A B -- <vùng nguồn>` và so cây, không suy luận merge-base. |
| Tồn kho | `backend/src` TypeScript, `frontend/src` React/TSX, 25 SQL migration, `ai/research` Python/thử nghiệm, `deploy`/Docker/PowerShell. Bỏ `node_modules`, `dist`, cache, evidence và binary khỏi đọc toàn bộ. |

Nguồn vào: [app.ts](../backend/src/app.ts), [api.ts](../backend/src/routes/api.ts), [server.ts](../backend/src/server.ts), [AppRouter.tsx](../frontend/src/router/AppRouter.tsx), [migrate.ts](../backend/src/scripts/migrate.ts), `start_project.ps1`, `START_HUGO_LOCAL.ps1`, `travelgo/docker/start.ps1`, `travelgo/deploy/backup-portable.sh` và các compose trong `travelgo/`. `ai/research` là pipeline nghiên cứu sentiment; không phải backend chatbot production.

## CHAPTER 3 — Thay đổi từ checkpoint Codex trước

So sánh giới hạn ở `backend/src`, `frontend/src`, `database/migrations`, `deploy`: 54 đường dẫn `backend/src`/`frontend/src`/migration thay đổi; toàn bộ diff của `travelgo` còn chứa hàng nghìn file evidence/binary bị bỏ khỏi backup, **không** phải hàng nghìn thay đổi chức năng. Backup và main không chung lịch sử. Bảng dưới là các nhóm thay đổi thực sự, đường dẫn dẫn tới file triển khai.

| Trước (`main`) → nay (backup) | Tệp/module | Loại; tác động; phụ thuộc; kiểm tra / hành động |
|---|---|---|
| Đăng nhập trả token trực tiếp → đăng ký xác minh email, login OTP, quên mật khẩu qua challenge và reset grant | `backend/src/services/authService.ts`, `authOtpService.ts`, `authOtpPolicy.ts`, `authOtpMail.ts`, `controllers/authController.ts`, `routes/authRoutes.ts`; frontend Login/Register/ForgotPassword/OtpChallengeForm; SQL23 | **Cải thiện bảo mật / thay đổi hợp đồng Auth**; cần SMTP, key, role SQL23, frontend mới; source có, exact25 14/14 **HISTORY**, SMTP thật **NOT RUN**. Giữ cờ OFF mặc định cho profile chưa sẵn sàng. |
| Xử lý reset gửi mail đồng bộ → nhận yêu cầu bằng hàng đợi PostgreSQL và worker riêng | `services/authRecoveryQueue.ts`, `workers/authRecoveryWorker.ts`, SQL25, `server.ts` | **Sửa rò rỉ thời gian / kiến trúc mới**; worker role, heartbeat, retry; timing mục tiêu là HISTORY, worker restart thật **NOT RUN**. Kiểm tra giao dịch, crash/retry, trạng thái tài khoản. |
| Chỉ SUPER_ADMIN → owner duy nhất, ADMIN được mời và 8 quyền hoạt động (2 quyền hoãn) | `services/adminTeamService.ts`, `routes/adminTeamRoutes.ts`, `models/UserRole.ts`, `middlewares/authMiddleware.ts`, `scripts/provisionPrincipalOwner.ts`, SQL24; frontend AdminTeam/AdminInvitation | **Mở rộng RBAC**; tác động lớn tới endpoint Admin/Partner và ACL. SQLSTATE 42501 từng được sửa; 14/14 **HISTORY**, browser toàn phần **NOT RUN**. Không tự tạo owner ở startup. |
| Profile triển khai cũ → exact identity/checksum cho mutable VPS, Auth và worker | `config/deploymentIdentity.ts`, `gpuStageIdentity.ts`, `localDemoIdentity.ts`, `mutableVpsIdentity.ts`, `scripts/migrate.ts`, compose mutable | **Cấu hình/kiểm soát triển khai**; không được thay biến môi trường tùy tiện hay áp SQL trên DB bảo vệ; cần kiểm tra từng profile. |
| Cải thiện truy vấn Hotel/Partner/Booking/Admin cho quyền runtime SQL | `hotels/postgresStore.ts`, `routes/hotelRoutes.ts`, `routes/bookingRoutes.ts`, `services/partnerApplicationService.ts`, `routes/statsRoutes.ts` | **Sửa tương thích ACL / chức năng**; chính xác thay đổi ở diff; nghiệm thu native là HISTORY, chưa tái chạy ở audit. |

Không có bằng chứng Git đủ để gán các thay đổi trên cho Gemini. Commit backup `4480b59` gom nguồn và `be4b98c` ghi nhận bản sao; author commit không chứng minh ai đã viết từng dòng. Reflog cho thấy các checkout/commit release trước backup, không chứng minh tác giả Gemini. Báo cáo Gemini về nhánh thiếu được xác nhận lại; đó là **kết quả quan sát**, không phải thay đổi mã. Không có file OpenAI để so sánh D.

## CHAPTER 4 — Kiến trúc website và kiểm kê chức năng

```mermaid
flowchart LR
  UI[React AppRouter] --> API[Express /api]
  API --> Auth[Auth/RBAC]
  API --> Web[Customer Partner Admin routes]
  API --> Core[Agent Core]
  Web --> PG[(PostgreSQL/PostGIS)]
  Core --> PG
  Core --> Ollama[Qwen/Ollama nếu được bật]
  Worker[Auth/Review workers] --> PG
```

`AppRouter.tsx:67-77` định tuyến Customer, Partner, Admin; `backend/src/routes/api.ts:35-85` gắn router; các service truy cập Sequelize/SQL. Trang xuất hiện **không** đồng nghĩa đã chạy thực tế. Mọi mục dưới đây có mã **SOURCE**; trạng thái vận hành mới là **NOT VERIFIED** nếu không nêu HISTORY.

| Nhóm | Chức năng và vị trí nguồn | Trạng thái nguồn / giới hạn |
|---|---|---|
| Khách | Đăng ký, xác minh email, login+OTP, khôi phục: `authRoutes.ts`, `authService.ts`, Login/Register/ForgotPassword | **PARTIALLY_IMPLEMENTED** theo profile: cờ, SMTP và worker phải đúng; real mail NOT VERIFIED. |
| Khách | Hồ sơ, yêu thích: `webFoundationRoutes.ts:27-28`, `favoriteRoutes.ts`, Profile/Favorites | **IMPLEMENTED source**, runtime NOT VERIFIED. |
| Khách | Hotel search/detail/checkout, restaurant, attractions: `hotelRoutes.ts`, `placeRoutes.ts`, `HotelSearchPage`, Restaurants/Explore/PlaceDetail | **IMPLEMENTED source**; giá/tồn phòng cần xác nhận snapshot, thanh toán thật NOT VERIFIED. |
| Khách | Tour, ticket, blog, recommendation, Planner, saved trips, booking, review: các route cùng tên; TourPlanner/MyTrips/Bookings | **IMPLEMENTED source**; một số planner/giá là thuật toán/ước tính; tích hợp thương mại end-to-end NOT VERIFIED. |
| Khách | AI assistant: `/api/agent/core` trong `agentRoutes.ts:14`, `AssistantPage`, `AgentCorePanel` | **PARTIALLY_IMPLEMENTED**: mode model cần activation và DB state đúng; Qwen acceptance hiện tại NOT RUN. |
| Partner | Đăng ký/duyệt, business, hotel, room/rates/media, công bố, booking: `partnerApplicationRoutes.ts`, `partnerRoutes.ts`, `hotelRoutes.ts`, `webFoundationRoutes.ts`, trang `partner/*` | **IMPLEMENTED source**, native nhóm nghiệp vụ HISTORY; luồng đồng bộ với AI NOT VERIFIED. |
| Admin | Principal Owner, mời Admin, 8 quyền, duyệt Partner/Hotel, users, bookings, CMS, review, analytics: `adminTeamService.ts:10-20`, `adminRoutes.ts`, `adminTeamRoutes.ts`, `webFoundationRoutes.ts`, trang `admin/*` | **PARTIALLY_IMPLEMENTED**: 2 quyền (`MANAGE_TRAVEL_KNOWLEDGE`, `VIEW_AUDIT_LOGS`) hoãn; browser đầy đủ NOT RUN. |
| Hạ tầng | SQL01–25, PostGIS, compose, identity, backup, worker Auth/Review | **IMPLEMENTED source**; deploy/restore/worker restart hiện tại NOT VERIFIED. |

Luồng Hotel: Partner ghi draft qua API quản trị hotel → Admin duyệt → `hotelReadService`/catalog đọc trạng thái được công bố → khách xem qua `/hotels`; Agent chỉ thấy cùng bản ghi nếu profile Agent dùng đúng database, role và query lọc. Luồng booking: trang checkout → `bookingRoutes`/`bookingService` → bảng booking; Agent chỉ tạo preview không được tuyên bố đã thanh toán.

## CHAPTER 5 — Kiến trúc AI Agent hiện tại

```mermaid
sequenceDiagram
  participant C as Khách
  participant R as /api/agent/core
  participant S as AgentCoreService
  participant P as CoreOllamaProvider
  participant T as Công cụ đọc
  participant D as PostgreSQL
  C->>R: chat + consent/session
  R->>R: authenticate CUSTOMER
  R->>S: req.user từ server
  S->>D: state/quota/catalog/knowledge
  opt Model được bật và đủ identity
    S->>P: context đã giới hạn + JSON schema
    P-->>S: intent/plan/advice
  end
  S->>T: tối đa 3 công cụ đọc
  T->>D: dữ liệu được duyệt
  T-->>S: evidence/provenance
  S-->>C: câu trả lời + thẻ + giới hạn
```

Điểm vào `agentCoreRoutes.ts:5-31` chặn cache, xác thực CUSTOMER và truyền `req.user`; `agentRoutes.ts:10-14` mount `/core`. `AgentCoreService` (`services/agentCoreService.ts`) quản lý consent, session, context, intent, tool và xác nhận preview. `CoreProvider` (`agent/coreProvider.ts:21-84`) chỉ cấu hình Qwen `qwen3:4b-instruct-2507-q4_K_M` (`coreModelIdentity.ts:2`), Ollama local, giới hạn 15 giây, 12 KiB input, 64 KiB output, JSON schema và readiness/digest. Không có OpenAI trong provider Core. `liveProvider.ts` còn provider legacy Gemini/Ollama; đây là nhiều đường provider lịch sử, không phải lớp OpenAI thống nhất.

`boundedTravelOrchestration.ts:7-20,25-41,44-100` có 13 capability đọc, tối đa 3/tool plan và model gọi tối đa theo budget; chỉ bật LLM-first trên `gpu-stage-2144`. `modelAdvisory.ts`, `naturalIntent.ts`, `conversationSemantics.ts` phối hợp suy luận model với rule tiếng Việt; mode OFF có câu trả lời và bộ phân loại xác định, nên độ tự nhiên phụ thuộc cấu hình Qwen. `nativeHotelTools.ts:27-92` dùng `HotelReadService` qua `hotelReadAdapter.ts:7-30`, giữ provenance, thời điểm hiệu lực, giá không ràng buộc và `availability` rõ. `travelKnowledge.ts:16,40` nói rõ **lexical relevance, không embeddings**. `postgresAgentLimits.ts`, `verifiedHistory.ts`, SQL21 lưu hạn mức/lease/session; `agent_reliability` dùng schema riêng. Không thấy Knowledge Graph persist, pgvector hay embedding runtime. `ai/research` TF-IDF sentiment là thử nghiệm riêng.

| Thành phần | Cơ chế thực tế | Quyền/độ tin cậy |
|---|---|---|
| Hiểu ý định và hội thoại | Rule/normalizer + LLM khi bật; schema và kiểm chứng server | Không phụ thuộc câu hỏi cố định hoàn toàn; model OFF hạn chế diễn đạt. |
| Hotel/địa điểm/tour/ticket/blog | PostgreSQL retrieval, lọc trạng thái/owner; PostGIS/tsvector ở phần tương ứng | Dữ liệu động nếu đúng DB; không phải vector. |
| Tri thức | Bản ghi được duyệt + lexical search | Không có KG/vector; nội dung ngoài là dữ liệu không đáng tin. |
| Gợi ý/Planner | Thuật toán recommendation/heuristic và catalog | Không phải chứng cứ giá/tồn phòng hiện thời. |
| State/quota | PostgreSQL hoặc local tùy profile | Cần kiểm tra identity và persistence khi restart. |
| Booking preview | Chỉ gợi ý/preview; confirm route riêng | Không cho model tự ghi booking/payment. |

## CHAPTER 6 — Đánh giá OpenAI KG Vector

**MISSING_SOURCE / NOT VERIFIED.** Remote branch không tồn tại khi kiểm tra lại; không có `TEST_REPORT_OPENAI_KG_VECTOR.md`, `CHANGELOG_OPENAI_KG_VECTOR.md`, OpenAI provider, schema `vector`, node/edge KG, pipeline embedding hoặc 12 test cases trong nguồn hiện tại. Vì vậy không thể xác nhận model, embedding, pgvector, 12/12, quyền PII hay liệu nhánh mở rộng/thay thế/tạo Agent thứ hai. Khi nhánh được đẩy lên, đọc commit range từ merge-base với `origin/main`, so riêng với backup (lịch sử khác), rà migration trùng 23–25, dependency, dữ liệu gửi ngoài, test có API giả/thật và 12 case; **không tự merge**. Báo cáo cũ về fetch thất bại là `CONFIRMED_CURRENT_SOURCE` đối với trạng thái nhánh tại thời điểm audit; mọi tuyên bố về tính năng OpenAI là `NOT_VERIFIED`.

## CHAPTER 7 — Qwen và OpenAI

| Phương án | Khả năng kỹ thuật và chi phí | Nhận định |
|---|---|---|
| Qwen/Ollama local | Có serializer, guard digest, schema, tool/evidence; cần RAM/VRAM và endpoint local, có thể offline; chất lượng/độ trễ tiếng Việt thực tế hiện tại chưa đo | Khả thi với nguồn hiện có; demo GPU là cổng riêng. |
| OpenAI API | Có thể cung cấp LLM từ xa, cần mạng, key, quota, chi phí và quy tắc PII; **không có code nguồn** nên không khẳng định model/giá/tính năng hiện tại | Chỉ đánh giá kiến trúc, chưa được chấp nhận. |
| Abstraction cả hai | Giữ tool, consent, schema, evidence và quota trên server; adapter provider độc lập; lựa chọn bằng identity/approval rõ | **Khuyến nghị** sau khi hoàn tất DB thống nhất. Không thay Qwen ngay, không xóa code cũ. |

Không có số giá OpenAI, benchmark VRAM/latency, hoặc điểm chất lượng tiếng Việt mới được xác minh trong audit này. Thử nghiệm provider cần bộ câu hỏi tiếng Việt, cùng catalog snapshot, đo tỷ lệ grounded, PII và thời gian; không dùng giả định marketing làm bằng chứng.

## CHAPTER 8 — Database, migration và dữ liệu thống nhất

Kiểm đếm `database/migrations`: **25 tệp đánh số 01–25**, không có 26; 23 email OTP, 24 Admin Team, 25 Auth recovery. SQL01 tạo PostGIS (`20261010_01_init_travelgo_schema.sql:3`); SQL18 tạo `tsvector` Hotel (`20261118_18_hotel_domain_foundation.sql:53`); SQL21 tạo schema `agent_reliability` và quota/lease (`20261127_21_agent_reliability_coordination.sql:3-36`). SQL22 dùng `pgcrypto` trong Hotel lock. Không thấy `CREATE EXTENSION vector`, cột vector hay index ANN. Không được sửa 01–25; migration ứng viên mới bắt đầu 26 sau rà checksum và identity từng profile. Các file SQL ứng viên ở `database/gpu_stage_2144`, `mutable_vps_2148`, `local_demo_extensions` không phải migration chính.

```mermaid
erDiagram
  USER ||--o{ BOOKING : owns
  USER ||--o{ TRIP : owns
  USER ||--o{ REVIEW : writes
  USER ||--o{ AGENT_SESSION : owns
  BUSINESS ||--o{ HOTEL : manages
  HOTEL ||--o{ ROOM : contains
  PARTNER ||--o{ BUSINESS : belongs
  PLACE ||--o| HOTEL : may_be
  PLACE ||--o{ REVIEW : receives
  TRIP }o--o{ PLACE : includes
```

Sơ đồ là quan hệ miền logic, không khẳng định tất cả tên bảng đúng như hình. Restaurant/attraction là loại `place`; tour, ticket, blog có bảng/service riêng. Knowledge được duyệt nằm cùng PostgreSQL theo `travelKnowledgeService`; KG node/edge và vector embedding **MISSING**. Account/Agent session thuộc user server-authenticated; catalog thuộc Partner/Business và trạng thái duyệt của Admin. Không được lấy fixture `database/fixtures` hoặc snapshot test làm nguồn catalog live.

| Dòng dữ liệu | Website | AI | Tình trạng kết nối |
|---|---|---|---|
| Hotel/room đã duyệt | `hotelRoutes` → `HotelReadService`/PostgreSQL | `nativeHotelTools` → `HotelReadAdapter`/read service | Dùng lớp đọc tương ứng trong source; **chưa xác nhận cùng DB và role trong profile Local thống nhất**. |
| Place/restaurant/tour/ticket/blog | route/service catalog | `RegisteredCatalogService`, travel tools | Có đường đọc; cần kiểm tra freshness/trạng thái từng loại. |
| User/booking/trip | Auth/Booking/Trip service | Context theo `req.user`, preview | Không dùng role hoặc user ID do model/client tự khai. |
| Review/knowledge | moderation/worker, approved docs | insight/lexical retrieval | Source có; worker runtime và indexing live NOT VERIFIED. |

Kiến trúc tối thiểu: một DB PostgreSQL, role website có DML đúng miền; role AI đọc chỉ các view catalog được duyệt, `default_transaction_read_only=on`; role Agent state chỉ thao tác bảng/hàm state/quota; Auth worker riêng. Dùng cùng khóa ID và `sourceVersion/asOf`; test Partner sửa/đăng → Admin duyệt → public và AI cùng thấy bản mới, pending/rejected không thấy. Không cấp quyền đọc Auth/OTP/owner cho role catalog AI; không chạy migration lên DB bảo vệ trong task này.

## CHAPTER 9 — An ninh

| Mức | Phát hiện nguồn / giới hạn | Hành động |
|---|---|---|
| P0 | AI chưa có bằng chứng read-role thương mại riêng cho profile Local thống nhất; cùng process có website DB connection. Rủi ro nếu mở rộng tool tùy tiện. | Thiết kế role/view chỉ đọc, test quyền SQL âm tính trước khi bật. |
| P0 | OpenAI chưa có nguồn: ranh giới PII, prompt injection, budget, retry, key và tool execution đều **NOT VERIFIED**. | Chỉ chấp nhận nhánh sau audit và redaction/context allowlist. |
| P1 | OTP/reset có HMAC, single-use, counter, token-version theo source; timing được HISTORY, real SMTP/worker restart chưa được chấp nhận. | Chạy test thật có kiểm soát, không đưa credential lên Git. |
| P1 | Admin Team có owner singleton/8 quyền và 2 quyền hoãn; browser toàn phần và role escalation cần nghiệm thu lại. | Test CUSTOMER/PARTNER/ADMIN/OWNER và SQLSTATE 42501 trên DB disposable. |
| P1 | Prompt injection filter `safeToolFact` là regex (`boundedTravelOrchestration.ts:41`), không chứng minh chống mọi ngôn ngữ/tấn công. | Tách dữ liệu nguồn khỏi chỉ thị, allowlist tool/server validation, test corpus xấu. |
| P1 | Booking/payment lời đáp có guard, nhưng không có nghiệm thu real checkout/payment. | Xác nhận thương mại bằng route riêng, không để LLM tuyên bố hoàn tất. |
| P2 | Demo credentials nếu có trong nguồn/test không được coi là tài khoản thật; không in giá trị trong báo cáo. | Secret scan trên artifact được chuẩn bị khi phát hành. |

`agentCoreRoutes.ts:8-17` lấy `req.user` sau middleware, giảm rủi ro cross-account; `verifiedHistory.ts`/consent vẫn phải test chéo tài khoản và revocation trên cùng DB. `adminTeamService.ts:10-20` liệt kê 8 quyền có hiệu lực và 2 quyền deferred. SQL23–25 `REVOKE ... FROM PUBLIC`; ACL/RLS hiệu lực phụ thuộc role thực tế, chưa kiểm ở audit.

## CHAPTER 10 — Lỗi, hồi quy và phần thiếu

Không phát hiện hồi quy mới đã tái tạo bằng runtime. Các lỗ hổng công việc đã xác nhận: thiếu nhánh OpenAI; chưa có KG/vector; thiếu chuỗi DB thống nhất Partner→Admin→AI; Auth worker restart/SMTP thật/browser đầy đủ chưa đóng; 2 quyền Admin được hoãn có chủ đích; chưa có real Qwen acceptance cho snapshot hiện tại. Tránh gọi `NOT RUN` là `BROKEN`. Mọi thay đổi SQL23–25 có thể xung đột số migration của nhánh team chưa thấy.

## CHAPTER 11 — Trạng thái triển khai và thử nghiệm

| Claim lịch sử | Phân loại | Căn cứ hiện tại |
|---|---|---|
| TASK21.49-A exact25 14/14 PASS; 42501 Admin/Partner sửa | `HISTORICAL_TEST_EVIDENCE` và `CONFIRMED_CURRENT_SOURCE` cho file sửa; runtime lần này NOT RUN | `HUGO_21_49_A_LOCAL_RELEASE_CLOSURE_REPORT.md`, diff source. |
| Build backend/frontend PASS | `HISTORICAL_TEST_EVIDENCE`; lần này NOT RUN | Report và các package/build script có mặt. |
| Recovery queue SQL25 và worker | `CONFIRMED_CURRENT_SOURCE`; restart thật `NOT_VERIFIED` | `authRecoveryQueue.ts`, `authRecoveryWorker.ts`, SQL25. |
| Timing normal/failure/timeout/cooldown | `HISTORICAL_TEST_EVIDENCE`; điều kiện còn lại `NOT_VERIFIED` | Report 21.49-A. |
| Real Gmail, real OpenAI, full browser, full release | `NOT_VERIFIED` / `NOT_IMPLEMENTED` đối với OpenAI source | Không có bằng chứng thực thi hiện tại. |
| TASK21.49-B unified AI | `NOT_IMPLEMENTED` ở profile thống nhất; thiết kế đã ghi | Report 21.49-A ghi “Design only”. |
| OpenAI KG Vector 12 case | `MISSING_SOURCE` | Remote ref và report đích vắng mặt. |
| Backup tree `7d027...` | `CONFIRMED_CURRENT_SOURCE` | `git rev-parse`, `git status`, lịch sử backup. |

Audit lần này chỉ chạy Git/source inventory và trace tĩnh; **không** chạy typecheck, PostgreSQL, Docker, browser, Ollama, SMTP, OpenAI, Trivy hay migration checksum so với DB. SHA/tổng migration trong các báo cáo là chứng cứ lịch sử; `migrate.ts` và identity pin cần kiểm lại trong task triển khai. Không dùng ngưỡng RAM 4096–6144 MiB để chặn đọc nguồn.

## CHAPTER 12 — Lộ trình ưu tiên

| ID / ưu tiên | Mục tiêu; lý do và nguồn | Phụ thuộc; kết quả, test, tài nguyên và exit |
|---|---|---|
| TASK21.54 P0 | Website–AI single DB với role AI chỉ đọc. `HotelReadAdapter`, `nativeHotelTools`, `mutableVpsIdentity`, SQL21/18 đã có nhưng Local unified chưa chạy. | DB disposable, profile identity/ACL mới, không sửa SQL01–25. Test Partner create/edit/submit → Admin approve → website+AI cùng dữ liệu; pending/rejected ẩn; SQL write/Auth read bị từ chối; session/consent/quota restart. Phân tích/thiết kế low RAM; native cần Docker/Postgres; Qwen và OpenAI **không cần** cho acceptance DB. Exit: chuỗi và negative ACL PASS. |
| TASK21.55 P0 | Đóng Auth/worker/security gates: timing còn lại, restart thật, SMTP kiểm soát, browser desktop/mobile. Nguồn `authRecoveryQueue`, SQL25, báo cáo 21.49-A. | Cần disposable DB, SMTP thử được cho phép riêng, browser; Qwen/OpenAI không cần. Exit: kết quả đo/ảnh và không hồi quy quyền, trạng thái rõ. |
| TASK21.56 P1 | Provider interface thống nhất quanh Agent Core, giữ Qwen; chỉ thêm OpenAI sau khi nhánh có thật và review. Nguồn `coreProvider`, `provider`, `liveProvider`. | Phụ thuộc 21.54 và nguồn team; unit contract/offline doubles, PII/timeout/quota; low RAM cho source/test nhẹ; paid API chỉ khi nghiệm thu được phép. Exit: cùng tool/schema/consent cho provider, không duplicate Agent. |
| TASK21.57 P1 | Đánh giá knowledge retrieval động và KG/vector nếu chứng minh cần; `travelKnowledge.ts` hiện lexical, không embedding. | Phụ thuộc nhánh team và dataset synthetic; PostgreSQL extension chỉ qua migration 26+; low RAM cho review, vector native cần DB; OpenAI/Qwen không bắt buộc cho correctness retrieval. Exit: freshness, ACL, precision và fallback đo được. |
| TASK21.58 P2 | Khép luồng Partner/Admin/Customer Hotel, Booking, Review/CMS trên profile Local. | Phụ thuộc 21.54/55; browser + native DB; model không cần. Exit: smoke end-to-end desktop/mobile và quyền từng vai trò PASS. |
| TASK21.59 P3 | Đo hội thoại tiếng Việt, context và trải nghiệm: cùng case cho model ON/OFF, không hardcode câu trả lời. | Qwen thật cần nếu đánh giá Qwen; OpenAI tùy chọn và chi phí được duyệt; có thể chuẩn bị case low RAM. Exit: transcript có nguồn, hallucination/latency rõ. |
| TASK21.60 P4 | Release/portability: exact image build, scan, backup/restore, migration checksum, tài liệu vận hành. | Cần tài nguyên build/deploy và approval riêng; không cần paid API mặc định. Exit: reproducible, scan sạch, rollback rehearsal, không gắn LIVE READY trước nghiệm thu. |

TASK21.49-B **giữ mục tiêu nhưng chuyển thành TASK21.54 triển khai thực sự**. TASK21.50 và sau đó nên đặt sau P0, không dùng làm cớ chuẩn bị thêm mà không viết/test chức năng. Không rewrite các phần website/Agent đang hoạt động chỉ vì có provider mới.

## CHAPTER 13 — TASK kế tiếp khuyến nghị: TASK21.54

**Mục tiêu:** một hồ sơ Local có website và AI cùng đọc một DB authoritative, với quyền riêng và bản ghi Hotel đã duyệt cập nhật tức thời theo hợp đồng snapshot. Phạm vi triển khai: `config/*Identity.ts`, `config/database.ts`, `agent/postgresAgentLimits.ts`, `agent/nativeHotelTools.ts`, `agent/hotelReadAdapter.ts`, `services/hotelReadService.ts`, `hotels/*`, các ACL/view SQL ứng viên mới và compose Local. Tạo migration 26+ chỉ nếu schema thực sự cần; không sửa 01–25 và không chạy trên DB bảo vệ. Giữ model OFF lúc kiểm tra dữ liệu. Bắt buộc: authenticated user từ server, consent/version/session ownership; đọc catalog bằng role chỉ đọc, không Auth/OTP/owner; state/quota role riêng; readiness/effective-role fail-closed; provenance/sourceVersion/asOf/expiry; giá chỉ là tham khảo, tồn phòng UNKNOWN nếu không có bằng chứng; no commercial write từ model. Test native synthetic cả positive và negative, restart state/quota, model OFF, SQL 42501, ngăn cross-account, cùng dữ liệu website/AI. Exit là report chứng cứ có commit/tree, SQL checksum, profile identity, log test và các mục NOT RUN trung thực.

## CHAPTER 14 — Kết luận và chặn còn lại

Baseline kỹ thuật đã xác định; phần OpenAI KG/vector chưa thể nhập hay xác nhận vì remote thiếu nhánh. Có thể bắt đầu TASK21.54 bằng nguồn hiện có, không cần đợi OpenAI. Trước khi công bố: hoàn tất DB unified/ACL, Auth worker/SMTP/browser, real Qwen nếu dùng demo, kiểm tra migration/identity và scan/build đúng snapshot. Giữ backup và lịch sử test nguyên vẹn; không tuyên bố LIVE READY.
