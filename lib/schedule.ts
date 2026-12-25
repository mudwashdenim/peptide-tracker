import { addDays, dayNumber } from "./dates";

export type Step = { doseMg: number; weeks: number };
export type ProgramPlan = { startDate: string; intervalDays: number; steps: Step[] };
export type PlannedDose = { date: string; doseMg: number; step: number };
export type LoggedDose = { date: string; doseMg: number };

/** Every dose day in a program. Steps change on whole weeks counted from the start date. */
export function buildSchedule(p: ProgramPlan): PlannedDose[] {
  const out: PlannedDose[] = [];
  const total = p.steps.reduce((n, s) => n + s.weeks * 7, 0);
  let step = 0;
  let stepEnd = (p.steps[0]?.weeks ?? 0) * 7;
  for (let day = 0; day < total; day += p.intervalDays) {
    while (day >= stepEnd) stepEnd += p.steps[++step].weeks * 7;
    out.push({ date: addDays(p.startDate, day), doseMg: p.steps[step].doseMg, step });
  }
  return out;
}

export type ScheduleItem = PlannedDose & { status: "taken" | "missed" | "due" | "upcoming"; takenOn?: string };

/**
 * Pair logged doses with planned days. A dose logged a little early or late
 * counts for the nearest planned day, up to just under half the interval away.
 */
export function matchSchedule(plan: PlannedDose[], logged: LoggedDose[], intervalDays: number, today: string): ScheduleItem[] {
  const window = Math.floor((intervalDays - 1) / 2);
  const pairs: { p: number; l: number; gap: number }[] = [];
  plan.forEach((item, p) => logged.forEach((dose, l) => {
    const gap = Math.abs(dayNumber(item.date) - dayNumber(dose.date));
    if (gap <= window) pairs.push({ p, l, gap });
  }));
  pairs.sort((a, b) => a.gap - b.gap || a.p - b.p || a.l - b.l);
  const taken = new Map<number, string>();
  const used = new Set<number>();
  for (const { p, l } of pairs) {
    if (taken.has(p) || used.has(l)) continue;
    taken.set(p, logged[l].date);
    used.add(l);
  }
  return plan.map((item, i) => {
    const takenOn = taken.get(i);
    if (takenOn) return { ...item, status: "taken", takenOn };
    if (item.date === today) return { ...item, status: "due" };
    return { ...item, status: item.date < today ? "missed" : "upcoming" };
  });
}

/** "Start at A, add B every N weeks, stop at C" turned into editable steps. */
export function rampSteps(startMg: number, increaseMg: number, maxMg: number, weeks: number): Step[] {
  if (![startMg, increaseMg, maxMg, weeks].every((n) => Number.isFinite(n) && n > 0) || maxMg < startMg) return [];
  const steps: Step[] = [];
  for (let i = 0; i < 52; i++) {
    const dose = Number(Math.min(startMg + i * increaseMg, maxMg).toFixed(6));
    steps.push({ doseMg: dose, weeks });
    if (dose >= maxMg) break;
  }
  return steps;
}
