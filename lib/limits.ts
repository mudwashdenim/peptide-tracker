import { createHash } from "node:crypto";
import type { Db } from "./db";

// Counts attempts in the database, so limits survive a restart and hold across several servers.
const MIN = 60_000;
export const RULES = {
  /** One visitor guessing at one account. */
  signInPair: { max: 8, ms: 15 * MIN },
  /** One visitor trying many accounts. */
  signInVisitor: { max: 30, ms: 15 * MIN },
  /** Many visitors guessing at one account. High, so one stranger can't lock the owner out. */
  signInAccount: { max: 100, ms: 15 * MIN },
  /** Codes can't be guessed, so this only stops floods. There is no limit per account, which a stranger could use to block the owner. */
  recover: { max: 10, ms: 15 * MIN },
  password: { max: 8, ms: 15 * MIN },
  signUpVisitor: { max: 10, ms: 60 * MIN },
  signUpEveryone: { max: 100, ms: 60 * MIN },
} as const;
export type Rule = keyof typeof RULES;
/** Hashed, so the table never lists the emails or addresses people typed. */
const keyOf = (rule: Rule, who: string) => createHash("sha256").update(`${rule}|${who.toLowerCase()}`).digest("hex");

/** Counts one attempt and says whether it is allowed. Counting comes first and in one step, so attempts sent at the same moment can't slip past. */
export async function allow(db: Db, rule: Rule, who: string, now = Date.now()): Promise<boolean> {
  const { max, ms } = RULES[rule];
  const [row] = await db.all(`INSERT INTO limits VALUES ($1, 1, $2) ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN limits.resets_at <= $3 THEN 1 ELSE limits.count + 1 END,
      resets_at = CASE WHEN limits.resets_at <= $3 THEN excluded.resets_at ELSE limits.resets_at END RETURNING count`, keyOf(rule, who), now + ms, now);
  return (row.count as number) <= max;
}
/** Takes back one attempt that turned out to be fine. */
export async function forgive(db: Db, rule: Rule, who: string) {
  await db.run("UPDATE limits SET count = count - 1 WHERE key = $1 AND count > 0", keyOf(rule, who));
}
export async function clear(db: Db, rule: Rule, who: string) {
  await db.run("DELETE FROM limits WHERE key = $1", keyOf(rule, who));
}
/** Clears out what has expired. Rows another request is using are left for next time. */
export async function sweep(db: Db, now = Date.now()) {
  await db.run("DELETE FROM limits WHERE key IN (SELECT key FROM limits WHERE resets_at <= $1 FOR UPDATE SKIP LOCKED)", now);
  await db.run("DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at <= $1 FOR UPDATE SKIP LOCKED)", now);
}
