# HuGo Travel AI — Kiến trúc Huấn luyện & Nâng cấp Trợ lý Du lịch (Đồ án Chuyên ngành)

Hệ thống Trợ lý AI của **HuGo Travel** kết hợp **3 lớp trí tuệ nhân tạo** nhằm vừa đảm bảo trả lời tự nhiên bằng tiếng Việt, vừa **chống bịa thông tin (Anti-Hallucination)** trên dữ liệu du lịch thật:

## 1. Lớp 1 — Kho tri thức kiểm chứng (RAG + Review Insights + Adaptive Vietnamese Lexicon)
- **`verified_travel_knowledge` (59 bài tri thức đã duyệt)**: phủ đủ 12 điểm đến trọng điểm Việt Nam (Phú Quốc, Đà Lạt, Nha Trang, Quy Nhơn, Đà Nẵng, Hội An, Huế, Hạ Long, Hà Nội, TP. Hồ Chí Minh, Sa Pa, Vũng Tàu) theo các chủ đề `overview`, `experience`, `culture`, `family`, `visit`, `preparation`, `cost`.
- **`shared_language_lexicon` (23 cụm từ du lịch tự nhiên tiếng Việt)**: giúp AI hiểu cách nói đời thường của người Việt như *"đảo ngọc"* (Phú Quốc), *"phố núi"* (Đà Lạt), *"cố đô"* (Huế), *"xứ nẫu"* (Quy Nhơn), *"khu nghỉ dưỡng"*, *"hải sản tươi"*, *"điểm vui chơi"*...
- **`review_insights` (552 bảng tổng hợp đánh giá)**: tổng hợp điểm mạnh, điểm trung bình theo tiêu chí (vị trí, dịch vụ, giá, trải nghiệm) từ đánh giá thực tế của khách hàng.
- **Dữ liệu thời gian thực từ PostgreSQL**: 240+ khách sạn thật, 240+ địa danh thật, quán ăn đặc sản và lịch trình tour mẫu.

## 2. Lớp 2 — Custom Local Model trên Ollama (`hugotravel-ai:v1`)
- Xây dựng từ nền **`qwen3:4b-instruct-2507-q4_K_M`** qua file `Modelfile`, tinh chỉnh `num_ctx = 16384`, `temperature = 0` và `SYSTEM` prompt chuyên biệt cho du lịch Việt Nam + xuất Structured Output (JSON Schema) nghiêm ngặt.
- Backend tự động làm ấm (`warm-up`) model khi khởi động để phản hồi nhanh và vượt qua kiểm tra `assertOllamaReady`.
- Lệnh tái tạo model bất cứ lúc nào:
  ```powershell
  ollama create hugotravel-ai:v1 -f D:\DACN\travelgo\ai-training\Modelfile
  ```

## 3. Lớp 3 — Quy trình Fine-tune QLoRA (Google Colab T4 + Unsloth)
- Chạy script xuất lại tập dữ liệu bất cứ khi nào cập nhật database:
  ```powershell
  cd D:\DACN\travelgo\backend
  npx tsx src/scripts/exportAiTrainingDataset.ts
  ```
- Đầu ra trong thư mục `D:\DACN\travelgo\ai-training\`:
  - `hugotravel_train_chatml.jsonl` (tập huấn luyện ~90%)
  - `hugotravel_eval_chatml.jsonl` (tập kiểm định ~10%)
  - `dataset_stats.json` (thống kê số mẫu theo từng nhóm tác vụ)
  - `train_hugotravel_lora_colab.ipynb` (Notebook Colab huấn luyện QLoRA `r=16`, vẽ biểu đồ Loss Curve và xuất file `.gguf` nạp lại vào Ollama).
