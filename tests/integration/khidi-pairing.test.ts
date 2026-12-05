import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { readSettingsForAdmin, saveSettings } from "../../src/lib/settings";
import { startPairing, refreshPairing, connectionView } from "../../src/lib/khidi/pairing";
import { hub, type PairingTransport, type HubStatus } from "../../src/lib/khidi/transport";
import type { PairingManifest } from "../../src/lib/khidi/types";
import { readPublication } from "../../src/lib/catalog/published";

test("claims a Hub invitation with a durable credential, recovers lost acknowledgements and preserves the live publication", async () => {
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file",
    SESSION_SECRET: "test-only-secret-for-store-invitations", PUBLIC_BASE_URL: "https://rodo.example" });
  const code = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", nextCode = "1111-2222-3333-4444-5555-6666";
  const { settings } = await readSettingsForAdmin();
  const catalog = await readPublication();
  let decision: HubStatus | null = null;
  let sent: { bearer: string; id: string; code: string; manifest: PairingManifest } | undefined;
  const calls: string[] = [];
  const remote: PairingTransport = {
    async claim(bearer, id, invitation, manifest) {
      calls.push("POST"); sent = { bearer, id, code: invitation, manifest };
      const db = await getDb();
      const [row] = await db.select().from(schema.khidiConnections).where(eq(schema.khidiConnections.storeId, "rodo"));
      assert.equal(row.application?.id, id);
      assert.doesNotMatch(JSON.stringify(row), new RegExp(bearer + "|" + code));
      decision = { state: "PENDING" };
      throw new Error("lost response");
    },
    async status() { calls.push("GET"); return decision; }
  };
  // An administrator can deliberately clear the seeded RODO merchant profile.
  await saveSettings({ ...settings, legal: { ...settings.legal, name: null, idCode: null } });
  assert.equal((await startPairing(code, "Admin", remote)).issue, "profile");
  assert.equal(calls.length, 0);
  await saveSettings({ ...settings, legal: { ...settings.legal, name: "Fixture seller", idCode: "123456789" } });
  const attempted = await startPairing(code.toLowerCase(), "Admin", remote);
  assert.deepEqual(attempted, { connected: false, state: "SUBMITTING", issue: "network" });
  assert.match(sent!.bearer, /^sf_[0-9a-f]{12}_[0-9a-f]{48}$/);
  assert.deepEqual(sent!.manifest, { version: 1, name: "Rodo", domain: "rodo.example", mediaBaseUrl: "https://rodo.example/media/originals",
    seller: { name: "Fixture seller", taxId: "123456789" } });
  assert.deepEqual(await refreshPairing(remote), { connected: false, state: "PENDING" });
  assert.equal((await startPairing(nextCode, "Admin", remote)).issue, "busy");
  decision = { state: "APPROVED", store: "store-42" };
  assert.deepEqual(await refreshPairing(remote), { connected: true, state: "APPROVED" });
  assert.equal(calls.filter(x => x === "POST").length, 1);
  assert.deepEqual(await connectionView(), { connected: true, state: "APPROVED" });
  assert.deepEqual(await readPublication(), catalog);

  const originalBearer = sent!.bearer;
  let secondStatus: HubStatus | null = null;
  const replacement: PairingTransport = {
    async claim(bearer) { assert.notEqual(bearer, originalBearer); secondStatus = { state: "PENDING" }; return "PENDING"; },
    async status(bearer) { return bearer === originalBearer ? { state: "APPROVED", store: "store-42" } : secondStatus; }
  };
  assert.deepEqual(await startPairing(nextCode, "Admin", replacement), { connected: true, state: "PENDING" });
  secondStatus = { state: "REJECTED" };
  assert.deepEqual(await refreshPairing(replacement), { connected: true, state: "REJECTED" });
  assert.deepEqual(await refreshPairing(replacement), { connected: true, state: "REJECTED" });

  decision = null;
  const retries: Array<{ id: string; bearer: string; manifest: PairingManifest }> = [];
  const intermittent: PairingTransport = {
    async status() { return decision; },
    async claim(bearer, id, _code, manifest) {
      retries.push({ id, bearer, manifest });
      if (retries.length === 1) throw new Error("timeout before delivery");
      decision = { state: "PENDING" }; return "PENDING";
    }
  };
  const more = "F111-F222-F333-F444-F555-F666";
  await startPairing(more, "Admin", intermittent);
  await saveSettings({ ...settings, legal: { ...settings.legal, name: "Updated seller name", idCode: "123456789" } });
  await refreshPairing(intermittent);
  assert.equal(retries.length, 2); assert.deepEqual(retries[0], retries[1]);
  decision = { state: "APPROVED", store: "store-42" };
  assert.deepEqual(await refreshPairing(intermittent), { connected: true, state: "APPROVED" });
  decision = { state: "DISCONNECTED" };
  assert.deepEqual(await refreshPairing(intermittent), { connected: false, state: "DISCONNECTED" });
  const invalid: PairingTransport = { async status() { return null; }, async claim() { return "INVALID"; } };
  assert.deepEqual(await startPairing("BBBB-2222-3333-4444-5555-6666", "Admin", invalid), { connected: false, state: "INVALID" });
  process.env.STORE_ID = "standard";
  assert.deepEqual(await connectionView(), { connected: false, state: null });
});

test("uses the versioned server contract and distinguishes Hub rejection from an upstream failure", async t => {
  const replies = [
    Response.json({ state: "PENDING" }, { status: 202 }),
    Response.json({ state: "APPROVED", store: "store-abc" }),
    Response.json({ error: "UNAUTHORIZED" }, { status: 401 }),
    new Response("gateway", { status: 401 }),
  ];
  const seen: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.khidi.app/api/v1/storefront/pairing");
    assert.equal(init.redirect, "error"); assert.equal(init.cache, "no-store");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer server-only");
    seen.push(init); return replies.shift()!;
  });
  const manifest: PairingManifest = { version: 1, name: "Store", domain: "test.example", mediaBaseUrl: "https://test.example/media/originals",
    seller: { name: "Fixture seller", taxId: "123456789" } };
  assert.equal(await hub.claim("server-only", "request-id", "pairing-code", manifest), "PENDING");
  assert.equal(new Headers(seen[0].headers).get("idempotency-key"), "request-id");
  assert.deepEqual(JSON.parse(String(seen[0].body)), { code: "pairing-code", manifest });
  assert.deepEqual(await hub.status("server-only"), { state: "APPROVED", store: "store-abc" });
  assert.equal(await hub.status("server-only"), null);
  await assert.rejects(() => hub.status("server-only"));
});
