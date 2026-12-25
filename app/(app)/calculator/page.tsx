import { deleteVial } from "@/app/actions";
import { Calculator } from "@/components/Calculator";
import { ConfirmButton } from "@/components/ConfirmButton";
import { formatDate, todayIn } from "@/lib/dates";
import { concentration, formatNumber } from "@/lib/dosing";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { storeFor } from "@/lib/store";
export const metadata = { title: "Calculator" };

export default async function CalculatorPage() {
  const user = await currentUser(), store = user && storeFor(db(), user.id);
  const [vials, programs] = store ? await Promise.all([store.vials(), store.programs()]) : [[], []];
  return (
    <>
      <div className="title"><div><p className="eyebrow">Reconstitution</p><h1>Calculator</h1></div></div>
      <Calculator today={todayIn(user?.timezone ?? "UTC")} peptide={programs[0]?.peptide ?? "Retatrutide"} canSave={!!user} />
      {vials.length > 0 && <section className="card"><h2>Current vials</h2>
        <div className="scroll" tabIndex={0}><table><thead><tr><th>Peptide</th><th>Mix</th><th className="num">mg per mL</th><th>Mixed</th><th className="num">Left, by your log</th><th /></tr></thead>
          <tbody>{vials.map((v) => <tr key={v.id}><td>{v.peptide}</td><td className="nowrap">{formatNumber(v.vialMg, 3)} mg in {formatNumber(v.waterMl, 3)} mL</td><td className="num">{formatNumber(concentration(v.vialMg, v.waterMl), 3)}</td><td className="nowrap">{formatDate(v.mixedOn)}</td><td className="num">{formatNumber(Math.max(0, v.remainingMg), 2)} mg</td>
            <td><form action={deleteVial}><input type="hidden" name="id" value={v.id} /><ConfirmButton question={`Remove this ${v.peptide} vial?`}>Remove</ConfirmButton></form></td></tr>)}</tbody></table></div></section>}
    </>
  );
}
