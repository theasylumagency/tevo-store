import { sql } from "drizzle-orm";
import type { PairedStore, PairingApplication } from "../lib/khidi/types";
import type { DecisionEvent } from "../lib/analytics/model";
import type { RequestLine, RequestStatus, RequestHistory } from "../lib/requests/model";
import type { OfferVersion } from "../lib/requests/offer-model";
import type { Evidence, Paragraph, Scope, VoiceProfile, VoiceStatus } from "../lib/voice/model";
import type { HomeDocument, HomeSchedule } from "../lib/homepage/model";
import type { SaleWindows } from "../lib/catalog/sale-model";
import type { Catalog, Product } from "../lib/catalog/types";
import type { PriceOrigin, PriceRule, ProductEdits } from "../lib/catalog/publication";
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Money is stored as integer tetri (1 ₾ = 100) — never floats. */

export const searchSamples = pgTable("search_samples", {
  id: uuid("id").primaryKey(),
  storeId: text("store_id").notNull(), review: boolean("review").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  version: text("version").notNull(), source: text("source").notNull(), origin: text("origin").notNull(),
  phrase: text("phrase").notNull(), dictated: text("dictated").notNull(),
  method: text("method").notNull(), count: integer("result_count").notNull(), elapsed: integer("elapsed_ms").notNull(),
  context: jsonb("context").$type<string[]>().notNull(), shown: jsonb("shown").$type<string[]>().notNull(),
  opened: text("opened"), feedback: text("feedback"), reformulation: text("reformulation"),
}, t => [index("search_samples_store_time").on(t.storeId, t.review, t.createdAt)]);

export const descriptionCounts = pgTable("description_counts", {
  storeId: text("store_id").notNull(),
  review: boolean("review").notNull(),
  day: date("day").notNull(),
  openings: integer("openings").notNull().default(0),
  exposures: integer("exposures").notNull().default(0),
}, t => [primaryKey({ columns: [t.storeId, t.review, t.day] })]);

export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: serial("seq").notNull().unique(),
  number: text("number").unique(),
  storeId: text("store_id").notNull(),
  status: text("status").notNull(),                 // see lib/orders/status.ts
  installmentTerms: jsonb("installment_terms").$type<import("@/lib/payments/types").LoanTerms>(),
  bankProvider: text("bank_provider"),
  bankStoreKey: text("bank_store_key"),
  paymentMethod: text("payment_method").notNull(),  // card | installment | cash
  paymentStatus: text("payment_status").notNull(),  // unpaid | pending | paid | failed | refunded
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  customerEmail: text("customer_email"),
  deliveryMethod: text("delivery_method").notNull(), // pickup | delivery
  region: text("region"),
  city: text("city"),
  address: text("address"),
  comment: text("comment"),
  subtotal: integer("subtotal").notNull(),
  pickupPoint: jsonb("pickup_point").$type<import("@/lib/delivery/tariff").PickupPoint>(),
  shipmentSnapshot: jsonb("shipment_snapshot").$type<import("@/lib/delivery/shipment").ShipmentSnapshot>(),
  deliveryTariff: jsonb("delivery_tariff").$type<import("@/lib/delivery/tariff").DeliveryTariff>(),
  deliveryFee: integer("delivery_fee"),               // null = confirmed by phone
  total: integer("total").notNull(),
  currency: text("currency").notNull().default("GEL"),
  accessToken: text("access_token").notNull(),
  shortCode: text("short_code").unique(),           // for SMS links: /o/<code>
  termsVersion: text("terms_version"),              // which terms the customer accepted
  consentedAt: timestamp("consented_at", { withTimezone: true }),
  catalogVersion: text("catalog_version"),
  khidiSyncedAt: timestamp("khidi_synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("orders_store_created_idx").on(t.storeId, t.createdAt), index("orders_status_idx").on(t.status)]);

/** Write-once customer copy. Existing orders retain their original version reference. */
export const orderDocuments = pgTable("order_documents", {
  orderId: uuid("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
});

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  productId: text("product_id").notNull(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  model: text("model"),
  brand: text("brand"),
  unitPrice: integer("unit_price").notNull(),
  quantity: integer("quantity").notNull(),
  lineTotal: integer("line_total").notNull(),
}, (t) => [index("order_items_order_idx").on(t.orderId)]);

export const orderEvents = pgTable("order_events", {
  deliveryAddressChange:jsonb("delivery_address_change").$type<{region:string;city:string;address:string}>(),
  id: serial("id").primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  type: text("type").notNull(),            // created | status | payment | note
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  note: text("note"),
  actor: text("actor").notNull(),          // customer | admin | payment | system
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("order_events_order_idx").on(t.orderId)]);

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),    // mock | bog | tbc
  method: text("method").notNull(),        // card | installment
  status: text("status").notNull(),        // created | pending | succeeded | failed | cancelled
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("GEL"),
  hubPending: boolean("hub_pending").notNull().default(false),
  holdUntil: timestamp("hold_until", { withTimezone: true }),
  providerRef: text("provider_ref"),
  redirectUrl: text("redirect_url"),
  raw: jsonb("raw"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("payments_order_idx").on(t.orderId), index("payments_ref_idx").on(t.provider, t.providerRef),
  uniqueIndex("one_onsite_receipt_per_order").on(t.orderId).where(sql`${t.provider} = 'onsite'`)]);

