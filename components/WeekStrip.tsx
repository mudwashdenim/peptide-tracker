import Link from "next/link";
import { formatDate, weekOf } from "@/lib/dates";
import { formatDose } from "@/lib/dosing";

type DoseMark = { date: string; doseMg: number };
/** This week at a glance: a filled bar is logged, an outlined one is planned. */
export function WeekStrip({ today, weighed, taken, planned }: { today: string; weighed: Set<string>; taken: DoseMark[]; planned: DoseMark[] }) {
  const week = weekOf(today);
  const logged = week.filter((d) => weighed.has(d)).length;
  const dosed = taken.filter((d) => week.includes(d.date)), ahead = planned.filter((d) => week.includes(d.date));
  return (
    <section className="week" aria-label="This week">
      <div className="week-days">{week.map((d) => {
        const dose = dosed.find((x) => x.date === d), plan = ahead.find((x) => x.date === d);
        const what = [weighed.has(d) && "weight logged", dose && `${formatDose(dose.doseMg)} taken`, !dose && plan && `${formatDose(plan.doseMg)} planned`].filter(Boolean).join(", ") || "nothing logged";
        const cells = <><i className={weighed.has(d) ? "cell on" : "cell"} /><i className={dose ? "cell on" : plan ? "cell plan" : "cell"} /><b>{formatDate(d, "long")[0]}</b></>;
        const label = `${formatDate(d, "long")}: ${what}`;
        return d <= today ? <Link key={d} href={`/log?date=${d}`} className={d === today ? "today" : undefined} aria-label={label} title={label}>{cells}</Link>
          : <span key={d} role="img" aria-label={label} title={label}>{cells}</span>;
      })}</div>
      <div className="week-sum"><p><b>{logged} of 7</b><small>weigh-ins</small></p>
        <p><b>{dosed.length} of {dosed.length + ahead.length}</b><small>{dosed.length + ahead.length === 1 ? "dose" : "doses"}</small></p></div>
    </section>
  );
}
