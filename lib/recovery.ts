import { createHash, randomInt } from "node:crypto";
import { hashPassword, passwordIs, setPassword } from "./accounts";
import type { Db } from "./db";

// A recovery code sets a new password without email. It works once, and only its hash is kept.
// 20 letters and digits is 100 bits, far beyond guessing, so a plain hash is enough.
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const FREE_MS = 15 * 60_000;

/** Forgives lower case, spaces, missing dashes, and letters that look like digits. */
export const tidyCode = (s: string) => s.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
const digest = (code: string) => createHash("sha256").update(`recovery|${tidyCode(code)}`).digest("hex");

/** Right after signing up or resetting, a first code can be made without typing the password again. */
export async function offerCode(db: Db, userId: number, now = Date.now()) {
  await db.run("INSERT INTO recovery VALUES ($1, NULL, NULL, $2) ON CONFLICT (user_id) DO UPDATE SET code_hash = NULL, made_at = NULL, free_until = excluded.free_until", userId, now + FREE_MS);
}
export async function codeStatus(db: Db, userId: number, now = Date.now()): Promise<{ madeAt: number | null; needsPassword: boolean }> {
  const [r] = await db.all("SELECT code_hash, made_at, free_until FROM recovery WHERE user_id = $1", userId);
  return { madeAt: (r?.made_at as number | null) ?? null, needsPassword: !r || r.code_hash !== null || (r.free_until as number) <= now };
}
/** Returns a new code and ends the old one, or null if the password is wrong. */
export async function makeCode(db: Db, userId: number, password: string, now = Date.now()): Promise<string | null> {
  if ((await codeStatus(db, userId, now)).needsPassword && !(await passwordIs(db, userId, password))) return null;
  const code = Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")).join("-");
  await db.run("INSERT INTO recovery VALUES ($1, $2, $3, 0) ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, made_at = excluded.made_at, free_until = 0", userId, digest(code), now);
  return code;
}
/** Swaps a code for a new password and signs out every device. Returns the user id, or null if the email and code don't match. */
export async function resetWithCode(db: Db, email: string, code: string, next: string): Promise<number | null> {
  const hash = digest(code);
  const [row] = await db.all("SELECT u.id FROM users u JOIN recovery r ON r.user_id = u.id WHERE lower(u.email) = lower($1) AND r.code_hash = $2", email, hash);
  if (!row) return null;
  const id = row.id as number, password = await hashPassword(next);
  return db.transaction(async (tx) => {
    // Using up the code is the deciding step, so two tries at the same moment can't both succeed.
    if ((await tx.run("UPDATE recovery SET code_hash = NULL, made_at = NULL WHERE user_id = $1 AND code_hash = $2", id, hash)) !== 1) return null;
    await setPassword(tx, id, password);
    await offerCode(tx, id);
    return id;
  });
}
