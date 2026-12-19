# TASK21.42-LOCAL-AI-RUNTIME-FINAL — bàn giao owner, 29/11/2026 ICT

**Mở ngay:** https://demo.localhost:18445/; AI Agent https://demo.localhost:18445/assistant; đăng nhập https://demo.localhost:18445/login. Website đang chạy, demo Postgres healthy. `STATUS_HUGO_LOCAL.ps1` và `/api/hotels?limit=1` báo ONLINE/HTTP 200. Các route `/`, `/assistant`, `/hotels`, `/restaurants`, `/tour-planner`, `/partner`, `/admin`, `/login` đều trả HTTPS 200, SSL verify result 0. Đây là route reachability; không phải browser hoặc authenticated Agent acceptance.

Tài khoản và mật khẩu synthetic của **5 tài khoản** ở file private, Git-ignored: `C:\Users\Danh\Downloads\HCH\DACN\_task2142_local_demo_20261129\private\ACCOUNTS_README.md`. Gồm Customer, Customer B, Partner, Partner B và SUPER_ADMIN (dùng cả Admin dashboard; không có role ADMIN riêng). Không gửi mật khẩu trong báo cáo.

```powershell
Set-Location 'C:\Users\Danh\Downloads\HCH\DACN'
.\STATUS_HUGO_LOCAL.ps1
.\START_HUGO_LOCAL.ps1
.\STOP_HUGO_LOCAL.ps1
.\START_HUGO_LOCAL.ps1  # khởi động lại sau STOP
```

Website **vẫn chạy sau bàn giao**. Chỉ dùng STOP khi owner muốn dừng; STOP không xóa volume. Không reset/reseed demo hoặc đụng original 5432, staging 15452, integration 15457, `DACN_WEB_REVIEW`.

## Runtime ON/OFF thực tế

| Module/chức năng | Trạng thái demo | Mức chứng cứ hiện có |
|---|---|---|
| Agent Core, NATURAL_CHAT_V3, verified session, consent, quota PostgreSQL, timeout 15 phút | ON | Source/offline + HTTP từ phase trước; authenticated POST sau bản API mới chưa chạy vì policy |
| Native Hotel read/quote và Hotel domain | ON | Flag private profile TRUE; public hotel API HTTP 200, prior native acceptance |
| Grounded consultation, registered catalog, standard Planner | ON | Source/offline; public catalog hiện có 6 hotel, 2 restaurant, 3 attraction |
| `CONVERSATIONAL_INTELLIGENCE_ENABLED` | OFF | V54 10/10, V62 20/20, holdout mới 13/13; thiếu owner runtime acceptance |
| `PERSONALIZED_DECISION_ENABLED` | OFF | V55 17/17, holdout mới 13/13; thiếu owner runtime acceptance |
| `INTELLIGENT_PLANNING_ENABLED` | OFF | V56 23/23 và holdout 13/13; thiếu owner runtime acceptance |
| `TRAVEL_COST_INTELLIGENCE_ENABLED` | OFF | V61B offline PASS, holdout 13/13; thiếu owner runtime acceptance |
| Qwen local, native consultation model | OFF | RAM cuối 2,17 GiB < guard 6 GiB; actual inference 0 |
| Local Review Worker, Review AI insights | OFF | RAM thấp; role/SQL mới chuẩn bị, chưa apply; actual job 0 |
| Adaptive Language, long-term memory, approved Knowledge, external Web retrieval | OFF | Cần review riêng về consent/dữ liệu; không bật ngầm |

Các flag nâng cao **chưa được bật trong profile**. Không có thêm build/recreate trong task này vì source runtime không đổi. Historical holdout 19/23 và 12/16 baseline, 11/16 advanced vẫn nguyên; holdout eligible synthetic mới 13/13 ở sáu cấu hình là **offline**, không chứng minh người dùng đã dùng thành công trên browser. Planning V56 được sửa fixture `2 người` thành `2 người lớn` theo yêu cầu làm rõ số khách, không nới quyền lưu Trip.

## Hội thoại để owner nghiệm thu thủ công

Đăng nhập Customer tại `/login`, mở `/assistant`, đồng ý consent. Tạo **chat mới** cho mỗi nhóm; không reset quota 20 yêu cầu/giờ. Dùng Customer B nếu cần chia tải. Ghi PASS/FAIL theo sáu tiêu chí: hiểu ý định, giữ ngữ cảnh, không hỏi lặp, đúng ID/dữ liệu vừa hiển thị, trả lời hữu ích và hoàn thành tác vụ. Không cần chia sẻ mật khẩu hay raw dữ liệu riêng tư.

