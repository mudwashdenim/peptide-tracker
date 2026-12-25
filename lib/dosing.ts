// Reconstitution math. A mistake here is a wrong dose, so every function is
// pure, works in mg and mL, and is covered by worked examples in test/dosing.test.ts.

/** A U-100 insulin syringe holds 100 units per mL. Other syringe types are not supported. */
export const UNITS_PER_ML = 100;
export type MassUnit = "mg" | "mcg";

export const toMg = (amount: number, unit: MassUnit) => (unit === "mcg" ? amount / 1000 : amount);

function positive(...values: number[]) {
  for (const v of values) if (!Number.isFinite(v) || v <= 0) throw new RangeError("Values must be greater than zero");
}
/** mg of peptide in each mL after mixing. */
export function concentration(vialMg: number, waterMl: number): number {
  positive(vialMg, waterMl);
  return vialMg / waterMl;
}
/** mg delivered by drawing `units` on a U-100 syringe. */
export function doseFromUnits(vialMg: number, waterMl: number, units: number): number {
  positive(units);
  return concentration(vialMg, waterMl) * (units / UNITS_PER_ML);
}
/** Units to draw on a U-100 syringe for `doseMg`. */
export function unitsForDose(vialMg: number, waterMl: number, doseMg: number): number {
  positive(doseMg);
  return (doseMg / concentration(vialMg, waterMl)) * UNITS_PER_ML;
}

/**
 * Strict number parsing. "2,5" is refused rather than guessed at, because
 * reading it as 25 would be a tenfold error.
 */
export function parseAmount(raw: string): number | null {
  const s = raw.trim();
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Far above any real dose or vial. These only stop slips like an extra few zeros. */
export const MAX_DOSE_MG = 1000, MAX_VIAL_MG = 10_000, MAX_WATER_ML = 100;

const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));
export const formatNumber = trim;
/** Keeps trailing zeros, for columns that line up. */
export const formatFixed = (n: number, digits: number) => n.toFixed(digits);
/** Doses under 1 mg also show mcg so the two are never confused. */
export function formatDose(mg: number): string {
  if (mg > 0 && mg < 0.001) return `${trim(mg * 1000, 4)} mcg`;
  const main = `${trim(mg, 3)} mg`;
  return mg < 1 ? `${main} (${trim(mg * 1000, 1)} mcg)` : main;
}
/** One unit only, for tight spots inside charts. */
export const formatDoseShort = (mg: number) => (mg < 1 ? `${trim(mg * 1000, 1)} mcg` : `${trim(mg, 3)} mg`);
export const formatUnits = (u: number) => trim(u, 1);

/** A volume to draw, flagged when no single 1 mL syringe can hold it. */
export const formatDraw = (u: number) => `${formatUnits(u)} units${u > UNITS_PER_ML + 1e-9 ? " (more than a 100-unit syringe holds)" : ""}`;

export type SyringeSize = 30 | 50 | 100;
/** Usual spacing between printed marks. */
export const markSpacing = (size: SyringeSize) => (size === 100 ? 2 : 1);
export function nearestMark(units: number, size: SyringeSize): number {
  const step = markSpacing(size);
  return Math.round(units / step) * step;
}

/**
 * How to draw the vial: how full it is, how much of it this draw takes, and how
 * many draws it holds. Drawn as a 3 mL vial unless there is more water than that.
 */
export function vialPicture(waterMl: number, units: number) {
  const capacity = [3, 5, 10, 20, 30].find((c) => waterMl <= c) ?? waterMl, draw = units / UNITS_PER_ML;
  return { level: waterMl / capacity, draw: draw / capacity, doses: draw > 0 ? waterMl / draw : 0 };
}

export function calculatorWarnings(p: {
  vialMg: number; waterMl: number; units: number; doseMg: number; syringe: SyringeSize;
}): string[] {
  const out: string[] = [];
  if (p.doseMg > p.vialMg * (1 + 1e-9)) out.push("This dose is more than the whole vial holds. Check mg versus mcg.");
  if (p.units > p.syringe * (1 + 1e-9)) out.push(`This is more than a ${p.syringe}-unit syringe holds.`);
  if (p.units < 5) out.push("Under 5 units is hard to measure accurately. More water in the vial makes the same dose a larger, easier volume.");
  if (p.vialMg > 100) out.push("Over 100 mg is unusual for one vial. Check mg versus mcg.");
  if (p.vialMg < 0.5) out.push("Under 0.5 mg is unusual for one vial. Check mg versus mcg.");
  if (p.waterMl > 5) out.push("Over 5 mL of water is unusual. Make sure this is mL, not syringe units (100 units is 1 mL).");
  return out;
}
