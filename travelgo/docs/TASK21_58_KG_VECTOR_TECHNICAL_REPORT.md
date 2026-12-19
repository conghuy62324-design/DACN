# TASK21.58 — Knowledge Graph, embedding, vector và hybrid retrieval

Ngày kiểm tra: 13/12/2026 (Asia/Saigon). Trạng thái: **SOURCE CANDIDATE + MOCK VERIFIED + DISPOSABLE NATIVE SCHEMA VERIFIED; LIVE GEMINI EMBEDDING VÀ END-TO-END RUNTIME CHƯA VERIFIED**.

## 1. Baseline và phạm vi

- Git HEAD `535330c232012ce2cbe53dd4b95869c41c6c252e`, tree `0c9b48b35f7dfdfa75323564691b6dd4df7d70ae`. Working tree đã có nhiều thay đổi chưa commit trước TASK này; không commit/push/merge.
- `database/migrations` có đúng 01–25; candidate Gemini budget số 26 nằm ngoài thư mục migration chính. `assertLocalGeminiLedger` pin đúng 25 file nên migration KG đặt ở `database/kg_vector/20261212_27_kg_vector.candidate.sql`, **chưa chạy trên DB local Gemini**. Không sửa 01–25.
- Master Report ghi TASK21.56 source Gemini hoàn tất nhưng trạng thái runtime ở thời điểm đó chỉ partial. Hiện source có `GeminiCoreProvider` với server key và 13 bounded read tools, nhưng report cũ không chứng minh live KG. Không thấy TASK21.57 được xác nhận trong Master Report. Không tìm thấy branch OpenAI KG/vector ở local/remotes hoặc `git ls-remote --heads origin '*openai*' '*kg*' '*vector*'`.
- Unified local test DB thực tế là `hugo_2156_local_gemini`; lệnh `node backend/scripts/kg-vector-compat.cjs` đọc được PostgreSQL **15.8**, PostGIS **3.4.3**, 25 migration; `pgvector` chưa cài và chưa có trong `pg_available_extensions`.
- Existing RecommendationService, TourPlannerService và lexical `travelKnowledge.ts` được giữ nguyên. Gemini profile không bật Qwen/Ollama. Chatbot tiếp tục dùng TravelGo login, không thêm login Google/ChatGPT.

## 2. Source đã thêm/sửa

| Nhóm | Tệp | Vai trò |
|---|---|---|
| Schema | `database/kg_vector/20261212_27_kg_vector.candidate.sql` | 4 bảng graph/vector/job, extension, outbox trigger |
| ACL | `database/kg_vector/20261212_27_kg_vector_acl.candidate.sql` | quyền indexing role và AI read-only trên disposable DB |
| Docker | `deploy/Dockerfile.postgis-pgvector.candidate` | PostgreSQL 15 + pgvector + PostGIS image candidate |
| Embedding | `backend/src/agent/embeddingProvider.ts` | interface, mock, Gemini adapter được inject thủ công |
| Persistence | `backend/src/services/kgVectorRepository.ts` | graph traversal, PostGIS nearby, exact cosine, upsert/invalidate |
| Sync | `backend/src/services/kgIndexWorker.ts`, `backend/scripts/run-kg-indexer.cjs` | durable one-shot indexing worker, 20 job/batch |
| Retrieval | `backend/src/services/hybridKnowledgeService.ts`, `backend/src/services/hybridCatalogService.ts` | RRF, hard filters, Recommendation ranking |
| Agent/Planner | `backend/src/services/agentCoreService.ts`, `backend/src/services/tourPlannerService.ts` | optional integration trong `approved_knowledge`, catalog và bounded Planner adapter |
| Test/eval | `backend/src/tests/kgVectorHybrid.test.ts`, `backend/src/evaluation/kgVectorMetrics.ts`, `kgHybridFixture.ts` | mock tests, metric formulas, synthetic dev/holdout labels |
| Config | `backend/.env.example`, `backend/package.json` | flags OFF và `test:kg-vector` |

## 3. Graph và synchronization

Node types được schema cho phép: Destination, Province, City, Place, Attraction, Hotel, Restaurant, Tour, Ticket, Activity, Amenity, TravelInterest, TravelKnowledge, AccessibilityFeature. **Indexer hiện tạo thực tế** Destination, Place/Attraction/Hotel/Restaurant, Tour, Amenity, TravelKnowledge. Không tạo node `Ticket`, `Activity`, `TravelInterest`, `AccessibilityFeature` khi chưa có projection/căn cứ.

