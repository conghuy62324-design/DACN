# TASK21.42-LOCAL-AI-INTELLIGENCE — 29/11/2026 ICT

Demo đang chạy: **https://demo.localhost:18445/**; Agent: **https://demo.localhost:18445/assistant**. Chỉ API/frontend của project `hugo_2142_local_demo_20261129` được recreate. Postgres demo, gateway, volumes, năm tài khoản synthetic, mật khẩu, booking/Trip, consent và protected databases không reset hoặc recreate. Không commit/push/merge, không VPS/public deploy.

## Root cause và kết quả đoạn chat owner

Trước sửa, HTTP bốn lượt `hello` → `đi vt, 30/11 từ hcm` → `đi vũng tàu và xuất phát từ hcm` → `2` đều 200, nhưng lượt 2 trả **“Bạn muốn nói điểm đến là Thành phố Hồ Chí Minh đúng không?”**. `verifiedTravel` lúc đó đã đúng: origin HCM, destination Vũng Tàu, ngày 2026-11-30. Lỗi nằm ở `geographicEvidence`: fuzzy matcher lấy cả giới từ và alias trong cụm `từ hcm`, so gần đúng với một tên HCM khác, rồi gán role destination. `fuzzyProposal` ưu tiên gợi ý đó dù exact resolver đã phân vai đúng. Đây là lỗi **clarification/rendering**, không phải mất các verified slots.

Đã thay quy tắc evidence: khi một span fuzzy chứa alias exact của shared geographic catalog, không sinh thêm entity/role từ span dài hơn. Thêm cue hướng đi `xuống` và cấu trúc `lịch trình <địa danh>` trong resolver hiện có. Không tạo catalog địa danh thứ hai. Sau sửa, cùng bốn lượt HTTP 200, revision 1–4; lượt 2 hỏi số người lớn, lượt 4 giữ HCM → Vũng Tàu, 30/11/2026, 2 người lớn và chỉ hỏi ngày về. Bằng chứng private: `_task2142_local_demo_20261129/private/intelligence-repro-results.json` và `intelligence-final-results.json`. Không ghi raw chat khách thật.

## Kiến trúc và source delta

Luồng thật: `NATURAL_CHAT_V3` → privacy projection → normalize/evidence + pending state → `readVietnameseConversation` / optional semantic modules → verified proof/revision → native read/Planner → freshness + grounded rendering. Qwen provider hiện OFF. Một Agent Core, session owner/revision/consent và `persisted:false` giữ nguyên; timeout inactivity 15 phút từ task trước.

- **Deterministic:** normalizer, geography aliases/roles, date/party/money parsing, per-turn proof, operation allowlist, native Hotel/registered catalog reads, quote/availability/freshness, Trip confirmation. Không yêu cầu Qwen để sửa lỗi `từ hcm`.
- **Model path khi được bật và được phép:** một typed NLU proposal trong turn chưa có operation, hoặc chọn fact IDs cho grounded response; context chứa current request đã lọc và verified slots, không chứa transcript/profile ID/Booking data. Schema + server validation chặn SQL, tool tùy ý, giá/tồn phòng tự tạo và việc model ghi đè verified facts. Model không tự chạy các operation.
- **Hiện tại model OFF:** `AI_NATIVE_CONSULTATION_MODEL_ENABLED=false`, `AGENT_CORE_LLM_ENABLED=false`; nhiều câu tư vấn mở vẫn chỉ được deterministic handling/clarification. Không gọi đó là reasoning Qwen. Các module hội thoại/decision/planning nâng cao có feature flags mặc định OFF trong demo; task này không tự bật các profile chưa được nghiệm thu tại runtime.
- Sửa `vietnameseNormalizer.ts`, `geographicEvidence.ts`, `vietnameseConversation.ts`, `naturalIntent.ts` cho role evidence, ngày “mai” trong câu, money scope mỗi đêm, goal hỏi đánh giá và câu hỏi theo nhu cầu. Hỏi ngân sách/phương tiện chỉ khi user yêu cầu lập kế hoạch cụ thể; tìm khách sạn/nhà hàng vẫn dùng operation tương ứng mà không ép đủ bảy slot. Ngày trong prose hiển thị DD/MM/YYYY; typed metadata vẫn ISO. Bubble AI ngắn có width gọn, result cards vẫn rộng.

## U11

CORE_INTENT_V2 U11 là **test contract cũ**, không phải mất verified context: payload model hiện là `{context:{verifiedSession,...}}`, trong khi test đọc `verifiedSlots` ở top level. Assertion mới kiểm `transportation=car`, `destinationCity=Đà Nẵng`, `executionAuthority=false` và không có owner ID/email trong wire. Toàn suite CORE_INTENT_V2 22/22 case PASS sau cập nhật; không đổi provider runtime để lấy điểm.

## Benchmark model OFF

40 development scenarios và 20 independent holdout scenarios synthetic ở `backend/src/evaluation/localAiIntelligenceBenchmark.ts`. Frozen clock 29/11/2026 ICT. Scorer kiểm intent, geographic entity/role, typed date/adults/budget và clarification; không tính HTTP 200 làm thành công. Full synthetic evidence: `docs/evidence/local-ai-intelligence-20261129.json`.

