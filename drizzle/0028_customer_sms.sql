CREATE TABLE "sms_preferences" (
  "store_id" text PRIMARY KEY,
  "config" jsonb NOT NULL DEFAULT '{}',
  "enabled_since" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
UPDATE "notifications" SET "status"='skipped',"last_error"='Superseded SMS policy'
WHERE "channel"='sms' AND "status" IN ('queued','failed','sending');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sms_schedules (
  store_id text NOT NULL,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('date','service','warranty')),
  item_id integer NOT NULL DEFAULT 0,
  due_on date,
  revision integer NOT NULL DEFAULT 1,
  opted_in boolean NOT NULL DEFAULT false,
  consent_at timestamptz,
  queued_at timestamptz,
  PRIMARY KEY (store_id,order_id,kind,item_id),
  CHECK ((kind='date' AND item_id=0 AND NOT opted_in) OR (kind<>'date' AND item_id>0)),
  CHECK (NOT opted_in OR consent_at IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sms_schedules_due ON sms_schedules(store_id,due_on)
  WHERE opted_in AND queued_at IS NULL;
--> statement-breakpoint
CREATE TABLE "sms_product_alerts" (
  "token_hash" text PRIMARY KEY,
  "store_id" text NOT NULL,
  "product_id" text NOT NULL,
  "kind" text NOT NULL CHECK (kind IN ('stock','price')),
  "price_tetri" integer,
  "phone" text,
  "phone_hash" text NOT NULL,
  "ip_hash" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','claimed','sent','failed','cancelled')),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "verified_at" timestamptz,
  "expires_at" timestamptz NOT NULL DEFAULT now() + interval '15 minutes',
  CHECK (kind <> 'price' OR (price_tetri IS NOT NULL AND price_tetri > 0)),
  CHECK (status NOT IN ('active','claimed','sent') OR verified_at IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sms_product_alert_active" ON "sms_product_alerts" ("store_id","product_id","kind","phone_hash") WHERE status = 'active';
--> statement-breakpoint
CREATE INDEX "sms_product_alert_request" ON "sms_product_alerts" ("store_id","created_at");
