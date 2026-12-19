# Bộ dữ liệu web HuGo Travel

Dữ liệu nội dung cho website: 57 khách sạn (179 hạng phòng), 57 nhà hàng, 57 điểm tham quan, 57 tour, 57 vé, 57 bài cẩm nang,
250 khách hàng và 1.390 đánh giá kèm bình luận (khách sạn 338, nhà hàng 353, điểm tham quan 358, tour 341), trải đều 12 điểm đến.

| File | Nội dung |
|---|---|
| `skeleton.json` | Khung cố định: key, điểm đến, loại, mức giá, tiện ích, số đánh giá mỗi mục (sinh bởi `build-skeleton.cjs`) |
| `data/*.json` | Nội dung tiếng Việt theo `AGENT_SPEC.md` |
| `validate.cjs` | Kiểm tra định dạng, số lượng, trùng lặp — phải ra `OK` |
| `../../backend/scripts/seed-web-data.cjs` | Nạp vào PostgreSQL |

## Nạp vào database

Yêu cầu: database đã chạy đủ migration 01–25, `backend/.env` có `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
và `HOTEL_MEDIA_DIR` (đường dẫn tuyệt đối, cùng thư mục backend dùng để phục vụ `/api/hotel-media`).

```bash
cd travelgo/backend
node scripts/seed-web-data.cjs          # nạp; chạy lại an toàn, đồng thời gia hạn lịch phòng 30 ngày tới
node scripts/seed-web-data.cjs --clear  # xóa toàn bộ dữ liệu do script này tạo
```

- Mọi bản ghi dùng ID cố định (băm từ key), nên chạy lại không bị nhân đôi.
- Đánh giá: `source = CUSTOMER_SUBMISSION`, `moderation_status = PUBLISHED`, `ai_usage_allowed = true`,
  `consent_policy_version = REVIEW_INSIGHTS_V1`, `environment` theo `NODE_ENV` (giống `reviewService`); khách hàng có
  `user_telemetry_consents` bật analytics + cá nhân hóa. Vì vậy đánh giá đi vào `review_ai_inputs` và `exportAiDataset`.
- Khách hàng không đăng nhập được (mật khẩu ngẫu nhiên không lưu), email đuôi `@hugotravel.test`.
- Khách sạn: đã duyệt (`approved_content_version = content_version`), có ảnh (copy từ `frontend/public/images/travel`,
  giấy phép tại `/photo-credits`), 2 gói giá mỗi hạng phòng, tồn phòng 30 ngày tới. Hạng sao do đối tác khai lưu ở
  `catalog_metadata.partnerDeclaredStarRating` (không đánh dấu là đã xác minh).
- Từ chối chạy khi `NODE_ENV=production` trừ khi đặt `SEED_WEB_ALLOW_PRODUCTION=yes`.
- Tên khách sạn, nhà hàng, công ty, khách hàng là hư cấu; điểm tham quan là địa danh công cộng có thật.
