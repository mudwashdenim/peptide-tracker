import { todayIn } from "./dates";
import { unitsForDose } from "./dosing";
import { buildSchedule, matchSchedule, type ScheduleItem } from "./schedule";
import type { Dose, Program, Store, User, Vial } from "./store";

export const samePeptide = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Every peptide the person has used or planned, in a fixed order that also sets
 * its color. New ones join the end, so adding one never recolors the others.
 */
export function peptideOrder(programs: Program[], doses: Dose[]): string[] {
  const first = new Map<string, { name: string; date: string }>();
  for (const x of [...programs.map((p) => ({ name: p.peptide, date: p.startDate })), ...doses.map((d) => ({ name: d.peptide, date: d.date }))]) {
    const key = x.name.toLowerCase(), seen = first.get(key);
    first.set(key, { name: seen?.name ?? x.name, date: seen && seen.date < x.date ? seen.date : x.date });
  }
  const main = (n: string) => Number(n.toLowerCase() === "retatrutide");
  return [...first.values()].sort((a, b) => main(b.name) - main(a.name) || a.date.localeCompare(b.date) || a.name.localeCompare(b.name)).map((x) => x.name);
}

export function scheduleFor(program: Program, doses: Dose[], today: string): ScheduleItem[] {
  return matchSchedule(buildSchedule(program), doses.filter((d) => samePeptide(d.peptide, program.peptide)), program.intervalDays, today);
}
/** What needs attention: today's dose, a recent one not logged, or the next one coming. */
export function nextUp(items: ScheduleItem[]) {
  const due = items.find((i) => i.status === "due");
  const lastPast = items.filter((i) => i.status === "missed" || i.status === "taken").at(-1);
  return { due, unlogged: !due && lastPast?.status === "missed" ? lastPast : undefined, next: items.find((i) => i.status === "upcoming") };
}
export const unitsWithVial = (vial: Vial | undefined, doseMg: number) => (vial ? unitsForDose(vial.vialMg, vial.waterMl, doseMg) : null);

export async function overview(user: User, store: Store) {
  const today = todayIn(user.timezone);
  const [doses, vials, saved] = await Promise.all([store.doses(), store.vials(), store.programs()]);
  const programs = saved.map((p) => {
    const items = scheduleFor(p, doses, today);
    return { ...p, items, ...nextUp(items), vial: vials.find((v) => samePeptide(v.peptide, p.peptide)) };
  });
  return { today, doses, vials, programs, peptides: peptideOrder(programs, doses) };
}
