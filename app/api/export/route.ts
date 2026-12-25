import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { storeFor } from "@/lib/store";
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const s = storeFor(db(), user.id);
  const data = { settings: user, days: s.days(), doses: s.doses(), programs: s.programs(), currentVials: s.vials() };
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="peptide-tracker.json"', "Cache-Control": "no-store" },
  });
}
