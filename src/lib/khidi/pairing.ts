import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { seal, unseal } from "./credentials";
import { manifestFrom, pairingProfile } from "./profile";
import { hub, type HubStatus, type PairingTransport } from "./transport";
import type { PairedStore, PairingApplication, PairingView } from "./types";

const table = schema.khidiConnections;
type Row = { active: PairedStore | null; application: PairingApplication | null };
const empty: Row = { active: null, application: null };
const open = (a: PairingApplication | null) => a?.state === "SUBMITTING" || a?.state === "PENDING";
const view = (row: Row, issue?: PairingView["issue"]): PairingView =>
  ({ connected: !!row.active, state: row.application?.state ?? null, ...(issue ? { issue } : {}) });

async function read(storeId: string): Promise<Row> {
  const db = await getDb();
  const [row] = await db.select().from(table).where(eq(table.storeId, storeId));
  return row ?? empty;
}
export async function connectionView() { return view(await read(getStore().id)); }

// The lock covers local transitions only. The staged data is committed before calling the Hub.
async function change(storeId: string, apply: (row: Row) => Row): Promise<Row> {
  const db = await getDb();
  return db.transaction(async tx => {
    await tx.insert(table).values({ storeId }).onConflictDoNothing();
    const [row] = await tx.select().from(table).where(eq(table.storeId, storeId)).for("update");
    const next = apply(row);
    if (next !== row) await tx.update(table).set({ active: next.active, application: next.application }).where(eq(table.storeId, storeId));
    return next;
  });
}

export async function startPairing(input: string, actor: string, remote = hub): Promise<PairingView> {
  const storeId = getStore().id;
  const compact = input.trim().toUpperCase().replace(/[\s-]/g, "");
  if (!/^[0-9A-F]{24}$/.test(compact)) return view(await read(storeId), "code");
  const code = compact.match(/.{4}/g)!.join("-");
  const codeHash = createHash("sha256").update(code).digest("hex");
  const manifest = manifestFrom(await pairingProfile());
  let issue: PairingView["issue"];
  const row = await change(storeId, old => {
    if (old.application?.codeHash === codeHash) return old;
    if (open(old.application)) {
      // After an encryption-key replacement, a fresh targeted invitation can recover this store.
      const a = old.application!;
      try { unseal(a.sealedBearer!, storeId, a.id + ":bearer"); issue = "busy"; return old; }
      catch { /* The previous bearer is unreadable. Keep the active binding until approval. */ }
    }
    if (!manifest) { issue = "profile"; return old; }
    const id = randomUUID();
    const bearer = "sf_" + randomBytes(6).toString("hex") + "_" + randomBytes(24).toString("hex");
    try {
      return { active: old.active, application: { id, manifest, codeHash, state: "SUBMITTING", actor, createdAt: new Date().toISOString(),
        sealedCode: seal(code, storeId, id + ":code"), sealedBearer: seal(bearer, storeId, id + ":bearer") } };
    } catch { issue = "secret"; return old; }
  });
  return issue || !open(row.application) ? view(row, issue) : refreshPairing(remote);
}

async function saveStatus(storeId: string, id: string, result: HubStatus | { state: "INVALID" }) {
  return change(storeId, row => {
    const app = row.application;
    if (app?.id === id && open(app)) {
      if (result.state === "INVALID" && app.state !== "SUBMITTING") return row;
      if (result.state === app.state) return row;
      const active = result.state === "APPROVED" ? { id, storeKey: result.store, sealedBearer: app.sealedBearer!,
        ...(storeId === "agrotrade" ? { catalogReady: false } : {}) } : row.active;
      return { active, application: { ...app, state: result.state, sealedCode: null,
        sealedBearer: result.state === "PENDING" ? app.sealedBearer : null } };
    }
    if (row.active?.id === id && result.state === "DISCONNECTED") {
      return { active: null, application: app?.id === id ? { ...app, state: "DISCONNECTED" } : app };
    }
    return row;
  });
}

export async function refreshPairing(remote: PairingTransport = hub): Promise<PairingView> {
  const storeId = getStore().id;
  const row = await read(storeId);
  const app = open(row.application) ? row.application : null;
  const target = app ?? row.active;
  if (!target?.sealedBearer) return view(row);
  let bearer: string, code: string | null;
  try {
    bearer = unseal(target.sealedBearer, storeId, target.id + ":bearer");
    code = app?.sealedCode ? unseal(app.sealedCode, storeId, app.id + ":code") : null;
  } catch { return view(row, "secret"); }

  let result: HubStatus | { state: "INVALID" };
  try {
    const status = await remote.status(bearer);
    if (status) result = status;
    else if (app?.state === "SUBMITTING" && code) {
      const claim = await remote.claim(bearer, app.id, code, app.manifest);
      // A concurrent POST or a lost response may already have consumed the invitation.
      result = claim === "INVALID" ? (await remote.status(bearer) ?? { state: "INVALID" }) : { state: "PENDING" };
    } else result = { state: "DISCONNECTED" };
  } catch { return view(await read(storeId), "network"); }
  const updated = await saveStatus(storeId, target.id, result);
  const next = view(updated);
  if (storeId === "agrotrade" && row.active && row.active.id !== updated.active?.id) next.replacedActive = true;
  return next;
}