| Cohort | Checks đúng/tổng | Origin | Destination | Date | Intent | Clarification | Party | Budget |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Development, 40 câu | 50/50 | 5/5 | 12/12 | 6/6 | 14/14 | 4/4 | 5/5 | 4/4 |
| Holdout, 20 câu | 19/23 | 2/2 | 4/5 | 4/4 | 4/5 | 3/5 | 1/1 | 1/1 |

Holdout failures **H09, H12, H13, H15** được giữ nguyên: tổng khách với trẻ em chưa rõ; giới hạn mỗi đêm đặt trước số tiền; địa danh sau “kiếm khách sạn” không có giới từ; câu hỏi review không có referent được xác minh. Chưa tune rule theo holdout. `Context continuity` được kiểm qua bốn lượt HTTP và unit tests, chưa có denominator độc lập trong 60 câu. `Grounded correctness` được kiểm bằng một native Hotel HTTP case; `response usefulness` cần owner đánh giá trực tiếp. Không báo số phần trăm cho hai chỉ số chưa đo đủ. Model ON benchmark **NOT RUN**.

## Grounding/Web synchronization và Review

HTTP `Tìm khách sạn ở Hà Nội từ 05/12/2026 đến 06/12/2026 cho 2 người lớn` trả 200/completed, tool `native_hotel_search`, `modelInvoked=false`. Prose nêu đúng hạng Standard, tiện nghi phòng và khách sạn tách riêng, tổng kỳ lưu trú 450.000 VND/1 đêm/1 phòng, ngày/khách, và nhãn SYNTHETIC; không tạo Booking. Native Hotel đọc cùng HotelReadService/quote/inventory hiện tại với source version và expiry, không dùng model-written giá/tồn phòng. Room review attribution vẫn theo exact booking item khi có evidence; không suy ra review hotel thành fact của mọi phòng.

Review Worker **OFF**; `REVIEW_INSIGHTS_ENABLED=false`. Vì vậy review mới, moderation và insight tự cập nhật chưa thể nghiệm thu trọn chuỗi trong demo này. Review cơ bản vẫn dùng dữ liệu hiện có; không gọi dữ liệu insight cũ là mới.

## Qwen/Worker feasibility

Preflight 29/11/2026: Windows RAM khả dụng **3,12 GiB/15,82 GiB**, RTX 4060 8.188 MiB, VRAM trống **6.058 MiB** (GPU utilization 46% tại mẫu đầu). Ollama local đang chạy, `/api/tags` xác nhận đúng model `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, size 2.497.293.803 byte. RAM dưới guard 6 GiB đã đặt; **Qwen OFF, actual inference NOT RUN**. Không download model, giảm guard, dừng protected services hoặc kill owner apps. Review Worker local cũng giữ OFF vì bộ nhớ thấp, dù authorization packet trước cho phép cân nhắc Worker riêng nếu đủ RAM. Không cần thêm approval để giữ hai chức năng OFF; khi tài nguyên thay đổi, một gói duyệt chung phải chỉ rõ call limit, timeout, cancellation, exact demo identity và Worker DB fence trước khi bật.

## Build, test và runtime

Backend/frontend TypeScript production builds PASS. Targeted date/inactivity/owner regression, conversation V54/V62 và CORE_INTENT_V2 PASS. API image `sha256:62c53ad2246dc5160bd12f2e7d3eb4e4b5f0bf4c106d774b74a9d17650fc19db`; frontend `sha256:e15558caab04135773edb0e012927ace118cb9da257bb186f34588ddb85c3eae`. TLS hostname verified: `/` và `/assistant` HTTP 200. Gateway và demo Postgres container IDs/start times giữ nguyên qua deploy. Browser visual/desktop/mobile PASS không được tuyên bố; owner kiểm thủ công.

## Gợi ý owner thử lại

1. Tạo cuộc trò chuyện mới: `hello` → `đi vt, 30/11 từ hcm` → `đi vũng tàu và xuất phát từ hcm` → `2` → `01/12`. Kiểm tra không hỏi nhầm HCM, ngày hiển thị 30/11/2026, không hỏi lại số người.
2. `Tìm khách sạn ở Hà Nội từ 05/12/2026 đến 06/12/2026 cho 2 người lớn`. So giá, hạng phòng và tiện nghi với trang hotel. Đổi giá bằng Partner rồi hỏi lại ở phiên mới.
3. `Có hồ bơi càng tốt` so với `Bắt buộc có hồ bơi`; kiểm xem soft preference không thành hard constraint.
4. `800k một đêm` rồi làm rõ đơn vị; kiểm Agent không tự coi là ngân sách cả chuyến.
5. `Tìm khách sạn ở Đà Nẵng` và `Khách sạn lúc nãy có bãi xe không?` sau khi chọn thẻ cụ thể. Nếu dữ liệu không có, Agent phải nói thiếu thay vì khẳng định.

File account/password private vẫn là `_task2142_local_demo_20261129/private/ACCOUNTS_README.md`. Lệnh tại DACN chính: `./STATUS_HUGO_LOCAL.ps1`, `./START_HUGO_LOCAL.ps1`, `./STOP_HUGO_LOCAL.ps1`. Giữ demo chạy cho owner thử; chưa chuyển VPS.
