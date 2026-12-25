import { describe, expect, it } from "vitest";
import { buildSchedule, matchSchedule, rampSteps } from "@/lib/schedule";
import { addDays, isDate, todayIn, weekOf } from "@/lib/dates";
import { reminderCalendar } from "@/lib/ics";

const plan = { startDate: "2026-03-01", intervalDays: 7, steps: [{ doseMg: 1, weeks: 4 }, { doseMg: 2, weeks: 4 }] };

describe("schedule", () => {
  it("raises the dose on the right day, across a clock change", () => {
    const s = buildSchedule(plan);
    expect(s).toHaveLength(8);
    expect(s[3]).toMatchObject({ date: "2026-03-22", doseMg: 1 });
    expect(s[4]).toMatchObject({ date: "2026-03-29", doseMg: 2 });
  });
  it("handles intervals that do not line up with weeks", () => {
    const s = buildSchedule({ startDate: "2026-01-01", intervalDays: 10, steps: [{ doseMg: 1, weeks: 1 }, { doseMg: 2, weeks: 1 }, { doseMg: 3, weeks: 1 }] });
    // Days 0, 10 and 20 fall in weeks 1, 2 and 3.
    expect(s.map((d) => [d.date, d.doseMg])).toEqual([["2026-01-01", 1], ["2026-01-11", 2], ["2026-01-21", 3]]);
  });
  it("counts a day-late dose, and flags a missed one", () => {
    const m = matchSchedule(buildSchedule(plan), [{ date: "2026-03-02", doseMg: 1 }], 7, "2026-03-15");
    expect(m.slice(0, 4).map((x) => x.status)).toEqual(["taken", "missed", "due", "upcoming"]);
  });
  it("counts a dose taken a day early, so it is never offered twice", () => {
    const m = matchSchedule(buildSchedule(plan), [{ date: "2026-03-07", doseMg: 1 }], 7, "2026-03-07");
    expect(m[1]).toMatchObject({ date: "2026-03-08", status: "taken", takenOn: "2026-03-07" });
  });
  it("never uses one logged dose for two planned days", () => {
    const daily = buildSchedule({ startDate: "2026-03-01", intervalDays: 1, steps: [{ doseMg: 1, weeks: 1 }] });
    const m = matchSchedule(daily, [{ date: "2026-03-02", doseMg: 1 }], 1, "2026-03-03");
    expect(m.filter((x) => x.status === "taken")).toHaveLength(1);
  });
  it("builds a ramp that stops at the ceiling", () => {
    expect(rampSteps(1, 2, 6, 4).map((s) => s.doseMg)).toEqual([1, 3, 5, 6]);
    expect(rampSteps(0.1, 0.1, 0.3, 2).map((s) => s.doseMg)).toEqual([0.1, 0.2, 0.3]);
    expect(rampSteps(5, 1, 2, 4)).toEqual([]);
  });
});

describe("dates", () => {
  it("uses the user's timezone for today", () => {
    const now = new Date("2026-12-25T06:00:00Z");
    expect(todayIn("America/Los_Angeles", now)).toBe("2026-12-24");
    expect(todayIn("Asia/Tokyo", now)).toBe("2026-12-25");
  });
  it("runs weeks Monday to Sunday", () => {
    expect(weekOf("2026-12-25")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(weekOf("2026-12-27")[0]).toBe("2026-12-21");
    expect(weekOf("2026-12-28")[0]).toBe("2026-12-28");
  });
  it("rejects impossible dates", () => {
    expect(isDate("2026-02-30")).toBe(false);
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("calendar file", () => {
  const base = { programId: 1, peptide: "A;B", doses: [{ date: "2026-03-01", doseMg: 1, step: 0 }], time: "09:30" };
  it("has an alarm at local time", () => {
    const ics = reminderCalendar({ ...base, discreet: false });
    expect(ics).toContain("DTSTART:20260301T093000\r\n");
    expect(ics).toContain("SUMMARY:Dose day: A\\;B 1 mg");
    expect(ics).toContain("TRIGGER:PT0M");
  });
  it("can hide what it is for", () => expect(reminderCalendar({ ...base, discreet: true })).not.toContain("A\\;B"));
});
