import type { WeightUnit } from "./analysis";
import type { Db, Row } from "./db";
import type { Step } from "./schedule";

export type User = { id: number; email: string; timezone: string; weightUnit: WeightUnit; goalKg: number | null };
export type Day = { date: string; weightKg: number | null; effects: string[]; note: string };
export type Dose = { id: number; peptide: string; date: string; doseMg: number; site: string; vialId: number | null };
export type Vial = { id: number; peptide: string; vialMg: number; waterMl: number; mixedOn: string; remainingMg: number };
export type Program = { id: number; peptide: string; startDate: string; intervalDays: number; steps: Step[] };

/** Ids come from forms, so anything that isn't one matches nothing. */
const rowId = (n: number) => (Number.isSafeInteger(n) ? n : -1);
const toVial = (r: Row): Vial => ({
  id: r.id as number, peptide: r.peptide as string, vialMg: r.vial_mg as number,
  waterMl: r.water_ml as number, mixedOn: r.mixed_on as string, remainingMg: (r.vial_mg as number) - (r.used as number),
});

/** All reads and writes for one user. There is no way to pass another user's id per call. */
export function storeFor(db: Db, userId: number) {
  const store = {
    days: async (): Promise<Day[]> =>
      (await db.all("SELECT * FROM days WHERE user_id = $1 ORDER BY date", userId)).map((r) => ({
        date: r.date as string, weightKg: r.weight_kg as number | null,
        effects: r.effects ? (r.effects as string).split("|") : [], note: r.note as string,
      })),
    async saveDay(d: Day) {
      if (d.weightKg === null && !d.effects.length && !d.note) return store.deleteDay(d.date);
      await db.run(`INSERT INTO days (user_id, date, weight_kg, effects, note) VALUES ($1,$2,$3,$4,$5)
                    ON CONFLICT (user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg, effects = excluded.effects, note = excluded.note`,
        userId, d.date, d.weightKg, d.effects.join("|"), d.note);
    },
    async deleteDay(date: string) { await db.run("DELETE FROM days WHERE user_id = $1 AND date = $2", userId, date); },

    doses: async (): Promise<Dose[]> =>
      (await db.all("SELECT * FROM doses WHERE user_id = $1 ORDER BY date, id", userId)).map((r) => ({
        id: r.id as number, peptide: r.peptide as string, date: r.date as string,
        doseMg: r.dose_mg as number, site: r.site as string, vialId: r.vial_id as number | null,
      })),
    async addDose(d: { peptide: string; date: string; doseMg: number; site: string }) {
      const vial = await store.currentVial(d.peptide);
      await db.run("INSERT INTO doses (user_id, peptide, date, dose_mg, site, vial_id) VALUES ($1,$2,$3,$4,$5,$6)",
        userId, d.peptide, d.date, d.doseMg, d.site, vial && vial.mixedOn <= d.date ? vial.id : null);
    },
    async deleteDose(id: number) { await db.run("DELETE FROM doses WHERE user_id = $1 AND id = $2", userId, rowId(id)); },

    /** The newest vial for each peptide. */
    async vials(): Promise<Vial[]> {
      const seen = new Set<string>();
      return (await db.all(`SELECT v.*, COALESCE((SELECT SUM(dose_mg) FROM doses d WHERE d.vial_id = v.id AND d.user_id = v.user_id), 0) AS used
                            FROM vials v WHERE v.user_id = $1 ORDER BY v.id DESC`, userId))
        .map(toVial).filter((v) => { const k = v.peptide.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); });
    },
    currentVial: async (peptide: string) => (await store.vials()).find((v) => v.peptide.toLowerCase() === peptide.toLowerCase()),
    async addVial(v: { peptide: string; vialMg: number; waterMl: number; mixedOn: string }) {
      await db.run("INSERT INTO vials (user_id, peptide, vial_mg, water_ml, mixed_on) VALUES ($1,$2,$3,$4,$5)", userId, v.peptide, v.vialMg, v.waterMl, v.mixedOn);
    },
    vialCount: async () => (await db.all("SELECT count(*) AS n FROM vials WHERE user_id = $1", userId))[0].n as number,
    async deleteVial(id: number) { await db.run("DELETE FROM vials WHERE user_id = $1 AND id = $2", userId, rowId(id)); },

    programs: async (): Promise<Program[]> =>
      (await db.all("SELECT * FROM programs WHERE user_id = $1 ORDER BY id", userId)).map((r) => ({
        id: r.id as number, peptide: r.peptide as string, startDate: r.start_date as string,
        intervalDays: r.interval_days as number, steps: JSON.parse(r.steps as string) as Step[],
      })),
    async saveProgram(p: Omit<Program, "id">) {
      await db.run(`INSERT INTO programs (user_id, peptide, start_date, interval_days, steps) VALUES ($1,$2,$3,$4,$5)
                    ON CONFLICT (user_id, lower(peptide)) DO UPDATE SET start_date = excluded.start_date, interval_days = excluded.interval_days, steps = excluded.steps`,
        userId, p.peptide, p.startDate, p.intervalDays, JSON.stringify(p.steps));
    },
    async deleteProgram(id: number) { await db.run("DELETE FROM programs WHERE user_id = $1 AND id = $2", userId, rowId(id)); },

    async saveSettings(s: { timezone: string; weightUnit: WeightUnit; goalKg: number | null }) {
      await db.run("UPDATE users SET timezone = $1, weight_unit = $2, goal_kg = $3 WHERE id = $4", s.timezone, s.weightUnit, s.goalKg, userId);
    },
  };
  return store;
}
export type Store = ReturnType<typeof storeFor>;
