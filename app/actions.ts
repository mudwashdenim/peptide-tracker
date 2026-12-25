"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { changePassword, createUser, deleteUser, signupsOpen, tooBusy, verifyLogin } from "@/lib/accounts";
import { toKg } from "@/lib/analysis";
import { isDate, isTimezone, todayIn } from "@/lib/dates";
import { db } from "@/lib/db";
import { MAX_DOSE_MG, MAX_VIAL_MG, MAX_WATER_ML, parseAmount, toMg, type MassUnit } from "@/lib/dosing";
import { EFFECTS, SITES } from "@/lib/options";
import { allow, clear, forgive, sweep } from "@/lib/limits";
import { NEXT, NUMBER, TOO_BIG, nextFrom, oneLine, parseProgram, planFromJson } from "@/lib/program";
import { codeStatus, makeCode, offerCode, resetWithCode } from "@/lib/recovery";
import { requireUser, startSession, stopSession, visitor } from "@/lib/session";
import { storeFor } from "@/lib/store";

export type Result = { error?: string; ok?: string; confirm?: boolean };

const text = (f: FormData, k: string, max = 500) => oneLine(String(f.get(k) ?? ""), max);
const unitOf = (f: FormData, k = "unit"): MassUnit => (f.get(k) === "mcg" ? "mcg" : "mg");
const TRY_LATER = "Too many attempts. Try again in 15 minutes.", BUSY = "The site is busy. Try again in a minute.";
const done = (ok: string): Result => { revalidatePath("/", "layout"); return { ok }; };

/* Accounts */
/** Starts the session, brings along a program built before signing in, and goes where they were headed. */
async function enter(userId: number, f: FormData, isNew = false): Promise<never> {
  await startSession(userId);
  await sweep(db());
  const store = storeFor(db(), userId), plan = planFromJson(text(f, "program", 10_000));
  // Never replaces a program that's already there. The program page asks about that one.
  if (plan && !(await store.programs()).some((p) => p.peptide.toLowerCase() === plan.peptide.toLowerCase())) await store.saveProgram(plan);
  const next = nextFrom(f.get("next"));
  revalidatePath("/", "layout");
  if (isNew) redirect(`/recovery${next ? `?next=${next}` : ""}`);
  redirect(next ? NEXT[next] : "/");
}
export async function signUp(f: FormData): Promise<Result> {
  if (!(await signupsOpen(db))) return { error: "Sign-ups are closed on this site." };
  const email = text(f, "email", 200), password = String(f.get("password") ?? ""), tz = text(f, "timezone", 80);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 10 || password.length > 200) return { error: "Use a password of at least 10 characters." };
  const who = await visitor();
  if (!(await allow(db(), "signUpVisitor", who)) || !(await allow(db(), "signUpEveryone", "all"))) return { error: "Too many new accounts right now. Try again in an hour." };
  if (tooBusy()) return { error: BUSY };
  const id = await createUser(db(), { email, password, timezone: isTimezone(tz) ? tz : "UTC" });
  if (id === null) return { error: "That email can't be used. Try signing in instead." };
  await offerCode(db(), id);
  return enter(id, f, true);
}
export async function signIn(f: FormData): Promise<Result> {
  const email = text(f, "email", 200), password = String(f.get("password") ?? "").slice(0, 200);
  const who = await visitor(), pair = `${who}|${email}`;
  if (!(await allow(db(), "signInPair", pair)) || !(await allow(db(), "signInVisitor", who)) || !(await allow(db(), "signInAccount", email))) return { error: TRY_LATER };
  if (tooBusy()) return { error: BUSY };
  const id = await verifyLogin(db(), email, password);
  if (id !== null) { await clear(db(), "signInPair", pair); await forgive(db(), "signInVisitor", who); await forgive(db(), "signInAccount", email); }
  if (id === null) return { error: "That email and password don't match." };
  return enter(id, f);
}
export async function signOut() { await stopSession(); revalidatePath("/", "layout"); redirect("/login"); }

