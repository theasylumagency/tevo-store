-- Preserve the original reserve payload for attempts staged by older clients.
ALTER TABLE showcase_checkouts ADD COLUMN payment_declared boolean NOT NULL DEFAULT false,
  ADD COLUMN card_sync_state text CHECK (card_sync_state IN ('paid', 'review')),
  ADD COLUMN card_sync_tried_at timestamptz;
--> statement-breakpoint
ALTER TABLE showcase_checkouts ALTER COLUMN payment_declared SET DEFAULT true;
