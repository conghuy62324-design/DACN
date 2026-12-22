# Đánh giá độ chính xác trợ lý AI HuGo

Ngày chạy: 2026-12-22 · gửi câu hỏi thật vào `/api/agent/core/chat` (backend local) · chấm bằng nguồn độc lập.

| Mảng | Độ chính xác (theo câu) | Số câu/chặng | Ngưỡng 80% |
|---|---|---|---|
| Đường đi – hỏi đáp quãng đường/thời gian | 50% | 6/12 | ❌ Chưa đạt |
| Đường đi – chặng trong lịch trình (±25% hoặc ±0,5 km) | 93.3% | 28/30 | ✅ Đạt |
| **Đường đi – gộp** | 81% | 34/42 | ✅ Đạt |
| Chi phí | 53.8% | 7/13 | ❌ Chưa đạt |
| Thời tiết | 80% | 12/15 | ✅ Đạt |

Tỉ lệ từng tiêu chí: chi phí 89.4%, thời tiết 93.6%. Kiểm tra chéo nguồn thời tiết (Open-Meteo vs MET Norway, lệch ≤3°C): 100%.

## Chi tiết

### Đường đi

- ❌ **Từ Hà Nội đi Hạ Long bao nhiêu km?**
  - ✗ quãng đường ±15% so với OSRM: agent — km, OSRM 158 km
- ✅ **Đà Nẵng đến Hội An bao xa?**
  - ✓ quãng đường hoặc thời gian đúng: agent — km, 0.8 giờ; OSRM 33 km
- ✅ **Sài Gòn đi Vũng Tàu đi ô tô mất bao lâu?**
  - ✓ thời gian ô tô hợp lý: agent 2.3/2.0 giờ, khung 1.2–2.8 giờ
- ❌ **Nha Trang đi Đà Lạt bao nhiêu km?**
  - ✗ quãng đường ±15% so với OSRM: agent — km, OSRM 134 km
- ✅ **Hà Nội lên Sa Pa bao xa?**
  - ✓ quãng đường hoặc thời gian đúng: agent — km, 5.5/8.0/1.0 giờ; OSRM 314 km
- ✅ **Đà Nẵng ra Huế đi ô tô mất mấy tiếng?**
  - ✓ thời gian ô tô hợp lý: agent 2.3/2.8 giờ, khung 1.2–2.7 giờ
- ❌ **Sài Gòn đi Cần Thơ bao nhiêu km?**
  - ✗ quãng đường ±15% so với OSRM: agent — km, OSRM 174 km
- ❌ **Sài Gòn đi Nha Trang bao nhiêu km?**
  - ✗ quãng đường ±15% so với OSRM: agent — km, OSRM 391 km
- ❌ **Từ Sài Gòn đi Đà Lạt bao nhiêu km, đi ô tô mất bao lâu?**
  - ✗ quãng đường ±15% so với OSRM: agent — km, OSRM 296 km
  - ✓ thời gian ô tô hợp lý: agent 7.0 giờ, khung 3.7–8.5 giờ
- ✅ **Quy Nhơn đi Nha Trang bao xa?**
  - ✓ quãng đường hoặc thời gian đúng: agent 215 km, 4.5/4.0/6.0 giờ; OSRM 214 km
- ✅ **Huế đi Hội An mất bao lâu?**
  - ✓ thời gian ô tô hợp lý: agent 3.0 giờ, khung 1.5–3.5 giờ
- ❌ **Hà Nội đi Ninh Bình bao nhiêu km?**
  - ✗ quãng đường ±15% so với OSRM: agent — km, OSRM 95 km

### Chi phí

- ❌ **Chi phí đi Đà Lạt từ Sài Gòn 3 ngày 2 đêm 2 người đi xe khách hết bao nhiêu?**
  - ✗ hiểu đúng số ngày và số người: ngày sai, người đúng
  - ✗ trả lời chi phí trọn chuyến (có phòng + ăn uống): chỉ có giá vé/đi lại
