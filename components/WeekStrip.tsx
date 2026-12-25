import Link from "next/link";
import { colorVar, peptideColor } from "@/lib/colors";
import { formatDate, weekOf } from "@/lib/dates";
import { formatDose } from "@/lib/dosing";

type DoseMark = { peptide: string; date: string; doseMg: number };
/** This week at a glance: a filled bar is logged, an outlined one is planned. With several peptides, each gets a row. */
export function WeekStrip({ today, weighed, taken, planned, peptides }: { today: string; weighed: Set<string>; taken: DoseMark[]; planned: DoseMark[]; peptides: string[] }) {
  const week = weekOf(today);
  const inWeek = (list: DoseMark[], p?: string) => list.filter((d) => week.includes(d.date) && (!p || d.peptide.toLowerCase() === p.toLowerCase()));
  const current = peptides.filter((p) => inWeek(taken, p).length || inWeek(planned, p).length);
  const rows = (current.length > 1 ? current : [undefined]).map((p) => ({ name: p, color: p ? peptideColor(peptides, p) : "var(--accent)", taken: inWeek(taken, p), planned: inWeek(planned, p) }));
  return (
    <section className="week" aria-label="This week">
      <div className="week-days">{week.map((d) => {
        const marks = rows.map((r) => ({ ...r, dose: r.taken.find((x) => x.date === d), plan: r.planned.find((x) => x.date === d) }));
        const what = [weighed.has(d) && "weight logged", ...marks.map((m) => m.dose ? `${m.dose.peptide} ${formatDose(m.dose.doseMg)} taken` : m.plan && `${m.plan.peptide} ${formatDose(m.plan.doseMg)} planned`)].filter(Boolean).join(", ") || "nothing logged";
        const cells = <><i className={weighed.has(d) ? "cell on" : "cell"} />
          {marks.map((m, i) => <i key={i} className={m.dose ? "cell on" : m.plan ? "cell plan" : "cell"} style={colorVar(m.color)} />)}<b>{formatDate(d, "long")[0]}</b></>;
        const label = `${formatDate(d, "long")}: ${what}`;
        return d <= today ? <Link key={d} href={`/log?date=${d}`} className={d === today ? "today" : undefined} aria-label={label} title={label}>{cells}</Link>
          : <span key={d} role="img" aria-label={label} title={label}>{cells}</span>;
      })}</div>
      <div className="week-sum"><p><b>{week.filter((d) => weighed.has(d)).length} of 7</b><small>weigh-ins</small></p>
        {rows.map((r) => { const all = r.taken.length + r.planned.length; return <p key={r.name ?? "all"}><b>{r.taken.length} of {all}</b><small>{r.name ?? (all === 1 ? "dose" : "doses")}</small></p>; })}</div>
      <p className="legend"><i className="key" style={colorVar("var(--soft)")} /> Logged <i className="key planned" style={colorVar("var(--soft)")} /> Planned</p>
    </section>
  );
}
