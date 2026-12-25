"use client";
import { useState, type ReactNode } from "react";
import { saveProgram, type Result } from "@/app/actions";
import { addDays, formatDate, isDate } from "@/lib/dates";
import { formatDose, formatNumber, parseAmount, toMg, type MassUnit } from "@/lib/dosing";
import { buildSchedule, rampSteps } from "@/lib/schedule";
import type { NewProgram } from "@/lib/program";
import { ActionForm } from "./ActionForm";
import { PeptideInput } from "./PeptideInput";

type Row = { key: number; dose: string; weeks: string };
let next = 0;
const row = (dose = "", weeks = "4"): Row => ({ key: next++, dose, weeks });

export function ProgramForm({ plan: program, today, action = saveProgram, onDone, check, after, preview }: {
  plan?: NewProgram; today: string; action?: (f: FormData) => Promise<Result>; onDone?: () => void;
  check?: (f: FormData) => Result; after?: ReactNode; preview?: boolean;
}) {
  const [name, setName] = useState(program?.peptide ?? "Retatrutide");
  const [start, setStart] = useState(program?.startDate ?? today);
  const [every, setEvery] = useState(String(program?.intervalDays ?? 7));
  const [unit, setUnit] = useState<MassUnit>("mg");
  const [rows, setRows] = useState<Row[]>(() => program?.steps.map((s) => row(formatNumber(s.doseMg, 6), String(s.weeks))) ?? [row()]);
  const [ramp, setRamp] = useState({ from: "", by: "", to: "", weeks: "4" });
  const [rampError, setRampError] = useState("");
  const set = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const totalWeeks = rows.reduce((n, r) => n + (Number(r.weeks) || 0), 0);

  function fill() {
    const [a, b, c, w] = [ramp.from, ramp.by, ramp.to, ramp.weeks].map(parseAmount);
    const steps = a && b && c && w && Number.isInteger(w) ? rampSteps(a, b, c, w) : [];
    if (!steps.length) return setRampError("Fill in all four numbers, with the last dose at or above the first.");
    setRampError("");
    setRows(steps.map((s) => row(formatNumber(s.doseMg, 6), String(s.weeks))));
  }
  const steps = rows.map((r) => ({ doseMg: toMg(parseAmount(r.dose) ?? 0, unit), weeks: Number(r.weeks) }));
  const valid = isDate(start) && Number(every) >= 1 && Number(every) <= 30 && Number.isInteger(Number(every)) && steps.every((s) => s.doseMg > 0 && Number.isInteger(s.weeks) && s.weeks >= 1 && s.weeks <= 52);
  const days = preview && valid ? buildSchedule({ startDate: start, intervalDays: Number(every), steps }) : [];
  let offset = 0;
  return (
    <ActionForm action={action} submit="Save program" onDone={onDone} check={check} after={after}>
      <div className="row"><label>Peptide<PeptideInput value={name} onChange={setName} /></label>
        <label>First dose day<input type="date" name="startDate" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label>Days between doses<input name="intervalDays" type="number" min={1} max={30} value={every} onChange={(e) => setEvery(e.target.value)} required /><small>7 is once a week.</small></label></div>
      <label className="narrow">Doses are in<select name="unit" value={unit} onChange={(e) => setUnit(e.target.value as MassUnit)}><option>mg</option><option>mcg</option></select></label>
      <fieldset><legend>Fill in steps for me</legend>
        <div className="row four">
          <label>Start at ({unit})<input inputMode="decimal" value={ramp.from} onChange={(e) => setRamp({ ...ramp, from: e.target.value })} /></label>
          <label>Go up by ({unit})<input inputMode="decimal" value={ramp.by} onChange={(e) => setRamp({ ...ramp, by: e.target.value })} /></label>
          <label>Every (weeks)<input inputMode="numeric" value={ramp.weeks} onChange={(e) => setRamp({ ...ramp, weeks: e.target.value })} /></label>
          <label>Stop at ({unit})<input inputMode="decimal" value={ramp.to} onChange={(e) => setRamp({ ...ramp, to: e.target.value })} /></label></div>
        <button type="button" className="btn quiet" onClick={fill}>Fill in steps</button>{rampError && <span className="msg error"> {rampError}</span>}
      </fieldset>
      <div className="scroll" tabIndex={0}><table className="steps"><thead><tr><th>Step</th><th>Dose ({unit})</th><th>Weeks</th><th>Starts</th><th /></tr></thead><tbody>
        {rows.map((r, i) => {
          const starts = isDate(start) ? formatDate(addDays(start, offset * 7)) : "";
          offset += Number(r.weeks) || 0;
          return <tr key={r.key}><td>{i + 1}</td>
            <td><input name="dose" aria-label={`Step ${i + 1} dose`} inputMode="decimal" autoComplete="off" value={r.dose} onChange={(e) => set(r.key, { dose: e.target.value })} required /></td>
            <td><input name="weeks" aria-label={`Step ${i + 1} weeks`} type="number" min={1} max={52} value={r.weeks} onChange={(e) => set(r.key, { weeks: e.target.value })} required /></td>
            <td className="nowrap">{starts}</td>
            <td>{rows.length > 1 && <button type="button" className="link danger" aria-label={`Remove step ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Remove</button>}</td></tr>;
        })}</tbody></table></div>
      <div className="between"><button type="button" className="btn quiet" onClick={() => setRows([...rows, row("", rows.at(-1)?.weeks)])}>Add step</button>
        <span className="muted">{totalWeeks} weeks in total</span></div>
      {days.length > 0 && <details><summary>See all {days.length} dose days</summary><div className="scroll tall" tabIndex={0}><table><thead><tr><th>Date</th><th>Step</th><th className="num">Dose</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><td className="nowrap">{formatDate(d.date)}</td><td>{d.step + 1}</td><td className="num">{formatDose(d.doseMg)}</td></tr>)}</tbody></table></div></details>}
    </ActionForm>
  );
}
