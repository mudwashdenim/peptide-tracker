import { todayIn } from "./dates";
import { unitsForDose } from "./dosing";
import { buildSchedule, matchSchedule, type ScheduleItem } from "./schedule";
import type { Dose, Program, Store, User, Vial } from "./store";

export const samePeptide = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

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

export function overview(user: User, store: Store) {
  const today = todayIn(user.timezone);
  const doses = store.doses(), vials = store.vials();
  const programs = store.programs().map((p) => {
    const items = scheduleFor(p, doses, today);
    return { ...p, items, ...nextUp(items), vial: vials.find((v) => samePeptide(v.peptide, p.peptide)) };
  });
  return { today, doses, vials, programs };
}
