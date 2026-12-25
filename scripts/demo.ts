// Adds example accounts with made-up histories: npm run demo
// Only ever touches accounts ending in @demo.test. Run it again to refresh the
// dates; anything typed into the example accounts is replaced, passwords stay.
// To refresh just one: npm run demo -- two
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { hashPassword } from "../lib/accounts";
import { KG_PER_LB, type WeightUnit } from "../lib/analysis";
import { addDays, dayNumber, diffDays, todayIn } from "../lib/dates";
import { isLocal, migrate, openDb } from "../lib/db";
import { buildSchedule, type Step } from "../lib/schedule";
import { storeFor, type Store } from "../lib/store";

const DB = process.env.DATABASE_URL ?? "";
// The example accounts are for this computer only, never for a site other people can reach.
if (!DB || process.env.VERCEL || !isLocal(DB)) throw new Error("Example accounts can only be added to a database on this computer.");
const LOGINS = process.env.DEMO_LOGINS ?? resolve("data/demo-logins.txt");

/** Same numbers every run, so a test failure can be reproduced. */
function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, normal, pick: <T,>(list: T[]) => list[Math.floor(next() * list.length)] };
}
type Taken = { date: string; doseMg: number };
const NOTES = ["Slept badly", "Long travel day", "Big dinner out", "Good workout", "Skipped breakfast, not hungry", "Drank more water today", "Work was stressful", "Walked 10k steps", "Salty takeout last night"];
const SITES = ["Abdomen left", "Abdomen right", "Thigh left", "Thigh right"];

/**
 * Loss follows how much is in the body (6 day half-life) and slows toward a
 * floor. On top of that sits water weight that drifts from day to day.
 */
async function weighIns(store: Store, p: {
  seed: number; from: string; to: string; startKg: number; floor: number; speed: number; unit: WeightUnit; taken: Taken[];
  odds: number; skip?: (date: string) => boolean;
}) {
  const r = random(p.seed);
  let kg = p.startKg, level = 0, water = 0, raisedOn = "", lastDose = 0;
  for (let date = p.from; date <= p.to; date = addDays(date, 1)) {
    level *= 2 ** (-1 / 6);
    for (const d of p.taken.filter((t) => t.date === date)) {
      level += d.doseMg;
      if (d.doseMg > lastDose) raisedOn = date;
      lastDose = d.doseMg;
    }
    kg -= p.speed * (level / (level + 6)) * (kg - p.startKg * p.floor);
    water = water * 0.55 + r.normal() * 0.45;
    const weekday = (dayNumber(date) + 3) % 7;
    const scale = kg + water + (weekday === 0 ? 0.35 : 0);
    const weighed = r.next() < (weekday > 4 ? p.odds * 0.75 : p.odds);
    const sinceRaise = raisedOn ? diffDays(raisedOn, date) : 99;
    const rough = r.next() < (sinceRaise >= 1 && sinceRaise <= 4 ? 0.55 : 0.05);
    const note = r.next() < 0.08 ? r.pick(NOTES) : "";
    if (p.skip?.(date)) continue;
    // Bathroom scales read in steps of 0.2 lb or 0.1 kg.
    const shown = p.unit === "lb" ? Math.round((scale / KG_PER_LB) * 5) / 5 * KG_PER_LB : Math.round(scale * 10) / 10;
    const effects = rough ? [...new Set([r.pick(["Nausea", "Low appetite", "Fatigue"]), r.pick(["Nausea", "Constipation", "Reflux", "Headache"])])] : [];
    await store.saveDay({ date, weightKg: weighed ? shown : null, effects, note });
  }
}
/** Logs doses in order, opening a new vial when the current one runs short. */
async function logDoses(store: Store, peptide: string, taken: Taken[], vialMg: number, waterMl: number) {
  for (const [i, d] of taken.entries()) {
    const vial = await store.currentVial(peptide);
    if (!vial || vial.remainingMg < d.doseMg - 1e-9) await store.addVial({ peptide, vialMg, waterMl, mixedOn: d.date });
    await store.addDose({ peptide, ...d, site: SITES[i % SITES.length] });
  }
}
const plan = (startDate: string, steps: Step[], intervalDays = 7) => ({ startDate, steps, intervalDays });
const until = (doses: Taken[], date: string) => doses.filter((d) => d.date <= date).map(({ date, doseMg }) => ({ date, doseMg }));
const RETA = "Retatrutide";

