CREATE TABLE "store_sales" (
	"id" serial PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"product_id" text NOT NULL,
	"amount" integer NOT NULL,
	"starts" timestamp with time zone NOT NULL,
	"ends" timestamp with time zone NOT NULL,
	"actor" text NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" text
);
--> statement-breakpoint
ALTER TABLE "store_catalogs" ADD COLUMN "sale_windows" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "store_sales" ADD CONSTRAINT "store_sales_store_id_store_catalogs_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store_catalogs"("store_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "store_sales_product_idx" ON "store_sales" USING btree ("store_id","product_id","ends");