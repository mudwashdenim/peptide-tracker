"use client";
import Link from "next/link";
import { useState } from "react";
import { saveVial } from "@/app/actions";
import { calculatorWarnings, concentration, doseFromUnits, formatDose, formatNumber, formatUnits, markSpacing, nearestMark, parseAmount, toMg, unitsForDose, type MassUnit, type SyringeSize } from "@/lib/dosing";
import { ActionForm } from "./ActionForm";
import { PeptideInput } from "./PeptideInput";

function UnitSelect({ value, onChange, label }: { value: MassUnit; onChange: (u: MassUnit) => void; label: string }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as MassUnit)}><option>mg</option><option>mcg</option></select>;
}

export function Calculator({ today, peptide, canSave }: { today: string; peptide: string; canSave: boolean }) {
  const [vial, setVial] = useState(""), [vialUnit, setVialUnit] = useState<MassUnit>("mg");
  const [water, setWater] = useState("");
  const [mode, setMode] = useState<"units" | "dose">("units");
  const [units, setUnits] = useState(""), [dose, setDose] = useState(""), [doseUnit, setDoseUnit] = useState<MassUnit>("mg");
  const [syringe, setSyringe] = useState<SyringeSize>(100);
  const [name, setName] = useState(peptide);

  const v = parseAmount(vial), w = parseAmount(water), given = parseAmount(mode === "units" ? units : dose);
  const vialMg = v === null ? null : toMg(v, vialUnit);
  const mix = vialMg !== null && w !== null ? { vialMg, waterMl: w, conc: concentration(vialMg, w) } : null;
  let result: { units: number; doseMg: number } | null = null;
  if (mix && given !== null) {
    result = mode === "units" ? { units: given, doseMg: doseFromUnits(mix.vialMg, mix.waterMl, given) }
      : { doseMg: toMg(given, doseUnit), units: unitsForDose(mix.vialMg, mix.waterMl, toMg(given, doseUnit)) };
  }
  const invalid = [vial, water, mode === "units" ? units : dose].some((s) => s.trim() && parseAmount(s) === null);
  const warnings = mix && result ? calculatorWarnings({ ...mix, ...result, syringe }) : [];
  const mark = result ? nearestMark(result.units, syringe) : 0;
  const offMark = result && Math.abs(result.units - mark) > 0.05 && mark > 0 && mark <= syringe;

  return (
    <div className="split">
      <section className="card stack">
        <h2>Your mix</h2>
        <div className="row">
          <label>Peptide in the vial<span className="joined"><input inputMode="decimal" autoComplete="off" value={vial} onChange={(e) => setVial(e.target.value)} /><UnitSelect label="Vial unit" value={vialUnit} onChange={setVialUnit} /></span></label>
          <label>Bac water added<span className="joined"><input inputMode="decimal" autoComplete="off" value={water} onChange={(e) => setWater(e.target.value)} /><em>mL</em></span></label>
        </div>
        <div className="seg" role="group" aria-label="What do you know?">
          <button aria-pressed={mode === "units"} onClick={() => setMode("units")}>Units to dose</button>
          <button aria-pressed={mode === "dose"} onClick={() => setMode("dose")}>Dose to units</button>
        </div>
        <div className="row">
          {mode === "units"
            ? <label>Drawn on the syringe<span className="joined"><input inputMode="decimal" autoComplete="off" value={units} onChange={(e) => setUnits(e.target.value)} /><em>units</em></span></label>
            : <label>Dose you want<span className="joined"><input inputMode="decimal" autoComplete="off" value={dose} onChange={(e) => setDose(e.target.value)} /><UnitSelect label="Dose unit" value={doseUnit} onChange={setDoseUnit} /></span></label>}
          <label>Syringe size<select value={syringe} onChange={(e) => setSyringe(Number(e.target.value) as SyringeSize)}><option value={30}>30 units (0.3 mL)</option><option value={50}>50 units (0.5 mL)</option><option value={100}>100 units (1 mL)</option></select></label>
        </div>
        {invalid && <p className="msg error">Use plain numbers like 2.5, with a dot and no commas.</p>}
        <p className="muted small">For U-100 insulin syringes only, where 100 units is 1 mL. Check that yours says U-100.</p>
      </section>

      <section className="card stack" aria-live="polite">
        <h2>Result</h2>
        {mix && result ? <>
          <p className="hero">{mode === "units" ? formatDose(result.doseMg) : `${formatUnits(result.units)} units`}</p>
          <p className="muted">{mode === "units" ? `in ${formatUnits(result.units)} units` : `for ${formatDose(result.doseMg)}`}</p>
          <Syringe size={syringe} units={result.units} />
          {offMark && <p className="hint">A {syringe}-unit syringe is usually marked every {markSpacing(syringe) === 1 ? "unit" : "2 units"}. The nearest mark is {mark} units, which gives {formatDose(doseFromUnits(mix.vialMg, mix.waterMl, mark))}.</p>}
          {warnings.map((t) => <p key={t} className="warn">{t}</p>)}
          <ol className="work">
            <li>{formatNumber(mix.vialMg, 4)} mg ÷ {formatNumber(mix.waterMl, 3)} mL = {formatNumber(mix.conc, 4)} mg per mL</li>
            <li>{formatNumber(result.units, 2)} units ÷ 100 = {formatNumber(result.units / 100, 4)} mL</li>
            <li>{formatNumber(mix.conc, 4)} × {formatNumber(result.units / 100, 4)} = {formatDose(result.doseMg)}</li>
          </ol>
          <p className="muted small">This vial holds {formatNumber(Math.floor(mix.vialMg / result.doseMg + 1e-9), 0)} full doses of this size.</p>
        </> : <p className="empty">Enter what&apos;s in the vial, the water you added, and {mode === "units" ? "the units you draw" : "the dose you want"}.</p>}
      </section>

      {mix && <>
        <section className="card"><h2>This mix at a glance</h2>
          <div className="scroll"><table><thead><tr><th className="num">Units</th><th className="num">mL</th><th className="num">Dose</th></tr></thead>
            <tbody>{[5, 10, 20, 30, 40, 50, 75, 100].filter((u) => u <= syringe && u <= mix.waterMl * 100).map((u) => <tr key={u}><td className="num">{u}</td><td className="num">{u / 100}</td><td className="num">{formatDose(doseFromUnits(mix.vialMg, mix.waterMl, u))}</td></tr>)}</tbody></table></div>
        </section>
        <section className="card"><h2>Save as your current vial</h2>
          <p className="muted">Your log and overview will then show units beside each dose.</p>
          {!canSave ? <div className="prompt"><Link className="btn quiet" href="/signup?next=calculator">Create an account to save</Link></div>
          : <ActionForm action={saveVial} submit="Save vial">
            <input type="hidden" name="vial" value={vial} /><input type="hidden" name="unit" value={vialUnit} /><input type="hidden" name="water" value={water} />
            <div className="row"><label>Peptide<PeptideInput value={name} onChange={setName} /></label>
              <label>Mixed on<input type="date" name="mixedOn" defaultValue={today} max={today} required /></label></div>
          </ActionForm>}
        </section>
      </>}
    </div>
  );
}