type Profile = { email: string; about: string; timezone: string; unit: WeightUnit; goalKg: number | null; fill: (s: Store, today: string) => Promise<void> };
const PROFILES: Profile[] = [
  { email: "steady@demo.test", about: "18 weeks into a stepped program, every dose taken", timezone: "America/New_York", unit: "lb", goalKg: 190 * KG_PER_LB,
    async fill(s, today) {
      const start = addDays(today, -7 * 18 + 3);
      const p = plan(start, [{ doseMg: 2, weeks: 4 }, { doseMg: 4, weeks: 4 }, { doseMg: 6, weeks: 4 }, { doseMg: 8, weeks: 4 }, { doseMg: 10, weeks: 8 }]);
      const taken = until(buildSchedule(p), today);
      await s.saveProgram({ peptide: RETA, ...p });
      await logDoses(s, RETA, taken, 20, 2);
      await weighIns(s, { seed: 11, from: addDays(start, -5), to: today, startKg: 112, floor: 0.68, speed: 0.0085, unit: "lb", taken, odds: 0.85 });
    } },
  { email: "gaps@demo.test", about: "missed and late doses, a two-week gap, weighs in kg", timezone: "Europe/London", unit: "kg", goalKg: 78,
    async fill(s, today) {
      const start = addDays(today, -7 * 13 - 2), away = [addDays(start, 45), addDays(start, 60)];
      const p = plan(start, [{ doseMg: 2, weeks: 6 }, { doseMg: 4, weeks: 6 }, { doseMg: 6, weeks: 6 }]);
      // Skips the 3rd dose, the one while away, and the latest. Two are taken late.
      const all = until(buildSchedule(p), today);
      const taken = all.flatMap((d, i) => (i === 2 || i === 7 || i === all.length - 1 ? [] : [{ ...d, date: addDays(d.date, i === 4 ? 2 : i === 9 ? 1 : 0) }]));
      await s.saveProgram({ peptide: RETA, ...p });
      await logDoses(s, RETA, taken, 10, 1);
      await weighIns(s, { seed: 23, from: start, to: addDays(today, -1), startKg: 94, floor: 0.72, speed: 0.008, unit: "kg", taken, odds: 0.45, skip: (d) => d >= away[0] && d <= away[1] });
    } },
  { email: "plateau@demo.test", about: "finished the program, weight flat for about two months", timezone: "America/Chicago", unit: "lb", goalKg: 165 * KG_PER_LB,
    async fill(s, today) {
      const start = addDays(today, -7 * 34);
      const p = plan(start, [{ doseMg: 2, weeks: 4 }, { doseMg: 4, weeks: 8 }, { doseMg: 8, weeks: 16 }]);
      await s.saveProgram({ peptide: RETA, ...p });
      // Keeps logging the last dose after the program ends.
      const after = Array.from({ length: 6 }, (_, i) => ({ date: addDays(start, 7 * (28 + i)), doseMg: 8 }));
      const taken = [...until(buildSchedule(p), today), ...after];
      await logDoses(s, RETA, taken, 24, 3);
      await weighIns(s, { seed: 37, from: addDays(start, -3), to: today, startKg: 98, floor: 0.83, speed: 0.03, unit: "lb", taken, odds: 0.7 });
    } },
  { email: "two@demo.test", about: "a weekly peptide plus two cycles of a daily one, both due today", timezone: "America/Los_Angeles", unit: "lb", goalKg: 150 * KG_PER_LB,
    async fill(s, today) {
      const start = addDays(today, -7 * 16), daily = addDays(today, -28);
      const weekly = plan(start, [{ doseMg: 1, weeks: 4 }, { doseMg: 2, weeks: 12 }, { doseMg: 4, weeks: 4 }]);
      const other = plan(daily, [{ doseMg: 0.25, weeks: 6 }], 1);
      await s.saveProgram({ peptide: RETA, ...weekly });
      await s.saveProgram({ peptide: "BPC-157", ...other });
      const taken = until(buildSchedule(weekly), addDays(today, -1));
      // 10 mg in 3 mL makes today's 4 mg more than one syringe holds.
      await logDoses(s, RETA, taken, 10, 3);
      await s.addVial({ peptide: RETA, vialMg: 10, waterMl: 3, mixedOn: addDays(today, -1) });
      // An earlier four-week cycle, then a break, then the current one with two days missed.
      const cycle = Array.from({ length: 28 }, (_, i) => ({ date: addDays(start, 21 + i), doseMg: 0.25 }));
      await logDoses(s, "BPC-157", [...cycle, ...until(buildSchedule(other), addDays(today, -1)).filter((_, i) => i !== 6 && i !== 13)], 5, 2);
      await weighIns(s, { seed: 41, from: start, to: today, startKg: 84, floor: 0.75, speed: 0.008, unit: "lb", taken, odds: 0.8 });
    } },
  { email: "new@demo.test", about: "brand new, nothing entered yet", timezone: "America/New_York", unit: "lb", goalKg: null, async fill() {} },
];

const saved = new Map(existsSync(LOGINS) ? readFileSync(LOGINS, "utf8").split("\n").map((l) => l.split(/\s+/)).filter((l) => l[0].endsWith("@demo.test")).map((l) => [l[0], l[1]]) : []);
const letters = "abcdefghjkmnpqrstuvwxyz23456789";
const password = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join("")).join("-");

async function main() {
  const only = process.argv[2];
  const accounts = await Promise.all(PROFILES.map(async (p) => { const pw = saved.get(p.email) ?? password(); return { ...p, pw, hash: await hashPassword(pw) }; }));
  const db = openDb(DB);
  try {
    await migrate(db);
    await db.transaction(async (tx) => {
      for (const a of accounts.filter((a) => !only || a.email === `${only}@demo.test`)) {
        await tx.run("DELETE FROM users WHERE email = $1", a.email);
        const [{ id }] = await tx.all("INSERT INTO users (email, password_hash, timezone, weight_unit, goal_kg) VALUES ($1,$2,$3,$4,$5) RETURNING id", a.email, a.hash, a.timezone, a.unit, a.goalKg);
        await a.fill(storeFor(tx, id as number), todayIn(a.timezone));
      }
    });
  } finally { await db.close(); }
  mkdirSync(dirname(LOGINS), { recursive: true });
  writeFileSync(LOGINS, `Example accounts for Peptide Tracker. All of their data is made up.\n\n${accounts.map((a) => `${a.email.padEnd(20)} ${a.pw}   ${a.about}`).join("\n")}\n`, { mode: 0o600 });
  console.log(`Added ${only ? `${only}@demo.test` : `${accounts.length} example accounts`}. Logins are in ${LOGINS}`);
}
await main();
