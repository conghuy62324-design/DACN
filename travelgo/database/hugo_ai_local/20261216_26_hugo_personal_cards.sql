-- Thẻ cá nhân cho trợ lý AI local (T009). Chạy lại được.
-- Đặt trong schema riêng và ngoài database/migrations: các guard của repo kiểm đúng số bảng public
-- và đúng danh sách file migration, nên thêm vào đó sẽ làm hỏng các profile có sẵn.
--
--   psql -d travelgo_dev -v ON_ERROR_STOP=1 -f 20261216_26_hugo_personal_cards.sql   (user sở hữu database)
BEGIN;

CREATE SCHEMA IF NOT EXISTS hugo_web;

CREATE TABLE IF NOT EXISTS hugo_web.personal_cards (
  user_id        uuid        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  full_name      text        NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  phone          text        NOT NULL CHECK (phone ~ '^0(3|5|7|8|9)[0-9]{8}$'),
  email          text        CHECK (email IS NULL OR (char_length(email) <= 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$')),
  party_size     smallint    NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 50),
  notes          text        NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  share_consent  boolean     NOT NULL DEFAULT false,
  consented_at   timestamptz,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (share_consent = (consented_at IS NOT NULL))
);

COMMIT;