/** Outbox of customer / staff messages: queued first, then sent and retried independently of the order flow. */
export const notifications = pgTable("notifications", {
  shipmentMeta: jsonb("shipment_meta").$type<{ shipment:string; revision:number; account?:string; exception:boolean; status?:string; issue?:string|null }>(),
  id: serial("id").primaryKey(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
  event: text("event").notNull(),
  channel: text("channel").notNull(),          // sms | email | telegram
  audience: text("audience").notNull(),        // customer | staff
  recipient: text("recipient").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  html: text("html"),
  link: text("link"),                          // telegram: "open in admin" button
  status: text("status").notNull(),            // queued | sent | failed | skipped
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  provider: text("provider"),
  providerRef: text("provider_ref"),
  dedupeKey: text("dedupe_key").notNull().unique(),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
}, (t) => [index("notifications_due_idx").on(t.status, t.nextAttemptAt), index("notifications_order_idx").on(t.orderId)]);

/** Per-store details editable in the admin (seller, contacts, staff notifications). One row per store. */
export const storeSettings = pgTable("store_settings", {
  storeId: text("store_id").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Every saved version — legal pages quote the seller's details, so changes must be traceable. */
export const storeSettingsHistory = pgTable("store_settings_history", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull(),
  data: jsonb("data").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("store_settings_history_store_idx").on(t.storeId, t.changedAt)]);

/** Telegram chats (people or groups) that receive staff notifications. */
export const telegramChats = pgTable("telegram_chats", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull(),
  chatId: text("chat_id").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull(),                 // private | group | supergroup
  active: boolean("active").notNull().default(true),
  linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("telegram_chats_store_chat_idx").on(t.storeId, t.chatId)]);

/** One-time codes behind the "connect Telegram" link in the admin (t.me/<bot>?start=<code>). */
export const telegramLinkCodes = pgTable("telegram_link_codes", {
  code: text("code").primaryKey(),
  storeId: text("store_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export type TelegramChat = typeof telegramChats.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderEvent = typeof orderEvents.$inferSelect;
export type Payment = typeof payments.$inferSelect;

/** Upstream input, pricing provenance and the already-prepared public read model. */
export const storeCatalogs = pgTable("store_catalogs", {
  deliveryOwner: uuid("delivery_owner"),
  pairedStoreKey: text("paired_store_key"),
  storeId: text("store_id").primaryKey(),
  digest: text("digest").notNull(),
  source: jsonb("source").$type<Catalog>().notNull(),
  published: jsonb("published").$type<Catalog>().notNull(),
  pricing: jsonb("pricing").$type<Record<string, PriceOrigin>>().notNull(),
  saleWindows: jsonb("sale_windows").$type<SaleWindows>().notNull().default({}),
  globalRule: jsonb("global_rule").$type<PriceRule>(),
  policyVersion: integer("policy_version").notNull().default(1),
});

export const categoryPreferences = pgTable("category_preferences", {
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  revision: integer("revision").notNull(),
  document: jsonb("document").$type<import("../lib/catalog/category-preferences").CategoryPreferences>().notNull(),
  actor: text("actor").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.storeId, t.revision] })]);

export const catalogEdits = pgTable("catalog_edits", {
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  productId: text("product_id").notNull(),
  revision: integer("revision").notNull(),
  draft: jsonb("draft").$type<ProductEdits>(),
  voiceItemId: integer("voice_item_id"), // Present only while the live description is unmodified AI copy.
  live: jsonb("live").$type<ProductEdits>().notNull(),
}, t => [primaryKey({ columns: [t.storeId, t.productId] })]);

export const catalogHistory = pgTable("catalog_history", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  productId: text("product_id"), // null = store-wide pricing
  edits: jsonb("edits").$type<ProductEdits>().notNull(),
  resolved: jsonb("resolved").$type<Pick<Product, "name" | "subtitle" | "description" | "features" | "price">>(),
  actor: text("actor").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("catalog_history_product_idx").on(t.storeId, t.productId, t.id)]);