function Syringe({ size, units }: { size: SyringeSize; units: number }) {
  const x0 = 46, len = 260, fill = Math.min(units / size, 1) * len, step = markSpacing(size), major = size === 30 ? 5 : 10;
  const marks = Array.from({ length: size / step + 1 }, (_, i) => i * step);
  return (
    <svg className="syringe" viewBox="0 0 380 78" role="img" aria-label={`Syringe filled to ${formatUnits(Math.min(units, size))} of ${size} units`}>
      <line x1="4" x2="34" y1="28" y2="28" className="needle" /><rect x="34" y="21" width="12" height="14" className="hub" />
      <rect x={x0} y="12" width={fill} height="32" className="liquid" />
      <rect x={x0 + fill} y="12" width="6" height="32" className="plunger" /><rect x={x0 + fill + 6} y="25" width={Math.max(0, 366 - x0 - fill - 6)} height="6" className="hub" />
      <rect x="364" y="14" width="6" height="28" className="hub" />
      <rect x={x0} y="12" width={len + 6} height="32" rx="2" className="barrel" />
      {marks.map((m) => <line key={m} x1={x0 + (m / size) * len} x2={x0 + (m / size) * len} y1="44" y2={m % major === 0 ? 54 : 49} className="tick" />)}
      {marks.filter((m) => m % major === 0).map((m) => <text key={m} x={x0 + (m / size) * len} y="68" textAnchor="middle">{m}</text>)}
    </svg>
  );
}
