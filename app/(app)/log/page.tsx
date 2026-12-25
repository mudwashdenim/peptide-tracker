import Link from "next/link";
import { deleteDay, deleteDose, saveDay } from "@/app/actions";
import { AccountPrompt } from "@/components/AccountPrompt";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { DoseForm } from "@/components/DoseForm";
import { fromKg } from "@/lib/analysis";
import { colorVar, peptideColor } from "@/lib/colors";
import { addDays, formatDate, isDate, relativeDay } from "@/lib/dates";
import { formatDose, formatNumber } from "@/lib/dosing";
import { EFFECTS } from "@/lib/options";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { storeFor } from "@/lib/store";
import { overview, samePeptide } from "@/lib/view";
export const metadata = { title: "Log" };

export default async function Log({ searchParams }: { searchParams: Promise<{ date?: string; peptide?: string; all?: string }> }) {
  const user = await currentUser();
  if (!user) return (
    <><div className="title"><h1>Log</h1></div>
      <AccountPrompt title="Create an account to keep a log" next="log">Your weight, doses, side effects and notes are saved for each day, and your charts are built from them.</AccountPrompt></>
  );
  const store = storeFor(db(), user.id);
  const [{ today, doses, vials, programs, peptides }, days] = await Promise.all([overview(user, store), store.days()]);
  const { date: asked, peptide: wanted, all: showAll } = await searchParams;
  const date = typeof asked === "string" && isDate(asked) && asked <= today ? asked : today;
  const day = days.find((d) => d.date === date), unit = user.weightUnit;
  const due = programs.flatMap((p) => p.items.filter((i) => i.date === date && i.status !== "taken").map((i) => ({ peptide: p.peptide, doseMg: i.doseMg })));
  // With two doses on one day, open the form on the one whose button was pressed.
  const planned = due.find((d) => typeof wanted === "string" && samePeptide(d.peptide, wanted)) ?? due[0];
  const byDate = new Map<string, { day?: (typeof days)[number]; doses: typeof doses }>();
  for (const d of days) byDate.set(d.date, { day: d, doses: [] });
  for (const d of doses) { const e = byDate.get(d.date) ?? { doses: [] }; e.doses.push(d); byDate.set(d.date, e); }
  const everything = [...byDate].sort((a, b) => b[0].localeCompare(a[0])), history = showAll ? everything : everything.slice(0, 90);

  return (
    <>
      <div className="title"><div><p className="eyebrow">{formatDate(date, "long")}</p><h1>{date === today ? "Today" : formatDate(date, "short")}</h1></div>
        <div className="pager"><Link className="btn quiet" href={`/log?date=${addDays(date, -1)}`}>Previous day</Link>{date < today && <Link className="btn quiet" href={`/log?date=${addDays(date, 1)}`}>Next day</Link>}</div></div>
      <div className="split">
        <section className="card"><h2>How the day went</h2>
          <ActionForm key={date} action={saveDay} submit="Save day">
            <input type="hidden" name="date" value={date} />
            <label className="narrow">Weight<span className="joined"><input name="weight" inputMode="decimal" autoComplete="off" defaultValue={day?.weightKg ? formatNumber(fromKg(day.weightKg, unit), 1) : ""} /><em>{unit}</em></span></label>
            <fieldset><legend>Side effects</legend><div className="chips">{EFFECTS.map((e) => <label key={e}><input type="checkbox" name="effects" value={e} defaultChecked={day?.effects.includes(e)} /><span>{e}</span></label>)}</div></fieldset>
            <label>Notes<textarea name="note" rows={3} maxLength={500} defaultValue={day?.note} /></label>
          </ActionForm></section>
        <section className="card"><h2>Dose</h2>
          {due.map((d) => <p key={d.peptide} className="hint">Your program has {formatDose(d.doseMg)} of {d.peptide} on this day.</p>)}
          <DoseForm key={`${date}-${doses.length}-${planned?.peptide}`} date={date} today={today} vials={vials} peptide={planned?.peptide ?? programs[0]?.peptide ?? doses.at(-1)?.peptide ?? "Retatrutide"} doseMg={planned?.doseMg} />
        </section>
      </div>
      <section className="card"><h2>History</h2>
        {history.length ? <ul className="history">{history.map(([d, e]) => (
          <li key={d}><div className="hist-date"><Link href={`/log?date=${d}`}>{formatDate(d)}</Link><small>{relativeDay(d, today)}</small></div>
            <div className="hist-body">
              {e.day && <div className="between"><span>{e.day.weightKg !== null && <b>{formatNumber(fromKg(e.day.weightKg, unit), 1)} {unit}</b>} {e.day.effects.join(", ")}{e.day.note && <span className="muted"> {e.day.note}</span>}</span>
                <form action={deleteDay}><input type="hidden" name="date" value={d} /><ConfirmButton question={`Delete the weight and notes for ${formatDate(d)}?`} label={`Delete entry for ${formatDate(d)}`}>Delete</ConfirmButton></form></div>}
              {e.doses.map((x) => <div key={x.id} className="between"><span><i className="key" style={colorVar(peptideColor(peptides, x.peptide))} /> {x.peptide} {formatDose(x.doseMg)}{x.site && <span className="muted"> · {x.site}</span>}</span>
                <form action={deleteDose}><input type="hidden" name="id" value={x.id} /><ConfirmButton question={`Delete this ${x.peptide} dose?`} label={`Delete ${x.peptide} dose on ${formatDate(d)}`}>Delete</ConfirmButton></form></div>)}
            </div></li>))}</ul> : <p className="empty">Nothing logged yet. Your entries will show up here.</p>}
        {history.length < everything.length && <p className="more"><Link className="btn quiet" href="/log?all=1">Show all {everything.length} days</Link></p>}
      </section>
    </>
  );
}
