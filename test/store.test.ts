import { beforeEach, describe, expect, it } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changePassword, createSession, createUser, deleteUser, endSession, signupsOpen, userForToken, verifyLogin } from "@/lib/accounts";
import { openDb } from "@/lib/db";
import { storeFor } from "@/lib/store";

let db: DatabaseSync, a: number, b: number;
beforeEach(async () => {
  db = openDb(":memory:");
  a = await createUser(db, { email: "a@example.test", password: "correct horse", timezone: "UTC" });
  b = await createUser(db, { email: "b@example.test", password: "battery staple", timezone: "UTC" });
});

describe("accounts", () => {
  it("checks passwords and sessions", async () => {
    expect(await verifyLogin(db, "A@example.test", "correct horse")).toBe(a);
    expect(await verifyLogin(db, "a@example.test", "wrong")).toBeNull();
    expect(await verifyLogin(db, "nobody@example.test", "decoy")).toBeNull();
    const { token } = createSession(db, a);
    expect(userForToken(db, token)?.id).toBe(a);
    expect(userForToken(db, token, Date.now() + 31 * 86_400_000)).toBeNull();
    endSession(db, token);
    expect(userForToken(db, token)).toBeNull();
  });
  it("keeps sign-ups open unless told to close them after the first account, and ends sessions on password change", async () => {
    expect(signupsOpen(db)).toBe(true);
    process.env.ALLOW_SIGNUPS = "false";
    try {
      expect(signupsOpen(openDb(":memory:"))).toBe(true);
      expect(signupsOpen(db)).toBe(false);
    } finally { delete process.env.ALLOW_SIGNUPS; }
    const { token } = createSession(db, a);
    expect(await changePassword(db, a, "nope", "new password")).toBe(false);
    expect(await changePassword(db, a, "correct horse", "new password")).toBe(true);
    expect(userForToken(db, token)).toBeNull();
  });
});

describe("one user cannot see or touch another's data", () => {
  it("isolates every table", () => {
    const A = storeFor(db, a), B = storeFor(db, b);
    A.saveDay({ date: "2026-01-01", weightKg: 90, effects: ["Nausea"], note: "x" });
    A.addVial({ peptide: "Retatrutide", vialMg: 10, waterMl: 2, mixedOn: "2026-01-01" });
    A.addDose({ peptide: "retatrutide", date: "2026-01-02", doseMg: 1, site: "" });
    A.saveProgram({ peptide: "Retatrutide", startDate: "2026-01-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }] });
    expect([B.days(), B.vials(), B.doses(), B.programs()]).toEqual([[], [], [], []]);
    B.deleteDay("2026-01-01"); B.deleteVial(A.vials()[0].id); B.deleteDose(A.doses()[0].id); B.deleteProgram(A.programs()[0].id);
    expect([A.days(), A.vials(), A.doses(), A.programs()].map((x) => x.length)).toEqual([1, 1, 1, 1]);
    expect(A.vials()[0].remainingMg).toBe(9);
  });
  it("replaces a program for the same peptide and clears an emptied day", () => {
    const A = storeFor(db, a);
    A.saveProgram({ peptide: "Retatrutide", startDate: "2026-01-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }] });
    A.saveProgram({ peptide: "retatrutide", startDate: "2026-02-01", intervalDays: 7, steps: [{ doseMg: 2, weeks: 4 }] });
    expect(A.programs()).toHaveLength(1);
    A.saveDay({ date: "2026-01-01", weightKg: 90, effects: [], note: "" });
    A.saveDay({ date: "2026-01-01", weightKg: null, effects: [], note: "" });
    expect(A.days()).toEqual([]);
  });
});

describe("deleting an account", () => {
  it("needs the right password, then removes that person only, down to the bytes on disk", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tracker-")), path = join(dir, "t.db"), db = openDb(path);
    try {
      const gone = await createUser(db, { email: "leaving@example.test", password: "correct horse", timezone: "UTC" });
      const stays = await createUser(db, { email: "staying@example.test", password: "correct horse", timezone: "UTC" });
      for (const id of [gone, stays]) {
        const s = storeFor(db, id);
        s.saveDay({ date: "2026-01-01", weightKg: 90, effects: [], note: `SECRETNOTE${id}` });
        s.saveProgram({ peptide: "Retatrutide", startDate: "2026-01-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }] });
        createSession(db, id);
      }
      expect(await deleteUser(db, gone, "wrong")).toBe(false);
      expect(storeFor(db, gone).programs()).toHaveLength(1);
      expect(await deleteUser(db, gone, "correct horse")).toBe(true);
      for (const t of ["days", "programs", "sessions"]) expect(db.prepare(`SELECT DISTINCT user_id FROM ${t}`).all().map((r) => r.user_id)).toEqual([stays]);
      expect(await verifyLogin(db, "leaving@example.test", "correct horse")).toBeNull();
      expect(await verifyLogin(db, "staying@example.test", "correct horse")).toBe(stays);
      const bytes = readdirSync(dir).map((f) => readFileSync(join(dir, f), "latin1")).join("");
      expect(bytes).toContain(`SECRETNOTE${stays}`);
      expect(bytes).not.toContain(`SECRETNOTE${gone}`);
      expect(bytes).not.toContain("leaving@example.test");
    } finally { db.close(); rmSync(dir, { recursive: true }); }
  }, 20_000);
});
