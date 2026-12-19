-- Yêu cầu đặt chỗ qua trợ lý AI (T011). Chạy lại được. Chỉ backend ghi vào hai bảng này.
--
--   psql -d travelgo_dev -v ON_ERROR_STOP=1 -f 20261217_27_hugo_booking_requests.sql   (user sở hữu database)
BEGIN;

CREATE SCHEMA IF NOT EXISTS hugo_web;

CREATE TABLE IF NOT EXISTS hugo_web.booking_requests (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  business_id     uuid        NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  kind            text        NOT NULL CHECK (kind IN ('TABLE', 'ROOM', 'TOUR')),
  place_id        uuid        REFERENCES public.places(id) ON DELETE CASCADE,
  tour_id         uuid        REFERENCES public.tours(id) ON DELETE CASCADE,
  target_name     text        NOT NULL,
  details         jsonb       NOT NULL CHECK (jsonb_typeof(details) = 'object'),
  -- Bản chụp liên hệ tại thời điểm khách bấm Đặt: sửa thẻ sau này không làm đổi yêu cầu cũ.
  contact_name    text        NOT NULL,
  contact_phone   text        NOT NULL,
  contact_note    text        NOT NULL DEFAULT '' CHECK (char_length(contact_note) <= 500),
  status          text        NOT NULL DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
  partner_note    text        NOT NULL DEFAULT '' CHECK (char_length(partner_note) <= 500),
  idempotency_key text        NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 100),
  expires_at      timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key),
  CHECK ((kind = 'TOUR') = (tour_id IS NOT NULL)),
  CHECK ((kind <> 'TOUR') = (place_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS booking_requests_user ON hugo_web.booking_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS booking_requests_business ON hugo_web.booking_requests (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS booking_requests_pending ON hugo_web.booking_requests (expires_at) WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS hugo_web.booking_request_events (
  id          bigserial   PRIMARY KEY,
  request_id  uuid        NOT NULL REFERENCES hugo_web.booking_requests(id) ON DELETE CASCADE,
  from_status text,
  to_status   text        NOT NULL,
  actor_kind  text        NOT NULL CHECK (actor_kind IN ('CUSTOMER', 'PARTNER', 'SYSTEM')),
  actor_id    uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  note        text        NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS booking_request_events_request ON hugo_web.booking_request_events (request_id, id);

COMMIT;
