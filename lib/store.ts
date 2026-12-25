import type { DatabaseSync } from "node:sqlite";
import type { WeightUnit } from "./analysis";
import type { Step } from "./schedule";

export type User = { id: number; email: string; timezone: string; weightUnit: WeightUnit; goalKg: number | null };
export type Day = { date: string; weightKg: number | null; effects: string[]; note: string };
export type Dose = { id: number; peptide: string; date: string; doseMg: number; site: string; vialId: number | null };
export type Vial = { id: number; peptide: string; vialMg: number; waterMl: number; mixedOn: string; remainingMg: number };
export type Program = { id: number; peptide: string; startDate: string; intervalDays: number; steps: Step[] };

type Row = Record<string, string | number | null>;
const rows = (x: unknown) => x as Row[];

/** All reads and writes for one user. There is no way to pass another user's id per call. */
export function storeFor(db: DatabaseSync, userId: number) {
  const run = (sql: string, ...a: (string | number | null)[]) => db.prepare(sql).run(...a);
  const all = (sql: string, ...a: (string | number | null)[]) => rows(db.prepare(sql).all(...a));

  const toVial = (r: Row): Vial => ({
    id: r.id as number, peptide: r.peptide as string, vialMg: r.vial_mg as number,
    waterMl: r.water_ml as number, mixedOn: r.mixed_on as string, remainingMg: (r.vial_mg as number) - (r.used as number),
  });

  const store = {
    days: (): Day[] =>
      all("SELECT * FROM days WHERE user_id = ? ORDER BY date", userId).map((r) => ({
        date: r.date as string, weightKg: r.weight_kg as number | null,
        effects: r.effects ? (r.effects as string).split("|") : [], note: r.note as string,
      })),
    saveDay(d: Day) {
      if (d.weightKg === null && !d.effects.length && !d.note) return store.deleteDay(d.date);
      run(`INSERT INTO days (user_id, date, weight_kg, effects, note) VALUES (?,?,?,?,?)
           ON CONFLICT (user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg, effects = excluded.effects, note = excluded.note`,
        userId, d.date, d.weightKg, d.effects.join("|"), d.note);
    },
    deleteDay(date: string) { run("DELETE FROM days WHERE user_id = ? AND date = ?", userId, date); },

    doses: (): Dose[] =>
      all("SELECT * FROM doses WHERE user_id = ? ORDER BY date, id", userId).map((r) => ({
        id: r.id as number, peptide: r.peptide as string, date: r.date as string,
        doseMg: r.dose_mg as number, site: r.site as string, vialId: r.vial_id as number | null,
      })),
    addDose(d: { peptide: string; date: string; doseMg: number; site: string }) {
      const vial = store.currentVial(d.peptide);
      run("INSERT INTO doses (user_id, peptide, date, dose_mg, site, vial_id) VALUES (?,?,?,?,?,?)",
        userId, d.peptide, d.date, d.doseMg, d.site, vial && vial.mixedOn <= d.date ? vial.id : null);
    },
    deleteDose(id: number) { run("DELETE FROM doses WHERE user_id = ? AND id = ?", userId, id); },

    /** The newest vial for each peptide. */
    vials(): Vial[] {
      const seen = new Set<string>();
      return all(`SELECT v.*, COALESCE((SELECT SUM(dose_mg) FROM doses d WHERE d.vial_id = v.id AND d.user_id = v.user_id), 0) AS used
                  FROM vials v WHERE v.user_id = ? ORDER BY v.id DESC`, userId)
        .map(toVial).filter((v) => { const k = v.peptide.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); });
    },
    currentVial: (peptide: string) => store.vials().find((v) => v.peptide.toLowerCase() === peptide.toLowerCase()),
    addVial(v: { peptide: string; vialMg: number; waterMl: number; mixedOn: string }) {
      run("INSERT INTO vials (user_id, peptide, vial_mg, water_ml, mixed_on) VALUES (?,?,?,?,?)", userId, v.peptide, v.vialMg, v.waterMl, v.mixedOn);
    },
    vialCount: () => Number(all("SELECT count(*) AS n FROM vials WHERE user_id = ?", userId)[0].n),
    deleteVial(id: number) { run("DELETE FROM vials WHERE user_id = ? AND id = ?", userId, id); },

    programs: (): Program[] =>
      all("SELECT * FROM programs WHERE user_id = ? ORDER BY id", userId).map((r) => ({
        id: r.id as number, peptide: r.peptide as string, startDate: r.start_date as string,
        intervalDays: r.interval_days as number, steps: JSON.parse(r.steps as string) as Step[],
      })),
    saveProgram(p: Omit<Program, "id">) {
      run(`INSERT INTO programs (user_id, peptide, start_date, interval_days, steps) VALUES (?,?,?,?,?)
           ON CONFLICT (user_id, peptide) DO UPDATE SET start_date = excluded.start_date, interval_days = excluded.interval_days, steps = excluded.steps`,
        userId, p.peptide, p.startDate, p.intervalDays, JSON.stringify(p.steps));
    },
    deleteProgram(id: number) { run("DELETE FROM programs WHERE user_id = ? AND id = ?", userId, id); },

    saveSettings(s: { timezone: string; weightUnit: WeightUnit; goalKg: number | null }) {
      run("UPDATE users SET timezone = ?, weight_unit = ?, goal_kg = ? WHERE id = ?", s.timezone, s.weightUnit, s.goalKg, userId);
    },
  };
  return store;
}
export type Store = ReturnType<typeof storeFor>;
