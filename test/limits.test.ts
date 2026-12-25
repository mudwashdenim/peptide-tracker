import { describe, expect, it } from "vitest";
import { createUser, tooBusy, verifyLogin } from "@/lib/accounts";
import { createSession, userForToken } from "@/lib/accounts";
import { allow, clear, forgive, RULES, sweep } from "@/lib/limits";
import { oneLine, parseProgram, planFromJson } from "@/lib/program";
import { reminderCalendar } from "@/lib/ics";
import { testDb } from "./postgres";

describe("attempt limits", () => {
  it("allows the set number even when all arrive at once, then refuses until the time is up", async () => {
    const db = await testDb(), { max, ms } = RULES.signInPair;
    const tries = await Promise.all(Array.from({ length: max + 30 }, () => allow(db, "signInPair", "x", 1000)));
    expect(tries.filter(Boolean)).toHaveLength(max);
    expect(await allow(db, "signInPair", "X", 1000 + ms - 1)).toBe(false); // trying again doesn't extend or escape it
    expect(await allow(db, "signInPair", "x", 1000 + ms)).toBe(true);
    await db.close();
  });
  it("keeps people and rules apart, and stores no names", async () => {
    const db = await testDb();
    for (let i = 0; i < 20; i++) await allow(db, "password", "7");
    expect(await allow(db, "password", "7")).toBe(false);
    expect(await allow(db, "password", "8")).toBe(true);
    expect(await allow(db, "signInPair", "7")).toBe(true);
    await clear(db, "password", "7");
    expect(await allow(db, "password", "7")).toBe(true);
    await allow(db, "signInAccount", "someone@example.test"); await forgive(db, "signInAccount", "someone@example.test");
    expect(JSON.stringify(await db.all("SELECT * FROM limits"))).not.toContain("example");
    await db.close();
  });
  it("sweeps out only what has expired", async () => {
    const db = await testDb(), id = (await createUser(db, { email: "a@example.test", password: "correct horse", timezone: "UTC" }))!, now = Date.now();
    await allow(db, "password", "old", 0); await allow(db, "password", "new", now);
    const old = await createSession(db, id, 0), fresh = await createSession(db, id, now);
    await Promise.all([sweep(db, now), sweep(db, now), sweep(db, now)]);
    expect(await db.all("SELECT count(*) AS n FROM limits")).toEqual([{ n: 1 }]);
    expect(await userForToken(db, old.token)).toBeNull();
    expect((await userForToken(db, fresh.token))?.id).toBe(id);
    await db.close();
  });
  it("runs many password checks in turn and gets every answer right", async () => {
    const db = await testDb(), id = await createUser(db, { email: "a@example.test", password: "correct horse", timezone: "UTC" });
    const all = Array.from({ length: 12 }, (_, i) => verifyLogin(db, "a@example.test", i % 3 ? "wrong" : "correct horse"));
    expect(await Promise.all(all)).toEqual(Array.from({ length: 12 }, (_, i) => (i % 3 ? null : id)));
    expect(tooBusy()).toBe(false);
    await db.close();
  }, 20_000);
});

describe("hostile text and sizes", () => {
  it("keeps names to one plain line", () => {
    expect(oneLine("Reta\r\nSUMMARY:x\u0000\u202Egnp", 40)).toBe("Reta SUMMARY:x gnp");
    expect(oneLine("  Rétatrutide 减 💉 ", 40)).toBe("Rétatrutide 减 💉");
  });
  it("can't have lines slipped into the calendar", () => {
    for (const br of ["\r", "\n", "\r\n"]) {
      const ics = reminderCalendar({ programId: 1, peptide: `X${br}ATTENDEE:evil`, doses: [{ date: "2026-01-01", doseMg: 1, step: 0 }], time: "09:00", discreet: false });
      expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
      expect(ics).not.toMatch(/^ATTENDEE/m);
    }
  });
  it("refuses programs no one could mean", () => {
    const ok = { peptide: "A", startDate: "2026-01-01", intervalDays: 1, steps: [{ doseMg: 1, weeks: 52 }] };
    expect(planFromJson(JSON.stringify(ok))).toEqual(ok);
    for (const bad of [{ startDate: "9999-12-20" }, { startDate: "0026-01-01" }, { steps: [{ doseMg: 1e300, weeks: 1 }] }, { steps: [{ doseMg: 1000.1, weeks: 1 }] }, { steps: Array(4).fill({ doseMg: 1, weeks: 52 }) }, { intervalDays: 1.5 }, { steps: Array(53).fill({ doseMg: 1, weeks: 1 }) }])
      expect(planFromJson(JSON.stringify({ ...ok, ...bad }))).toBeNull();
    expect(parseProgram(new FormData()).error).toBeTruthy();
  });
});
