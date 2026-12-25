import { describe, expect, it } from "vitest";
import { fromKg, lossByDose, toKg, weightTrend } from "@/lib/analysis";
import { addDays } from "@/lib/dates";

const weekly = (start: string, n: number, doseMg: number) => Array.from({ length: n }, (_, i) => ({ date: addDays(start, i * 7), doseMg }));

describe("loss by dose", () => {
  it("recovers a known rate for each dose", () => {
    // 0.5 kg/week for 4 weeks, then 1 kg/week for 4 weeks.
    const weights = Array.from({ length: 57 }, (_, d) => ({ date: addDays("2026-01-01", d), kg: d <= 28 ? 100 - (0.5 * d) / 7 : 98 - (d - 28) / 7 }));
    const r = lossByDose([...weekly("2026-01-01", 4, 1), ...weekly("2026-01-29", 4, 2)], weights, "2026-02-26");
    expect(r.map((p) => p.doseMg)).toEqual([1, 2]);
    expect(r[0].lossKgPerWeek).toBeCloseTo(0.5, 6);
    expect(r[1].lossKgPerWeek).toBeCloseTo(1, 6);
    expect(r[0].lossKg).toBeCloseTo(2, 6);
    expect(r[0].early).toBe(false);
  });
  it("shows gain as negative and withholds a rate without enough data", () => {
    const gain = [0, 7, 14].map((d) => ({ date: addDays("2026-01-01", d), kg: 80 + d / 7 }));
    expect(lossByDose(weekly("2026-01-01", 3, 1), gain, "2026-01-15")[0].lossKgPerWeek).toBeCloseTo(-1, 6);
    expect(lossByDose(weekly("2026-01-01", 3, 1), gain.slice(0, 2), "2026-01-15")[0].lossKgPerWeek).toBeNull();
  });
  it("does not credit a dose with weight change long after stopping", () => {
    const r = lossByDose(weekly("2026-01-01", 1, 1), [], "2026-06-01");
    expect(r[0].end).toBe("2026-01-15");
  });
  it("keeps a return to an earlier dose separate", () => {
    const r = lossByDose([...weekly("2026-01-01", 2, 1), ...weekly("2026-01-15", 2, 2), ...weekly("2026-01-29", 2, 1)], [], "2026-02-10");
    expect(r.map((p) => p.doseMg)).toEqual([1, 2, 1]);
  });
  it("smooths daily swings but follows a real change", () => {
    const noisy = Array.from({ length: 40 }, (_, d) => ({ date: addDays("2026-01-01", d), kg: 90 + (d % 2 ? 1 : -1) }));
    expect(Math.abs(weightTrend(noisy).at(-1)!.kg - 90)).toBeLessThan(0.3);
    const step = [{ date: "2026-01-01", kg: 90 }, { date: "2026-03-01", kg: 80 }];
    expect(weightTrend(step)[1].kg).toBeCloseTo(80, 1);
    expect(weightTrend([])).toEqual([]);
  });
  it("converts pounds both ways", () => expect(fromKg(toKg(200, "lb"), "lb")).toBeCloseTo(200, 9));
});
