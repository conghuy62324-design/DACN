-- Nút "đừng gợi ý nữa" của trợ lý AI local (T015), lưu trong thẻ cá nhân. Chạy lại được.
--
--   psql -d travelgo_dev -v ON_ERROR_STOP=1 -f 20261217_29_hugo_suggest_off.sql   (user sở hữu database)
ALTER TABLE hugo_web.personal_cards ADD COLUMN IF NOT EXISTS suggest_off boolean NOT NULL DEFAULT false;
