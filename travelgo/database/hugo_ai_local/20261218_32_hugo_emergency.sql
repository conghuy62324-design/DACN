-- T025: gửi yêu cầu khẩn cấp tới cơ sở y tế / đội cứu hộ. Chạy lại được.
--
--   node backend/scripts/hugo-emergency-apply-migration.cjs     (đọc kết nối từ backend/.env, không in mật khẩu)
--
-- Chỉ backend ghi vào các bảng này. Không lưu SĐT / GPS vào nhật ký ứng dụng (các bảng dưới đây là dữ liệu nghiệp vụ).
BEGIN;

CREATE SCHEMA IF NOT EXISTS hugo_web;

-- Loại đối tác mới: cơ sở y tế (medical) và đội cứu hộ (rescue), viết thường đúng hợp đồng API.
ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_type_check;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_type_check
  CHECK ((type)::text IN ('HOTEL', 'HOMESTAY', 'RESORT', 'RESTAURANT', 'TOUR_OPERATOR', 'medical', 'rescue'));

-- Trạng thái khẩn cấp của từng tài khoản: xác minh SĐT, đồng ý chia sẻ, người liên hệ, khóa.
CREATE TABLE IF NOT EXISTS hugo_web.emergency_users (
  user_id             uuid        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  phone               text,
  phone_verified_at   timestamptz,
  consent_share       boolean     NOT NULL DEFAULT false,
  age_or_conditions   text        NOT NULL DEFAULT '' CHECK (char_length(age_or_conditions) <= 300),
  contacts            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(contacts) = 'array'),
  fake_count          integer     NOT NULL DEFAULT 0 CHECK (fake_count >= 0),
  emergency_locked_at timestamptz,
  emergency_lock_reason text,
  account_locked_at   timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- OTP giả lập (chỉ dùng khi phát triển): lưu băm + hạn, không lưu mã rõ.
CREATE TABLE IF NOT EXISTS hugo_web.emergency_otps (
  user_id    uuid        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  phone      text        NOT NULL,
  code_hash  text        NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   integer     NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Một dòng mỗi bên nhận: ca "ca_hai" tạo 2 dòng cùng group_id (một y tế, một cứu hộ).
CREATE TABLE IF NOT EXISTS hugo_web.emergency_requests (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id             uuid        NOT NULL,
  user_id              uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  loai                 text        NOT NULL CHECK (loai IN ('y_te', 'cuu_ho')),
  ma                   text,
  symptoms             text        NOT NULL DEFAULT '' CHECK (char_length(symptoms) <= 300),
  lat                  double precision NOT NULL,
  lon                  double precision NOT NULL,
  accuracy             real,
  phone                text        NOT NULL,
  lang                 text,
  share_profile        boolean     NOT NULL DEFAULT false,
  shared_info          text        NOT NULL DEFAULT '' CHECK (char_length(shared_info) <= 300),
  device               text,
  ip                   text,
  done_steps           jsonb       NOT NULL DEFAULT '[]'::jsonb,
  status               text        NOT NULL DEFAULT 'PENDING'
                       CHECK (status IN ('PENDING', 'ACCEPTED', 'CANCELLED', 'FAKE', 'DONE', 'NO_TAKER')),
  current_candidate_id uuid,
  eta_min              integer,
  partner_note         text        NOT NULL DEFAULT '' CHECK (char_length(partner_note) <= 500),
  day_vn               date        NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  accepted_at          timestamptz,
  closed_at            timestamptz
);
CREATE INDEX IF NOT EXISTS emergency_requests_user ON hugo_web.emergency_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS emergency_requests_group ON hugo_web.emergency_requests (group_id);
CREATE INDEX IF NOT EXISTS emergency_requests_open ON hugo_web.emergency_requests (status) WHERE status IN ('PENDING', 'ACCEPTED');

-- Ứng viên / lần chuyển: thứ tự cơ sở được gửi cho từng yêu cầu.
CREATE TABLE IF NOT EXISTS hugo_web.emergency_candidates (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id     uuid        NOT NULL REFERENCES hugo_web.emergency_requests(id) ON DELETE CASCADE,
  rank           integer     NOT NULL CHECK (rank >= 1),
  business_id    uuid        NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  distance_m     integer,
  status         text        NOT NULL DEFAULT 'QUEUED'
                 CHECK (status IN ('QUEUED', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'SKIPPED', 'CANCELLED', 'FAKE', 'DONE')),
  sent_at        timestamptz,
  responded_at   timestamptz,
  partner_user_id uuid       REFERENCES public.users(id) ON DELETE SET NULL,
  UNIQUE (request_id, rank)
);
CREATE INDEX IF NOT EXISTS emergency_candidates_business ON hugo_web.emergency_candidates (business_id, status);
CREATE INDEX IF NOT EXISTS emergency_candidates_sent ON hugo_web.emergency_candidates (sent_at) WHERE status = 'SENT';

-- Timeline: chỉ ghi câu chữ cho người xem, không ghi SĐT / tọa độ.
CREATE TABLE IF NOT EXISTS hugo_web.emergency_events (
  id         bigserial   PRIMARY KEY,
  group_id   uuid        NOT NULL,
  request_id uuid        REFERENCES hugo_web.emergency_requests(id) ON DELETE CASCADE,
  kind       text        NOT NULL,
  actor_kind text        NOT NULL CHECK (actor_kind IN ('CUSTOMER', 'PARTNER', 'SYSTEM', 'ADMIN')),
  actor_id   uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  text       text        NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS emergency_events_group ON hugo_web.emergency_events (group_id, id);

-- Hồ sơ sự việc (incident): một dòng mỗi nhóm yêu cầu, cập nhật mỗi lần đổi trạng thái.
CREATE TABLE IF NOT EXISTS hugo_web.emergency_incidents (
  group_id   uuid        PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status     text        NOT NULL,
  loai       text        NOT NULL,
  symptoms   text        NOT NULL DEFAULT '',
  summary    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  opened_at  timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS emergency_incidents_status ON hugo_web.emergency_incidents (status, opened_at DESC);

-- Khóa / báo giả: lưu tài khoản, thiết bị, IP, lý do, thời điểm.
CREATE TABLE IF NOT EXISTS hugo_web.emergency_blocks (
  id         bigserial   PRIMARY KEY,
  user_id    uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  kind       text        NOT NULL CHECK (kind IN ('EMERGENCY', 'ACCOUNT')),
  reason     text        NOT NULL DEFAULT '',
  device     text,
  ip         text,
  request_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  lifted_at  timestamptz
);
CREATE INDEX IF NOT EXISTS emergency_blocks_user ON hugo_web.emergency_blocks (user_id);
CREATE INDEX IF NOT EXISTS emergency_blocks_device ON hugo_web.emergency_blocks (device) WHERE lifted_at IS NULL;

-- Điểm ảo để trình bày (is_demo). Tắt cả hiện điểm lẫn nhận yêu cầu bằng HUGO_DEMO_POIS=0.
CREATE TABLE IF NOT EXISTS hugo_web.demo_pois (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ten         text        NOT NULL UNIQUE,
  loai        text        NOT NULL CHECK (loai IN ('co_so_y_te', 'cuu_ho', 'quan_nuoc', 'quan_an')),
  lat         double precision NOT NULL,
  lon         double precision NOT NULL,
  is_demo     boolean     NOT NULL DEFAULT true,
  business_id uuid        REFERENCES public.businesses(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demo_pois_pos ON hugo_web.demo_pois (lat, lon);

COMMIT;
