import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";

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

/** Counts one attempt and says whether it is allowed. Counting comes first, so attempts sent at the same moment can't slip past. */
export function allow(db: DatabaseSync, rule: Rule, who: string, now = Date.now()): boolean {
  const { max, ms } = RULES[rule];
  db.prepare("DELETE FROM limits WHERE resets_at <= ?").run(now);
  const row = db.prepare(`INSERT INTO limits VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET count = count + 1 RETURNING count`).get(keyOf(rule, who), now + ms) as { count: number };
  return row.count <= max;
}
/** Takes back one attempt that turned out to be fine. */
export function forgive(db: DatabaseSync, rule: Rule, who: string) {
  db.prepare("UPDATE limits SET count = count - 1 WHERE key = ? AND count > 0").run(keyOf(rule, who));
}
export function clear(db: DatabaseSync, rule: Rule, who: string) {
  db.prepare("DELETE FROM limits WHERE key = ?").run(keyOf(rule, who));
}
