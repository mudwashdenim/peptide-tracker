import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import type { Db } from "./db";
import type { WeightUnit } from "./analysis";
import type { User } from "./store";

const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const SESSION_DAYS = 30;
// Each password check needs 128 MB for a moment, so only two run at once and the rest wait their turn.
let running = 0;
const waiting: (() => void)[] = [];
export const tooBusy = () => waiting.length >= 40;
async function scrypt(pw: string, salt: Buffer, o: ScryptOptions): Promise<Buffer> {
  if (running >= 2) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try { return await new Promise<Buffer>((res, rej) => scryptCb(pw, salt, 32, o, (e, k) => (e ? rej(e) : res(k)))); }
  finally { const next = waiting.shift(); if (next) next(); else running--; }
}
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
export async function signupsOpen(db: () => Db): Promise<boolean> {
  return process.env.ALLOW_SIGNUPS !== "false" || !(await db().all("SELECT 1 FROM users WHERE email NOT LIKE '%@demo.test' LIMIT 1")).length;
}
/** Returns the new id, or null if the email is taken. */
export async function createUser(db: Db, u: { email: string; password: string; timezone: string }): Promise<number | null> {
  const hash = await hashPassword(u.password);
  const [row] = await db.all("INSERT INTO users (email, password_hash, timezone) VALUES ($1,$2,$3) ON CONFLICT (lower(email)) DO NOTHING RETURNING id", u.email, hash, u.timezone);
  return row ? (row.id as number) : null;
}

const hashFor = async (db: Db, userId: number) => (await db.all("SELECT password_hash FROM users WHERE id = $1", userId))[0]?.password_hash as string | undefined;
let decoy: Promise<string> | undefined;
/** Returns the user id, or null. Does the same work for an unknown email, so timing does not reveal who has an account. */
export async function verifyLogin(db: Db, email: string, password: string): Promise<number | null> {
  const [row] = await db.all("SELECT id, password_hash FROM users WHERE lower(email) = lower($1)", email);
  const ok = await checkPassword(password, (row?.password_hash as string | undefined) ?? (await (decoy ??= hashPassword("decoy"))));
  return ok && row ? (row.id as number) : null;
}
/** Checks the password of someone already signed in. */
export async function passwordIs(db: Db, userId: number, password: string): Promise<boolean> {
  const hash = await hashFor(db, userId);
  return hash !== undefined && checkPassword(password, hash);
}
/** Saves a new password and signs out every device. */
export async function setPassword(db: Db, userId: number, hash: string) {
  await db.run("UPDATE users SET password_hash = $1 WHERE id = $2", hash, userId);
  await db.run("DELETE FROM sessions WHERE user_id = $1", userId);
}
export async function changePassword(db: Db, userId: number, current: string, next: string): Promise<boolean> {
  if (!(await passwordIs(db, userId, current))) return false;
  const hash = await hashPassword(next);
  await db.transaction((tx) => setPassword(tx, userId, hash));
  return true;
}

/** Removes the account and, through the foreign keys, everything entered in it. */
export async function deleteUser(db: Db, userId: number, password: string): Promise<boolean> {
  return (await passwordIs(db, userId, password)) && (await db.run("DELETE FROM users WHERE id = $1", userId)) === 1;
}

/** The browser gets the token. The database only keeps its hash. */
export async function createSession(db: Db, userId: number, now = Date.now()): Promise<{ token: string; expires: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now + SESSION_DAYS * 86_400_000);
  await db.run("INSERT INTO sessions VALUES ($1,$2,$3)", digest(token), userId, expires.getTime());
  return { token, expires };
}
export async function endSession(db: Db, token: string) {
  await db.run("DELETE FROM sessions WHERE token_hash = $1", digest(token));
}
export async function userForToken(db: Db, token: string, now = Date.now()): Promise<User | null> {
  const [r] = await db.all(`SELECT u.id, u.email, u.timezone, u.weight_unit, u.goal_kg FROM sessions s JOIN users u ON u.id = s.user_id
                            WHERE s.token_hash = $1 AND s.expires_at > $2`, digest(token), now);
  return r ? { id: r.id as number, email: r.email as string, timezone: r.timezone as string, weightUnit: r.weight_unit as WeightUnit, goalKg: r.goal_kg as number | null } : null;
}
