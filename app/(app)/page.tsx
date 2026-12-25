import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";
import { Spark } from "@/components/charts";
import { Trends } from "@/components/Trends";
import { WeekStrip } from "@/components/WeekStrip";
import { fromKg, weightTrend } from "@/lib/analysis";
import { colorVar, peptideColor } from "@/lib/colors";
import { formatDate, relativeDay } from "@/lib/dates";
import { formatDose, formatDraw, formatNumber } from "@/lib/dosing";
import { requireUser } from "@/lib/session";
import { overview, unitsWithVial } from "@/lib/view";

export default async function Overview() {
  const { user, store } = await requireUser();
  const [{ today, doses, programs, peptides }, days] = await Promise.all([overview(user, store), store.days()]);
  const weights = days.filter((d) => d.weightKg !== null).map((d) => ({ date: d.date, kg: d.weightKg! }));
  const unit = user.weightUnit, show = (kg: number) => formatNumber(fromKg(kg, unit), 1);
  const first = weights[0], last = weights.at(-1);
  const lost = first && last ? first.kg - last.kg : 0;
  const planned = programs.flatMap((p) => p.items.filter((i) => i.status === "due" || i.status === "upcoming").map((i) => ({ peptide: p.peptide, date: i.date, doseMg: i.doseMg })));
  const recent = weightTrend(weights).slice(-7).map((w) => w.kg);
  const total = first && user.goalKg ? first.kg - user.goalKg : 0;
  const progress = total > 0 ? Math.min(1, Math.max(0, lost / total)) : null;

  return (
    <>
      <Backdrop />
      <div className="title"><div><p className="eyebrow">{formatDate(today, "long")}</p><h1>Overview</h1></div><Link href="/log" className="btn">Log today</Link></div>
      <WeekStrip today={today} weighed={new Set(weights.map((w) => w.date))} taken={doses} planned={planned} peptides={peptides} />
      {programs.map((p) => {
        const item = p.due ?? p.next, units = item && unitsWithVial(p.vial, item.doseMg);
        return (
          <section key={p.id} className={p.due ? "card next due" : "card next"}>
            <div>
              <p className="muted">{peptides.length > 1 && <i className="key" style={colorVar(peptideColor(peptides, p.peptide))} />} {p.peptide}</p>
              {item ? <><p className="next-main">{p.due ? "Dose day" : `Next dose ${relativeDay(item.date, today).toLowerCase()}`}: {formatDose(item.doseMg)}</p>
                <p className="muted">{formatDate(item.date)} · Step {item.step + 1} of {p.steps.length}{units !== null && units !== undefined && ` · ${formatDraw(units)} from your current vial`}</p></>
                : <><p className="next-main">Program finished</p><p className="muted">Add steps to keep the schedule and reminders going.</p></>}
              {p.unlogged && <p className="warn">Your {formatDate(p.unlogged.date, "short")} dose isn&apos;t logged. <Link href={`/log?date=${p.unlogged.date}&peptide=${encodeURIComponent(p.peptide)}`}>Log it if you took it</Link></p>}
            </div>
            <Link className={p.due ? "btn" : "btn quiet"} href={p.due ? `/log?peptide=${encodeURIComponent(p.peptide)}` : "/program"}>{p.due ? "Log dose" : "View program"}</Link>
          </section>
        );
      })}
      {!programs.length && <section className="card next"><div><p className="next-main">Set up your dose program</p><p className="muted">Enter your own doses and dates to see what&apos;s next and get reminders.</p></div><Link className="btn quiet" href="/program">Set up program</Link></section>}

      <div className="tiles">
        <div className="card tile"><h3>Weight</h3><em>{last ? relativeDay(last.date, today) : "No weigh-ins yet"}</em><Spark values={recent} />
          <b>{last ? show(last.kg) : "–"}<small>{last && unit}</small></b></div>
        <div className="card tile"><h3>{lost < 0 ? "Gained" : "Lost"} so far</h3><em>{first ? `Since ${formatDate(first.date, "short")}` : "From your first weigh-in"}</em>
          <p className="big">{first ? `${formatNumber((Math.abs(lost) / first.kg) * 100, 1)}%` : ""}</p>
          <b>{first ? show(Math.abs(lost)) : "–"}<small>{first && unit}</small></b></div>
        <div className="card tile"><h3>Goal progress</h3><em>{user.goalKg ? `Goal ${show(user.goalKg)} ${unit}` : <Link href="/settings">Set a goal</Link>}</em>
          <div className="meter">{progress !== null && <i style={{ width: `${progress * 100}%` }} />}</div>
          <b>{user.goalKg && last ? show(Math.max(0, last.kg - user.goalKg)) : "–"}<small>{user.goalKg && last ? `${unit} to go` : ""}</small></b></div>
      </div>

      <Trends weights={weights} unit={unit} today={today} peptides={peptides}
        doses={doses.map(({ peptide, date, doseMg }) => ({ peptide, date, doseMg }))}
        planned={planned} />
    </>
  );
}
