"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { changePassword, createUser, loginBlocked, recordLogin, signupsOpen, verifyLogin } from "@/lib/accounts";
import { toKg } from "@/lib/analysis";
import { isDate, isTimezone, todayIn } from "@/lib/dates";
import { db } from "@/lib/db";
import { parseAmount, toMg, type MassUnit } from "@/lib/dosing";
import { EFFECTS, SITES } from "@/lib/options";
import type { Step } from "@/lib/schedule";
import { requireUser, startSession, stopSession } from "@/lib/session";

export type Result = { error?: string; ok?: string; confirm?: boolean };

const text = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const unitOf = (f: FormData, k = "unit"): MassUnit => (f.get(k) === "mcg" ? "mcg" : "mg");
const NUMBER = "Use a plain number like 2.5, with a dot and no commas.";
const done = (ok: string): Result => { revalidatePath("/", "layout"); return { ok }; };

/* Accounts */
export async function signUp(f: FormData): Promise<Result> {
  if (!signupsOpen(db())) return { error: "Sign-ups are closed on this site." };
  const email = text(f, "email", 200), password = String(f.get("password") ?? ""), tz = text(f, "timezone", 80);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 10 || password.length > 200) return { error: "Use a password of at least 10 characters." };
  let id: number;
  try { id = await createUser(db(), { email, password, timezone: isTimezone(tz) ? tz : "UTC" }); }
  catch { return { error: "That email can't be used. Try signing in instead." }; }
  await startSession(id);
  redirect("/");
}
export async function signIn(f: FormData): Promise<Result> {
  const email = text(f, "email", 200), password = String(f.get("password") ?? "").slice(0, 200);
  if (loginBlocked(email)) return { error: "Too many attempts. Try again in 15 minutes." };
  const id = await verifyLogin(db(), email, password);
  recordLogin(email, id !== null);
  if (id === null) return { error: "That email and password don't match." };
  await startSession(id);
  redirect("/");
}
export async function signOut() { await stopSession(); redirect("/login"); }

export async function updatePassword(f: FormData): Promise<Result> {
  const { user } = await requireUser();
  const next = String(f.get("next") ?? "");
  if (next.length < 10 || next.length > 200) return { error: "Use a new password of at least 10 characters." };
  if (loginBlocked(user.email)) return { error: "Too many attempts. Try again in 15 minutes." };
  const ok = await changePassword(db(), user.id, String(f.get("current") ?? "").slice(0, 200), next);
  recordLogin(user.email, ok);
  if (!ok) return { error: "The current password is wrong." };
  await startSession(user.id);
  return { ok: "Password changed. Other devices were signed out." };
}

/* Daily log */
export async function saveDay(f: FormData): Promise<Result> {
  const { user, store } = await requireUser();
  const date = text(f, "date");
  if (!isDate(date)) return { error: "Pick a date." };
  if (date > todayIn(user.timezone)) return { error: "That date is in the future." };
  const raw = text(f, "weight");
  let weightKg: number | null = null;
  if (raw) {
    const n = parseAmount(raw);
    if (n === null) return { error: NUMBER };
    weightKg = toKg(n, user.weightUnit);
    if (weightKg < 25 || weightKg > 450) return { error: `${raw} ${user.weightUnit} doesn't look like a body weight.` };
  }
  const effects = f.getAll("effects").map(String).filter((e) => EFFECTS.includes(e));
  store.saveDay({ date, weightKg, effects, note: text(f, "note") });
  return done("Day saved.");
}
export async function deleteDay(f: FormData) {
  const { store } = await requireUser();
  store.deleteDay(text(f, "date"));
  revalidatePath("/", "layout");
}
export async function addDose(f: FormData): Promise<Result> {
  const { user, store } = await requireUser();
  const peptide = text(f, "peptide", 40), date = text(f, "date"), amount = parseAmount(text(f, "amount"));
  if (!peptide) return { error: "Enter a peptide name." };
  if (!isDate(date)) return { error: "Pick a date." };
  if (date > todayIn(user.timezone)) return { error: "That date is in the future. Log a dose once you've taken it." };
  if (amount === null) return { error: NUMBER };
  const same = store.doses().some((d) => d.date === date && d.peptide.toLowerCase() === peptide.toLowerCase());
  if (same && f.get("again") !== "on") return { error: `You already logged ${peptide} on this day.`, confirm: true };
  const site = text(f, "site");
  store.addDose({ peptide, date, doseMg: toMg(amount, unitOf(f)), site: SITES.includes(site) ? site : "" });
  return done("Dose logged.");
}
export async function deleteDose(f: FormData) {
  const { store } = await requireUser();
  store.deleteDose(Number(f.get("id")));
  revalidatePath("/", "layout");
}

/* Vials */
export async function saveVial(f: FormData): Promise<Result> {
  const { user, store } = await requireUser();
  const peptide = text(f, "peptide", 40), vial = parseAmount(text(f, "vial")), water = parseAmount(text(f, "water"));
  if (!peptide) return { error: "Enter a peptide name." };
  if (vial === null || water === null) return { error: NUMBER };
  const mixedOn = text(f, "mixedOn");
  if (!isDate(mixedOn) || mixedOn > todayIn(user.timezone)) return { error: "Pick the day you mixed it." };
  store.addVial({ peptide, vialMg: toMg(vial, unitOf(f)), waterMl: water, mixedOn });
  return done("Saved as your current vial. Dose screens now show units for it.");
}
export async function deleteVial(f: FormData) {
  const { store } = await requireUser();
  store.deleteVial(Number(f.get("id")));
  revalidatePath("/", "layout");
}

/* Program */
export async function saveProgram(f: FormData): Promise<Result> {
  const { store } = await requireUser();
  const peptide = text(f, "peptide", 40), startDate = text(f, "startDate"), intervalDays = Number(text(f, "intervalDays"));
  if (!peptide) return { error: "Enter a peptide name." };
  if (!isDate(startDate)) return { error: "Pick a start date." };
  if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 30) return { error: "Days between doses must be 1 to 30." };
  const doses = f.getAll("dose").map(String), weeks = f.getAll("weeks").map(String), unit = unitOf(f);
  if (!doses.length || doses.length > 52) return { error: "Add between 1 and 52 steps." };
  const steps: Step[] = [];
  for (let i = 0; i < doses.length; i++) {
    const dose = parseAmount(doses[i]), w = Number(weeks[i]);
    if (dose === null) return { error: `Step ${i + 1}: enter a dose. ${NUMBER}` };
    if (!Number.isInteger(w) || w < 1 || w > 52) return { error: `Step ${i + 1}: weeks must be a whole number from 1 to 52.` };
    steps.push({ doseMg: toMg(dose, unit), weeks: w });
  }
  store.saveProgram({ peptide, startDate, intervalDays, steps });
  return done("Program saved.");
}
export async function deleteProgram(f: FormData) {
  const { store } = await requireUser();
  store.deleteProgram(Number(f.get("id")));
  revalidatePath("/", "layout");
}

export async function saveSettings(f: FormData): Promise<Result> {
  const { store } = await requireUser();
  const timezone = text(f, "timezone"), weightUnit = f.get("weightUnit") === "kg" ? "kg" : "lb", raw = text(f, "goal");
  if (!isTimezone(timezone)) return { error: "Pick a timezone." };
  const goal = raw ? parseAmount(raw) : null;
  if (raw && goal === null) return { error: NUMBER };
  store.saveSettings({ timezone, weightUnit, goalKg: goal === null ? null : toKg(goal, weightUnit) });
  return done("Settings saved.");
}
