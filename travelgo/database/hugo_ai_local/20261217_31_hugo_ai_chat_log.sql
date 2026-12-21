-- Nhật ký hỏi đáp của trợ lý AI để học từ người dùng thật (T021c/T023). Chạy lại được.
-- Số 29 và 30 đã dùng cho suggest_off và voice nên file này là 31.
-- question/answer/note đã được backend che SĐT, email, số thẻ, CCCD trước khi ghi. Không lưu nội dung thẻ cá nhân.
--
--   psql -d travelgo_dev -v ON_ERROR_STOP=1 -f 20261217_31_hugo_ai_chat_log.sql   (user sở hữu database)
BEGIN;

CREATE SCHEMA IF NOT EXISTS hugo_web;

CREATE TABLE IF NOT EXISTS hugo_web.ai_chat_log (
  id          bigserial   PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  user_id     uuid,                      -- không khoá ngoại: xoá tài khoản không làm mất thống kê; NULL = khách
  session_key text,
  question    text        NOT NULL,
  answer      text,
  intent      text,
  lang        text,
  source      text,
  params      jsonb,
  n_rows      integer,
  seconds     numeric(8,1),
  asked_back  boolean     NOT NULL DEFAULT false,
  rating      smallint    CHECK (rating IN (1, -1)),
  reason      text        CHECK (reason IS NULL OR reason IN ('sai','khong_dung_cau_hoi','thieu','cham','khac')),
  note        text        CHECK (note IS NULL OR char_length(note) <= 300),
  fixed       boolean     NOT NULL DEFAULT false,
  fixed_at    timestamptz,
  in_testset  boolean     NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS ai_chat_log_created ON hugo_web.ai_chat_log (created_at DESC);
CREATE INDEX IF NOT EXISTS ai_chat_log_rating  ON hugo_web.ai_chat_log (rating) WHERE rating IS NOT NULL;
CREATE INDEX IF NOT EXISTS ai_chat_log_fixed   ON hugo_web.ai_chat_log (fixed, rating);
CREATE INDEX IF NOT EXISTS ai_chat_log_session ON hugo_web.ai_chat_log (session_key, created_at);

COMMIT;