/** Published price transitions, including source imports and store-wide changes. */
export const priceHistory = pgTable("price_history", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  productId: text("product_id").notNull(),
  name: text("name").notNull(),
  reason: text("reason").$type<"import" | "product" | "global">().notNull(),
  before: jsonb("before").$type<Product["price"]>(),
  after: jsonb("after").$type<Product["price"]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("price_history_store_idx").on(t.storeId, t.id),
  index("price_history_product_idx").on(t.storeId, t.productId, t.id)]);

/** A scheduled release owns its snapshot independently of subsequent draft edits. */
export const storeHomepages = pgTable("store_homepages", {
  storeId: text("store_id").primaryKey(),
  revision: integer("revision").notNull().default(0),
  draft: jsonb("draft").$type<HomeDocument>().notNull(),
  published: jsonb("published").$type<HomeDocument>().notNull(),
  schedule: jsonb("schedule").$type<HomeSchedule>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

/** Content snapshots only: restoring a page never restores catalog prices or availability. */
export const homepageHistory = pgTable("homepage_history", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull().references(() => storeHomepages.storeId),
  revision: integer("revision").notNull(),
  kind: text("kind").notNull(),
  actor: text("actor").notNull(),
  document: jsonb("document").$type<HomeDocument>().notNull(),
  summary: jsonb("summary").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("homepage_history_store_idx").on(t.storeId, t.id)]);

export const voiceProfiles = pgTable("voice_profiles", {
  activeRunId: uuid("active_run_id"),
  storeId: text("store_id").primaryKey(),
  revision: integer("revision").notNull(),
  profile: jsonb("profile").$type<VoiceProfile>().notNull(),
});

export const voiceRuns = pgTable("voice_runs", {
  id: uuid("id").primaryKey(),
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  scope: text("scope").$type<Scope>().notNull(),
  policy: text("policy"),
  basisId: uuid("basis_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  notifyEmail: boolean("notify_email").notNull().default(false),
  examples: jsonb("examples").$type<string[]>(),
  profileVersion: integer("profile_version").notNull(),
  profile: jsonb("profile").$type<VoiceProfile>().notNull(),
  model: text("model").notNull(),
  sourceVersion: text("source_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [index("voice_runs_store_idx").on(t.storeId, t.createdAt)]);

export const voiceItems = pgTable("voice_items", {
  id: serial("id").primaryKey(),
  runId: uuid("run_id").notNull().references(() => voiceRuns.id),
  groupNo: integer("group_no"),
  productId: text("product_id").notNull(),
  name: text("name").notNull(),
  facts: jsonb("facts").$type<Evidence[]>().notNull(),
  digest: text("digest").notNull(),
  editRevision: integer("edit_revision").notNull(),
  original: text("original").notNull(),
  paragraphs: jsonb("paragraphs").$type<Paragraph[]>(),
  proposal: text("proposal"),
  flags: jsonb("flags").$type<string[]>().notNull(),
  status: text("status").$type<VoiceStatus>().notNull(),
  revision: integer("revision").notNull().default(0),
  lease: timestamp("lease", { withTimezone: true }),
  error: text("error"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
}, t => [uniqueIndex("voice_items_run_sku_idx").on(t.runId, t.productId), index("voice_items_queue_idx").on(t.status, t.id)]);


/** A purchase enquiry is deliberately not an order or a payment. */
export const purchaseRequests = pgTable("purchase_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  storeId: text("store_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  status: text("status").$type<RequestStatus>().notNull().default("new"),
  revision: integer("revision").notNull().default(0),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  deliveryMethod: text("delivery_method").notNull(),
  locality: text("locality"),
  question: text("question"),
  lines: jsonb("lines").$type<RequestLine[]>().notNull(),
  catalogVersion: text("catalog_version").notNull(),
  response: text("response"),
  history: jsonb("history").$type<RequestHistory[]>().notNull(),
  offers: jsonb("offers").$type<OfferVersion[]>().notNull().default([]),
  convertedOrderId: uuid("converted_order_id").unique().references(() => orders.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex("purchase_requests_store_token_idx").on(t.storeId, t.tokenHash),
  index("purchase_requests_store_created_idx").on(t.storeId, t.createdAt),
]);

export type PurchaseRequest = typeof purchaseRequests.$inferSelect;


/** Anonymous daily totals; no event-level records or visitor identity. */
export const decisionCounts = pgTable("decision_counts", {
  storeId: text("store_id").notNull(),
  review: boolean("review").notNull(),
  day: date("day").notNull(),
  event: text("event").$type<DecisionEvent>().notNull(),
  count: integer("count").notNull().default(0),
}, t => [primaryKey({ columns: [t.storeId, t.review, t.day, t.event] })]);

export const staffAccounts = pgTable("staff_accounts", {
  deliveryEmail: text("delivery_email"),
  deliveryMode: text("delivery_mode").$type<"off"|"exceptions"|"all">().notNull().default("exceptions"),
  id: uuid("id").primaryKey().defaultRandom(),
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").$type<"admin" | "editor">().notNull(),
  status: text("status").$type<"pending" | "active" | "disabled">().notNull(),
  passwordHash: text("password_hash"),
  inviteHash: text("invite_hash"),
  expires: timestamp("invite_expires", { withTimezone: true }),
  version: integer("version").notNull().default(1),
}, t => [uniqueIndex("staff_store_email_idx").on(t.storeId, t.email)]);

export const staffEvents = pgTable("staff_events", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  actorId: uuid("actor_id").notNull().references(() => staffAccounts.id),
  targetId: uuid("target_id").notNull().references(() => staffAccounts.id),
  description: text("description").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("staff_events_store_idx").on(t.storeId, t.id)]);

export const storeSales = pgTable("store_sales", {
  id: serial("id").primaryKey(),
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  productId: text("product_id").notNull(),
  amount: integer("amount").notNull(),
  starts: timestamp("starts", { withTimezone: true }).notNull(),
  ends: timestamp("ends", { withTimezone: true }).notNull(),
  actor: text("actor").notNull(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  closedBy: text("closed_by"),
}, t => [index("store_sales_product_idx").on(t.storeId, t.productId, t.ends)]);

export const dailyPicks = pgTable("daily_picks", {
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  day: date("day").notNull(),
  productId: text("product_id").notNull(),
  reason: text("reason").notNull(),
  actor: text("actor").notNull(),
  revision: uuid("revision").notNull().defaultRandom(),
}, t => [primaryKey({ columns: [t.storeId, t.day] })]);

export const productDebuts = pgTable("product_debuts", {
  storeId: text("store_id").notNull().references(() => storeCatalogs.storeId),
  productId: text("product_id").notNull(),
  // A null date records legacy inventory whose original publication time is unknown.
  firstPublished: timestamp("first_published", { withTimezone: true }),
}, t => [primaryKey({ columns: [t.storeId, t.productId] })]);

/** One active connection and one current application per store. Credentials are sealed on the server. */
export const khidiConnections = pgTable("khidi_connections", {
  storeId: text("store_id").primaryKey(),
  active: jsonb("active").$type<PairedStore>(),
  application: jsonb("application").$type<PairingApplication>(),
});

export const showcaseCheckouts = pgTable("showcase_checkouts", {
  emailReceipt: jsonb("email_receipt").$type<{queued:number;sent:number;failed:number;skipped:number}>(),
  deliveryCheckedAt: timestamp("delivery_checked_at", {withTimezone:true}),
  hubKey: uuid("hub_key").notNull().unique().defaultRandom(),
  id: uuid("id").primaryKey(),
  storeId: text("store_id").notNull(),
  storeKey: text("store_key").notNull(),
  fingerprint: text("fingerprint").notNull(),
  state: text("state").notNull(),
  payload: jsonb("payload").$type<import("../lib/orders/showcase").FrozenCheckout>(),
  confirmBy: timestamp("confirm_by", { withTimezone: true }).notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  orderId: uuid("order_id").unique().references(() => orders.id),
  fulfillmentId: uuid("fulfillment_id"),
  paymentDeclared: boolean("payment_declared").notNull().default(true),
  cardSyncState: text("card_sync_state"),
  cardSyncTriedAt: timestamp("card_sync_tried_at", { withTimezone: true }),
});


/** Signed Hub event receipts. Only identity and processing state are retained, never the payload. */
export const khidiWebhookEvents = pgTable("khidi_webhook_events", {
  storeId: text("store_id").notNull(),
  bindingId: uuid("binding_id").notNull(),
  eventId: uuid("event_id").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, t => [primaryKey({ columns: [t.storeId, t.bindingId, t.eventId] }),
  index("khidi_webhook_pending_idx").on(t.storeId, t.bindingId, t.processedAt, t.receivedAt)]);

/** A browser retry or a lost response must resolve to the same ordinary order. */
export const cardCheckoutReceipts = pgTable("card_checkout_receipts", {
  id: uuid("id").primaryKey(),
  storeId: text("store_id").notNull(),
  fingerprint: text("fingerprint").notNull(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
});
