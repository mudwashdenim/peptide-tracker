"use client";
import Link from "next/link";
import { useState } from "react";
import { saveVial } from "@/app/actions";
import { calculatorWarnings, concentration, doseFromUnits, formatDose, formatNumber, formatUnits, markSpacing, nearestMark, parseAmount, toMg, unitsForDose, type MassUnit, type SyringeSize } from "@/lib/dosing";
import { ActionForm } from "./ActionForm";
import { Syringe, Vial } from "./MixPicture";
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
  // The syringe can fill before the vial is entered, because units don't depend on it.
  const drawn = result?.units ?? (mode === "units" ? given ?? 0 : 0);
  const invalid = [vial, water, mode === "units" ? units : dose].some((s) => s.trim() && parseAmount(s) === null);
  const warnings = mix && result ? calculatorWarnings({ ...mix, ...result, syringe }) : [];
  const mark = result ? nearestMark(result.units, syringe) : 0;
  const offMark = result && Math.abs(result.units - mark) > 0.05 && mark > 0 && mark <= syringe;
  const missing = [vialMg === null && "what's in the vial", w === null && "the water you added", given === null && (mode === "units" ? "the units you draw" : "the dose you want")].filter(Boolean) as string[];
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0];

  /** From the plunger: fills in whichever box is showing. */
  function drag(u: number) {
    if (mode === "units") return setUnits(u ? String(u) : "");
    if (!mix) return;
    const mg = u ? doseFromUnits(mix.vialMg, mix.waterMl, u) : 0;
    setDose(mg ? formatNumber(doseUnit === "mcg" ? mg * 1000 : mg, 6) : "");
  }
  /** Keeps the same draw when switching, so the picture doesn't jump. */
  function switchTo(next: "units" | "dose") {
    if (next === mode) return;
    if (result) { if (next === "dose") setDose(formatNumber(doseUnit === "mcg" ? result.doseMg * 1000 : result.doseMg, 6)); else setUnits(formatNumber(result.units, 4)); }
    setMode(next);
  }

  return (
    <>
      <section className="card stack calc">
        <div className="calc-top"><h2>Your mix</h2>
          <div className="seg" role="group" aria-label="What do you know?">
            <button aria-pressed={mode === "units"} onClick={() => switchTo("units")}>Units to dose</button>
            <button aria-pressed={mode === "dose"} onClick={() => switchTo("dose")}>Dose to units</button>
          </div></div>
        <div className="calc-in">
          <label>Peptide in the vial<span className="joined"><input inputMode="decimal" autoComplete="off" value={vial} onChange={(e) => setVial(e.target.value)} /><UnitSelect label="Vial unit" value={vialUnit} onChange={setVialUnit} /></span></label>
          <label>Bac water added<span className="joined"><input inputMode="decimal" autoComplete="off" value={water} onChange={(e) => setWater(e.target.value)} /><em>mL</em></span></label>
          {mode === "units"
            ? <label>Drawn on the syringe<span className="joined"><input inputMode="decimal" autoComplete="off" value={units} onChange={(e) => setUnits(e.target.value)} /><em>units</em></span></label>
            : <label>Dose you want<span className="joined"><input inputMode="decimal" autoComplete="off" value={dose} onChange={(e) => setDose(e.target.value)} /><UnitSelect label="Dose unit" value={doseUnit} onChange={setDoseUnit} /></span></label>}
          <label>Syringe size<select value={syringe} onChange={(e) => setSyringe(Number(e.target.value) as SyringeSize)}><option value={30}>30 units (0.3 mL)</option><option value={50}>50 units (0.5 mL)</option><option value={100}>100 units (1 mL)</option></select></label>
        </div>
        {invalid && <p className="msg error">Use plain numbers like 2.5, with a dot and no commas.</p>}

        <div className="picture">
          <div className="draw">
            <div className="readout" aria-live="polite">
              {result ? <><p className="hero">{mode === "units" ? formatDose(result.doseMg) : `${formatUnits(result.units)} units`}</p>
                <p className="muted">{mode === "units" ? `in ${formatUnits(result.units)} units` : `for ${formatDose(result.doseMg)}`}</p></>
                : <p className="empty">Enter {list}.</p>}
            </div>
            <Syringe size={syringe} units={drawn} doseMg={result?.doseMg ?? null} onUnits={mode === "units" || mix ? drag : undefined} />
            <p className="muted small">{mode === "units" || mix ? "Drag the plunger to try other amounts. " : ""}For U-100 insulin syringes only, where 100 units is 1 mL. Check that yours says U-100.</p>
          </div>
          <div className="in-vial"><Vial vialMg={vialMg} waterMl={w} units={drawn} />
            <p>{mix ? <><b>{formatNumber(mix.conc, 3)} mg per mL</b>{result && <span>{formatNumber(Math.floor(mix.vialMg / result.doseMg + 1e-9), 0)} full doses of this size in the vial</span>}</> : <span>Your vial</span>}</p></div>
        </div>
        {offMark && <p className="hint">A {syringe}-unit syringe is usually marked every {markSpacing(syringe) === 1 ? "unit" : "2 units"}. The nearest mark is {mark} units, which gives {formatDose(doseFromUnits(mix!.vialMg, mix!.waterMl, mark))}.</p>}
        {warnings.map((t) => <p key={t} className="warn">{t}</p>)}
      </section>

      {mix && <div className="split">
        <section className="card"><h2>This mix at a glance</h2>
          <div className="scroll" tabIndex={0}><table><thead><tr><th className="num">Units</th><th className="num">mL</th><th className="num">Dose</th></tr></thead>
            <tbody>{[5, 10, 20, 30, 40, 50, 75, 100].filter((u) => u <= syringe && u <= mix.waterMl * 100).map((u) => <tr key={u} className={Math.abs(drawn - u) < 0.05 ? "here" : undefined}><td className="num">{u}</td><td className="num">{u / 100}</td><td className="num">{formatDose(doseFromUnits(mix.vialMg, mix.waterMl, u))}</td></tr>)}</tbody></table></div>
        </section>
        <div className="column">
          {result && <section className="card"><h2>How it&apos;s worked out</h2><ol className="work">
            <li>{formatNumber(mix.vialMg, 4)} mg ÷ {formatNumber(mix.waterMl, 3)} mL = {formatNumber(mix.conc, 4)} mg per mL</li>
            <li>{formatNumber(result.units, 2)} units ÷ 100 = {formatNumber(result.units / 100, 4)} mL</li>
            <li>{formatNumber(mix.conc, 4)} × {formatNumber(result.units / 100, 4)} = {formatDose(result.doseMg)}</li>
          </ol></section>}
          <section className="card"><h2>Save as your current vial</h2>
            <p className="muted">Your log and overview will then show units beside each dose.</p>
            {!canSave ? <div className="prompt"><Link className="btn quiet" href="/signup?next=calculator">Create an account to save</Link></div>
            : <ActionForm action={saveVial} submit="Save vial">
              <input type="hidden" name="vial" value={vial} /><input type="hidden" name="unit" value={vialUnit} /><input type="hidden" name="water" value={water} />
              <div className="row"><label>Peptide<PeptideInput value={name} onChange={setName} /></label>
                <label>Mixed on<input type="date" name="mixedOn" defaultValue={today} max={today} required /></label></div>
            </ActionForm>}
          </section>
        </div>
      </div>}
    </>
  );
}
