ALTER TABLE "store_catalogs" ADD COLUMN "paired_store_key" text;
--> statement-breakpoint
CREATE TABLE "showcase_checkouts" (
  "id" uuid PRIMARY KEY NOT NULL, "hub_key" uuid NOT NULL DEFAULT gen_random_uuid(),
  CONSTRAINT "showcase_checkouts_hub_key_unique" UNIQUE ("hub_key"), "store_id" text NOT NULL, "store_key" text NOT NULL,
  "fingerprint" text NOT NULL, "state" text NOT NULL, "payload" jsonb,
  "confirm_by" timestamptz NOT NULL, "checked_at" timestamptz DEFAULT now() NOT NULL,
  "order_id" uuid, "fulfillment_id" uuid,
  CONSTRAINT "showcase_checkouts_order_id_unique" UNIQUE ("order_id"),
  CONSTRAINT "showcase_checkouts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"("id"),
  CHECK (("state"='pending' AND "payload" IS NOT NULL AND "order_id" IS NULL AND "fulfillment_id" IS NULL)
    OR ("state"='declined' AND "payload" IS NULL AND "order_id" IS NULL AND "fulfillment_id" IS NULL)
    OR ("state"='accepted' AND "payload" IS NULL AND "order_id" IS NOT NULL AND "fulfillment_id" IS NOT NULL))
);
