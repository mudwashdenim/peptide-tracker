import { createHash } from "node:crypto";
import type { Db, Row } from "./db";

// Copies whole accounts between databases, for backups and for moving to a new host.
// Sign-ins and attempt counts are left out: they expire by themselves.
export const TABLES = ["users", "days", "vials", "doses", "programs", "recovery"] as const;
export type Accounts = Record<(typeof TABLES)[number], Row[]>;
const COLUMNS = {
  users: "id bigint, email text, password_hash text, timezone text, weight_unit text, goal_kg float8, created_at timestamptz",
  days: "user_id bigint, date text, weight_kg float8, effects text, note text",
  vials: "id bigint, user_id bigint, peptide text, vial_mg float8, water_ml float8, mixed_on text",
  doses: "id bigint, user_id bigint, peptide text, date text, dose_mg float8, site text, vial_id bigint",
  programs: "id bigint, user_id bigint, peptide text, start_date text, interval_days int, steps text",
  recovery: "user_id bigint, code_hash text, made_at bigint, free_until bigint",
} satisfies Record<keyof Accounts, string>;
const names = (table: keyof Accounts) => COLUMNS[table].split(", ").map((c) => c.split(" ")[0]);

/** Everything as it was at one moment, even while people are using the site. */
export async function exportAccounts(db: Db): Promise<Accounts> {
  return db.transaction(async (tx) => {
    await tx.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const out = {} as Accounts;
    for (const t of TABLES) out[t] = await tx.all(`SELECT ${names(t).map((c) => (c === "created_at" ? "to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS created_at" : c)).join(", ")} FROM ${t} ORDER BY 1, 2`);
    return out;
  });
}
/**
 * Adds accounts to a database, all or none. Refuses if any of their emails is already there, so nothing is ever replaced.
 * Everything gets new ids, because the old ones may be in use.
 */
export async function importAccounts(db: Db, a: Accounts): Promise<void> {
  await db.transaction(async (tx) => {
    const taken = await tx.all("SELECT 1 FROM users WHERE lower(email) IN (SELECT lower(x) FROM jsonb_array_elements_text($1::jsonb) x)", JSON.stringify(a.users.map((u) => u.email)));
    if (taken.length) throw new Error(`${taken.length} of these accounts already exist there. Nothing was copied.`);
    const nextIds = async (table: "users" | "vials", rows: Row[]) => {
      const ids = await tx.all(`SELECT nextval(pg_get_serial_sequence('${table}', 'id')) AS id FROM generate_series(1, $1::int)`, rows.length);
      return new Map(rows.map((r, i) => [r.id, ids[i].id]));
    };
    const user = await nextIds("users", a.users), vial = await nextIds("vials", a.vials);
    const known = <K, V>(map: Map<K, V>, key: K) => { if (!map.has(key)) throw new Error("The copy is incomplete: an entry has no owner."); return map.get(key)!; };
    const add = async (table: keyof Accounts, rows: Row[], columns: string[]) => {
      const sent = await tx.run(`INSERT INTO ${table} (${columns.join(", ")}) SELECT ${columns.join(", ")} FROM jsonb_to_recordset($1::jsonb) AS r(${COLUMNS[table]})${columns.includes("id") ? "" : names(table).includes("id") ? " ORDER BY id" : ""}`, JSON.stringify(rows));
      if (sent !== rows.length) throw new Error(`Only ${sent} of ${rows.length} ${table} arrived. Nothing was copied.`);
    };
    const own = (r: Row) => ({ ...r, user_id: known(user, r.user_id) });
    await add("users", a.users.map((r) => ({ ...r, id: known(user, r.id) })), names("users"));
    await add("days", a.days.map(own), names("days"));
    await add("vials", a.vials.map((r) => ({ ...own(r), id: known(vial, r.id) })), names("vials"));
    await add("doses", a.doses.map((r) => ({ ...own(r), vial_id: r.vial_id === null ? null : known(vial, r.vial_id) })), names("doses").slice(1));
    await add("programs", a.programs.map(own), names("programs").slice(1));
    await add("recovery", a.recovery.map(own), names("recovery"));
  });
}
/** A fingerprint of each account's entries that ignores ids, to prove a copy matches. */
export function fingerprints(a: Accounts): Map<string, string> {
  const vials = new Map(a.vials.map((v) => [v.id, v]));
  const plain = (r: Row) => Object.entries(r).filter(([k]) => !["id", "user_id", "vial_id"].includes(k)).map(([k, v]) => [k, k === "created_at" ? Date.parse(String(v)) : v]);
  return new Map(a.users.map((u) => {
    const parts = TABLES.map((t) => a[t].filter((r) => (t === "users" ? r.id : r.user_id) === u.id)
      .map((r) => JSON.stringify([plain(r), t === "doses" && r.vial_id !== null ? plain(vials.get(r.vial_id)!) : null])).sort());
    return [String(u.email).toLowerCase(), createHash("sha256").update(JSON.stringify(parts)).digest("hex")];
  }));
}
export const count = (a: Accounts) => TABLES.map((t) => `${a[t].length} ${t}`).join(", ");
