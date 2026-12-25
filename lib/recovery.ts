import type { DatabaseSync } from "node:sqlite";
import { createHash, randomInt } from "node:crypto";
import { checkPassword, hashPassword } from "./accounts";

// A recovery code sets a new password without email. It works once, and only its hash is kept.
// 20 letters and digits is 100 bits, far beyond guessing, so a plain hash is enough.
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const FREE_MS = 15 * 60_000;

/** Forgives lower case, spaces, missing dashes, and letters that look like digits. */
export const tidyCode = (s: string) => s.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
const digest = (code: string) => createHash("sha256").update(`recovery|${tidyCode(code)}`).digest("hex");

/** Right after signing up or resetting, a first code can be made without typing the password again. */
export function offerCode(db: DatabaseSync, userId: number, now = Date.now()) {
  db.prepare("INSERT INTO recovery VALUES (?, NULL, NULL, ?) ON CONFLICT (user_id) DO UPDATE SET code_hash = NULL, made_at = NULL, free_until = excluded.free_until").run(userId, now + FREE_MS);
}
export function codeStatus(db: DatabaseSync, userId: number, now = Date.now()): { madeAt: number | null; needsPassword: boolean } {
  const r = db.prepare("SELECT code_hash, made_at, free_until FROM recovery WHERE user_id = ?").get(userId) as { code_hash: string | null; made_at: number | null; free_until: number } | undefined;
  return { madeAt: r?.made_at ?? null, needsPassword: !r || r.code_hash !== null || r.free_until <= now };
}
/** Returns a new code and ends the old one, or null if the password is wrong. */
export async function makeCode(db: DatabaseSync, userId: number, password: string, now = Date.now()): Promise<string | null> {
  if (codeStatus(db, userId, now).needsPassword) {
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId) as { password_hash: string } | undefined;
    if (!row || !(await checkPassword(password, row.password_hash))) return null;
  }
  const code = Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")).join("-");
  db.prepare("INSERT INTO recovery VALUES (?, ?, ?, 0) ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, made_at = excluded.made_at, free_until = 0").run(userId, digest(code), now);
  return code;
}
/** Swaps a code for a new password and signs out every device. Returns the user id, or null if the email and code don't match. */
export async function resetWithCode(db: DatabaseSync, email: string, code: string, next: string): Promise<number | null> {
  const hash = digest(code);
  const row = db.prepare("SELECT u.id FROM users u JOIN recovery r ON r.user_id = u.id WHERE u.email = ? AND r.code_hash = ?").get(email, hash) as { id: number } | undefined;
  if (!row) return null;
  const password = await hashPassword(next);
  // Using up the code is the deciding step, so two tries at the same moment can't both succeed.
  if (db.prepare("UPDATE recovery SET code_hash = NULL, made_at = NULL WHERE user_id = ? AND code_hash = ?").run(row.id, hash).changes !== 1) return null;
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(password, row.id);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.id);
  offerCode(db, row.id);
  return row.id;
}
