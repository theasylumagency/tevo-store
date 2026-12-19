ALTER TABLE "showcase_checkouts" ADD COLUMN "email_receipt" jsonb;
--> statement-breakpoint
CREATE UNIQUE INDEX "one_onsite_receipt_per_order" ON "payments" ("order_id") WHERE "provider" = 'onsite';
