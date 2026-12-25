import { describe, expect, it } from "vitest";
import { nextFrom, parseProgram, planFromJson, samePlan } from "@/lib/program";

const plan = { peptide: "Retatrutide", startDate: "2026-03-01", intervalDays: 7, steps: [{ doseMg: 0.25, weeks: 4 }, { doseMg: 2.5, weeks: 4 }] };
describe("carried-over program", () => {
  it("survives the trip unchanged", () => {
    const back = planFromJson(JSON.stringify(plan))!;
    expect(back).toEqual(plan);
    expect(samePlan(back, plan)).toBe(true);
    expect(samePlan(back, { ...plan, startDate: "2026-03-02" })).toBe(false);
  });
  it("gets the same checks as the form", () => {
    for (const bad of ["", "null", "[]", "{}", JSON.stringify({ ...plan, startDate: "soon" }), JSON.stringify({ ...plan, intervalDays: 0 }), JSON.stringify({ ...plan, steps: [{ doseMg: -1, weeks: 4 }] }), JSON.stringify({ ...plan, steps: [] })])
      expect(planFromJson(bad)).toBeNull();
  });
  it("converts mcg", () => {
    const f = new FormData();
    for (const [k, v] of [["peptide", "BPC-157"], ["startDate", "2026-03-01"], ["intervalDays", "1"], ["unit", "mcg"], ["dose", "250"], ["weeks", "4"]]) f.append(k, v);
    expect(parseProgram(f).plan?.steps).toEqual([{ doseMg: 0.25, weeks: 4 }]);
  });
  it("only allows known destinations", () => {
    expect(nextFrom("program")).toBe("program");
    for (const x of ["//evil.example", "toString", undefined, ["log"]]) expect(nextFrom(x)).toBeUndefined();
  });
});
