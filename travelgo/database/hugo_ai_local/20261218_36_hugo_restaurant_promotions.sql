-- T023: apply only by an authorized migration owner; never run automatically.
BEGIN;
CREATE SCHEMA IF NOT EXISTS hugo_web;
CREATE TABLE IF NOT EXISTS hugo_web.restaurant_promotions (
 id uuid PRIMARY KEY, place_id uuid NOT NULL REFERENCES public.places(id),
 title varchar(160) NOT NULL CHECK (length(trim(title)) > 0),
 percent_off numeric(5,2) NOT NULL CHECK (percent_off > 0 AND percent_off <= 100),
 min_spend_vnd bigint CHECK (min_spend_vnd >= 0),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS restaurant_promotions_lookup ON hugo_web.restaurant_promotions(place_id, starts_at, ends_at) WHERE active;
CREATE OR REPLACE VIEW hugo_ai.restaurant_promotions WITH (security_barrier) AS
 SELECT p.name AS place_name, p.city, r.title, r.percent_off, r.min_spend_vnd,
        r.starts_at, r.ends_at, r.active
 FROM hugo_web.restaurant_promotions r JOIN public.places p ON p.id=r.place_id
 LEFT JOIN public.businesses b ON b.id=p.business_id
 WHERE r.active AND r.starts_at <= now() AND now() < r.ends_at
   AND p.category='restaurant' AND p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE');
GRANT SELECT ON hugo_ai.restaurant_promotions TO hugo_ai_ro;
CREATE OR REPLACE VIEW hugo_ai.hotel_promotions WITH (security_barrier) AS
 SELECT p.name AS hotel_name, p.city, rt.name AS room_name, rp.name AS rate_name,
        pr.name AS promo_name, pr.description,
        CASE WHEN pr.kind='PERCENT_BPS' THEN pr.value / 100.0 END AS percent_off,
        CASE WHEN pr.kind <> 'PERCENT_BPS' THEN pr.value END AS amount_off_vnd,
        pr.max_discount_vnd, pr.booking_starts_at::date AS booking_from, pr.booking_ends_at::date AS booking_until,
        pr.stay_from, pr.stay_until, pr.min_nights, pr.booking_starts_at, pr.booking_ends_at
 FROM public.hotel_promotions pr JOIN public.places p ON p.id=pr.place_id AND p.status='APPROVED'
 LEFT JOIN public.hotel_room_types rt ON rt.id=pr.room_type_id
 LEFT JOIN public.hotel_rate_plans rp ON rp.id=pr.rate_plan_id WHERE pr.status='ACTIVE';
COMMIT;
