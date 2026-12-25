import { randomBytes } from "node:crypto";
import { startPostgres, stopPostgres } from "../scripts/local-postgres";
import { migrate, openDb, type Db } from "../lib/db";
const DIR = ".sit/unit-pg";
/** Vitest runs this once: a throwaway Postgres for all the unit tests. */
export default function setup() {
  process.env.TEST_DATABASE_URL = startPostgres(DIR, { fresh: true });
  return () => stopPostgres(DIR);
}
const at = (name: string) => { const u = new URL(process.env.TEST_DATABASE_URL!); u.pathname = `/${name}`; return u.href; };
/** An empty database of its own. */
export async function emptyUrl(): Promise<string> {
  const name = `t_${randomBytes(6).toString("hex")}`, admin = openDb(at("postgres"));
  try { await admin.run(`CREATE DATABASE ${name}`); } finally { await admin.close(); }
  return at(name);
}
export async function testDb(): Promise<Db> {
  const db = openDb(await emptyUrl());
  await migrate(db);
  return db;
}
