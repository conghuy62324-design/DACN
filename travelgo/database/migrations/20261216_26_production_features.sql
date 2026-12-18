-- Migration 26: Production Features (Community formal migration, Payment Sandbox, Auto-Expiry, Email Outbox, Media Storage, Realtime Direct Chat, Legacy Hotel Stay Backfill)

-- 1. Formalize Community tables & indexes (removes runtime DDL from communityRoutes.ts)
CREATE TABLE IF NOT EXISTS community_posts (
  id UUID PRIMARY KEY,
  user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(120) NOT NULL,
  author_avatar TEXT NULL,
  post_type VARCHAR(30) NOT NULL DEFAULT 'EXPERIENCE',
  title VARCHAR(240) NOT NULL,
  excerpt TEXT NULL,
  content TEXT NOT NULL,
  destination_name VARCHAR(120) NULL,
  start_date VARCHAR(30) NULL,
  trip_duration VARCHAR(60) NULL,
  cost_estimate VARCHAR(80) NULL,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  likes_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_post_comments (
  id UUID PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(120) NOT NULL,
  author_avatar TEXT NULL,
  comment TEXT NOT NULL,
  image_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_created ON community_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_dest ON community_posts(destination_name);
CREATE INDEX IF NOT EXISTS idx_community_posts_type ON community_posts(post_type);
CREATE INDEX IF NOT EXISTS idx_community_post_comments_post ON community_post_comments(post_id, created_at DESC);

-- 2. Auto-expiry timestamp for unpaid bookings (15-minute payment hold)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_payment_expiry
  ON bookings(payment_expires_at)
  WHERE booking_status = 'PENDING' AND payment_status = 'UNPAID' AND payment_expires_at IS NOT NULL;

-- 3. Online Payment Sandbox Transactions (VNPay / MoMo)
CREATE TABLE IF NOT EXISTS payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(20) NOT NULL CHECK (provider IN ('VNPAY', 'MOMO')),
  transaction_ref VARCHAR(80) NOT NULL UNIQUE,
  amount_vnd BIGINT NOT NULL CHECK (amount_vnd >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'VND',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED')),
  signature VARCHAR(128) NOT NULL,
  qr_payload TEXT NOT NULL,
  bank_code VARCHAR(40) NULL,
  paid_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_tx_booking ON payment_transactions(booking_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_user ON payment_transactions(user_id, created_at DESC);

-- 4. SMTP Email Outbox (tracks real SMTP delivery + local HTML preview for Admin)
CREATE TABLE IF NOT EXISTS email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email VARCHAR(255) NOT NULL,
  subject VARCHAR(300) NOT NULL,
  template VARCHAR(60) NOT NULL,
  html_body TEXT NOT NULL,
  text_body TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'LOGGED' CHECK (status IN ('SENT', 'LOGGED', 'FAILED')),
  provider VARCHAR(40) NOT NULL DEFAULT 'LOCAL_OUTBOX',
  error_message TEXT NULL,
  related_entity_type VARCHAR(40) NULL,
  related_entity_id VARCHAR(80) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_outbox_created ON email_outbox(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_outbox_to ON email_outbox(to_email, created_at DESC);

-- 5. Unified Uploaded Media Storage registry (Local / S3 / Cloudinary ready)
CREATE TABLE IF NOT EXISTS uploaded_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  driver VARCHAR(20) NOT NULL DEFAULT 'local' CHECK (driver IN ('local', 's3', 'cloudinary')),
  storage_key TEXT NOT NULL,
  public_url TEXT NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  checksum_sha256 CHAR(64) NOT NULL,
  purpose VARCHAR(40) NOT NULL DEFAULT 'general',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_uploaded_media_user ON uploaded_media(user_id, created_at DESC);

-- 6. Realtime Direct Chat (Customer <-> Partner Business)
CREATE TABLE IF NOT EXISTS direct_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  place_id UUID NULL REFERENCES places(id) ON DELETE SET NULL,
  tour_id UUID NULL REFERENCES tours(id) ON DELETE SET NULL,
  subject VARCHAR(240) NOT NULL DEFAULT 'Hỗ trợ đặt dịch vụ',
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, business_id)
);
CREATE INDEX IF NOT EXISTS idx_direct_conv_customer ON direct_conversations(customer_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_conv_business ON direct_conversations(business_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS direct_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_role VARCHAR(20) NOT NULL CHECK (sender_role IN ('CUSTOMER', 'PARTNER')),
  sender_name VARCHAR(120) NOT NULL,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_direct_msg_conv ON direct_messages(conversation_id, created_at ASC);

-- 7. Backfill missing hotel_booking_stays + hotel_booking_items + hotel_room_allocations for legacy seeded hotel bookings
DO $$
DECLARE
  b RECORD;
  v_room_id UUID;
  v_rate_id UUID;
  v_item_id UUID;
  v_check_in DATE;
  v_check_out DATE;
  v_qty INT;
  v_occ JSONB;
  v_snap JSONB;
  v_day DATE;
BEGIN
  FOR b IN
    SELECT bk.*
    FROM bookings bk
    WHERE bk.service_type = 'hotel'
      AND bk.place_id IS NOT NULL
      AND bk.business_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM hotel_booking_stays s WHERE s.booking_id = bk.id)
  LOOP
    SELECT rt.id, rp.id INTO v_room_id, v_rate_id
    FROM hotel_room_types rt
    JOIN hotel_rate_plans rp ON rp.room_type_id = rt.id
    WHERE rt.place_id = b.place_id
    LIMIT 1;

    IF v_room_id IS NULL OR v_rate_id IS NULL THEN
      CONTINUE;
    END IF;

    v_check_in := b.booking_date::date;
    v_check_out := GREATEST((v_check_in + INTERVAL '1 day')::date, COALESCE(b.return_date::date, (v_check_in + INTERVAL '1 day')::date));
    v_qty := GREATEST(1, b.quantity);
    SELECT jsonb_agg(jsonb_build_object('adults', GREATEST(1, COALESCE(b.adults_count, 2)), 'childAges', '[]'::jsonb))
      INTO v_occ
      FROM generate_series(1, v_qty);

    v_snap := jsonb_build_object(
      'contract', 'HOTEL_ROOM_NIGHT_V1',
      'legacyBackfill', true,
      'hotel', jsonb_build_object('id', b.place_id, 'name', b.service_name),
      'room', jsonb_build_object('id', v_room_id, 'name', 'Phòng tiêu chuẩn'),
      'rate', jsonb_build_object('id', v_rate_id, 'name', 'Giá tiêu chuẩn'),
      'quote', jsonb_build_object(
        'checkIn', to_char(v_check_in, 'YYYY-MM-DD'),
        'checkOut', to_char(v_check_out, 'YYYY-MM-DD'),
        'nights', (v_check_out - v_check_in),
        'totalVnd', GREATEST(0, ROUND(b.total_amount)::bigint),
        'roomCount', v_qty,
        'adults', GREATEST(1, COALESCE(b.adults_count, 2)),
        'children', COALESCE(b.children_count, 0),
        'currency', 'VND'
      )
    );

    INSERT INTO hotel_booking_stays (
      booking_id, place_id, business_id, contract, currency, check_in, check_out, total_vnd, source_version, quote_snapshot, created_at
    ) VALUES (
      b.id, b.place_id, b.business_id, 'HOTEL_ROOM_NIGHT_V1', 'VND', v_check_in, v_check_out,
      GREATEST(0, ROUND(b.total_amount)::bigint),
      md5('legacy-backfill-a:' || b.id::text) || md5('legacy-backfill-b:' || b.id::text),
      v_snap, b.created_at
    );

    v_item_id := gen_random_uuid();
    INSERT INTO hotel_booking_items (
      id, booking_id, place_id, room_type_id, rate_plan_id, quantity, occupancy, total_vnd, quote_snapshot
    ) VALUES (
      v_item_id, b.id, b.place_id, v_room_id, v_rate_id, v_qty, v_occ,
      GREATEST(0, ROUND(b.total_amount)::bigint), v_snap
    );

    IF b.booking_status NOT IN ('CANCELLED', 'REJECTED') THEN
      IF b.booking_status = 'COMPLETED' THEN
        UPDATE bookings SET booking_status = 'CONFIRMED' WHERE id = b.id;
      END IF;

      v_day := v_check_in;
      WHILE v_day < v_check_out LOOP
        INSERT INTO hotel_room_inventory (room_type_id, place_id, stay_date, sellable_quantity, allocated_quantity, closed)
        VALUES (v_room_id, b.place_id, v_day, GREATEST(8, v_qty), 0, false)
        ON CONFLICT (room_type_id, stay_date) DO UPDATE
          SET sellable_quantity = GREATEST(hotel_room_inventory.sellable_quantity, hotel_room_inventory.allocated_quantity + v_qty),
              closed = false;

        INSERT INTO hotel_room_allocations (id, booking_item_id, room_type_id, stay_date, quantity, state)
        VALUES (gen_random_uuid(), v_item_id, v_room_id, v_day, v_qty, 'ACTIVE');

        v_day := (v_day + INTERVAL '1 day')::date;
      END LOOP;

      IF b.booking_status = 'COMPLETED' THEN
        UPDATE bookings SET booking_status = 'COMPLETED' WHERE id = b.id;
      END IF;
    END IF;
  END LOOP;
END $$;