- ✅ **Đi Hạ Long 2 ngày 1 đêm 4 người từ Hà Nội hết bao nhiêu tiền?**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 8.89 tr, báo 8.90 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 2 phòng × 1 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 1.60 tr/đêm, DB 0.79–3.65 tr
  - ✓ tiền đi lại (car) trong khung tham khảo: 0.87 tr, khung 0.38–1.26 tr
  - ✓ tổng chi phí trong khung độc lập: 8.9 tr, khung 2.8–25.5 tr
- ✅ **Đi máy bay từ Hà Nội vào Phú Quốc 4 ngày 3 đêm 2 người tốn bao nhiêu?**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 20.56 tr, báo 20.60 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 1 phòng × 3 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 2.30 tr/đêm, DB 0.79–5.20 tr
  - ✓ đúng phương tiện khách chọn: agent dùng plane
  - ✓ tiền đi lại (plane) trong khung tham khảo: 5.99 tr, khung 4.00–15.20 tr
  - ✓ tổng chi phí trong khung độc lập: 20.6 tr, khung 7.1–51.1 tr
- ✅ **Chi phí đi Nha Trang 3 ngày 2 đêm cho 2 người từ Sài Gòn**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 9.30 tr, báo 9.30 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 1 phòng × 2 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 1.60 tr/đêm, DB 0.89–4.18 tr
  - ✓ tiền đi lại (car) trong khung tham khảo: 2.19 tr, khung 0.94–3.13 tr
  - ✓ tổng chi phí trong khung độc lập: 9.3 tr, khung 3.3–25.0 tr
- ❌ **Đi Huế từ Đà Nẵng 2 ngày 1 đêm 1 người bao nhiêu tiền?**
  - ✗ hiểu đúng số ngày và số người: ngày đúng, người sai
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 4.63 tr, báo 4.60 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 1 phòng × 1 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 1.60 tr/đêm, DB 0.66–4.32 tr
  - ✓ tiền đi lại (car) trong khung tham khảo: 0.52 tr, khung 0.23–0.76 tr
  - ✓ tổng chi phí trong khung độc lập: 4.6 tr, khung 1.1–9.8 tr
- ❌ **Đi Hội An 4 ngày 3 đêm 2 người từ Hà Nội đi máy bay tốn khoảng bao nhiêu?**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✗ trả lời chi phí trọn chuyến (có phòng + ăn uống): chỉ có giá vé/đi lại
- ❌ **Ngân sách 5 triệu cho 2 người đi Đà Nẵng 3 ngày từ Sài Gòn có đủ không?**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 9.87 tr, báo 9.90 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 1 phòng × 2 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 1.10 tr/đêm, DB 1.05–4.38 tr
  - ✓ tiền đi lại (plane) trong khung tham khảo: 4.71 tr, khung 2.60–11.20 tr
  - ✓ kết luận đủ/thiếu khớp với dự toán: ngân sách 5 tr, rẻ nhất 9.9 tr, agent nói thiếu
  - ✗ mức tiết kiệm dùng cách đi rẻ (xe khách/ô tô) thay vì máy bay: tiết kiệm dùng 4.7 tr, rẻ nhất 2.2 tr
  - ✓ tổng chi phí trong khung độc lập: 9.9 tr, khung 5.2–34.7 tr
- ❌ **Mỗi người 3 triệu đi Sa Pa 3 ngày 2 đêm từ Hà Nội, 2 người có đủ không?**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 5.96 tr, báo 6.00 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 1 phòng × 2 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 0.75 tr/đêm, DB 0.84–4.50 tr
  - ✓ tiền đi lại (car) trong khung tham khảo: 1.76 tr, khung 0.75–2.51 tr
  - ✓ kết luận đủ/thiếu khớp với dự toán: ngân sách 6 tr, rẻ nhất 6.0 tr, agent nói đủ
  - ✗ mức tiết kiệm dùng cách đi rẻ (xe khách/ô tô) thay vì máy bay: tiết kiệm dùng 1.8 tr, rẻ nhất 1.0 tr
  - ✓ tổng chi phí trong khung độc lập: 6.0 tr, khung 3.0–25.0 tr
