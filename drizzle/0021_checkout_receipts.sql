CREATE TABLE "card_checkout_receipts" (
  "id" uuid PRIMARY KEY,
  "store_id" text NOT NULL,
  "fingerprint" text NOT NULL,
  "order_id" uuid REFERENCES "orders"("id") ON DELETE CASCADE
);