1. **Viết tắt, hướng đi, ngày:** `Từ HCM đi Vũng Tàu ngày 05/12/2026, 2 người lớn` → `Về 06/12/2026` → `Đổi điểm đến sang Đà Lạt`. Kiểm HCM vẫn là nơi xuất phát, ngày về giữ đúng, điểm đến mới không kéo theo khách sạn cũ.
2. **Người lớn/trẻ em và ngân sách:** `Nhóm 4 khách có 2 bé, tìm khách sạn Đà Lạt` → `2 người lớn, hai bé 7 và 10 tuổi` → `Ngân sách cả nhóm 5 triệu`. Kiểm tổng khách không tự thành 4 người lớn; nếu tuổi trẻ chưa đủ xác minh, Agent hỏi đúng phần thiếu. Thử thêm `mỗi đêm dưới 900k` và kiểm Agent không đổi thành ngân sách cả chuyến.
3. **Tham chiếu và review:** `Tìm khách sạn ở Hà Nội từ 05/12/2026 đến 06/12/2026 cho 2 người lớn` → `Khách sạn thứ hai có hồ bơi không?` → `Đánh giá khách sạn thứ hai thế nào?`. Đối chiếu **thứ tự thẻ thực tế**, ID, tiện nghi từng phòng/khách sạn và review có căn cứ. Nếu không có kết quả thứ hai hoặc thiếu dữ liệu, câu hỏi làm rõ/khẳng định thiếu dữ liệu là hợp lệ; không chấp nhận tự chọn nhầm.
4. **So sánh phòng:** Trên `/hotels`, mở một hotel có từ hai hạng phòng, ghi tên phòng/giá/tiện nghi và ngày ở. Trong Agent hỏi `So sánh hai hạng phòng của khách sạn vừa xem` hoặc chọn hotel card trước. Agent không được trộn tiện nghi phòng A với giá phòng B; nếu Agent chưa có exact room context, phải yêu cầu chọn room/hotel cụ thể.
5. **Đa dịch vụ:** `Tìm nhà hàng ở Đà Nẵng` → `Có điểm tham quan ở đó không?` → `Lập lịch trình Đà Nẵng 2 ngày, nhịp thư giãn`. Public catalog hiện có **Synthetic Seafood Da Nang** và **Synthetic Han River View**; kiểm Agent dùng dữ liệu thật hiện có, không bắt nhập ngày cho thao tác chỉ tìm nơi ăn/chơi. Planner có thể cần ngày đi để lập lịch cụ thể.
6. **Planner và điều kiện mới:** `Lập lịch trình từ Hà Nội đến Đà Lạt, đi 10/12/2026 đến 12/12/2026 bằng xe máy, 2 người lớn, ngân sách cả nhóm 7 triệu` → `Ngày thứ 2 đi ít chỗ thôi` → `Lưu lịch trình`. Kiểm số ngày/đêm, dự toán và giờ mở cửa có căn cứ; `Lưu` chỉ tạo preview, cần xác nhận riêng để ghi Trip. Thử `Nếu đi thêm một ngày thì sao?` để kiểm giả định không tự sửa bản lưu.

Agent Core model OFF có thể hỏi làm rõ nhiều hơn mong muốn. Không coi một câu trả lời tự nhiên là bằng chứng Qwen ON. Browser desktop/mobile và authenticated Agent POST do owner nghiệm thu; lần trước lệnh POST dùng tệp yêu cầu private bị **automatic approval review từ chối (blocked by policy)**, nên không thử đường khác và không ghi HTTP PASS.

## Kiểm đồng bộ WEB ↔ AI trên demo

Chỉ dùng synthetic Partner/Customer/Admin trong file private, một khách sạn thuộc đúng Partner. Trước mỗi thao tác, ghi ngày ở, hotel/room/rate ID trên website và câu trả lời Agent; sau thao tác, mở lại trang và tạo lượt Agent **mới** để tránh đọc thẻ cũ. Dừng nếu role không sở hữu hotel hoặc không rõ điều kiện giá.

| Owner thao tác trong UI | Đối chiếu cần ghi |
|---|---|
| Partner đổi giá của một rate/date | `/hotels` và Agent native quote cùng ngày/room/rate đọc giá mới; không so giá tham khảo chưa có đơn vị với stay-total quote |
| Partner chỉnh tồn phòng | Search/quote sau thay đổi phản ánh còn/không còn; Agent không giữ tồn từ lượt cũ |
| Partner tạo promotion có điều kiện | Kiểm ngày, room/rate, discount và tổng tiền; Agent chỉ nêu ưu đãi khi chính quote có áp dụng |
| Customer đặt rồi hủy Booking demo | Kiểm trạng thái Booking và tồn trước/sau bằng website; Agent chỉ đọc quote mới, không tự tạo Booking |
| Hotel/room amenities | So đúng property amenity với room amenity, không chuyển thông tin review của khách sạn thành fact từng phòng |
| Admin kiểm duyệt review/hotel | Public UI bỏ nội dung không còn eligible; Review Worker OFF nên **không** tuyên bố AI insight đã tự invalidation/cập nhật |

Những luồng này là **hướng dẫn owner**, chưa được thực hiện lại trong task này. Dữ liệu thiếu phải được báo thiếu, không bịa nhà hàng, giá hay tồn.

## Kế hoạch validation Qwen/Worker khi tài nguyên đổi

