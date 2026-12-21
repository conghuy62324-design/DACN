-- Giọng nói cho trợ lý AI local (T017): lựa chọn đọc to và nhật ký xác nhận đặt chỗ bằng giọng. Chạy lại được.
--
--   psql -d travelgo_dev -v ON_ERROR_STOP=1 -f 20261217_30_hugo_voice.sql   (user sở hữu database)
ALTER TABLE hugo_web.personal_cards ADD COLUMN IF NOT EXISTS speak_on boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS hugo_web.voice_confirm_log (
  id         bigserial   PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  transcript text        NOT NULL CHECK (char_length(transcript) <= 500),
  confidence real        NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  decision   text        NOT NULL,
  lang       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS voice_confirm_log_user ON hugo_web.voice_confirm_log (user_id, created_at);
