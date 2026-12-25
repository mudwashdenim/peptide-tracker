import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changePassword, createSession, createUser, deleteUser, endSession, signupsOpen, userForToken, verifyLogin } from "@/lib/accounts";
import type { Db } from "@/lib/db";
import { offerCode } from "@/lib/recovery";
import { storeFor } from "@/lib/store";
import { testDb } from "./postgres";

let db: Db, a: number, b: number;
beforeEach(async () => {
  db = await testDb();
  a = (await createUser(db, { email: "a@example.test", password: "correct horse", timezone: "UTC" }))!;
  b = (await createUser(db, { email: "b@example.test", password: "battery staple", timezone: "UTC" }))!;
});
afterEach(() => db.close());

describe("accounts", () => {
  it("checks passwords and sessions", async () => {
    expect(await verifyLogin(db, "A@example.test", "correct horse")).toBe(a);
    expect(await verifyLogin(db, "a@example.test", "wrong")).toBeNull();
    expect(await verifyLogin(db, "nobody@example.test", "decoy")).toBeNull();
    const { token } = await createSession(db, a);
    expect((await userForToken(db, token))?.id).toBe(a);
    expect(await userForToken(db, token, Date.now() + 31 * 86_400_000)).toBeNull();
    await endSession(db, token);
    expect(await userForToken(db, token)).toBeNull();
  });
  it("keeps sign-ups open unless told to close them after the first account, and ends sessions on password change", async () => {
    expect(await signupsOpen(() => db)).toBe(true);
    process.env.ALLOW_SIGNUPS = "false";
    try {
      const empty = await testDb();
      expect(await signupsOpen(() => empty)).toBe(true);
      await empty.close();
      expect(await signupsOpen(() => db)).toBe(false);
    } finally { delete process.env.ALLOW_SIGNUPS; }
    const { token } = await createSession(db, a);
    expect(await changePassword(db, a, "nope", "new password")).toBe(false);
    expect(await changePassword(db, a, "correct horse", "new password")).toBe(true);
    expect(await userForToken(db, token)).toBeNull();
  });
});

describe("signing up", () => {
  it("lets only one of several identical sign-ups through, whatever the capitals", async () => {
    const made = await Promise.all(["new@example.test", "NEW@example.test", "New@Example.test"].map((email) => createUser(db, { email, password: "correct horse", timezone: "UTC" })));
    expect(made.filter((id) => id !== null)).toHaveLength(1);
  });
});

describe("one user cannot see or touch another's data", () => {
  it("isolates every table", async () => {
    const A = storeFor(db, a), B = storeFor(db, b);
    await A.saveDay({ date: "2026-01-01", weightKg: 90, effects: ["Nausea"], note: "x" });
    await A.addVial({ peptide: "Retatrutide", vialMg: 10, waterMl: 2, mixedOn: "2026-01-01" });
    await A.addDose({ peptide: "retatrutide", date: "2026-01-02", doseMg: 1, site: "" });
    await A.saveProgram({ peptide: "Retatrutide", startDate: "2026-01-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }] });
    expect(await Promise.all([B.days(), B.vials(), B.doses(), B.programs()])).toEqual([[], [], [], []]);
    await B.deleteDay("2026-01-01"); await B.deleteVial((await A.vials())[0].id); await B.deleteDose((await A.doses())[0].id); await B.deleteProgram((await A.programs())[0].id);
    expect((await Promise.all([A.days(), A.vials(), A.doses(), A.programs()])).map((x) => x.length)).toEqual([1, 1, 1, 1]);
    expect((await A.vials())[0].remainingMg).toBe(9);
  });
  it("replaces a program for the same peptide and clears an emptied day", async () => {
    const A = storeFor(db, a);
    await A.saveProgram({ peptide: "Retatrutide", startDate: "2026-01-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }] });
    await A.saveProgram({ peptide: "retatrutide", startDate: "2026-02-01", intervalDays: 7, steps: [{ doseMg: 2, weeks: 4 }] });
    expect(await A.programs()).toHaveLength(1);
    await A.saveDay({ date: "2026-01-01", weightKg: 90, effects: [], note: "" });
    await A.saveDay({ date: "2026-01-01", weightKg: null, effects: [], note: "" });
    expect(await A.days()).toEqual([]);
  });
  it("treats a made-up id as no entry, and never as an error", async () => {
    const A = storeFor(db, a);
    await A.addVial({ peptide: "Retatrutide", vialMg: 10, waterMl: 2, mixedOn: "2026-01-01" });
    for (const id of [NaN, Infinity, 1.5, 1e300, -1]) { await A.deleteVial(id); await A.deleteDose(id); await A.deleteProgram(id); }
    expect(await A.vials()).toHaveLength(1);
  });
  it("keeps numbers exactly and leaves dates as they were typed", async () => {
    const A = storeFor(db, a);
    await A.saveDay({ date: "2028-02-29", weightKg: 90.26488163, effects: ["Nausea", "Fatigue"], note: "Rétatrutide 减 💉\nsecond line" });
    await A.addVial({ peptide: "BPC-157", vialMg: 0.1 + 0.2, waterMl: 1 / 3, mixedOn: "2028-02-29" });
    expect(await A.days()).toEqual([{ date: "2028-02-29", weightKg: 90.26488163, effects: ["Nausea", "Fatigue"], note: "Rétatrutide 减 💉\nsecond line" }]);
    expect((await A.vials())[0]).toMatchObject({ vialMg: 0.1 + 0.2, waterMl: 1 / 3, remainingMg: 0.1 + 0.2 });
  });
});

describe("deleting an account", () => {
  it("needs the right password, then removes that person only", async () => {
    for (const id of [a, b]) {
      const s = storeFor(db, id);
      await s.saveDay({ date: "2026-01-01", weightKg: 90, effects: [], note: "x" });
      await s.saveProgram({ peptide: "Retatrutide", startDate: "2026-01-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }] });
      await s.addVial({ peptide: "Retatrutide", vialMg: 10, waterMl: 2, mixedOn: "2026-01-01" });
      await s.addDose({ peptide: "Retatrutide", date: "2026-01-02", doseMg: 1, site: "" });
      await createSession(db, id); await offerCode(db, id);
    }
    expect(await deleteUser(db, a, "wrong")).toBe(false);
    expect(await storeFor(db, a).programs()).toHaveLength(1);
    expect(await deleteUser(db, a, "correct horse")).toBe(true);
    for (const t of ["days", "vials", "doses", "programs", "sessions", "recovery"]) expect(await db.all(`SELECT user_id FROM ${t}`), t).toEqual([{ user_id: b }]);
    expect(await verifyLogin(db, "a@example.test", "correct horse")).toBeNull();
    expect(await verifyLogin(db, "b@example.test", "battery staple")).toBe(b);
  });
});