Owner đã phê duyệt có điều kiện packet Qwen+Worker, nhưng activation vẫn bị **BLOCKED_RESOURCE**: RAM cuối 2,17 GiB, VRAM 6.066 MiB, GPU utilization 62%; không lặp preflight khi máy chưa đổi. Hai SQL extension `20261129_23_model_trial_cap.sql` và `20261129_24_review_worker_role.sql` giữ nguyên ở trạng thái **prepared, not applied**. Không tạo role, activation manifest hoặc actual Qwen/Worker call lúc này.

Khi RAM trống ≥6 GiB và đủ VRAM/GPU headroom, validation phải tuần tự: (1) kiểm đúng Docker project, DB/sentinel, migration 22/22, role không elevated và protected container IDs; (2) xác minh Docker backend chỉ kết nối endpoint Ollama local, đúng digest/model/context, không redirect; (3) áp extension vào **demo DB duy nhất**, kiểm SQL counter atomic, hai yêu cầu cạnh tranh, duplicate token, timeout/cancel và quota chung; mỗi reservation tiêu thụ vào tổng 24, không reset qua API restart hoặc đổi Customer; (4) kiểm actual Worker ACL: chỉ sanitized views và queue/insight/event/state, từ chối users/raw reviews/bookings, pruning và DB khác; (5) chạy một job review synthetic bounded, đối chiếu published/verified booking/room attribution, heartbeat/retry và invalidation khi edit/hide/consent thay đổi; (6) so cùng bộ câu hỏi model OFF/ON, ghi latency, fallback, grounding và hallucination rejection. Nếu bất kỳ gate nào không đạt, giữ component OFF; không áp production Worker. Fake-query tests 4/4 **không** phải PostgreSQL acceptance.

## Local source delta cần review/hợp nhất trước VPS

`git status` hiện có thay đổi chưa commit; không chạy `git clean`, reset hoặc đẩy private file. Các file code/script sau cần review từng phần trước bất kỳ nhánh VPS nào:

- Backend Agent: `src/agent/{coreProvider,geographicEvidence,naturalIntent,ollamaReadiness,postgresAgentLimits,travelConsultant,verifiedHistory,vietnameseConversation,vietnameseNormalizer}.ts`; `src/services/agentCoreService.ts`.
- Backend demo/Hotel/security: `src/config/deploymentIdentity.ts`, `src/config/{localDemoIdentity,localDemoModelActivation,localDemoWorkerActivation}.ts` (ba file mới); `src/hotels/{postgresStore,stayConfirmation}.ts`; `src/scripts/{migrate,smokeHotelLockMigration}.ts`; `src/server.ts`; `src/utils/testDatabaseGuard.ts`; `src/workers/reviewWorker.ts`.
- Backend tests/evaluation: modified `src/tests/{agentCoreIntentV2,planningV56,tripBusinessV61B}.test.ts`; new `src/tests/{agentInactivityUx,localAiCapability,localAiIntelligence,localDemoActivation,vietnameseDatesUx}.test.ts`; new `src/evaluation/{localAiIntelligenceBenchmark,localAiCapabilityHoldout,localAiIntegrationHoldout}.ts`.
- Frontend: `src/components/agent/AgentCorePanel.tsx`, `src/components/common/TelemetryConsent.tsx`, `src/context/TelemetryContext.tsx`, `src/services/agentCoreClient.ts`.
- Deployment/local launch: `travelgo/deploy/Dockerfile`; root `START_HUGO_LOCAL.ps1`, `STOP_HUGO_LOCAL.ps1`, `STATUS_HUGO_LOCAL.ps1`; `_task2142_local_demo_20261129/compose.local.yml` và `prepare-local.ps1`.
- Prepared **demo-only** SQL: `travelgo/database/local_demo_extensions/20261129_23_model_trial_cap.sql`, `20261129_24_review_worker_role.sql`. Không gộp mù quáng vào production migrations 01–22 và không apply khi chưa đạt gate.

Các thư mục `_task2142*`, evidence và docs khác có artifacts/private data; chỉ chọn file source/docs phù hợp sau review. Giữ toàn bộ **19 retained private files** và `private/` của demo ngoài GitHub. Đây là inventory để hợp nhất sau này, **không** là yêu cầu commit/push/merge hiện tại.

## Quyết định còn cần từ owner

Để nghiệm thu các flag nâng cao trên browser có đăng nhập, một gói trial gộp có rollback riêng từng module đã chuẩn bị ở `HUGO_21_42_LOCAL_AI_RUNTIME_TRIAL_PACKET.md`. Chưa áp dụng flag vì thiếu authenticated runtime evidence và brief yêu cầu trial được owner duyệt trước. Owner có thể kiểm thử baseline ngay bây giờ, ghi phản hồi, rồi duyệt **một lần** gói trial nếu muốn bật lần lượt Conversation, Decision, Planning và Cost. Qwen/Worker là gate tài nguyên và PostgreSQL riêng, không nằm trong lần bật flag này.

**Dừng tại owner manual acceptance.** Website vẫn chạy, chưa thuê VPS, chưa deploy public, chưa commit/push/merge.
