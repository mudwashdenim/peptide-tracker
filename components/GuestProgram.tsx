"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Result } from "@/app/actions";
import { todayIn } from "@/lib/dates";
import { clearDraft, readDraft, writeDraft } from "@/lib/draft";
import { parseProgram, samePlan, type NewProgram } from "@/lib/program";
import { buildSchedule } from "@/lib/schedule";
import type { Program } from "@/lib/store";
import { ProgramForm } from "./ProgramForm";
import { ReminderFields } from "./ReminderFields";

/** The program builder without an account. Nothing is stored on the server until they create one. */
export function GuestProgram() {
  const [ready, setReady] = useState<{ today: string; draft: NewProgram | null }>();
  const router = useRouter();
  // The date and any earlier draft are only known in the browser.
  useEffect(() => setReady({ today: todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone), draft: readDraft() }), []);
  if (!ready) return <p className="muted">Loading…</p>;
  const { today, draft } = ready;

  async function save(f: FormData): Promise<Result> {
    const { plan, error } = parseProgram(f);
    if (error !== undefined) return { error };
    writeDraft(plan);
    router.push("/signup?next=program");
    return {};
  }
  function checkDownload(f: FormData): Result {
    const { plan, error } = parseProgram(f);
    if (error !== undefined) return { error };
    return buildSchedule(plan).some((d) => d.date >= today) ? {} : { error: "Every dose day in this program is in the past." };
  }
  return (
    <ProgramForm plan={draft ?? undefined} today={today} action={save} check={checkDownload} preview after={
      <div className="stack after">
        <p className="muted">Saving needs an account. What you&apos;ve entered comes with you.</p>
        <h3>Phone and computer reminders</h3>
        <p className="muted">No account needed. Download your dose days with an alert at the time you choose, then open the file in Apple, Google or Outlook Calendar. Put them in their own calendar so you can swap them if the program changes.</p>
        <div className="inline"><ReminderFields /><input type="hidden" name="today" value={today} />
          <button className="btn quiet" formAction="/api/reminders" formMethod="post">Download reminders</button></div>
      </div>} />
  );
}

/** After signing in: confirms the carried-over program was saved, or asks before replacing one that's already there. */
export function CarriedProgram({ programs, today }: { programs: Program[]; today: string }) {
  const [draft, setDraft] = useState<NewProgram | null>(null), [saved, setSaved] = useState(false);
  useEffect(() => {
    const d = readDraft();
    if (!d) return;
    if (programs.some((p) => samePlan(p, d))) { clearDraft(); setDraft(null); setSaved(true); } else setDraft(d);
  }, [programs]);
  if (saved) return <p role="status" className="msg">The program you built is saved to your account.</p>;
  if (!draft) return null;
  const replaces = programs.some((p) => p.peptide.toLowerCase() === draft.peptide.toLowerCase());
  return (
    <section className="card">
      <div className="card-head"><h2>The program you built before signing in</h2>
        <button className="link danger" onClick={() => { clearDraft(); setDraft(null); }}>Discard</button></div>
      <p className="muted">{replaces ? `You already have a ${draft.peptide} program, so this one isn't saved yet. Saving it replaces the one you have. Logged doses stay.` : "It isn't saved yet."}</p>
      <ProgramForm plan={draft} today={today} onDone={() => { clearDraft(); setDraft(null); setSaved(true); }} />
    </section>
  );
}
