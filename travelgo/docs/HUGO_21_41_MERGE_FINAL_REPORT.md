# TASK21.41-MERGE-FINAL · 28/11/2026 ICT

**P17 PASS — source unification. Main local và remote cùng SHA. HTTP smoke và GPU staging còn mở. Chưa LIVE READY.**

[PR #1 · MERGED](https://github.com/conghuy62324-design/DACN/pull/1)

| Mục | Kết quả |
|---|---|
| Main trước merge | `e76d187e8b824ee0c688001150a36cd279074c9d` |
| Integration head được duyệt và vẫn còn trên remote | `ed76e3588b4b766859bfdaf9ef995df8edc62bfb` |
| Merge commit, remote main và DACN main | `5fb820d3d762d0e661eb9ad82dfe1824c32b9dc3` |
| Final tree | `ab57c6e8d889c40b2503abed4f1a1b1f57cb5de0` |
| Exact diff SHA-256 | `47f1144f70cc66234ce633b741c92c0cd7d0cce796e6f704e859b17a5f9f9abc` |
| Phạm vi | 267 path, 14 commit trước merge commit |

## Review và merge

- Đối chiếu từng path và commit từ GitHub với manifest. GitHub merge preview và mô phỏng Git local cùng cho cây đã duyệt. PR không có conflict, required check hay required approval còn thiếu. Đã chuyển draft sang Ready for Review rồi merge commit qua PR với khóa head SHA. Cả hai parent và remote integration branch đã xác minh sau merge.
- Review HotelStay kiểm auth/role, transaction rollback, intent idempotency và HMAC chốt actor, target, version và transaction. Pilot vẫn disabled. Agent routes giữ auth, model guard và cancellation. PostgreSQL coordination kiểm role/sentinel, request replay, quota, lease ownership và fail-closed. Review Worker là process riêng, có guard role/sentinel, mặc định OFF. Migration giữ checksum và quyền hạn hẹp. Docker/Compose giữ runtime image không chạy bằng root ở API, secret injection, network boundaries, flags OFF và worker profile.
- Gitleaks redacted cho **0 hit trên additions**, 0 binary path ngoài phạm vi. Phát hiện lịch sử ở notebook đã được owner xác nhận kiểm tra và xử lý nếu là khóa thật. Kết quả scan lịch sử và các evidence đã nghiệm thu được giữ nguyên.

## Kiểm tra từ DACN chính

| Kiểm tra | Kết quả |
|---|---|
| Main fast-forward | PASS. Không collision với file địa phương. |
| Source chính xác | 123/123 Git blob khớp manifest. 73 file text có byte checkout khác integration chỉ do LF/CRLF. |
| Migration 01–22 | 22/22 SHA-256 byte trên đĩa và 22/22 Git blob khớp. Sau fast-forward, Git giữ LF tại 17 SQL tracked sạch 02–18 vì blob không đổi. Đã giữ bản LF cũ riêng và tái tạo working copy từ checkout CRLF đã kiểm hash. |
| Backend / frontend | PASS từ export 726 file tracked của DACN main, cài dependencies trong thư mục riêng. Junction giữa hai worktree giữ nguyên. |
| Component regression | 16 PASS, 0 FAIL, 6 bộ test offline với socket bị khóa. Một subtest HTTP loopback có persistence giả được loại khỏi lượt offline. |
| Agent model OFF / Worker OFF | PASS qua guard offline. Không gọi provider hoặc Worker production. |
| Docker Compose | 4/4 cấu hình parse và assertions PASS với dữ liệu synthetic. Production example, model-off override, restore và GPU example. Docker daemon đang tắt, lượt này không build image Linux hay chạy stack. |
| HTTP smoke / ledger / role thực tế | NOT RUN. Cần exact isolated environment được duyệt riêng. |

## Bảo toàn dữ liệu và worktree

- AES-256-GCM checkpoint gốc đọc lại đủ 243 mục, SHA-256 `cf5ad5bab41174c55cb86ed15c73591bd19f15f2c528fcd9a7e39d18d08c144b`. Bản bổ sung đọc lại đủ 510 mục, SHA-256 `a0a330ea9e0ac63d2e8559f363c480993671d32c5b10010f968d1d9a5772bf83`. Bản bổ sung gồm evidence chưa có trong checkpoint cũ, execution report, hai review Markdown và inventory đã xác thực. Kiểm lại ciphertext backup schema 21/22 và sự hiện diện của đường dẫn recovery riêng.
- Cả 637 file untracked trong integration có hash trước/sau trùng và 65 nhóm ignored vẫn còn. Hai launcher, 63 operator scripts, bản báo cáo lịch sử và evidence để tại integration và trong checkpoint theo inventory. Notebook lịch sử và scratch build/runtime vẫn lưu tại chỗ. Hai review Markdown và backend .env ở DACN chính khớp hash trước/sau.
- File manifest riêng `private-inventory.json` liệt kê toàn bộ path untracked và hash, nhóm ignored, cùng bằng chứng file ở DACN. `runtime-audit.private.json` giữ references và chỉ ghi sự hiện diện của secret provisioning. Secret, DPAPI key và recovery identity tiếp tục dùng kho riêng hiện hữu.
- Trước khi đề nghị dỡ worktree, đọc lại cả hai checkpoint, đối chiếu từng path trong inventory và chọn các launcher, operator scripts, evidence, model configuration cùng runtime/media references cần chuyển. Xác minh chúng ở DACN qua luồng staging được duyệt, giữ bản archive riêng và xin owner duyệt việc dỡ. DACN_WEB_REVIEW và nhánh integration vẫn hiện diện.

## Runtime handoff

- Điểm làm việc mới trong DACN chính là `travelgo/backend` và `travelgo/frontend`. Hai launcher integration còn ở worktree cũ. Cần kiểm target, working directory, port và secret injection trước khi dùng tại DACN. Lượt này chỉ kiểm file launcher và references.
- Giữ riêng original 5432, protected staging 15452 và isolated integration 15457. Tại lúc audit không thấy TCP listener của ba port trên host. DB name/role cấu hình được ghi riêng, schema, sentinel và role grants thực chưa được query. Docker daemon tắt nên inventory container/volume thực tế chưa xác minh. Cần owner duyệt lần kiểm môi trường cụ thể trước khi khởi chạy source mới hoặc apply migration.
- Backend .env của DACN không đặt `HOTEL_MEDIA_DIR` hoặc `WEB_MEDIA_DIR`. Quyền media theo runtime, đường dẫn/volume, nguồn catalog và quyền sử dụng cần xác nhận trước khi cắt chuyển. Xác minh DB volume, DB role thấp, Agent coordination DSN/HMAC, Worker role, backup/restore và approved model volume trong lần staging riêng.

## Bàn giao TASK21.42-A và image promotion

- Exact merged source SHA `5fb820d3d762d0e661eb9ad82dfe1824c32b9dc3`, tree `ab57c6e8d889c40b2503abed4f1a1b1f57cb5de0`. Bước tiếp theo dùng Git checkout của SHA này, xác minh 22 checksum SQL, build API/frontend/gateway/PostgreSQL distribution theo `linux/amd64`, ghi base-image pins, Git revision, OCI digest và provenance. Scan Trivy theo từng digest và chạy npm audit production trên lockfiles. Chốt allowlist/pin ở staging sau khi có phê duyệt.
- A · Các ảnh RELEASE-CLOSURE đã scan theo pin gốc, 0 critical/high, API còn 1 moderate. B · Hai ảnh rebuild SOURCE-CONSOLIDATION có digest và RootFS khác, giữ bằng chứng build. C · Image từ merged SHA chưa build/scan/pin trong task này. Mỗi digest mới cần kết quả scan riêng. npm audit lịch sử còn 2 moderate mỗi backend/frontend.
- GPU host/NVIDIA runtime, Ollama loopback qua private access, approved model volume và baseline resource guards cần duyệt. Model `qwen3:4b-instruct-2507-q4_K_M`, context 16384, concurrency 1, dùng sealed benchmark digest trong checkpoint. Actual GPU inference, grounding và cancellation còn mở.
- Qwen OFF, production Worker OFF, `persisted:false`, một Agent backend, P12 PARTIAL. Browser BLOCKED_POLICY, B04 FAIL và B05 NOT RUN lịch sử. Essential E2E, production HotelStay authorization, production data/media rights, host hardening, public HTTPS, monitoring, production backup và go-live approval còn mở.

[Pin manifest RELEASE-CLOSURE](evidence/release-closure-2141-20261128/candidate-image-pins.json) · [Deployment runbook](HUGO_PRODUCTION_DEPLOYMENT_RUNBOOK.md) · [Handoff GPU](HUGO_21_41_SOURCE_CONSOLIDATION_REPORT.md)

Báo cáo và phần bổ sung continuation là tài liệu cục bộ. Scope merge, fast-forward và kiểm tra hoàn tất tại SHA trên.