- ✅ **Tự lái ô tô từ Sài Gòn đi Vũng Tàu tiền xăng bao nhiêu?**
  - ✓ tiền xăng khứ hồi trong khung (OSRM km × mức tiêu hao × giá xăng): agent 350.000đ, khung 232k–483k (OSRM 97 km)
  - ✓ quãng đường nêu trong câu trả lời ±15%: agent 97/100/100 km, OSRM 97
- ✅ **Đi xe máy từ Sài Gòn lên Đà Lạt tiền xăng hết bao nhiêu?**
  - ✓ tiền xăng khứ hồi trong khung (OSRM km × mức tiêu hao × giá xăng): agent 290.000đ, khung 213k–444k (OSRM 296 km)
  - ✓ quãng đường nêu trong câu trả lời ±15%: agent 297/100 km, OSRM 296
- ✅ **Vé xe khách Sài Gòn đi Nha Trang bao nhiêu tiền?**
  - ✓ có báo giá vé: 3 mức giá
  - ✓ mọi mức giá vé trong khung thị trường: agent 450k, 320k, 280k; khung 220k–600k
- ❌ **Vé xe Hà Nội đi Sa Pa giá bao nhiêu?**
  - ✓ có báo giá vé: 4 mức giá
  - ✗ mọi mức giá vé trong khung thị trường: agent 440k, 240k, 350k, 390k; khung 250k–650k
- ✅ **Chi phí đi Đà Lạt 3 ngày 2 đêm 2 người từ Sài Gòn → còn 4 người thì sao?**
  - ✓ hiểu đúng số ngày và số người: ngày đúng, người đúng
  - ✓ trả lời chi phí trọn chuyến (có phòng + ăn uống): intercity, Phòng nghỉ, Ăn uống, Vé tham quan, Đi lại tại chỗ, Dự phòng
  - ✓ cộng các khoản khớp tổng: tổng khoản 14.98 tr, báo 15.00 tr
  - ✓ số đêm = số ngày − 1, số phòng hợp lý: 2 phòng × 2 đêm
  - ✓ giá phòng/đêm trong khung giá thật của DB (p10–p90): 1.50 tr/đêm, DB 0.76–3.94 tr
  - ✓ tiền đi lại (car) trong khung tham khảo: 1.66 tr, khung 0.71–2.37 tr
  - ✓ tổng chi phí trong khung độc lập: 15.0 tr, khung 4.9–44.3 tr

### Thời tiết

- ✅ **Đà Lạt cuối tuần này có mưa không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 26/12,27/12; agent 26/12,27/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 7 số khớp
- ✅ **Thời tiết Hà Nội ngày mai thế nào?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 23/12; agent 23/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 6 số khớp
- ✅ **Mai ra đảo Phú Quốc được không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 23/12; agent 23/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 4 số khớp
  - ✓ dòng ngày đầu đúng min/max và % mưa: agent 26–32°C 4%, nguồn 26–33°C 4%
  - ✓ phán đoán ra đảo/tàu đúng ngưỡng an toàn (gió ≥40, giật ≥50 km/h, dông, mưa to): gió/giật 18/40 km/h → đi được; agent đi được
- ✅ **Sa Pa cuối tuần này có lạnh không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 26/12,27/12; agent 26/12,27/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 12 số khớp
- ✅ **Nha Trang thứ 7 này đi tắm biển được không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 26/12; agent 26/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 5 số khớp
  - ✓ phán đoán tắm biển đúng ngưỡng an toàn (gió ≥40, giật ≥50 km/h, dông, mưa to): gió/giật 22/54 km/h → đi được; agent đi được
- ❌ **Huế hôm nay có mưa không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✗ đúng ngày khách hỏi: hỏi 22/12; agent —
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 11 số khớp
- ✅ **Thời tiết Đà Nẵng 3 ngày tới**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 22/12,23/12,24/12; agent 22/12,23/12,24/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 10 số khớp
  - ✓ dòng ngày đầu đúng min/max và % mưa: agent 19–24°C 69%, nguồn 19–24°C 69%
