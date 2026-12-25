"use client";
import { useState } from "react";
import { addDays, formatDate } from "@/lib/dates";
import { formatDose, formatFixed, formatNumber } from "@/lib/dosing";
import { fromKg, lossByDose, weightTrend, type WeightPoint, type WeightUnit } from "@/lib/analysis";
import { DoseChart, RateBars, WeightChart } from "./charts";

type Planned = { peptide: string; date: string; doseMg: number };
const RANGES = [["7", "1W", "1 week"], ["30", "1M", "1 month"], ["90", "3M", "3 months"], ["180", "6M", "6 months"], ["365", "1Y", "1 year"], ["all", "All", "All time"]] as const;

export function Trends({ weights, doses, planned, peptides, unit, today }: {
  weights: WeightPoint[]; doses: Planned[]; planned: Planned[]; peptides: string[]; unit: WeightUnit; today: string;
}) {
  const [range, setRange] = useState<string>("all");
  const [peptide, setPeptide] = useState(peptides[0] ?? "");
  const from = range === "all" ? "" : addDays(today, -Number(range));
  const same = (d: Planned) => d.peptide.toLowerCase() === peptide.toLowerCase();
  const trend = weightTrend(weights);
  const points = weights.map((w, i) => ({ date: w.date, value: fromKg(w.kg, unit), trend: fromKg(trend[i].kg, unit) })).filter((p) => p.date >= from);
  const taken = doses.filter(same);
  const bars = [
    ...taken.filter((d) => d.date >= from).map((d) => ({ ...d, planned: false })),
    ...planned.filter(same).map((d) => ({ ...d, planned: true })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const periods = lossByDose(taken, weights, today).map((p, i) => ({ ...p, key: `${i}` }));
  const rated = periods.filter((p) => p.lossKgPerWeek !== null);
  const change = points.length > 1 ? points.at(-1)!.trend - points[0].trend : null;

  return (
    <>
      <div className="title sub"><h2>Insights</h2>
      <div className="filters">
        <div className="seg" role="group" aria-label="Date range">
          {RANGES.map(([k, l, name]) => <button key={k} aria-label={name} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}
        </div>
        {peptides.length > 1 && <select aria-label="Peptide" value={peptide} onChange={(e) => setPeptide(e.target.value)}>{peptides.map((p) => <option key={p}>{p}</option>)}</select>}
      </div></div>

      <section className="card">
        <div className="card-head"><h2>Weight trend</h2>
          <p className="legend"><i className="key line-key" /> Trend <i className="key line-key raw" /> Scale weight</p></div>
        {points.length ? <>
          <dl className="stats"><div><dt>Trend</dt><dd>{formatNumber(points.at(-1)!.trend, 1)}<small>{unit}</small></dd></div>
            <div><dt>Change</dt><dd>{change === null ? "–" : signed(change, 1)}{change !== null && <small>{unit}</small>}</dd></div></dl>
          <p className="muted dates">{formatDate(points[0].date)} – {formatDate(points.at(-1)!.date)}</p>
          <WeightChart points={points} unit={unit} />
          <details><summary>View as table</summary><div className="scroll"><table><thead><tr><th>Date</th><th className="num">Scale ({unit})</th><th className="num">Trend ({unit})</th></tr></thead>
            <tbody>{[...points].reverse().map((p) => <tr key={p.date}><td>{formatDate(p.date)}</td><td className="num">{formatFixed(p.value, 1)}</td><td className="num">{formatFixed(p.trend, 1)}</td></tr>)}</tbody></table></div></details>
        </> : <p className="empty">No weigh-ins in this range. <a href="/log">Add today&apos;s weight</a></p>}
      </section>

      <section className="card">
        <div className="card-head"><h2>{peptide || "Dose"}</h2>
          <p className="legend">mg per dose <i className="key" style={{ marginLeft: 12 }} /> Taken <i className="key planned" /> Planned</p></div>
        {bars.length ? <>
          <DoseChart points={bars} />
          <details><summary>View as table</summary><div className="scroll"><table><thead><tr><th>Date</th><th className="num">Dose</th><th>Status</th></tr></thead>
            <tbody>{bars.map((b, i) => <tr key={i}><td>{formatDate(b.date)}</td><td className="num">{formatDose(b.doseMg)}</td><td>{b.planned ? "Planned" : "Taken"}</td></tr>)}</tbody></table></div></details>
        </> : <p className="empty">No doses yet. <a href="/program">Set up your program</a> or <a href="/log">log a dose</a></p>}
      </section>

      <section className="card">
        <div className="card-head"><h2>Weight loss at each dose</h2><p className="muted">{unit} per week, all time</p></div>
        {rated.length ? <RateBars unit={unit} rows={rated.map((p) => ({ key: p.key, label: formatDose(p.doseMg), rate: fromKg(p.lossKgPerWeek!, unit), early: p.early }))} />
          : <p className="empty">This fills in once a dose has at least three weigh-ins across a week or more.</p>}
        {periods.length > 0 && <div className="scroll"><table>
          <thead><tr><th>Dose</th><th>Dates</th><th className="num">Doses</th><th className="num">Weigh-ins</th><th className="num">Change</th><th className="num">Per week</th><th className="num">% of body weight per week</th></tr></thead>
          <tbody>{periods.map((p) => <tr key={p.key}>
            <td>{formatDose(p.doseMg)}</td><td>{formatDate(p.start, "short")} to {formatDate(p.end, "short")}</td>
            <td className="num">{p.doses}</td><td className="num">{p.weighIns}</td>
            {p.lossKg === null ? <td className="num muted" colSpan={3}>Not enough weigh-ins yet</td> : <>
              <td className="num">{signed(-fromKg(p.lossKg, unit), 1)}</td><td className="num">{signed(-fromKg(p.lossKgPerWeek!, unit), 2)}</td><td className="num">{signed(-p.lossPercentPerWeek!, 2)}%</td></>}
          </tr>)}</tbody></table></div>}
        <div className="note"><b>Read this as a clue, not an answer.</b> Retatrutide&apos;s half-life is about 6 days, so the previous dose still affects roughly the first month on a new one. Weight loss also tends to slow with time, so a later dose can look weaker than it is. Food, activity and water weight all count too. A dose marked &ldquo;Early read&rdquo; has under four weeks, or too few weigh-ins, behind it.</div>
      </section>
    </>
  );
}
function signed(n: number, digits: number) {
  const s = formatFixed(Math.abs(n), digits);
  return Number(s) === 0 ? s : `${n < 0 ? "−" : "+"}${s}`;
}
