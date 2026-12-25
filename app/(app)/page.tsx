import Link from "next/link";
import { Trends } from "@/components/Trends";
import { fromKg } from "@/lib/analysis";
import { formatDate, relativeDay } from "@/lib/dates";
import { formatDose, formatDraw, formatNumber } from "@/lib/dosing";
import { requireUser } from "@/lib/session";
import { overview, unitsWithVial } from "@/lib/view";

export default async function Overview() {
  const { user, store } = await requireUser();
  const { today, doses, programs } = overview(user, store);
  const weights = store.days().filter((d) => d.weightKg !== null).map((d) => ({ date: d.date, kg: d.weightKg! }));
  const unit = user.weightUnit, show = (kg: number) => formatNumber(fromKg(kg, unit), 1);
  const first = weights[0], last = weights.at(-1);
  const lost = first && last ? first.kg - last.kg : 0;
  const seen = new Map([...programs, ...doses].map((x) => [x.peptide.toLowerCase(), x.peptide]));
  const peptides = [...seen.values()].sort((a, b) => Number(b.toLowerCase() === "retatrutide") - Number(a.toLowerCase() === "retatrutide"));

  return (
    <>
      <div className="title"><h1>{formatDate(today, "long")}</h1><Link href="/log" className="btn">Log today</Link></div>
      {programs.map((p) => {
        const item = p.due ?? p.next, units = item && unitsWithVial(p.vial, item.doseMg);
        return (
          <section key={p.id} className={p.due ? "card next due" : "card next"}>
            <div>
              <p className="muted">{p.peptide}</p>
              {item ? <><p className="next-main">{p.due ? "Dose day" : `Next dose ${relativeDay(item.date, today).toLowerCase()}`}: {formatDose(item.doseMg)}</p>
                <p className="muted">{formatDate(item.date)} · Step {item.step + 1} of {p.steps.length}{units !== null && units !== undefined && ` · ${formatDraw(units)} from your current vial`}</p></>
                : <><p className="next-main">Program finished</p><p className="muted">Add steps to keep the schedule and reminders going.</p></>}
              {p.unlogged && <p className="warn">Your {formatDate(p.unlogged.date, "short")} dose isn&apos;t logged. <Link href={`/log?date=${p.unlogged.date}`}>Log it if you took it</Link></p>}
            </div>
            <Link className={p.due ? "btn" : "btn quiet"} href={p.due ? "/log" : "/program"}>{p.due ? "Log dose" : "View program"}</Link>
          </section>
        );
      })}
      {!programs.length && <section className="card next"><div><p className="next-main">Set up your dose program</p><p className="muted">Enter your own doses and dates to see what&apos;s next and get reminders.</p></div><Link className="btn quiet" href="/program">Set up program</Link></section>}

      <div className="tiles">
        <div className="card tile"><span>Current weight</span><b>{last ? show(last.kg) : "–"}<small>{last && unit}</small></b><em>{last ? relativeDay(last.date, today) : "No weigh-ins yet"}</em></div>
        <div className="card tile"><span>{lost < 0 ? "Gained" : "Lost"} so far</span><b>{first ? show(Math.abs(lost)) : "–"}<small>{first && unit}</small></b><em>{first ? `${formatNumber((Math.abs(lost) / first.kg) * 100, 1)}% since ${formatDate(first.date, "short")}` : "Starts with your first weigh-in"}</em></div>
        <div className="card tile"><span>To goal</span><b>{user.goalKg && last ? show(Math.max(0, last.kg - user.goalKg)) : "–"}<small>{user.goalKg && last ? unit : ""}</small></b><em>{user.goalKg ? `Goal ${show(user.goalKg)} ${unit}` : <Link href="/settings">Set a goal</Link>}</em></div>
      </div>

      <Trends weights={weights} unit={unit} today={today} peptides={peptides}
        doses={doses.map(({ peptide, date, doseMg }) => ({ peptide, date, doseMg }))}
        planned={programs.flatMap((p) => p.items.filter((i) => i.status === "due" || i.status === "upcoming").map((i) => ({ peptide: p.peptide, date: i.date, doseMg: i.doseMg })))} />
    </>
  );
}
