import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword, verifyLogin } from "@/lib/accounts";
import { isLocal, migrate, openDb } from "@/lib/db";
import { resetWithCode } from "@/lib/recovery";
import { storeFor } from "@/lib/store";
import { exportAccounts, fingerprints, importAccounts } from "@/lib/transfer";
import { emptyUrl } from "./postgres";

// Runs the real commands against a copy made the way the first version of the site stored things.
const OLD = `CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, timezone TEXT NOT NULL, weight_unit TEXT NOT NULL DEFAULT 'lb', goal_kg REAL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) STRICT;
CREATE TABLE days (user_id INTEGER NOT NULL, date TEXT NOT NULL, weight_kg REAL, effects TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', PRIMARY KEY (user_id, date)) STRICT;
CREATE TABLE vials (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, peptide TEXT NOT NULL, vial_mg REAL NOT NULL, water_ml REAL NOT NULL, mixed_on TEXT NOT NULL) STRICT;
CREATE TABLE doses (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, peptide TEXT NOT NULL, date TEXT NOT NULL, dose_mg REAL NOT NULL, site TEXT NOT NULL DEFAULT '', vial_id INTEGER) STRICT;
CREATE TABLE programs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, peptide TEXT NOT NULL, start_date TEXT NOT NULL, interval_days INTEGER NOT NULL, steps TEXT NOT NULL) STRICT;
CREATE TABLE recovery (user_id INTEGER PRIMARY KEY, code_hash TEXT, made_at INTEGER, free_until INTEGER NOT NULL) STRICT;`;
let dir: string, old: string, env: NodeJS.ProcessEnv;
const online = (...args: string[]) => promisify(execFile)("npx", ["tsx", "scripts/online.ts", ...args], { env }).then((r) => r.stdout, (e: { stdout: string; stderr: string }) => Promise.reject(new Error(e.stderr)));

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "tracker-")); old = join(dir, "tracker.db");
  const d = new DatabaseSync(old);
  d.exec(OLD);
  const hash = await hashPassword("correct horse");
  for (const [id, email] of [[3, "Real@example.test"], [4, "steady@demo.test"], [9, "second@example.test"]] as const) {
    d.prepare("INSERT INTO users VALUES (?,?,?,?,?,?,?)").run(id, email, hash, "America/New_York", "lb", 81.64662660000001, "2026-12-25 05:06:07");
    d.prepare("INSERT INTO days VALUES (?,?,?,?,?)").run(id, "2026-12-24", 90.26488163, "Nausea|Fatigue", "it's \"quoted\" 💉\nsecond line \\ end");
    d.prepare("INSERT INTO days VALUES (?,?,?,?,?)").run(id, "2026-12-25", null, "", "no weight");
    d.prepare("INSERT INTO vials VALUES (?,?,?,?,?,?)").run(id * 10, id, "Retatrutide", 10, 2, "2026-12-01");
    d.prepare("INSERT INTO vials VALUES (?,?,?,?,?,?)").run(id * 10 + 1, id, "Retatrutide", 20, 2, "2026-12-20");
    d.prepare("INSERT INTO doses VALUES (?,?,?,?,?,?,?)").run(id * 100, id, "Retatrutide", "2026-12-24", 2, "Thigh left", id * 10 + 1);
    d.prepare("INSERT INTO doses VALUES (?,?,?,?,?,?,?)").run(id * 100 + 1, id, "retatrutide", "2026-12-02", 1.1, "", null);
    d.prepare("INSERT INTO programs VALUES (?,?,?,?,?,?)").run(id, id, "Retatrutide", "2026-12-24", 7, '[{"doseMg":2,"weeks":4}]');
  }
  // The hash of 0000-0000-0000-0000-0000.
  d.prepare("INSERT INTO recovery VALUES (3, ?, 1, 0)").run((await import("node:crypto")).createHash("sha256").update(`recovery|${"0".repeat(20)}`).digest("hex"));
  d.close();
  env = { ...process.env, ONLINE_DATABASE_URL: await emptyUrl(), BACKUP_DIR: join(dir, "backups") };
}, 30_000);
afterAll(() => rmSync(dir, { recursive: true }));

