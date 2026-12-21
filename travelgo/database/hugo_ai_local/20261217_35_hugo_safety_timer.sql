-- Hẹn giờ an toàn khi đi chơi (T025 mục D/F/G/J/K/N). Chạy lại được.
-- Số 35 + hậu tố _safety_timer để không đụng migration yêu cầu cấp cứu (B1).
-- Tên hugo_web.safety_trips và hugo_web.sms_gia_lap được các phần khác đọc, đừng đổi.
--
--   (user sở hữu database travelgo_dev; áp dụng bằng script đọc mật khẩu từ backend\.env)
BEGIN;

CREATE SCHEMA IF NOT EXISTS hugo_web;

CREATE TABLE IF NOT EXISTS hugo_web.safety_trips (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  di_dau            text        NOT NULL CHECK (char_length(di_dau) BETWEEN 1 AND 200),
  lo_trinh          text        NOT NULL DEFAULT '' CHECK (char_length(lo_trinh) <= 1000),
  ve_truoc          timestamptz NOT NULL,
  muc_rui_ro        text        NOT NULL DEFAULT 'nui_bien_dao' CHECK (muc_rui_ro IN ('pho', 'nui_bien_dao')),
  wait_hours        smallint    NOT NULL DEFAULT 24 CHECK (wait_hours IN (1, 3, 6, 12, 24)),
  status            text        NOT NULL DEFAULT 'ACTIVE'
                    CHECK (status IN ('ACTIVE', 'OVERDUE_ASKED', 'NOTIFIED_RELATIVES', 'RESCUE_SENT', 'SAFE', 'COMPLETED')),
  needs_help        boolean     NOT NULL DEFAULT false,   -- khách bấm [Cần giúp]: giữ báo động
  relative_token    text        NOT NULL UNIQUE CHECK (char_length(relative_token) >= 32),
  last_lat          double precision CHECK (last_lat BETWEEN -90 AND 90),
  last_lon          double precision CHECK (last_lon BETWEEN -180 AND 180),
  last_pos_at       timestamptz,
  battery_pct       smallint    CHECK (battery_pct BETWEEN 0 AND 100),
  start_lat         double precision,
  start_lon         double precision,
  reminder_count    smallint    NOT NULL DEFAULT 0,
  last_reminder_at  timestamptz,
  overdue_asked_at  timestamptz,
  notified_at       timestamptz,
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  closed_at         timestamptz,
  no_contact_warning boolean    NOT NULL DEFAULT false,   -- chuyến tạo khi chưa có người nhận tin
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS safety_trips_user   ON hugo_web.safety_trips (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS safety_trips_open   ON hugo_web.safety_trips (status, ve_truoc)
  WHERE status IN ('ACTIVE', 'OVERDUE_ASKED');

-- Người thân nhận tin của từng chuyến (chỉ giữ người đã đồng ý). user_id = tài khoản HuGo khớp SĐT (nếu có).
CREATE TABLE IF NOT EXISTS hugo_web.safety_trip_contacts (
  id        bigserial PRIMARY KEY,
  trip_id   uuid NOT NULL REFERENCES hugo_web.safety_trips(id) ON DELETE CASCADE,
  ten       text NOT NULL CHECK (char_length(ten) BETWEEN 1 AND 120),
  sdt       text NOT NULL CHECK (sdt ~ '^0(3|5|7|8|9)[0-9]{8}$'),
  dong_y    boolean NOT NULL DEFAULT true CHECK (dong_y),
  user_id   uuid REFERENCES public.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS safety_trip_contacts_trip ON hugo_web.safety_trip_contacts (trip_id);

-- Vị trí đã gửi (để tính quãng đường, điểm đã qua). Không ghi vào log ứng dụng.
CREATE TABLE IF NOT EXISTS hugo_web.safety_trip_pings (
  id      bigserial PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES hugo_web.safety_trips(id) ON DELETE CASCADE,
  lat     double precision NOT NULL,
  lon     double precision NOT NULL,
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS safety_trip_pings_trip ON hugo_web.safety_trip_pings (trip_id, at);

-- Nhật ký sự kiện chuyến (admin chỉ xem).
CREATE TABLE IF NOT EXISTS hugo_web.safety_trip_events (
  id      bigserial PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES hugo_web.safety_trips(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  kind    text NOT NULL,
  actor   text NOT NULL DEFAULT 'system' CHECK (actor IN ('system', 'customer', 'relative')),
  text    text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS safety_trip_events_trip ON hugo_web.safety_trip_events (trip_id, at);

-- SMS giả lập: KHÔNG gắn dịch vụ SMS thật (gửi thật cần dịch vụ SMS trả phí).
CREATE TABLE IF NOT EXISTS hugo_web.sms_gia_lap (
  id         bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  trip_id    uuid REFERENCES hugo_web.safety_trips(id) ON DELETE SET NULL,
  nguoi_nhan text NOT NULL,         -- SĐT người nhận
  ten_nhan   text,
  noi_dung   text NOT NULL,
  link       text                   -- /nguoi-than/<token>
);
CREATE INDEX IF NOT EXISTS sms_gia_lap_created ON hugo_web.sms_gia_lap (created_at DESC);

-- Yêu cầu cứu hộ do người thân gửi. GHI CHÚ NỐI SAU: khi bảng yêu cầu cấp cứu của B1 có,
-- đặt emergency_request_id trỏ sang đó (hoặc đội cứu hộ đọc thẳng bảng này).
CREATE TABLE IF NOT EXISTS hugo_web.safety_rescue_requests (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id              uuid NOT NULL REFERENCES hugo_web.safety_trips(id) ON DELETE CASCADE,
  created_at           timestamptz NOT NULL DEFAULT now(),
  status               text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'CANCELLED_SAFE', 'DONE')),
  lat                  double precision,
  lon                  double precision,
  payload              jsonb NOT NULL,   -- tên khách, SĐT, lộ trình, giờ hẹn, vị trí + giờ cuối
  partner_business_id  uuid,             -- đội cứu hộ nhận (nối sau)
  emergency_request_id uuid,             -- nối sang bảng của B1 (nối sau)
  closed_at            timestamptz
);
CREATE INDEX IF NOT EXISTS safety_rescue_requests_trip ON hugo_web.safety_rescue_requests (trip_id);

COMMIT;
