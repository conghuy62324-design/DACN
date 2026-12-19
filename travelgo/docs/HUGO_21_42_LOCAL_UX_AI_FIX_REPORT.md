# TASK21.42-LOCAL-UX-AI-FIX — bàn giao 29/11/2026

Website demo vẫn chạy tại **https://demo.localhost:18445/**; AI Agent tại **https://demo.localhost:18445/assistant**. Đăng nhập: **https://demo.localhost:18445/login**. Tài khoản synthetic hiện có và mật khẩu nằm trong file private Git-ignored `C:\Users\Danh\Downloads\HCH\DACN\_task2142_local_demo_20261129\private\ACCOUNTS_README.md`. Không đổi tài khoản, mật khẩu, fixture, volume hay database.

## Đã sửa

- Consent lặp lại vì role runtime demo thiếu quyền ghi trên 5 bảng liên quan. Owner phê duyệt đúng 5 GRANT trong `HUGO_21_42_LOCAL_UX_AI_FIX_AUTHORIZATION_DELTA.md`; các GRANT chỉ áp dụng cho database `hugo_2142_local_demo`, role `local_demo_runtime`. GET/PUT consent HTTP xác nhận lưu, analytics-only không bật personalization, refusal được đọc lại sau đăng nhập, Customer A/B tách biệt. UI không còn coi lỗi GET là chưa chọn hoặc giả vờ lưu thành công; hiện lỗi và nút thử lại khi API lỗi.
- `/assistant` có một khung chat; tin khách bên phải, tin AI bên trái; composer ở đáy khung; các bảng tùy chọn và quyền riêng tư thu gọn trong `details`. Giữ các action/card/result sẵn có. Đây là xác minh source/build/HTTP; browser visual acceptance vẫn do owner kiểm tra thủ công theo policy.
- Agent Core dùng 15 phút **từ tin nhắn user được chấp nhận gần nhất**. Polling và request đang chạy không gia hạn. Frontend tự xóa ngữ cảnh khi hết hạn, xóa cả khi server báo phiên không tồn tại; tin nhắn sau đó bắt đầu phiên mới với consent phiên được xác nhận lại. G2 cũ giữ TTL tuyệt đối cũ. Dữ liệu account, Trip và consent backend không bị xóa bởi timeout.
- Parser ngày tiếng Việt xử lý `DD/MM`, `DD-MM`, `DD.MM`, ISO, dạng `ngày ... tháng ... năm ...`, thiếu năm theo ngày Việt Nam; ngày đã qua cần xác nhận năm, ngày sai bị từ chối, khoảng 31/12–02/01 qua năm, câu trả lời ngày về chỉ cập nhật end date, và `2 ngày 1 đêm` tính ngày về. Câu hỏi kế tiếp chỉ hỏi slot còn thiếu; không nhắc lại toàn bộ dữ liệu đã biết.

## Xác minh

- Backend TypeScript build PASS; frontend production build PASS; Docker API image `sha256:792a33c4504e8187b0b59bcfdef5f99ac847c3e7bae29a8a855368b57bba0854`, frontend cuối `sha256:77dc84cbc81c8402512f0d12afbd8e6d66d4a5af78944192ba56983d0c0b5f72` đã deploy riêng. Postgres và gateway không recreate.
- 6/6 test date/timeout PASS với frozen clock 29/11/2026; conversation V54/V62 PASS. Offline tests không chứng minh Qwen inference.
- Suite cũ `agentCoreIntentV2.test.js` vẫn 21/22 case pass, U11 fail vì test đọc `h.inputs[0].messages[0].content.verifiedSlots` từ cấu trúc provider input không còn ở vị trí đó. Đây là suite của CORE_INTENT_V2; không sửa test/hợp đồng ngoài phạm vi task để che lỗi.
- HTTPS TLS/hostname verified: `/` 200, `/assistant` 200, `/api/hotels?limit=1` 200. `/api/health` ẩn bởi gateway theo cấu hình A1, không dùng làm public health.
- Customer login HTTP 200; hai Agent Core turns HTTP 200, revision 1→2 và `expiresAt` gia hạn. Lượt 1 ghi nhận Hà Nội, 2 người lớn, 05–06/12/2026 và chỉ hỏi nơi xuất phát. Lượt 2 trả `no_results` vì catalog không đủ điểm tham quan để hoàn thiện itinerary theo điều kiện mới; không bịa dữ liệu. Customer B login HTTP 200, consent GET 200: `hasDecision=true`, analytics=false, personalization=false. Bằng chứng HTTP private ở `_task2142_local_demo_20261129/private/ux-*.json`.
- Qwen **OFF**, Review Worker **OFF**. Agent Core deterministic **ON**. Browser automation `BLOCKED_POLICY`; không tuyên bố desktop/mobile visual PASS.

## Lệnh dùng ngay

```powershell
Set-Location 'C:\Users\Danh\Downloads\HCH\DACN'
.\STATUS_HUGO_LOCAL.ps1
.\START_HUGO_LOCAL.ps1
.\STOP_HUGO_LOCAL.ps1
.\START_HUGO_LOCAL.ps1  # restart sau khi đã dừng
```

Demo hiện đang chạy và được giữ nguyên để owner kiểm thử. Không commit/push/merge trong task này. Không VPS, public deploy hoặc cleanup.
