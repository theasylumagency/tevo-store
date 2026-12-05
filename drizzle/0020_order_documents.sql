CREATE TABLE "order_documents" (
  "order_id" uuid PRIMARY KEY REFERENCES "orders"("id") ON DELETE CASCADE,
  "body" text NOT NULL
);
