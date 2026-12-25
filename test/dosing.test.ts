import { describe, expect, it } from "vitest";
import { calculatorWarnings, concentration, doseFromUnits, formatDose, formatDraw, nearestMark, parseAmount, toMg, unitsForDose, vialPicture } from "@/lib/dosing";

// Worked by hand: dose (mg) = vial mg / water mL * units / 100
const examples = [
  // vial mg, water mL, units, dose mg
  [10, 2, 20, 1],
  [10, 1, 20, 2],
  [5, 1, 10, 0.5],
  [5, 2, 10, 0.25],
  [12, 2.4, 40, 2],
  [15, 3, 100, 5],
  [20, 2, 60, 6],
  [30, 3, 80, 8],
  [10, 3, 30, 1],
] as const;

describe("reconstitution", () => {
  it.each(examples)("%s mg in %s mL: %s units is %s mg", (vial, water, units, dose) => {
    expect(doseFromUnits(vial, water, units)).toBeCloseTo(dose, 9);
    expect(unitsForDose(vial, water, dose)).toBeCloseTo(units, 9);
  });
  it("drawing the full volume gives the full vial", () => {
    for (const [vial, water] of examples) expect(doseFromUnits(vial, water, water * 100)).toBeCloseTo(vial, 9);
  });
  it("doubling the water halves the dose per unit", () => {
    expect(doseFromUnits(10, 4, 20)).toBeCloseTo(doseFromUnits(10, 2, 20) / 2, 9);
  });
  it("treats mg and mcg as a factor of 1000", () => {
    expect(toMg(250, "mcg")).toBe(0.25);
    expect(unitsForDose(5, 2, toMg(250, "mcg"))).toBeCloseTo(10, 9);
    expect(doseFromUnits(toMg(5000, "mcg"), 2, 10)).toBeCloseTo(0.25, 9);
  });
  it("refuses zero, negative and non-numbers", () => {
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(() => concentration(10, bad)).toThrow();
      expect(() => concentration(bad, 2)).toThrow();
      expect(() => doseFromUnits(10, 2, bad)).toThrow();
      expect(() => unitsForDose(10, 2, bad)).toThrow();
    }
  });
});

describe("input and display", () => {
  it("parses plain decimals only", () => {
    expect(parseAmount(" 2.5 ")).toBe(2.5);
    expect(parseAmount(".5")).toBe(0.5);
    for (const bad of ["2,5", "1e3", "-1", "0", "", "2 mg", "1.2.3"]) expect(parseAmount(bad)).toBeNull();
  });
  it("shows mcg beside doses under 1 mg", () => {
    expect(formatDose(0.25)).toBe("0.25 mg (250 mcg)");
    expect(formatDose(2)).toBe("2 mg");
    expect(formatDose(2.5)).toBe("2.5 mg");
  });
  it("flags a draw that will not fit one syringe", () => {
    expect(formatDraw(100)).toBe("100 units");
    expect(formatDraw(120)).toMatch(/more than/);
  });
  it("rounds to printed marks", () => {
    expect(nearestMark(16.7, 50)).toBe(17);
    expect(nearestMark(16.7, 100)).toBe(16);
  });
});

describe("warnings", () => {
  const ok = { vialMg: 10, waterMl: 2, units: 20, doseMg: 1, syringe: 100 as const };
  it("is quiet for ordinary input", () => expect(calculatorWarnings(ok)).toEqual([]));
  it("catches an mg/mcg mix-up, overfilled syringe and tiny draws", () => {
    expect(calculatorWarnings({ ...ok, doseMg: 250, units: 5000 }).join()).toMatch(/whole vial.*100-unit/);
    expect(calculatorWarnings({ ...ok, units: 40, syringe: 30 }).join()).toMatch(/30-unit/);
    expect(calculatorWarnings({ ...ok, units: 3 }).join()).toMatch(/Under 5 units/);
  });
});

describe("vial picture", () => {
  it("is drawn to scale", () => {
    expect(vialPicture(2, 20)).toEqual({ level: 2 / 3, draw: 0.2 / 3, doses: 10 });
    expect(vialPicture(4, 50)).toEqual({ level: 0.8, draw: 0.1, doses: 8 });
    expect(vialPicture(50, 0)).toEqual({ level: 1, draw: 0, doses: 0 });
  });
});

describe("dose math against exact whole-number arithmetic", () => {
  // Counts in mcg, tenths of a mL and whole units, so nothing is rounded until the last step.
  const exactMcg = (vialMcg: bigint, tenths: bigint, units: bigint) => Number((vialMcg * units * 10n * 1_000_000n) / (tenths * 100n)) / 1_000_000;
  it("agrees for every common vial, water amount and draw", () => {
    let checked = 0;
    for (const vial of [2, 5, 6, 8, 10, 12, 15, 16, 20, 24, 30, 40, 50, 60]) for (let tenths = 5; tenths <= 50; tenths++) for (let units = 1; units <= 100; units++) {
      const mg = doseFromUnits(vial, tenths / 10, units), exact = exactMcg(BigInt(vial * 1000), BigInt(tenths), BigInt(units));
      if (Math.abs(mg * 1000 - exact) > 1e-5) throw new Error(`${vial} mg, ${tenths / 10} mL, ${units} units gave ${mg * 1000}, not ${exact} mcg`);
      if (Math.abs(unitsForDose(vial, tenths / 10, mg) - units) > 1e-9) throw new Error(`${vial}/${tenths}/${units} doesn't convert back`);
      checked++;
    }
    expect(checked).toBe(64_400);
  });
  it("shows a dose within rounding of the real one, with mg and mcg agreeing", () => {
    for (let mcg = 1; mcg <= 20_000; mcg += 7) {
      const shown = formatDose(mcg / 1000), [, mg, inner] = shown.match(/^([\d.]+) mg(?: \(([\d.]+) mcg\))?$/)!;
      expect(Math.abs(Number(mg) * 1000 - mcg)).toBeLessThanOrEqual(0.5001);
      if (inner) expect(Number(inner)).toBeCloseTo(mcg, 1);
      expect(!!inner).toBe(mcg < 1000);
    }
  });
});
