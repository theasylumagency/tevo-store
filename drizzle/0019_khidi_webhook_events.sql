CREATE TABLE "khidi_webhook_events" (
  "store_id" text NOT NULL,
  "binding_id" uuid NOT NULL,
  "event_id" uuid NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  "processed_at" timestamp with time zone,
  CONSTRAINT "khidi_webhook_events_store_id_binding_id_event_id_pk" PRIMARY KEY("store_id","binding_id","event_id")
);
--> statement-breakpoint
CREATE INDEX "khidi_webhook_pending_idx" ON "khidi_webhook_events" USING btree ("store_id","binding_id","processed_at","received_at");