Edge types được schema cho phép: LOCATED_IN, NEAR, HAS_AMENITY, OFFERS_ACTIVITY, SUITABLE_FOR, MATCHES_INTEREST, INCLUDES_PLACE, PART_OF_TOUR, HAS_TICKET, RELATED_TO, HAS_ACCESSIBILITY_FEATURE. **Indexer hiện tạo thực tế** LOCATED_IN (canonical city/destination), HAS_AMENITY (field catalog; `UNVERIFIED`), INCLUDES_PLACE (`tour_places`) và RELATED_TO (`verified_travel_knowledge.place_id`). Không tự suy đoán suitability, accessibility hoặc distance edge. NEAR được tính trực tiếp bằng PostGIS tại lúc đọc.

`entity_id` trỏ về ID của `places`, `tours` hoặc `verified_travel_knowledge`. Natural nodes dùng `location_id` hoặc amenity key. Mọi node/edge có source, source version, evidence reference, publication status, verification status, updated_at, optional valid_until/confidence. Graph không lưu Auth, OTP, profile, booking, raw chat, thanh toán hoặc raw review.

Trigger trên `places`, `tours`, `tour_places`, `verified_travel_knowledge` và khi business đổi status tạo/cập nhật job, không gọi API ngoài trong transaction. Worker claim bằng `FOR UPDATE SKIP LOCKED`, lease 30 giây, tối đa 8 attempts với retry delay, upsert idempotent. Thay đổi nguồn được đưa vào job; source chưa APPROVED hoặc business suspended thì revoke node/edge/embedding. Source version và publication filter tại thời điểm đọc ngăn indexed state cũ trở thành sự thật hiện hành. Các cạnh cũ bị revoke trước khi tái dựng. Chưa có native restart/duplicate-event acceptance vì pgvector chưa sẵn có.

Graph repository có lookup theo canonical entity, direct edges, recursive CTE depth tối đa 3/node tối đa 50, và PostGIS nearby bán kính tối đa 50 km. Không có raw SQL từ model; mọi truy vấn parameterized, statement timeout trong worker/AI pool.

## 4. Embedding và vector

