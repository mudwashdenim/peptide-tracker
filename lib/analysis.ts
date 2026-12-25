import { addDays, dayNumber, diffDays } from "./dates";
import type { LoggedDose } from "./schedule";

export type WeightPoint = { date: string; kg: number };
export const KG_PER_LB = 0.45359237;
export type WeightUnit = "lb" | "kg";
export const fromKg = (kg: number, unit: WeightUnit) => (unit === "lb" ? kg / KG_PER_LB : kg);
export const toKg = (n: number, unit: WeightUnit) => (unit === "lb" ? n * KG_PER_LB : n);

/** Days for a change in weight to mostly show up in the trend. */
const TREND_DAYS = 5;
/** Smoothed weight. Each weigh-in pulls the trend toward it, more after a longer gap, so daily water swings fade out. */
export function weightTrend(points: WeightPoint[]): WeightPoint[] {
  let kg = 0, last = "";
  return points.map((p) => {
    kg = last ? kg + (p.kg - kg) * (1 - Math.exp(-diffDays(last, p.date) / TREND_DAYS)) : p.kg;
    last = p.date;
    return { date: p.date, kg };
  });
}

export type DosePeriod = {
  doseMg: number;
  start: string;
  end: string;
  doses: number;
  weighIns: number;
  /** Positive means weight lost. Null when there is not enough data. */
  lossKg: number | null;
  lossKgPerWeek: number | null;
  lossPercentPerWeek: number | null;
  /** Under four weeks on the dose, or too few weigh-ins across it. */
  early: boolean;
};

/** Days after the last dose of a period that weigh-ins still count toward it. */
const CARRY_DAYS = 14;

/**
 * Weight change while on each dose. The rate is the slope of a straight line
 * fitted through the weigh-ins, which one odd reading moves less than
 * comparing only the first and last.
 */
export function lossByDose(doses: LoggedDose[], weights: WeightPoint[], today: string): DosePeriod[] {
  const sorted = [...doses].sort((a, b) => a.date.localeCompare(b.date));
  const groups: LoggedDose[][] = [];
  for (const d of sorted) {
    const g = groups.at(-1);
    if (g && Math.abs(g[0].doseMg - d.doseMg) < 1e-6) g.push(d);
    else groups.push([d]);
  }
  return groups.map((g, i) => {
    const start = g[0].date;
    const cap = addDays(g.at(-1)!.date, CARRY_DAYS);
    const end = [cap, groups[i + 1]?.[0].date ?? today].sort()[0];
    const inside = weights.filter((w) => w.date >= start && w.date <= end).sort((a, b) => a.date.localeCompare(b.date));
    const base = { doseMg: g[0].doseMg, start, end, doses: g.length, weighIns: inside.length };
    const span = inside.length > 1 ? diffDays(inside[0].date, inside.at(-1)!.date) : 0;
    if (inside.length < 3 || span < 7) {
      return { ...base, lossKg: null, lossKgPerWeek: null, lossPercentPerWeek: null, early: true };
    }
    const perWeek = -slopePerDay(inside) * 7;
    const mean = inside.reduce((n, w) => n + w.kg, 0) / inside.length;
    return {
      ...base,
      lossKg: inside[0].kg - inside.at(-1)!.kg,
      lossKgPerWeek: perWeek,
      lossPercentPerWeek: (perWeek / mean) * 100,
      early: diffDays(start, end) < 28 || span < 21 || inside.length < 4,
    };
  });
}

function slopePerDay(points: WeightPoint[]): number {
  const xs = points.map((p) => dayNumber(p.date));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = points.reduce((a, p) => a + p.kg, 0) / points.length;
  let num = 0, den = 0;
  points.forEach((p, i) => { num += (xs[i] - mx) * (p.kg - my); den += (xs[i] - mx) ** 2; });
  return num / den;
}
