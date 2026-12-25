// Calendar dates are plain "YYYY-MM-DD" strings, so a dose day never shifts
// with a timezone. Arithmetic is done in UTC to stay clear of daylight saving.
const DAY = 86_400_000;

export function isDate(s: string): boolean {
  // A typo like 0026 or 20266 would stretch every chart, so only this century counts.
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const dayNumber = (s: string) => Date.parse(`${s}T00:00:00Z`) / DAY;
export const fromDayNumber = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fromDayNumber(dayNumber(s) + n);
export const diffDays = (from: string, to: string) => dayNumber(to) - dayNumber(from);

/** Monday to Sunday of the week containing `s`. */
export function weekOf(s: string): string[] {
  const n = dayNumber(s), monday = n - ((n + 3) % 7);
  return Array.from({ length: 7 }, (_, i) => fromDayNumber(monday + i));
}

export function todayIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function isTimezone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
export function formatDate(s: string, style: "short" | "medium" | "long" | "month" = "medium"): string {
  const o: Intl.DateTimeFormatOptions =
    style === "short" ? { month: "short", day: "numeric" }
    : style === "month" ? { month: "short", year: "numeric" }
    : style === "medium" ? { month: "short", day: "numeric", year: "numeric" }
    : { weekday: "long", month: "long", day: "numeric" };
  return new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(new Date(`${s}T00:00:00Z`));
}
export function relativeDay(date: string, today: string): string {
  const n = diffDays(today, date);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}
