CREATE TABLE "search_samples" (
	"id" uuid PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"review" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" text NOT NULL,
	"source" text NOT NULL,
	"origin" text NOT NULL,
	"phrase" text NOT NULL,
	"dictated" text NOT NULL,
	"method" text NOT NULL,
	"result_count" integer NOT NULL,
	"elapsed_ms" integer NOT NULL,
	"context" jsonb NOT NULL,
	"shown" jsonb NOT NULL,
	"opened" text,
	"feedback" text,
	"reformulation" text
);
--> statement-breakpoint
CREATE INDEX "search_samples_store_time" ON "search_samples" USING btree ("store_id","review","created_at");