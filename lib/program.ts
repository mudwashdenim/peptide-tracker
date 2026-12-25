import { isDate } from "./dates";
import { MAX_DOSE_MG, parseAmount, toMg } from "./dosing";
import type { ProgramPlan, Step } from "./schedule";

export const NUMBER = "Use a plain number like 2.5, with a dot and no commas.";
export const TOO_BIG = `That's over ${MAX_DOSE_MG} mg. Check the number, and mg versus mcg.`;
export const MAX_WEEKS = 156;
/** One line of plain text: no line breaks, control characters or marks that reorder text. */
export const oneLine = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]+/g, " ").trim().slice(0, max);
export type NewProgram = ProgramPlan & { peptide: string };

/** Reads and checks the program form. Runs in the browser for visitors and always on the server before saving. */
export function parseProgram(f: FormData): { plan: NewProgram; error?: undefined } | { plan?: undefined; error: string } {
  const text = (k: string, max: number) => oneLine(String(f.get(k) ?? ""), max);
  const peptide = text("peptide", 40), startDate = text("startDate", 10), intervalDays = Number(text("intervalDays", 5));
  if (!peptide) return { error: "Enter a peptide name." };
  if (!isDate(startDate)) return { error: "Pick a start date." };
  if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 30) return { error: "Days between doses must be 1 to 30." };
  const doses = f.getAll("dose").map(String), weeks = f.getAll("weeks").map(String), unit = f.get("unit") === "mcg" ? "mcg" : "mg";
  if (!doses.length || doses.length > 52) return { error: "Add between 1 and 52 steps." };
  const steps: Step[] = [];
  for (let i = 0; i < doses.length; i++) {
    const dose = parseAmount(doses[i]), w = Number(weeks[i]);
    if (dose === null) return { error: `Step ${i + 1}: enter a dose. ${NUMBER}` };
    if (toMg(dose, unit) > MAX_DOSE_MG) return { error: `Step ${i + 1}: ${TOO_BIG}` };
    if (!Number.isInteger(w) || w < 1 || w > 52) return { error: `Step ${i + 1}: weeks must be a whole number from 1 to 52.` };
    steps.push({ doseMg: toMg(dose, unit), weeks: w });
  }
  if (steps.reduce((n, s) => n + s.weeks, 0) > MAX_WEEKS) return { error: `Keep a program to ${MAX_WEEKS} weeks (3 years) or less.` };
  return { plan: { peptide, startDate, intervalDays, steps } };
}

/** Reads a program carried over from before sign-in, with the same checks as the form. Null if it isn't valid. */
export function planFromJson(json: string): NewProgram | null {
  try {
    const p = JSON.parse(json) as NewProgram, f = new FormData();
    f.set("peptide", p.peptide); f.set("startDate", p.startDate); f.set("intervalDays", String(p.intervalDays));
    for (const s of p.steps) { f.append("dose", String(s.doseMg)); f.append("weeks", String(s.weeks)); }
    return parseProgram(f).plan ?? null;
  } catch { return null; }
}
export const samePlan = (a: NewProgram, b: NewProgram) =>
  a.peptide.toLowerCase() === b.peptide.toLowerCase() && a.startDate === b.startDate && a.intervalDays === b.intervalDays
  && a.steps.length === b.steps.length && a.steps.every((s, i) => s.doseMg === b.steps[i].doseMg && s.weeks === b.steps[i].weeks);

/** Where to go after signing in or up. Only these, so a link can't send anyone elsewhere. */
export const NEXT = { program: "/program", log: "/log", calculator: "/calculator", settings: "/settings" } as const;
export type Next = keyof typeof NEXT;
export const nextFrom = (x: unknown): Next | undefined => (typeof x === "string" && Object.hasOwn(NEXT, x) ? (x as Next) : undefined);
