import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type StoreDatabase } from "@/db";
import { getStore } from "@/config/store";
import { smsKinds, validSmsTemplate, type SmsPreferences } from "./policy";

const event = z.enum(smsKinds);
const preferences = z.strictObject({
  enabled: z.boolean().optional(),
  disabled: z.array(event).max(smsKinds.length).optional(),
  templates: z.partialRecord(event, z.string().max(320)).optional(),
}).refine(config => smsKinds.every(kind => {
  const template = config.templates?.[kind];
  return template === undefined || validSmsTemplate(kind, template);
}));

type Executor = Pick<StoreDatabase, "execute">;
type SavedPreferences = SmsPreferences & { activeSince?: Date; revision: string };
const revision = sql`extract(epoch from updated_at)::text`;

/** Read the current store's switch at dispatch time too. A missing or invalid record never enables SMS. */
export async function readSmsPreferences(storeId: string, db?: Executor): Promise<SavedPreferences> {
  const client = db ?? await getDb();
  const { rows } = await client.execute<{ config: unknown; enabled_since: Date | string | null; revision: string }>(
    sql`select config, enabled_since, ${revision} as revision from sms_preferences where store_id = ${storeId}`
  );
  const row = rows[0];
  const parsed = preferences.safeParse(row?.config);
  if (!row || !parsed.success) return { enabled: false, revision: row?.revision ?? "" };
  const since = row.enabled_since && new Date(row.enabled_since);
  if (parsed.data.enabled && since && Number.isFinite(since.getTime())) {
    return { ...parsed.data, activeSince: since, revision: row.revision };
  }
  return { ...parsed.data, enabled: false, revision: row.revision };
}

/** Never trust a posted store id. A stale admin tab cannot re-enable a switch someone else just disabled. */
export async function saveSmsPreferences(input: SmsPreferences, expected: string, db?: Executor) {
  const config = preferences.parse(input);
  const client = db ?? await getDb();
  const storeId = getStore().id;
  const data = JSON.stringify(config);
  const enabled = config.enabled === true;
  const result = await client.execute<{ revision: string }>(expected === ""
    ? sql`insert into sms_preferences (store_id, config, enabled_since, updated_at)
          values (${storeId}, ${data}::jsonb, case when ${enabled} then now() end, now())
          on conflict (store_id) do nothing returning ${revision} as revision`
    : sql`update sms_preferences set config = ${data}::jsonb, updated_at = now(),
            enabled_since = case when not ${enabled} then null
              when config->'enabled' = 'true'::jsonb then coalesce(enabled_since, now())
              else now() end
          where store_id = ${storeId} and ${revision} = ${expected}
          returning ${revision} as revision`
  );
  return result.rows[0]?.revision ?? null;
}
