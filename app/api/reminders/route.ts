import { randomUUID } from "node:crypto";
import { isDate } from "@/lib/dates";
import { parseProgram } from "@/lib/program";
import { buildSchedule } from "@/lib/schedule";
import { reminderCalendar } from "@/lib/ics";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { storeFor } from "@/lib/store";
import { overview } from "@/lib/view";
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const file = (p: Parameters<typeof reminderCalendar>[0]) => new Response(reminderCalendar(p), {
  headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="dose-reminders.ics"', "Cache-Control": "no-store" },
});

/** Reminders for a program that isn't saved. No account needed, and nothing is stored. */
export async function POST(req: Request) {
  // A full 52-step form is about 2 KB.
  if (!(Number(req.headers.get("content-length") ?? NaN) <= 50_000)) return new Response("That form is too large", { status: 413 });
  const f = await req.formData().catch(() => null);
  if (!f) return new Response("Send the program form", { status: 400 });
  const { plan, error } = parseProgram(f), time = String(f.get("time") ?? ""), today = String(f.get("today") ?? "");
  if (error !== undefined) return new Response(error, { status: 400 });
  if (!TIME.test(time)) return new Response("Pick a time", { status: 400 });
  const doses = buildSchedule(plan).filter((d) => !isDate(today) || d.date >= today);
  return file({ programId: `guest-${randomUUID()}`, peptide: plan.peptide, doses, time, discreet: f.get("discreet") === "1" });
}
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const q = new URL(req.url).searchParams, time = q.get("time") ?? "";
  if (!TIME.test(time)) return new Response("Pick a time", { status: 400 });
  const program = (await overview(user, storeFor(db(), user.id))).programs.find((p) => p.id === Number(q.get("program")));
  if (!program) return new Response("Program not found", { status: 404 });
  const doses = program.items.filter((i) => i.status === "due" || i.status === "upcoming");
  return file({ programId: program.id, peptide: program.peptide, doses, time, discreet: q.get("discreet") === "1" });
}
