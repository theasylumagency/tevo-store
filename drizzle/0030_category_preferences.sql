-- A revision is a complete set of local overrides. With no revision the catalog is unchanged.
CREATE TABLE "category_preferences" (
  "store_id" text NOT NULL REFERENCES "store_catalogs" ("store_id"),
  "revision" integer NOT NULL CHECK ("revision" > 0),
  "document" jsonb NOT NULL CHECK (jsonb_typeof("document") = 'object'),
  "actor" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("store_id", "revision")
);
