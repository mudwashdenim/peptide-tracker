import type { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import type { WeightUnit } from "./analysis";
import type { User } from "./store";

const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const SESSION_DAYS = 30;
const scrypt = (pw: string, salt: Buffer, o: ScryptOptions) =>
  new Promise<Buffer>((res, rej) => scryptCb(pw, salt, 32, o, (e, k) => (e ? rej(e) : res(k))));
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scrypt(pw, salt, COST)).toString("hex")}`;
}
export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":").map((h) => Buffer.from(h, "hex"));
  return timingSafeEqual(await scrypt(pw, salt, COST), key);
}

/** Open to anyone who can reach the site. With ALLOW_SIGNUPS=false, open only until the first real account exists. */
export function signupsOpen(db: DatabaseSync): boolean {
  return process.env.ALLOW_SIGNUPS !== "false" || !db.prepare("SELECT 1 FROM users WHERE email NOT LIKE '%@demo.test' LIMIT 1").get();
}
export async function createUser(db: DatabaseSync, u: { email: string; password: string; timezone: string }): Promise<number> {
  const hash = await hashPassword(u.password);
  return Number(db.prepare("INSERT INTO users (email, password_hash, timezone) VALUES (?,?,?)").run(u.email, hash, u.timezone).lastInsertRowid);
}

let decoy: Promise<string> | undefined;
/** Returns the user id, or null. Does the same work for an unknown email, so timing does not reveal who has an account. */
export async function verifyLogin(db: DatabaseSync, email: string, password: string): Promise<number | null> {
  const row = db.prepare("SELECT id, password_hash FROM users WHERE email = ?").get(email) as { id: number; password_hash: string } | undefined;
  const ok = await checkPassword(password, row?.password_hash ?? (await (decoy ??= hashPassword("decoy"))));
  return ok && row ? row.id : null;
}
export async function changePassword(db: DatabaseSync, userId: number, current: string, next: string): Promise<boolean> {
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId) as { password_hash: string };
  if (!(await checkPassword(current, row.password_hash))) return false;
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(next), userId);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  return true;
}

/** The browser gets the token. The database only keeps its hash. */
export function createSession(db: DatabaseSync, userId: number, now = Date.now()): { token: string; expires: Date } {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now + SESSION_DAYS * 86_400_000);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now);
  db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(digest(token), userId, expires.getTime());
  return { token, expires };
}
export function endSession(db: DatabaseSync, token: string) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(token));
}
export function userForToken(db: DatabaseSync, token: string, now = Date.now()): User | null {
  const r = db.prepare(`SELECT u.id, u.email, u.timezone, u.weight_unit, u.goal_kg FROM sessions s JOIN users u ON u.id = s.user_id
                        WHERE s.token_hash = ? AND s.expires_at > ?`).get(digest(token), now) as
    { id: number; email: string; timezone: string; weight_unit: WeightUnit; goal_kg: number | null } | undefined;
  return r ? { id: r.id, email: r.email, timezone: r.timezone, weightUnit: r.weight_unit, goalKg: r.goal_kg } : null;
}

// Slows password guessing. Kept in memory, which is enough for one server.
const failures = new Map<string, { count: number; until: number }>();
export function loginBlocked(email: string, now = Date.now()): boolean {
  const f = failures.get(email.toLowerCase());
  return !!f && f.count >= 8 && f.until > now;
}
export function recordLogin(email: string, ok: boolean, now = Date.now()) {
  const k = email.toLowerCase();
  if (ok) return void failures.delete(k);
  if (failures.size > 10_000) failures.clear();
  const f = failures.get(k);
  failures.set(k, { count: f && f.until > now ? f.count + 1 : 1, until: now + 15 * 60_000 });
}
