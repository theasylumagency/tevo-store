CREATE TABLE "daily_picks" (
	"store_id" text NOT NULL,
	"day" date NOT NULL,
	"product_id" text NOT NULL,
	"reason" text NOT NULL,
	"actor" text NOT NULL,
	"revision" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "daily_picks_store_id_day_pk" PRIMARY KEY("store_id","day")
);
--> statement-breakpoint
CREATE TABLE "product_debuts" (
	"store_id" text NOT NULL,
	"product_id" text NOT NULL,
	"first_published" timestamp with time zone,
	CONSTRAINT "product_debuts_store_id_product_id_pk" PRIMARY KEY("store_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "daily_picks" ADD CONSTRAINT "daily_picks_store_id_store_catalogs_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store_catalogs"("store_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_debuts" ADD CONSTRAINT "product_debuts_store_id_store_catalogs_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store_catalogs"("store_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO product_debuts (store_id, product_id)
SELECT c.store_id, p->>'id' FROM store_catalogs c CROSS JOIN LATERAL jsonb_array_elements(c.published->'products') p
UNION
SELECT store_id, product_id FROM price_history
UNION
SELECT store_id, product_id FROM catalog_history WHERE product_id IS NOT NULL
ON CONFLICT DO NOTHING;
