// Run in an isolated checkout: a production build bakes its presentation into the shell.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const base = "http://127.0.0.1:3426";
const env = {
  ...process.env, STORE_ID: "agrotrade", STOREFRONT_PRESENTATION: "agrotrade",
  REVIEW_MODE: "1", NEXT_TELEMETRY_DISABLED: "1", PUBLIC_BASE_URL: base,
  DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file", CATALOG_PATH: "data/catalog.json",
  EMAIL_TRANSPORT: "off", SMS_PROVIDER: "off", PAYMENTS_MODE: "off",
  ADMIN_PASSWORD: randomUUID(), SESSION_SECRET: randomUUID(), CRON_TOKEN: randomUUID(),
};
const next = "node_modules/next/dist/bin/next";
const run = (...args) => execFileSync(process.execPath, args, { env, stdio: "inherit" });
execFileSync("bash", ["-n", "deploy/agrotrade-preview.sh"], { stdio: "inherit" });
run(next, "build");
const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", "3426"], { env, stdio: "inherit" });
const stopped = once(server, "exit");
try {
  let health;
  for (let i = 0; i < 90 && server.exitCode === null; i++) {
    health = await fetch(base + "/api/health").then(r => r.json()).catch(() => null);
    if (health?.ok) break;
    await delay(500);
  }
  assert.equal(health?.presentation, "agrotrade");
  run("scripts/test-agrotrade-photos.mjs", base);
  run("scripts/test-agrotrade-home.mjs", base);
} finally {
  server.kill("SIGTERM");
  await stopped;
}
