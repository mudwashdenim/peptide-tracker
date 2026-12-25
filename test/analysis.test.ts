import { describe, expect, it } from "vitest";
import { doseSpans, fromKg, lossByPhase, toKg, weightTrend, type PeptideDose, type WeightPoint } from "@/lib/analysis";
import { addDays } from "@/lib/dates";

const weekly = (start: string, n: number, doseMg: number) => Array.from({ length: n }, (_, i) => ({ peptide: "A", date: addDays(start, i * 7), doseMg }));
const daily = (start: string, n: number, doseMg: number) => Array.from({ length: n }, (_, i) => ({ peptide: "B", date: addDays(start, i), doseMg }));
const lossByDose = (doses: PeptideDose[], weights: WeightPoint[], today: string) => lossByPhase(doses, weights, ["A"], today).map((p) => ({ ...p, doseMg: p.parts[0].doseMg }));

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
  it("reports a change that agrees with the rate, and nothing for a phase under ten days", () => {
    // Falling steadily, but the last reading is a high outlier.
    const w = Array.from({ length: 15 }, (_, d) => ({ date: addDays("2026-01-01", d), kg: 90 - 0.1 * d + (d === 14 ? 2 : 0) }));
    const [p] = lossByDose(weekly("2026-01-01", 3, 1), w, "2026-01-15");
    expect(Math.sign(p.lossKg!)).toBe(Math.sign(p.lossKgPerWeek!));
    expect(lossByDose(weekly("2026-01-01", 2, 1), w.slice(0, 9), "2026-01-09")[0].lossKgPerWeek).toBeNull();
  });
  it("does not credit a dose with weight change long after stopping", () => {
    const r = lossByDose(weekly("2026-01-01", 1, 1), [], "2026-06-01");
    expect(r[0].end).toBe("2026-01-15");
  });
  it("keeps a return to an earlier dose separate", () => {
    const r = lossByDose([...weekly("2026-01-01", 2, 1), ...weekly("2026-01-15", 2, 2), ...weekly("2026-01-29", 2, 1)], [], "2026-02-10");
    expect(r.map((p) => p.doseMg)).toEqual([1, 2, 1]);
  });
  it("starts a new phase after a long break on the same dose", () => {
    const r = lossByDose([...weekly("2026-01-01", 3, 1), ...weekly("2026-03-01", 3, 1)], [], "2026-03-20");
    expect(r.map((p) => [p.start, p.end])).toEqual([["2026-01-01", "2026-01-29"], ["2026-03-01", "2026-03-20"]]);
    // One missed weekly dose is not a break.
    expect(lossByDose([...weekly("2026-01-01", 2, 1), ...weekly("2026-01-22", 2, 1)], [], "2026-01-30")).toHaveLength(1);
  });
  it("makes each mix of peptides and doses its own phase", () => {
    // A runs 8 weeks and steps up at week 4. B is daily from day 14 to 41.
    const doses = [...weekly("2026-01-01", 4, 1), ...weekly("2026-01-29", 4, 2), ...daily("2026-01-15", 28, 0.25)];
    const weights = Array.from({ length: 57 }, (_, d) => ({ date: addDays("2026-01-01", d), kg: 100 - (d < 14 ? 0.5 * d : d < 28 ? 7 + (d - 14) : 21) / 7 }));
    const r = lossByPhase(doses, weights, ["A", "B"], "2026-02-26");
    expect(r.map((p) => [p.start, p.end, p.parts.map((x) => `${x.peptide}${x.doseMg}x${x.doses}`).join("+")])).toEqual([
      ["2026-01-01", "2026-01-15", "A1x2"],
      ["2026-01-15", "2026-01-29", "A1x2+B0.25x14"],
      ["2026-01-29", "2026-02-18", "A2x3+B0.25x14"],
      ["2026-02-18", "2026-02-26", "A2x1"],
    ]);
    expect(r[0].lossKgPerWeek).toBeCloseTo(0.5, 6);
    expect(r[1].lossKgPerWeek).toBeCloseTo(1, 6);
    // Phases never overlap, so no weight change is counted twice.
    r.slice(1).forEach((p, i) => expect(p.start >= r[i].end).toBe(true));
    // Leaving B out does not change when A was taken.
    expect(doseSpans(doses, "a", "2026-02-26").map((x) => [x.start, x.end])).toEqual([["2026-01-01", "2026-01-29"], ["2026-01-29", "2026-02-26"]]);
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
