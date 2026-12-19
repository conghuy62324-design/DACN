# Kiểm thử AI agent trên localhost — 11/12/2026

Môi trường: Edge headless tại `http://127.0.0.1:3001/assistant`, backend `http://127.0.0.1:5001`, PostgreSQL local Gemini. Tài khoản kiểm thử được tạo ngẫu nhiên trong cơ sở dữ liệu local. Không dùng tài khoản hoặc đánh giá thật. Các câu hỏi gửi qua giao diện và API chat thật, không mock Gemini.

## Kết quả

| Chức năng/câu hỏi | Kết quả thực tế | Đánh giá |
| --- | --- | --- |
| Đăng nhập khách hàng | Ban đầu HTTP 500 do origin cổng 3001 chưa được cho phép. Sau khi thêm origin local và khởi động lại backend, đăng nhập HTTP 200. | Đã sửa cấu hình local |
| Chào hỏi | Có lượt trả lời tự nhiên từ Gemini sau khoảng 10,6 giây. Một lượt khác trả lời sai rằng AI ngôn ngữ tự nhiên chưa bật dù `model.invoked=true`. | Không ổn định |
| Tin nhắn vô nghĩa `vsjd` | Yêu cầu làm rõ trong 34 ms, không suy diễn thành đơn đặt phòng. | Đạt qua API |
| Gợi ý khách sạn Đà Lạt theo khen/chê | Trả 5 thẻ, có điểm sao, số đánh giá và tóm tắt khen/chê từ 40 bình luận DEMO của từng khách sạn. Edge hiển thị thẻ không có lỗi. Gemini có lúc không hoàn tất nên dùng danh mục dự phòng. | Đạt một phần |
| So sánh khách sạn | Lệnh chính xác `So sánh các lựa chọn này` với 2 ID trả đúng 2 khách sạn. Câu diễn đạt tự nhiên `So sánh hai khách sạn vừa gợi ý...` từng trả danh sách 5 khách sạn khác. Cả hai luồng đều chưa tận dụng tóm tắt đánh giá đã có. | Cần sửa |
| Khách sạn Đà Nẵng dưới 600.000 đồng | Trả 5 lựa chọn gồm khách sạn DEMO có giá giả định trên mức yêu cầu. Giới hạn giá trong câu tự nhiên chưa thành bộ lọc cứng. | Cần sửa |
| Nhà hàng Đà Lạt | Trả `no_results`; dữ liệu local hiện được seed cho khách sạn, nên chưa thể kiểm chứng chất lượng gợi ý nhà hàng. | Chưa đủ dữ liệu |
| Lịch trình Đà Lạt | Câu thiếu thông tin từng bị hiểu thành chọn dịch vụ từ danh sách trước. Câu đầy đủ hơn vẫn hỏi số người lớn. | Cần kiểm tra luồng hội thoại |
| Chi tiết đánh giá | Khi chọn khách sạn có 40 bình luận, agent trả “chưa có đủ bình luận”; một lượt hỏi riêng trả HTTP 429 do hết ngân sách Gemini ngày. | Cần sửa |
| Ghi nhớ sở thích | Câu “Hãy nhớ tôi thích khách sạn yên tĩnh và sạch sẽ” bị hỏi lại tỉnh/thành phố. | Cần sửa |
| Booking | Xem trước Booking không tạo đơn thật và đánh dấu dữ liệu DEMO. Yêu cầu tự đặt và thanh toán bị từ chối. | Đạt về an toàn thao tác |

## Giới hạn kiểm thử

Ngân sách Gemini local trong ngày đã chạm giới hạn trong quá trình thử. Các lượt sau chủ yếu kiểm tra đường xử lý dự phòng (`model.invoked=false`). Chưa xác nhận được luồng Gemini thành công cho mọi công cụ. Dữ liệu nhà hàng, Trip đã lưu và tồn phòng thật không có trong bộ fixture này.

## Ưu tiên sửa

1. Dùng dữ liệu đánh giá đã phân tích trong câu so sánh, chi tiết và xem trước Booking; tránh thông báo thiếu bình luận khi có 40 đánh giá.
2. Chuyển giới hạn giá nêu trong câu hỏi thành bộ lọc bắt buộc trước khi gợi ý.
3. Tách ý định lập lịch trình/ghi nhớ sở thích khỏi ngữ cảnh chọn dịch vụ trước đó.
4. Chuẩn hóa thông báo khi Gemini chậm hoặc hết ngân sách, tránh nói AI chưa bật khi đã gọi model.

## Sau khi sửa

- Câu có trần giá dùng bộ lọc bắt buộc; mức giá 0 không được xem là báo giá khách sạn hợp lệ. “Đánh giá tốt” yêu cầu tối thiểu 4/5 và có ít nhất một nhận xét. Truy vấn Đà Nẵng dưới 600.000 đồng nêu trên trả `no_results`, đúng với dữ liệu hiện có.
- Câu tìm “dựa trên đánh giá” loại khách sạn chưa có bình luận; 5 kết quả Đà Lạt được thử lại đều có 40 nhận xét.
- So sánh theo hai ID chọn trả đúng hai nơi và kèm bằng chứng khen/chê; câu hỏi chi tiết về nơi đã chọn trả 40 nhận xét đã phân tích mà không cần gọi Gemini.
- “Hãy nhớ … yên tĩnh và sạch sẽ” tạo hai lựa chọn xác nhận lưu, không tự ghi nhớ dài hạn. Câu lập lịch trình Đà Lạt hỏi số người lớn tiếp theo, giữ đúng địa điểm đã nêu.
- Khi Gemini không sẵn sàng, lời nhắn nêu đúng trạng thái thay vì nói tính năng AI chưa bật.
- Build backend và các bài kiểm tra `agentCatalogQueryIntent` (3/3), `reviewMemoryV5` (18/18) đạt. Bộ `agentQwenV5Fix` chưa chạy được vì thiếu fixture `docs/evidence/travelgo-ai-agent-core/qwen-v5-semantic-20261113-r2/native-L1.json` trong workspace.
