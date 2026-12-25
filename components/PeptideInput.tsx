"use client";
import { PEPTIDES } from "@/lib/options";
export function PeptideInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <><input name="peptide" list="peptides" maxLength={40} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} required />
    <datalist id="peptides">{PEPTIDES.map((p) => <option key={p} value={p} />)}</datalist></>;
}