`EmbeddingProvider` tách khỏi Gemini chat provider, hỗ trợ document/query/batch, model/version/dimension, SHA-256 content hash, timeout, rate limit, retry tối đa 1 lần và usage callback. Mock provider là deterministic fixture, **không chứng minh semantic quality**. Gemini adapter chọn `gemini-embedding-001`/768 chiều theo [tài liệu Embeddings của Google](https://aistudio.google.com/docs/embeddings) và endpoint embedContent; chưa có live call. Adapter **không được auto-instantiated** vì reserve/record với global external API budget và quyền gửi catalog sang Google chưa được duyệt/tích hợp end-to-end.

`knowledge_embeddings` lưu `(node_id, chunk_id, model, version, dimension, content_hash, source_version, publication_status, indexed_at, vector)`. Dùng exact cosine `embedding <=> query::vector`, có model/version/dimension filter và canonical publication/source-version recheck; không tạo HNSW/IVFFlat khi chưa benchmark. `upsert` không ghi lại cùng content hash/version; revoked embeddings có thể được phục hồi khi source được duyệt lại. Nội dung đưa vào embedding chỉ lấy từ field công khai đã duyệt, lọc email/phone/secret/injection; khi nội dung không sạch thì bỏ index, không gửi provider. Review/blog chưa được đưa vào pipeline vì chưa có đường lọc PII + quyền xử lý được chứng minh.

Docker candidate dùng `pgvector/pgvector:1.0.0-pg15-trixie` và package PostGIS PostgreSQL 15. [pgvector hỗ trợ PostgreSQL 15 và exact cosine](https://github.com/pgvector/pgvector). Image **chưa build/pin digest/chạy**; lúc kiểm tra máy còn khoảng 1,32 GB RAM trống trên tổng 7,71 GB. Không đổi image/volume hiện tại.

## 5. Hybrid, Recommendation và Agent

Hybrid catalog lọc cứng theo category, location, giá, hạng sao/rating, view, amenities, exclusions, availability trước mọi semantic rank. Sau đó lấy lexical, vector/graph (nếu có), và Recommendation candidates; kết hợp thứ hạng bằng reciprocal-rank fusion `1/(60+rank)`, không cộng raw score khác thang. `RegisteredCatalogService.search` kiểm lại hard filters và dùng RecommendationService hiện có để xếp hạng/ra card cuối. Vector chỉ giúp tìm ứng viên, không xác nhận giá, sức chứa, tồn phòng hay accessibility.

Hybrid knowledge chỉ nhận `KnowledgeItem` đã duyệt, còn hiệu lực và đúng destination/canonical place; graph/vector chỉ được phép **đổi thứ tự ID trong tập này**. Khi vector/graph hỏng, trả lexical fallback với trạng thái `UNAVAILABLE`, không bịa nguồn. Agent Core tái dùng 13 bounded read tools, tối đa 3 tool/turn và 2 model call/turn; nội bộ `approved_knowledge` và catalog adapter có thể dùng hybrid khi `KG_HYBRID_ENABLED=true`. Mặc định OFF; local DB hiện chưa có pgvector/schema nên không tuyên bố runtime hybrid live. Tool cards giữ kiểu dữ liệu catalog cũ, không lộ graph ID/vector.

Bounded `plan_itinerary` adapter có thể đưa top candidate điểm tham quan từ hybrid vào Planner dưới dạng hint tối đa 20 canonical IDs; Planner kiểm UUID và chỉ ưu tiên lại trong tập catalog đã lọc đúng destination/publication. Recommendation vẫn xếp hạng bên trong từng nhóm, Planner vẫn tính ngân sách, thời gian và tính khả thi; Gemini không được ghi Booking/payment. Các đường lập lịch trình khác và native Planner acceptance với pgvector vẫn chưa hoàn thành.

## 6. Security, quyền DB và điều kiện bật

ACL candidate yêu cầu `kg_index_worker` do operator tạo riêng, chỉ SELECT các cột công khai cần sync và INSERT/UPDATE graph/vector/job; không cấp SELECT Auth, OTP, bookings, users, raw reviews. `local_gemini_ai_readonly` chỉ SELECT graph/vector; quyền ghi commercial vẫn bị cấm. Migration, ACL và worker tự từ chối DB không khớp tên `travelgo_kg_disposable_*` **và** sentinel `travelgo-kg-vector-disposable-v1`. One-shot worker kiểm `NODE_ENV=test`, `KG_INDEX_ENABLED=true`, dedicated DSN username, PostGIS+vector trước khi chạy; tối đa 20 job. Chưa chạy candidate ACL/native permission probes vì không có disposable pgvector DB.

Prompt injection trong retrieved data được xem là dữ liệu và lọc ở indexer; bounded Agent vẫn gửi facts có source/version và fresh-check. Không có endpoint debug công khai. Embedding query text đi ra ngoài vẫn cần consent và budget riêng trước khi bật provider thật.

## 7. Tests và evaluation

- `npm run build --silent` PASS. Native baseline ACL probe qua `node scripts/kg-vector-compat.cjs`: `local_gemini_ai_readonly` không có UPDATE `places`, không có SELECT `users` hoặc `auth_otp_challenges`. Đây là quyền DB hiện hành, chưa phải ACL của candidate KG.
- `node --test dist/tests/kgVectorHybrid.test.js dist/tests/agentCatalogQueryIntent.test.js dist/tests/boundedTravelOrchestration.test.js`: **28/28 PASS** trước khi thêm ca Gemini embedding transport, Planner hint và fixture; sau đó `npm run test:kg-vector` **11/11 PASS**. KG suite bao gồm mock embeddings, HTTP retry/usage mock (không gọi Google), secret/injection rejection, vector model/dimension/location filter, graph traversal bounds, draft/wrong-city exclusion, vector outage fallback, worker retry, hard budget/city filter, Planner canonical candidate hint, fixture và metric formulas. `test:model-off-isolation` PASS. Bộ Gemini/tool wiring in 10 ca PASS nhưng tiến trình không tự thoát sau 60 giây và đã được dừng; không tính là suite hoàn tất.
- Native PostgreSQL migration/pgvector/ACL/latency/EXPLAIN/recall: **NOT RUN**; local DB lacks pgvector, image candidate unbuilt. Real embedding/API calls: **0**. No real semantic precision/recall, grounded response rate, end-to-end latency, RAM consumption or planner improvement can be claimed. Existing fixed metrics formulas cover Precision@K, Recall@K, MRR, NDCG@K, mean latency, zero result, constraint violation và stale rate once locked dev/holdout labels are available.
- T01–T25 acceptance remains **PARTIAL**: T08/T09 (hard filters), T10 bounds, T18 fallback, T19 prompt injection, Planner candidate safety (một phần T23) và mock pieces of T16/T17 are covered. T11–T15 publication flow, T20/T21 candidate KG role rejection, T22/T23 end-to-end multi-turn/planner integration, T24 Booking require dedicated integration run. T25 model-off isolation regression PASS. `kgHybridFixture.ts` đã khóa 15 synthetic places (gồm nội dung injection), 2 review snippets để thử lọc quyền/PII, 4 graph edges và 10 relevance labels tách dev/holdout; chưa chạy benchmark A–E hoặc hoàn tất synthetic 25-case acceptance. Không có browser acceptance.

## 8. Chạy localhost / bước tiếp theo

### Cập nhật native disposable ngày 13/12/2026

- Build thành công `deploy/Dockerfile.postgis-pgvector.candidate` thành image local `travelgo-kg-vector:disposable`. Image ghép PostGIS PostgreSQL 15.8 với pgvector 1.0.0 từ source tag đã kiểm SHA; build tắt LLVM bitcode cho image Alpine. Image này chỉ là candidate, chưa triển khai vào PostgreSQL TravelGo đang dùng.
- Tạo container độc lập không có named volume, không có network, giới hạn RAM 512 MB; tạo DB `travelgo_kg_disposable_2158` và sentinel `travelgo-kg-vector-disposable-v1`. Áp dụng lần lượt nguyên bản migrations 01–25 thành công, rồi `20261212_27_kg_vector.candidate.sql` thành công. `postgis=3.4.3`, `vector=1.0.0`. Chưa áp dụng candidate migration 26 Gemini budget, nên đây là phép thử schema KG trên nền 01–25, chưa phải phép thử chuỗi 01–27 hoàn chỉnh.
- ACL candidate áp dụng thành công cho `kg_index_worker` NOLOGIN trong container dùng một lần. Probe native: role được INSERT embeddings, không được SELECT `users` hay UPDATE `places`; `SET ROLE` đọc graph thành công và đọc `users` bị PostgreSQL từ chối. Chạy migration KG vào DB `postgres` sai sentinel bị từ chối với `KG_VECTOR_DISPOSABLE_TARGET_REQUIRED`.
- Native vector smoke trong transaction tạo node + embedding 3 chiều, truy vấn cosine `<=>` trả độ tương đồng `1.000`, sau đó ROLLBACK. Native outbox smoke thêm một hotel hợp lệ vào `places`, thấy một job `place/PENDING`; cập nhật summary vẫn còn một job idempotent với source version hợp lệ; cuối cùng ROLLBACK. Đây là kiểm tra SQL/extension/trigger, chưa chứng minh indexer, semantic ranking hay Agent runtime thực tế.
- `npm run build --silent` PASS và `npm run test:kg-vector --silent` 11/11 PASS sau build image/native smoke. Không chạy Gemini HTTP; không sửa protected DB; không commit/push.
- Đã thêm `backend/scripts/kg-native-disposable-smoke.ps1` để thử indexer với role riêng và kiểm tra revoke. Lần chạy đầu bị PostgreSQL trong container 512 MB đóng kết nối khi áp dụng migration 19; vì vậy **chưa tính là native indexer PASS**. Sau đó host chỉ còn khoảng 1,09 GB RAM trống. Script hiện có chặn dưới 1,5 GB RAM và giới hạn container 768 MB; chưa chạy lại khi đủ tài nguyên. Container dùng một lần đã dừng/xóa, `travelgo_postgres` vẫn healthy.

Các mục còn thiếu để xác nhận `KG_VECTOR_RUNTIME_VERIFIED`: indexer/graph sync native trên catalog thực, ACL qua kết nối worker riêng, 25 acceptance cases và benchmark A–E, latency/RAM/grounded response, Planner/Agent nhiều lượt và browser cards. Cờ `KG_HYBRID_ENABLED` giữ OFF.

Current website/API vẫn dùng `START_HUGO_LOCAL.ps1` và DB local Gemini 25 migration, với `KG_HYBRID_ENABLED=false`. Chạy `cd travelgo/backend && npm run test:kg-vector` để kiểm source không cần pgvector/Gemini. Chạy `node scripts/kg-vector-compat.cjs` để xem PostgreSQL/PostGIS/pgvector version, không in credentials.

**Recommended next TASK:** tạo disposable PostgreSQL 15 + PostGIS + pgvector image đã pin digest; apply migration 26 budget và candidate 27 trên DB đó bằng migrator có guard; cấp dedicated indexing role; chạy native T11–T21 và `EXPLAIN ANALYZE`; chốt quyền xử lý dữ liệu + global embedding budget trước live Gemini embedding; sau đó nối Planner và frontend evidence cards, khóa dev/holdout labels rồi đo A–E. Không bật flag runtime hay nâng cấp protected DB trước các gate này.
