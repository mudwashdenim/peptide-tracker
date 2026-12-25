"use client";
import { useState } from "react";
import { doseSpans, fromKg, lossByPhase, weightTrend, type PeptideDose, type Phase, type WeightPoint, type WeightUnit } from "@/lib/analysis";
import { colorVar, peptideColor } from "@/lib/colors";
import { addDays, formatDate } from "@/lib/dates";
import { formatDose, formatFixed, formatNumber } from "@/lib/dosing";
import { DoseChart, RateBars, WeightChart } from "./charts";

const RANGES = [["7", "1W", "1 week"], ["30", "1M", "1 month"], ["90", "3M", "3 months"], ["180", "6M", "6 months"], ["365", "1Y", "1 year"], ["all", "All", "All time"]] as const;

export function Trends({ weights, doses, planned, peptides, unit, today }: {
  weights: WeightPoint[]; doses: PeptideDose[]; planned: PeptideDose[]; peptides: string[]; unit: WeightUnit; today: string;
}) {
  const [range, setRange] = useState<string>("all");
  const [hidden, setHidden] = useState<string[]>([]);
  const many = peptides.length > 1;
  const from = range === "all" ? "" : addDays(today, -Number(range));
  const trend = weightTrend(weights);
  const points = weights.map((w, i) => ({ date: w.date, value: fromKg(w.kg, unit), trend: fromKg(trend[i].kg, unit) })).filter((p) => p.date >= from);
  const change = points.length > 1 ? points.at(-1)!.trend - points[0].trend : null;
  const spanLanes = many ? peptides.map((p) => ({ peptide: p, color: peptideColor(peptides, p), spans: doseSpans(doses, p, today) })) : [];

  const doseLanes = peptides.map((p) => {
    const own = (d: PeptideDose) => d.peptide.toLowerCase() === p.toLowerCase();
    return { peptide: p, color: peptideColor(peptides, p), points: [
      ...doses.filter((d) => own(d) && d.date >= from).map((d) => ({ date: d.date, doseMg: d.doseMg, planned: false })),
      ...planned.filter(own).map((d) => ({ date: d.date, doseMg: d.doseMg, planned: true })),
    ].sort((a, b) => a.date.localeCompare(b.date)) };
  }).filter((l) => l.points.length);
  const shown = doseLanes.filter((l) => !hidden.includes(l.peptide));
  const bars = shown.flatMap((l) => l.points.map((p) => ({ ...p, peptide: l.peptide }))).sort((a, b) => a.date.localeCompare(b.date));

  const phases = lossByPhase(doses, weights, peptides, today);
  const rated = phases.filter((p) => p.lossKgPerWeek !== null);
  const mix = (p: Phase) => many
    ? <span className="mix">{p.parts.map((x) => <span key={x.peptide}><i className="key" style={colorVar(peptideColor(peptides, x.peptide))} /> {x.peptide} {formatDose(x.doseMg)}</span>)}</span>
    : formatDose(p.parts[0].doseMg);

  return (
    <>
      <div className="title sub"><h2>Insights</h2>
        <div className="seg range" role="group" aria-label="Date range">
          {RANGES.map(([k, l, name]) => <button key={k} aria-label={`${l}, ${name}`} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}
        </div></div>

      <section className="card">
        <div className="card-head"><h2>Weight trend</h2>
          <p className="legend"><i className="key line-key" /> Trend <i className="key line-key raw" /> Scale weight</p></div>
        {points.length ? <>
          <dl className="stats"><div><dt>Trend</dt><dd>{formatNumber(points.at(-1)!.trend, 1)}<small>{unit}</small></dd></div>
            <div><dt>Change</dt><dd>{change === null ? "–" : signed(change, 1)}{change !== null && <small>{unit}</small>}</dd></div></dl>
          <p className="muted dates">{formatDate(points[0].date)} – {formatDate(points.at(-1)!.date)}</p>
          <WeightChart points={points} unit={unit} lanes={spanLanes} />
          <details><summary>View as table</summary><div className="scroll" tabIndex={0}><table><thead><tr><th>Date</th><th className="num">Scale ({unit})</th><th className="num">Trend ({unit})</th></tr></thead>
            <tbody>{[...points].reverse().map((p) => <tr key={p.date}><td>{formatDate(p.date)}</td><td className="num">{formatFixed(p.value, 1)}</td><td className="num">{formatFixed(p.trend, 1)}</td></tr>)}</tbody></table></div></details>
        </> : <p className="empty">No weigh-ins in this range. <a href="/log">Add today&apos;s weight</a></p>}
      </section>

      <section className="card">
        <div className="card-head"><h2>{many ? "Doses" : peptides[0] ?? "Dose"}</h2>
          <p className="legend">{!many && <span className="legend-unit">mg per dose</span>}<i className="key" style={many ? colorVar("var(--soft)") : undefined} /> Taken <i className="key planned" style={many ? colorVar("var(--soft)") : undefined} /> Planned</p></div>
        {doseLanes.length > 1 && <div className="toggles" role="group" aria-label="Show peptides">{doseLanes.map((l) =>
          <button key={l.peptide} aria-pressed={!hidden.includes(l.peptide)} style={colorVar(l.color)}
            onClick={() => setHidden(hidden.includes(l.peptide) ? hidden.filter((h) => h !== l.peptide) : [...hidden, l.peptide])}><i className="key" />{l.peptide}</button>)}</div>}
        {bars.length ? <>
          <DoseChart lanes={many ? shown : shown.map((l) => ({ ...l, color: "var(--accent)" }))} />
          <details><summary>View as table</summary><div className="scroll" tabIndex={0}><table><thead><tr><th>Date</th>{many && <th>Peptide</th>}<th className="num">Dose</th><th>Status</th></tr></thead>
            <tbody>{bars.map((b, i) => <tr key={i}><td>{formatDate(b.date)}</td>{many && <td>{b.peptide}</td>}<td className="num">{formatDose(b.doseMg)}</td><td>{b.planned ? "Planned" : "Taken"}</td></tr>)}</tbody></table></div></details>
        </> : doseLanes.length ? <p className="empty">Pick a peptide above to see its doses.</p>
          : <p className="empty">No doses yet. <a href="/program">Set up your program</a> or <a href="/log">log a dose</a></p>}
      </section>

      <section className="card">
        <div className="card-head"><h2>{many ? "Weight loss by phase" : "Weight loss at each dose"}</h2><p className="muted">{unit} per week, all time</p></div>
        {rated.length ? <RateBars unit={unit} rows={rated.map((p) => ({ key: p.start, label: mix(p), note: many ? `${formatDate(p.start, "short")} to ${formatDate(p.end, "short")}` : undefined, rate: fromKg(p.lossKgPerWeek!, unit), early: p.early }))} />
          : <p className="empty">This fills in once a dose has at least three weigh-ins across ten days or more.</p>}
        {phases.length > 0 && <div className="scroll" tabIndex={0}><table>
          <thead><tr><th>{many ? "Phase" : "Dose"}</th><th>Dates</th><th className="num">Doses</th><th className="num">Weigh-ins</th><th className="num">Change</th><th className="num">Per week</th><th className="num">% of body weight per week</th></tr></thead>
          <tbody>{phases.map((p) => <tr key={p.start}>
            <td>{mix(p)}</td><td className="nowrap">{formatDate(p.start, "short")} to {formatDate(p.end, "short")}</td>
            <td className="num">{p.parts.map((x) => <span key={x.peptide} className="line-each">{x.doses}</span>)}</td><td className="num">{p.weighIns}</td>
            {p.lossKg === null ? <td className="num muted" colSpan={3}>Too short or too few weigh-ins</td> : <>
              <td className="num">{signed(-fromKg(p.lossKg, unit), 1)}</td><td className="num">{signed(-fromKg(p.lossKgPerWeek!, unit), 2)}</td><td className="num">{signed(-p.lossPercentPerWeek!, 2)}%</td></>}
          </tr>)}</tbody></table></div>}
        <div className="note"><b>Read this as a clue, not an answer.</b> {many && "Each mix of peptides and doses is its own phase, because weigh-ins can't show which peptide caused the change. A peptide counts for one to two weeks after its last dose, depending on how often you take it. "}Retatrutide&apos;s half-life is about 6 days, so the previous dose still affects roughly the first month on a new one. Weight loss also tends to slow with time, so a later dose can look weaker than it is. Food, activity and water weight all count too. Change and weekly rate follow a line fitted through the weigh-ins, so one odd reading counts for less. &ldquo;Early read&rdquo; means under four weeks, or too few weigh-ins.</div>
      </section>
    </>
  );
}
function signed(n: number, digits: number) {
  const s = formatFixed(Math.abs(n), digits);
  return Number(s) === 0 ? s : `${n < 0 ? "−" : "+"}${s}`;
}
