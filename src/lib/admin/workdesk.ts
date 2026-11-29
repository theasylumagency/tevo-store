import "server-only";
import { and, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb } from "@/db";
import { catalogEdits, orders, purchaseRequests, storeCatalogs, voiceItems, voiceProfiles, voiceRuns } from "@/db/schema";
import type { CatalogRole } from "@/lib/auth/admin";
import { readPublication } from "@/lib/catalog/published";
import { inWindow } from "@/lib/homepage/model";
import { resolveHomePublication } from "@/lib/homepage/runtime";
import { readHomePublication } from "@/lib/homepage/service";
import { voiceRunPermissions } from "@/lib/voice/model";

async function blockedCampaign(now: number) {
  const publication = await readHomePublication();
  const schedule = publication.schedule;
  if (!schedule || !inWindow(schedule.start, schedule.end, now)) return [];
  const live = resolveHomePublication(publication, await readPublication(), now);
  return live.errors.map(issue => issue.message);
}

async function commercialWork(now: number) {
  const db = await getDb(), store = getStore().id;
  const [requests, [newOrders], campaignErrors] = await Promise.all([
    db.select({ status: purchaseRequests.status, total: count() }).from(purchaseRequests)
      .where(and(eq(purchaseRequests.storeId, store), inArray(purchaseRequests.status, ["new", "in_review"])))
      .groupBy(purchaseRequests.status),
    db.select({ total: count() }).from(orders).where(and(eq(orders.storeId, store), eq(orders.status, "new"))),
    blockedCampaign(now),
  ]);
  const byStatus = new Map(requests.map(r => [r.status, r.total]));
  return { newRequests: byStatus.get("new") ?? 0, underReview: byStatus.get("in_review") ?? 0,
    newOrders: newOrders.total, campaignErrors };
}

export async function readWorkdesk(role: CatalogRole, now: number) {
  const db = await getDb(), store = getStore().id;
  const [commercial, [drafts], groups] = await Promise.all([
    role === "admin" ? commercialWork(now) : null,
    // Imports can remove a SKU while retaining its editorial history. Match the catalog's draft filter.
    db.select({ total: count() }).from(catalogEdits).innerJoin(storeCatalogs, eq(storeCatalogs.storeId, catalogEdits.storeId))
      .where(and(eq(catalogEdits.storeId, store), isNotNull(catalogEdits.draft),
        sql`${catalogEdits.productId} in (select p.id from jsonb_to_recordset(${storeCatalogs.published}->'products') as p(id text))`)),
    db.select({ id: voiceRuns.id, scope: voiceRuns.scope, policy: voiceRuns.policy, approvedAt: voiceRuns.approvedAt,
      completedAt: voiceRuns.completedAt, createdAt: voiceRuns.createdAt, profileVersion: voiceRuns.profileVersion,
      basisId: voiceRuns.basisId, activeRunId: voiceProfiles.activeRunId, revision: voiceProfiles.revision,
      status: voiceItems.status, total: count() }).from(voiceRuns)
      .innerJoin(voiceItems, eq(voiceItems.runId, voiceRuns.id))
      .leftJoin(voiceProfiles, eq(voiceProfiles.storeId, voiceRuns.storeId))
      .where(and(eq(voiceRuns.storeId, store), inArray(voiceItems.status, role === "admin" ? ["review", "approved", "failed"] : ["review"])))
      .groupBy(voiceRuns.id, voiceProfiles.storeId, voiceItems.status).orderBy(desc(voiceRuns.createdAt), voiceRuns.id, voiceItems.status),
  ]);
  const voice = groups.filter(row => {
    const access = voiceRunPermissions(row, { activeRunId: row.activeRunId, revision: row.revision ?? 0 });
    if (row.scope === "audition") {
      return role === "admin" && access.canApprove && (row.status === "failed" || row.status === "review" && row.total === 3);
    }
    return access.canPublish;
  }).map(({ id, scope, createdAt, status, total }) => ({ id, scope, createdAt, status, total }));
  return { commercial, drafts: drafts.total, voice };
}