describe("moving online", () => {
  it("copies real accounts exactly, leaves the example ones and the original alone, and never copies twice", async () => {
    const before = readFileSync(old);
    expect(await online("copy", old)).toContain("Copied and checked: 2 users, 4 days, 4 vials, 4 doses, 2 programs, 1 recovery");
    const db = openDb(env.ONLINE_DATABASE_URL!);
    expect(await verifyLogin(db, "steady@demo.test", "correct horse")).toBeNull();
    const id = (await verifyLogin(db, "real@example.test", "correct horse"))!, s = storeFor(db, id);
    expect(await s.days()).toEqual([{ date: "2026-12-24", weightKg: 90.26488163, effects: ["Nausea", "Fatigue"], note: "it's \"quoted\" 💉\nsecond line \\ end" }, { date: "2026-12-25", weightKg: null, effects: [], note: "no weight" }]);
    expect((await s.vials()).map((v) => [v.vialMg, v.remainingMg])).toEqual([[20, 18]]);
    expect((await s.programs())[0]).toMatchObject({ startDate: "2026-12-24", steps: [{ doseMg: 2, weeks: 4 }] });
    expect((await db.all("SELECT created_at FROM users WHERE id = $1", id))[0].created_at).toEqual(new Date("2026-12-25T05:06:07Z"));
    // New entries get ids that don't collide with the copied ones.
    await s.addVial({ peptide: "BPC-157", vialMg: 5, waterMl: 2, mixedOn: "2026-12-25" });
    await s.addDose({ peptide: "BPC-157", date: "2026-12-25", doseMg: 0.25, site: "" });
    const now = fingerprints(await exportAccounts(db));
    await expect(online("copy", old)).rejects.toThrow("already exist there. Nothing was copied");
    expect(fingerprints(await exportAccounts(db))).toEqual(now);
    expect(readFileSync(old).equals(before)).toBe(true);
    await db.close();
  }, 30_000);
  it("backs up, prunes only its own old files, and restores into a new database", async () => {
    await online("backup");
    const at = env.BACKUP_DIR!, [file] = readdirSync(at);
    expect(statSync(join(at, file)).mode & 0o777).toBe(0o600);
    for (const f of ["online-2020-01-01.json.gz", "before-something-20200101.db", "notes.txt"]) { writeFileSync(join(at, f), "x"); utimesSync(join(at, f), 0, 0); }
    await online("backup");
    expect(readdirSync(at).sort()).toEqual(["before-something-20200101.db", "notes.txt", file].sort());
    const url = await emptyUrl(), saved = env;
    env = { ...env, ONLINE_DATABASE_URL: url };
    expect(await online("restore", join(at, file))).toContain("Restored and checked: 2 users");
    env = saved;
    const [a, b] = [openDb(url), openDb(env.ONLINE_DATABASE_URL!)];
    expect(fingerprints(await exportAccounts(a))).toEqual(fingerprints(await exportAccounts(b)));
    const id = await verifyLogin(a, "real@example.test", "correct horse");
    expect((await storeFor(a, id!).vials()).map((v) => v.remainingMg).sort()).toEqual([18, 4.75]);
    expect(await resetWithCode(a, "real@example.test", "0000-0000-0000-0000-0000", "a new password")).toBe(id);
    await a.close(); await b.close();
  }, 40_000);
  it("changes nothing when a copy is damaged", async () => {
    const db = openDb(await emptyUrl());
    await migrate(db);
    const src = openDb(env.ONLINE_DATABASE_URL!), good = await exportAccounts(src);
    await src.close();
    await expect(importAccounts(db, { ...good, doses: good.doses.map((d) => ({ ...d, user_id: 999 })) })).rejects.toThrow("incomplete");
    expect((await exportAccounts(db)).users).toEqual([]);
    await db.close();
  });
  it("adds example accounts only to a database on this computer", async () => {
    expect([isLocal(env.ONLINE_DATABASE_URL!), isLocal("postgresql://a@localhost/x"), isLocal("postgresql://a:b@ep-x.us-east-1.aws.neon.tech/x"), isLocal("postgresql://a:b@localhost.evil.example/x")]).toEqual([true, true, false, false]);
    const run = promisify(execFile)("npx", ["tsx", "scripts/demo.ts"], { env: { ...process.env, DATABASE_URL: "postgresql://a:b@db.example.test/x" } });
    await expect(run).rejects.toThrow("only be added to a database on this computer");
  }, 20_000);
});