- ✅ **Hạ Long chủ nhật này đi du thuyền được không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 27/12; agent 27/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 5 số khớp
  - ✓ phán đoán ra đảo/tàu đúng ngưỡng an toàn (gió ≥40, giật ≥50 km/h, dông, mưa to): gió/giật 11/23 km/h → đi được; agent đi được
- ✅ **Sài Gòn ngày 25/12 có mưa không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 25/12; agent 25/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 2 số khớp
- ❌ **Đà Lạt sáng mai đi săn mây được không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✗ đúng ngày khách hỏi: hỏi 23/12; agent —
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 4 số khớp
- ❌ **Vũng Tàu tuần sau thời tiết ra sao?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✗ đúng ngày khách hỏi: hỏi 28/12,29/12,30/12,31/12,1/1,2/1,3/1; agent 28/12,30/12,31/12,2/1,3/1
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 6 số khớp
- ✅ **Quy Nhơn ngày kia có nắng không?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 24/12; agent 24/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 4 số khớp
  - ✓ dòng ngày đầu đúng min/max và % mưa: agent 23–29°C 99%, nguồn 23–29°C 99%
- ✅ **Hội An từ 27/12 đến 29/12 thời tiết thế nào?**
  - ✓ dùng dự báo thật (công cụ thời tiết): 
  - ✓ đúng ngày khách hỏi: hỏi 27/12,28/12,29/12; agent 27/12,29/12,28/12
  - ✓ nhiệt độ và % mưa khớp nguồn dự báo: 7 số khớp
- ✅ **Tháng 10 Đà Nẵng có mưa nhiều không?**
  - ✓ tư vấn theo mùa (không bịa dự báo ngày): Tháng 10 ở Đà Nẵng: đang trong mùa mưa. Mùa mưa bão từ tháng 9 đến 12, nhiều nhấ
- ✅ **Nếu trời mưa ở Huế thì nên đi đâu?**
  - ✓ gợi ý chỗ trong nhà, không nhầm thành dự báo: Đi Huế mà gặp những ngày mưa dầm đặc trưng của Cố đô thì tụi mình tha hồ chuyển 

### Chặng đường trong lịch trình

- Lập lịch trình Đà Lạt 2 ngày cho 2 người từ Sài Gòn ngày 10/1/2027 đi xe khách: 10/10 chặng khớp
- Lập lịch trình Đà Nẵng 2 ngày cho 2 người từ Hà Nội ngày 12/1/2027 đi máy bay: 9/10 chặng khớp
  - ✗ Ăn tối – Bánh Tráng Cuốn Thịt Heo Lá Xanh – Đà Nẵng → Cầu Rồng: agent 1.38 km (ROAD_NETWORK_ETA), OSRM 0.75 km
- Lập lịch trình Hà Nội 2 ngày cho 2 người từ Sài Gòn ngày 14/1/2027 đi máy bay: 9/10 chặng khớp
  - ✗ Lăng Chủ tịch Hồ Chí Minh → Hoàng Thành Thăng Long Di Sản UNESCO: agent 1.56 km (ROAD_NETWORK_ETA), OSRM 2.17 km

## Phương pháp & giới hạn

- Đường đi: so với OSRM công khai (OpenStreetMap). Thời gian ô tô chấm theo khung tốc độ trung bình 35–80 km/h vì OSRM không tính tốc độ thực tế ở VN.
- Chi phí: giá phòng so với p10–p90 giá thật trong DB; vé xe/vé máy bay so với khung giá thị trường tham khảo (ước lượng, ngoài dịp Tết); tiền xăng tính từ quãng đường OSRM × 6–10 L/100 km (ô tô), 1,8–3 L/100 km (xe máy) × 20–25 nghìn/lít.
- Thời tiết: số agent báo được soát với Open-Meteo gọi trực tiếp; độ đúng của chính dự báo chỉ kiểm được khi ngày đó qua, nên báo cáo thêm mức đồng thuận với MET Norway.
- Mỗi câu chỉ tính "đúng" khi qua TẤT CẢ tiêu chí của câu đó.