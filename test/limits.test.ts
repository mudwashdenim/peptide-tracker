import { describe, expect, it } from "vitest";
import { createUser, tooBusy, verifyLogin } from "@/lib/accounts";
import { openDb } from "@/lib/db";
import { allow, clear, forgive, RULES } from "@/lib/limits";
import { oneLine, parseProgram, planFromJson } from "@/lib/program";
import { reminderCalendar } from "@/lib/ics";

describe("attempt limits", () => {
  it("allows the set number, then refuses until the time is up", () => {
    const db = openDb(":memory:"), { max, ms } = RULES.signInPair;
    const tries = Array.from({ length: max + 3 }, () => allow(db, "signInPair", "x", 1000));
    expect(tries.filter(Boolean)).toHaveLength(max);
    expect(allow(db, "signInPair", "X", 1000 + ms - 1)).toBe(false); // trying again doesn't extend or escape it
    expect(allow(db, "signInPair", "x", 1000 + ms)).toBe(true);
  });
  it("keeps people and rules apart, and stores no names", () => {
    const db = openDb(":memory:");
    for (let i = 0; i < 20; i++) allow(db, "password", "7");
    expect(allow(db, "password", "7")).toBe(false);
    expect(allow(db, "password", "8")).toBe(true);
    expect(allow(db, "signInPair", "7")).toBe(true);
    clear(db, "password", "7");
    expect(allow(db, "password", "7")).toBe(true);
    allow(db, "signInAccount", "someone@example.test"); forgive(db, "signInAccount", "someone@example.test");
    expect(JSON.stringify(db.prepare("SELECT * FROM limits").all())).not.toContain("example");
  });
  it("runs many password checks in turn and gets every answer right", async () => {
    const db = openDb(":memory:"), id = await createUser(db, { email: "a@example.test", password: "correct horse", timezone: "UTC" });
    const all = Array.from({ length: 12 }, (_, i) => verifyLogin(db, "a@example.test", i % 3 ? "wrong" : "correct horse"));
    expect(await Promise.all(all)).toEqual(Array.from({ length: 12 }, (_, i) => (i % 3 ? null : id)));
    expect(tooBusy()).toBe(false);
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
