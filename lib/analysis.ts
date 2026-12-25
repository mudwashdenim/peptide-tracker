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

export type PeptideDose = LoggedDose & { peptide: string };
/** A stretch on one dose of one peptide. `end` is the day the next stretch starts, or when it stops counting. */
export type DoseSpan = { peptide: string; doseMg: number; start: string; end: string };
export type Phase = {
  parts: { peptide: string; doseMg: number; doses: number }[];
  start: string;
  end: string;
  weighIns: number;
  /** Along the fitted line, so it always agrees with the rate. Positive means weight lost. Null when there is not enough data. */
  lossKg: number | null;
  lossKgPerWeek: number | null;
  lossPercentPerWeek: number | null;
  /** Under four weeks in the phase, or too few weigh-ins across it. */
  early: boolean;
};
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * How long a peptide still counts after its last dose: twice its usual spacing,
 * between one and two weeks. A longer break ends the stretch.
 */
function carryDays(dates: string[]): number {
  const gaps = dates.slice(1).map((d, i) => diffDays(dates[i], d)).filter((g) => g > 0).sort((a, b) => a - b);
  return gaps.length ? Math.min(14, Math.max(7, 2 * gaps[Math.floor(gaps.length / 2)])) : 14;
}
export function doseSpans(doses: PeptideDose[], peptide: string, today: string): DoseSpan[] {
  const own = doses.filter((d) => sameName(d.peptide, peptide)).sort((a, b) => a.date.localeCompare(b.date));
  const carry = carryDays(own.map((d) => d.date));
  const out: DoseSpan[] = [];
  own.forEach((d, i) => {
    const span = out.at(-1), previous = own[i - 1];
    const within = previous && diffDays(previous.date, d.date) <= carry;
    if (span && within) {
      if (Math.abs(span.doseMg - d.doseMg) < 1e-6) return;
      span.end = d.date;
    } else if (span) span.end = addDays(previous.date, carry);
    out.push({ peptide, doseMg: d.doseMg, start: d.date, end: "" });
  });
  if (out.length) out.at(-1)!.end = [addDays(own.at(-1)!.date, carry), today].sort()[0];
  return out.filter((x) => x.start < x.end);
}

/**
 * Weight change in each phase. A new phase starts whenever the mix of peptides
 * or doses changes. When two overlap, the change belongs to the mix, because
 * weigh-ins can't show which one caused it. The rate is the slope of a line
 * fitted through the weigh-ins, which one odd reading moves less than comparing
 * only the first and last.
 */
export function lossByPhase(doses: PeptideDose[], weights: WeightPoint[], peptides: string[], today: string): Phase[] {
  const spans = peptides.flatMap((p) => doseSpans(doses, p, today));
  const edges = [...new Set(spans.flatMap((s) => [s.start, s.end]))].sort();
  const mixes: { active: DoseSpan[]; start: string; end: string }[] = [];
  edges.slice(1).forEach((end, i) => {
    const start = edges[i], active = spans.filter((s) => s.start <= start && s.end >= end);
    if (!active.length) return;
    const last = mixes.at(-1);
    const same = last?.end === start && last.active.length === active.length && active.every((s, k) => s.peptide === last.active[k].peptide && Math.abs(s.doseMg - last.active[k].doseMg) < 1e-6);
    if (same) last.end = end;
    else mixes.push({ active, start, end });
  });
  return mixes.map(({ active, start, end }) => {
    const parts = active.map(({ peptide, doseMg }) => ({
      peptide, doseMg, doses: doses.filter((d) => sameName(d.peptide, peptide) && d.date >= start && (d.date < end || end === today && d.date === end && Math.abs(d.doseMg - doseMg) < 1e-6)).length,
    }));
    const inside = weights.filter((w) => w.date >= start && w.date <= end).sort((a, b) => a.date.localeCompare(b.date));
    const base = { parts, start, end, weighIns: inside.length };
    const span = inside.length > 1 ? diffDays(inside[0].date, inside.at(-1)!.date) : 0;
    if (inside.length < 3 || span < 10) return { ...base, lossKg: null, lossKgPerWeek: null, lossPercentPerWeek: null, early: true };
    const perWeek = -slopePerDay(inside) * 7;
    const mean = inside.reduce((n, w) => n + w.kg, 0) / inside.length;
    return {
      ...base, lossKg: (perWeek * span) / 7, lossKgPerWeek: perWeek, lossPercentPerWeek: (perWeek / mean) * 100,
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
