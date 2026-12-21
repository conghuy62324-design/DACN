-- Lịch trình khách lưu từ trợ lý AI (T012). Chạy lại được. Bảng riêng, không đụng Planner cũ.
--
--   psql -d travelgo_dev -v ON_ERROR_STOP=1 -f 20261217_28_hugo_ai_trip_plans.sql   (user sở hữu database)
BEGIN;

CREATE SCHEMA IF NOT EXISTS hugo_web;

CREATE TABLE IF NOT EXISTS hugo_web.ai_trip_plans (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan        jsonb       NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  -- NULL = chưa chia sẻ. Ai có chuỗi này xem được lịch ở chế độ chỉ đọc.
  share_token text        UNIQUE CHECK (share_token IS NULL OR char_length(share_token) >= 32),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_trip_plans_user ON hugo_web.ai_trip_plans (user_id, created_at DESC);

COMMIT;
