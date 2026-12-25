"use client";
import { useState } from "react";
import { addDose } from "@/app/actions";
import { formatDose, formatNumber, formatDraw, parseAmount, toMg, unitsForDose, type MassUnit } from "@/lib/dosing";
import { SITES } from "@/lib/options";
import type { Vial } from "@/lib/store";
import { ActionForm } from "./ActionForm";
import { PeptideInput } from "./PeptideInput";

export function DoseForm({ date, today, peptide, doseMg, vials }: { date: string; today: string; peptide: string; doseMg?: number; vials: Vial[] }) {
  const [name, setName] = useState(peptide);
  const [amount, setAmount] = useState(doseMg ? formatNumber(doseMg, 6) : "");
  const [unit, setUnit] = useState<MassUnit>("mg");
  const n = parseAmount(amount), mg = n === null ? null : toMg(n, unit);
  const vial = vials.find((v) => v.peptide.toLowerCase() === name.trim().toLowerCase());
  return (
    <ActionForm action={addDose} submit="Log dose">
      <div className="row"><label>Peptide<PeptideInput value={name} onChange={setName} /></label>
        <label>Date<input type="date" name="date" defaultValue={date} max={today} required /></label></div>
      <div className="row"><label>Dose<span className="joined"><input name="amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        <select name="unit" aria-label="Dose unit" value={unit} onChange={(e) => setUnit(e.target.value as MassUnit)}><option>mg</option><option>mcg</option></select></span></label>
        <label>Injection site<select name="site" defaultValue=""><option value="">Not recorded</option>{SITES.map((s) => <option key={s}>{s}</option>)}</select></label></div>
      {mg !== null && vial && <p className="hint">{formatDose(mg)} is <b>{formatDraw(unitsForDose(vial.vialMg, vial.waterMl, mg))}</b> on a U-100 syringe, from your current vial ({formatNumber(vial.vialMg, 3)} mg in {formatNumber(vial.waterMl, 3)} mL).</p>}
    </ActionForm>
  );
}
