ALTER TABLE orders ADD COLUMN bank_provider text, ADD COLUMN bank_store_key text;
--> statement-breakpoint
ALTER TABLE payments ADD COLUMN hub_pending boolean NOT NULL DEFAULT false, ADD COLUMN hold_until timestamptz;