export async function updatePassword(f: FormData): Promise<Result> {
  const { user } = await requireUser();
  const next = String(f.get("next") ?? "");
  if (next.length < 10 || next.length > 200) return { error: "Use a new password of at least 10 characters." };
  if (!(await allow(db(), "password", String(user.id)))) return { error: TRY_LATER };
  if (tooBusy()) return { error: BUSY };
  const ok = await changePassword(db(), user.id, String(f.get("current") ?? "").slice(0, 200), next);
  if (!ok) return { error: "The current password is wrong." };
  await clear(db(), "password", String(user.id));
  await startSession(user.id);
  return { ok: "Password changed. Other devices were signed out." };
}
/** The code is in the reply once and never stored, so it can't be shown again. */
export async function createRecoveryCode(f: FormData): Promise<Result & { code?: string; askPassword?: boolean }> {
  const { user } = await requireUser();
  const password = String(f.get("password") ?? "").slice(0, 200);
  // The page may have been open since before the password was needed, so it has no box for it yet.
  if (!password && (await codeStatus(db(), user.id)).needsPassword) return { error: "Enter your password to create a code.", askPassword: true };
  if (!(await allow(db(), "password", String(user.id)))) return { error: TRY_LATER };
  if (tooBusy()) return { error: BUSY };
  const code = await makeCode(db(), user.id, password);
  if (!code) return { error: "That password is wrong." };
  await clear(db(), "password", String(user.id));
  return { code };
}
export async function resetPassword(f: FormData): Promise<Result> {
  const email = text(f, "email", 200), next = String(f.get("next") ?? "");
  if (next.length < 10 || next.length > 200) return { error: "Use a new password of at least 10 characters." };
  if (!(await allow(db(), "recover", await visitor()))) return { error: TRY_LATER };
  if (tooBusy()) return { error: BUSY };
  const id = await resetWithCode(db(), email, text(f, "code", 100), next);
  if (id === null) return { error: "That email and code don't match. A code only works once." };
  await startSession(id);
  revalidatePath("/", "layout");
  redirect("/recovery?reset=1");
}
export async function deleteAccount(f: FormData): Promise<Result> {
  const { user } = await requireUser();
  if (f.get("sure") !== "on") return { error: "Tick the box to confirm." };
  if (!(await allow(db(), "password", String(user.id)))) return { error: TRY_LATER };
  if (tooBusy()) return { error: BUSY };
  if (!(await deleteUser(db(), user.id, String(f.get("password") ?? "").slice(0, 200)))) return { error: "That password is wrong. Nothing was deleted." };
  await clear(db(), "password", String(user.id));
  await stopSession();
  revalidatePath("/", "layout");
  redirect("/login?deleted=1");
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
  await store.saveDay({ date, weightKg, effects, note: String(f.get("note") ?? "").split(/\r\n?|\n/).map((l) => oneLine(l, 500)).join("\n").trim().slice(0, 500) });
  return done("Day saved.");
}
export async function deleteDay(f: FormData) {
  const { store } = await requireUser();
  await store.deleteDay(text(f, "date"));
  revalidatePath("/", "layout");
}
export async function addDose(f: FormData): Promise<Result> {
  const { user, store } = await requireUser();
  const peptide = text(f, "peptide", 40), date = text(f, "date"), amount = parseAmount(text(f, "amount"));
  if (!peptide) return { error: "Enter a peptide name." };
  if (!isDate(date)) return { error: "Pick a date." };
  if (date > todayIn(user.timezone)) return { error: "That date is in the future. Log a dose once you've taken it." };
  if (amount === null) return { error: NUMBER };
  const doseMg = toMg(amount, unitOf(f)), all = await store.doses();
  if (doseMg > MAX_DOSE_MG) return { error: TOO_BIG };
  if (all.filter((d) => d.date === date).length >= 20 || all.length >= 20_000) return { error: "That's more doses than this site can keep." };
  const same = all.some((d) => d.date === date && d.peptide.toLowerCase() === peptide.toLowerCase());
  if (same && f.get("again") !== "on") return { error: `You already logged ${peptide} on this day.`, confirm: true };
  const site = text(f, "site");
  await store.addDose({ peptide, date, doseMg, site: SITES.includes(site) ? site : "" });
  return done("Dose logged.");
}
export async function deleteDose(f: FormData) {
  const { store } = await requireUser();
  await store.deleteDose(Number(f.get("id")));
  revalidatePath("/", "layout");
}

/* Vials */
export async function saveVial(f: FormData): Promise<Result> {
  const { user, store } = await requireUser();
  const peptide = text(f, "peptide", 40), vial = parseAmount(text(f, "vial")), water = parseAmount(text(f, "water"));
  if (!peptide) return { error: "Enter a peptide name." };
  if (vial === null || water === null) return { error: NUMBER };
  if (toMg(vial, unitOf(f)) > MAX_VIAL_MG) return { error: "That's more than any vial holds. Check mg versus mcg." };
  if (water > MAX_WATER_ML) return { error: "That's more water than a vial holds. Make sure it's in mL." };
  if ((await store.vialCount()) >= 1000) return { error: "That's more vials than this site can keep." };
  const mixedOn = text(f, "mixedOn");
  if (!isDate(mixedOn) || mixedOn > todayIn(user.timezone)) return { error: "Pick the day you mixed it." };
  await store.addVial({ peptide, vialMg: toMg(vial, unitOf(f)), waterMl: water, mixedOn });
  return done("Saved as your current vial. Dose screens now show units for it.");
}
export async function deleteVial(f: FormData) {
  const { store } = await requireUser();
  await store.deleteVial(Number(f.get("id")));
  revalidatePath("/", "layout");
}

/* Program */
export async function saveProgram(f: FormData): Promise<Result> {
  const { store } = await requireUser();
  const { plan, error } = parseProgram(f);
  if (error !== undefined) return { error };
  const have = await store.programs();
  if (have.length >= 20 && !have.some((p) => p.peptide.toLowerCase() === plan.peptide.toLowerCase())) return { error: "You can have up to 20 programs. Delete one first." };
  await store.saveProgram(plan);
  return done("Program saved.");
}
export async function deleteProgram(f: FormData) {
  const { store } = await requireUser();
  await store.deleteProgram(Number(f.get("id")));
  revalidatePath("/", "layout");
}

export async function saveSettings(f: FormData): Promise<Result> {
  const { store } = await requireUser();
  const timezone = text(f, "timezone"), weightUnit = f.get("weightUnit") === "kg" ? "kg" : "lb", raw = text(f, "goal");
  if (!isTimezone(timezone)) return { error: "Pick a timezone." };
  const goal = raw ? parseAmount(raw) : null;
  if (raw && goal === null) return { error: NUMBER };
  await store.saveSettings({ timezone, weightUnit, goalKg: goal === null ? null : toKg(goal, weightUnit) });
  return done("Settings saved.");
}
