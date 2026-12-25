import { reminderCalendar } from "@/lib/ics";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { storeFor } from "@/lib/store";
import { overview } from "@/lib/view";
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const q = new URL(req.url).searchParams, time = q.get("time") ?? "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return new Response("Pick a time", { status: 400 });
  const program = overview(user, storeFor(db(), user.id)).programs.find((p) => p.id === Number(q.get("program")));
  if (!program) return new Response("Program not found", { status: 404 });
  const doses = program.items.filter((i) => i.status === "due" || i.status === "upcoming");
  return new Response(reminderCalendar({ programId: program.id, peptide: program.peptide, doses, time, discreet: q.get("discreet") === "1" }), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="dose-reminders.ics"', "Cache-Control": "no-store" },
  });
}
