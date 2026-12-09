import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getStore } from "@/config/store";
import { getDb, type StoreDatabase } from "@/db";
import { staffAccounts as staff, staffEvents, storeCatalogs } from "@/db/schema";

export type CatalogRole = "admin" | "editor";
export type Identity = { role: CatalogRole; id?: string; version?: number; label: string };
type Tx = Parameters<Parameters<StoreDatabase["transaction"]>[0]>[0];
const inStore = () => eq(staff.storeId, getStore().id);
const byId = (id: string) => and(inStore(), eq(staff.id, id));
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export class StaffError extends Error {}
export const roleName = (role: CatalogRole) => role === "admin" ? "ადმინისტრატორი" : "რედაქტორი";

function details(name: string, rawEmail: string, role: string) {
  const email = rawEmail.trim().toLowerCase();
  if (!z.email().max(254).safeParse(email).success || !name.trim() || name.trim().length > 100 ||
      (role !== "admin" && role !== "editor")) throw new StaffError("გადაამოწმე სახელი, ელფოსტა და როლი.");
  return { name: name.trim(), email, role: role as CatalogRole };
}
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 << 20 },
    (error, key) => error ? reject(error) : resolve(key)));
}
async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 128) throw new StaffError("პაროლი უნდა შეიცავდეს 12–128 სიმბოლოს.");
  const salt = randomBytes(16).toString("hex");
  return ["s1", salt, (await derive(password, salt)).toString("hex")].join(":");
}
function identity(row: typeof staff.$inferSelect): Identity {
  return { id: row.id, version: row.version, role: row.role, label: row.name + " (" + row.email + ")" };
}
export async function hasStaff(db?: StoreDatabase | Tx) {
  const [row] = await (db ?? await getDb()).select({ id: staff.id }).from(staff).where(inStore()).limit(1);
  return Boolean(row);
}
export async function activeStaff(id: string, version: number, db?: StoreDatabase | Tx) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await (db ?? await getDb()).select().from(staff).where(and(byId(id),
    eq(staff.status, "active"), eq(staff.version, version)));
  return row ? identity(row) : null;
}
export async function authenticateStaff(email: string, password: string) {
  if (password.length > 128 || email.length > 254) return null;
  const db = await getDb();
  const [row] = await db.select().from(staff).where(and(inStore(), eq(staff.email, email.trim().toLowerCase()), eq(staff.status, "active")));
  const [, salt, key] = row?.passwordHash?.split(":") ?? ["s1", "0".repeat(32), "0".repeat(64)];
  const valid = timingSafeEqual(await derive(password, salt), Buffer.from(key, "hex"));
  return valid && row ? identity(row) : null;
}
async function lock(tx: Tx) {
  await tx.select({ id: storeCatalogs.storeId }).from(storeCatalogs).where(eq(storeCatalogs.storeId, getStore().id)).for("update");
}
async function lockedAdmin(tx: Tx, actor: Identity) {
  await lock(tx);
  if (!actor.id || !actor.version || (await activeStaff(actor.id, actor.version, tx))?.role !== "admin")
    throw new StaffError("მართვისთვის შედი ადმინისტრატორის ანგარიშით.");
  return actor.id;
}
function log(tx: Tx, actorId: string, targetId: string, description: string) {
  return tx.insert(staffEvents).values({ storeId: getStore().id, actorId, targetId, description });
}
export async function firstAdmin(actor: Identity, name: string, email: string, password: string) {
  if (actor.role !== "admin" || actor.id) throw new StaffError("საჭიროა საწყისი ადმინისტრატორის ანგარიში.");
  const values = details(name, email, "admin"), passwordHash = await hashPassword(password);
  return (await getDb()).transaction(async tx => {
    await lock(tx);
    if (await hasStaff(tx)) throw new StaffError("პირველი ანგარიში უკვე შექმნილია.");
    const [row] = await tx.insert(staff).values({ ...values, storeId: getStore().id, status: "active", passwordHash }).returning();
    await tx.update(storeCatalogs).set({deliveryOwner:row.id}).where(eq(storeCatalogs.storeId,getStore().id));
    await log(tx, row.id, row.id, "შექმნა პირველი ადმინისტრატორის ანგარიში");
    return identity(row);
  });
}
function invitation() {
  const token = randomBytes(32).toString("base64url");
  return { token, fields: { inviteHash: digest(token), expires: new Date(Date.now() + 48 * 3600_000) } };
}
export async function inviteStaff(actor: Identity, name: string, email: string, role: string) {
  const values = details(name, email, role);
  return (await getDb()).transaction(async tx => {
    const actorId = await lockedAdmin(tx, actor);
    const invite = invitation();
    const [row] = await tx.insert(staff).values({ ...values, storeId: getStore().id, status: "pending", ...invite.fields })
      .onConflictDoNothing().returning();
    if (!row) throw new StaffError("ამ ელფოსტაზე ანგარიში უკვე არსებობს. გამოიყენე მისი ჩანაწერი.");
    await log(tx, actorId, row.id, "მოიწვია თანამშრომელი · " + roleName(row.role));
    return invite.token;
  });
}
export async function acceptInvite(token: string, password: string) {
  if (!/^[\w-]{43}$/.test(token)) throw new StaffError("მოწვევის ბმული არასწორია.");
  const db = await getDb();
  const find = and(inStore(), eq(staff.inviteHash, digest(token)), eq(staff.status, "pending"));
  const lookup = async (q: StoreDatabase | Tx) => {
    const [row] = await q.select().from(staff).where(find);
    if (!row?.expires || row.expires.getTime() <= Date.now()) throw new StaffError("მოწვევის ვადა გავიდა ან ბმული უკვე გამოყენებულია.");
    return row;
  };
  await lookup(db);
  const passwordHash = await hashPassword(password);
  return db.transaction(async tx => {
    await lock(tx);
    const row = await lookup(tx);
    const [active] = await tx.update(staff).set({ passwordHash, inviteHash: null, expires: null, status: "active", version: row.version + 1 })
      .where(byId(row.id)).returning();
    await log(tx, row.id, row.id, "გაააქტიურა პირადი ანგარიში");
    return identity(active);
  });
}
export async function manageStaff(actor: Identity, id: string, version: number, action: string) {
  if (!z.uuid().safeParse(id).success) throw new StaffError("თანამშრომელი ვერ მოიძებნა.");
  return (await getDb()).transaction(async tx => {
    const actorId = await lockedAdmin(tx, actor);
    const [row] = await tx.select().from(staff).where(byId(id));
    if (!row || row.version !== version) throw new StaffError("ჩანაწერი შეიცვალა. განაახლე გვერდი.");
    const [catalog]=await tx.select({owner:storeCatalogs.deliveryOwner}).from(storeCatalogs).where(eq(storeCatalogs.storeId,getStore().id));
    if(catalog?.owner===id) throw new StaffError("ჯერ გადაიტანეთ მიწოდების პასუხისმგებლობა სხვა მოქმედ ადმინისტრატორზე.");
    const roleChange = action === "admin" || action === "editor";
    if ((!roleChange && action !== "disable" && action !== "invite") ||
        (roleChange && (row.status !== "active" || action === row.role)) ||
        (action === "disable" && row.status === "disabled")) throw new StaffError("ქმედება ამ ანგარიშისთვის მიუწვდომელია.");
    if (row.role === "admin" && row.status === "active") {
      const admins = await tx.select({ id: staff.id }).from(staff).where(and(inStore(), eq(staff.role, "admin"), eq(staff.status, "active")));
      if (admins.length < 2) throw new StaffError("მაღაზიას ერთი მოქმედი ადმინისტრატორი მაინც სჭირდება.");
    }
    const invite = action === "invite" ? invitation() : null;
    const fields = roleChange ? { role: action as CatalogRole } :
      { passwordHash: null, status: invite ? "pending" as const : "disabled" as const,
        inviteHash: invite?.fields.inviteHash ?? null, expires: invite?.fields.expires ?? null };
    await tx.update(staff).set({ ...fields, version: row.version + 1 }).where(byId(id));
    await log(tx, actorId, id, roleChange ? "შეცვალა როლი · " + roleName(action as CatalogRole) : invite ? "გასცა ახალი მოწვევა" : "გაუუქმა წვდომა");
    return invite?.token;
  });
}
export async function staffDirectory() {
  const db = await getDb();
  const members = await db.select({ id: staff.id, name: staff.name, email: staff.email, role: staff.role, status: staff.status,
    deliveryEmail:staff.deliveryEmail, deliveryMode:staff.deliveryMode, expires: staff.expires, version: staff.version }).from(staff).where(inStore()).orderBy(asc(staff.name));
  const events = await db.select().from(staffEvents).where(eq(staffEvents.storeId, getStore().id)).orderBy(desc(staffEvents.id)).limit(40);
  const [catalog]=await db.select({owner:storeCatalogs.deliveryOwner}).from(storeCatalogs).where(eq(storeCatalogs.storeId,getStore().id));
  return { members, events, owner:catalog?.owner, checkedAt: Date.now() };
}

export async function deliveryPreferences(actor:Identity,id:string,email:string,mode:string,transfer:boolean) {
  const address=email.trim().toLowerCase();
  const preference=z.enum(["off","exceptions","all"]).safeParse(mode);
  if (!z.uuid().safeParse(id).success || !preference.success || (address && !z.email().max(254).safeParse(address).success))
    throw new StaffError("შეამოწმეთ მისამართი და შეტყობინებების რეჟიმი.");
  await (await getDb()).transaction(async tx=>{
    const actorId=await lockedAdmin(tx,actor);
    const [member]=await tx.select().from(staff).where(byId(id)).for("update");
    if (member?.status!=="active" || (transfer && member.role!=="admin")) throw new StaffError("საჭიროა მოქმედი უფლებამოსილი ანგარიში.");
    await tx.update(staff).set({deliveryEmail:address||null,deliveryMode:preference.data}).where(byId(id));
    if (transfer) await tx.update(storeCatalogs).set({deliveryOwner:id}).where(eq(storeCatalogs.storeId,getStore().id));
    await log(tx,actorId,id,transfer?"გადასცა მიწოდების პასუხისმგებლობა":"შეცვალა მიწოდების შეტყობინებები");
  });
}
