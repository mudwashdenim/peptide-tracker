import { deleteProgram } from "@/app/actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { CarriedProgram, GuestProgram } from "@/components/GuestProgram";
import { ReminderFields } from "@/components/ReminderFields";
import { ProgramForm } from "@/components/ProgramForm";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatDose, formatUnits } from "@/lib/dosing";
import { currentUser } from "@/lib/session";
import type { ScheduleItem } from "@/lib/schedule";
import { storeFor, type Vial } from "@/lib/store";
import { overview, unitsWithVial } from "@/lib/view";
export const metadata = { title: "Program" };
const STATUS = { taken: "Taken", missed: "Not logged", due: "Today", upcoming: "Upcoming" };

export default async function ProgramPage() {
  const user = await currentUser();
  if (!user) return (
    <><div className="title"><h1>Program</h1></div>
      <section className="card"><h2>Build your program</h2>
        <p className="muted">Enter the doses and dates you&apos;ve decided on. This site doesn&apos;t suggest doses.</p>
        <GuestProgram /></section></>
  );
  const store = storeFor(db(), user.id);
  const { today, programs } = await overview(user, store);
  return (
    <>
      <div className="title"><h1>Program</h1></div>
      <CarriedProgram programs={programs.map(({ id, peptide, startDate, intervalDays, steps }) => ({ id, peptide, startDate, intervalDays, steps }))} today={today} />
      {programs.map((p) => (
        <section key={p.id} className="card">
          <div className="card-head"><h2>{p.peptide}</h2><form action={deleteProgram}><input type="hidden" name="id" value={p.id} /><ConfirmButton question={`Delete the ${p.peptide} program? Logged doses stay.`}>Delete program</ConfirmButton></form></div>
          <p className="muted">Every {p.intervalDays === 1 ? "day" : `${p.intervalDays} days`} from {formatDate(p.startDate)}. The schedule follows the calendar and doesn&apos;t shift if a dose is missed.</p>
          {p.due || p.next ? <Doses items={p.items.filter((i) => i.status === "due" || i.status === "upcoming")} vial={p.vial} /> : <p className="empty">This program has finished.</p>}
          {p.items.some((i) => i.status === "taken" || i.status === "missed") && <details><summary>Earlier doses</summary><Doses items={p.items.filter((i) => i.status === "taken" || i.status === "missed").reverse()} vial={p.vial} /></details>}
          <h3>Phone and computer reminders</h3>
          <p className="muted">Download your remaining dose days with an alert at the time you choose, then open the file in Apple, Google or Outlook Calendar. Put them in their own calendar so you can swap them if the program changes.</p>
          <form action="/api/reminders" method="get" className="inline"><input type="hidden" name="program" value={p.id} />
            <ReminderFields />
            <button className="btn quiet">Download reminders</button></form>
          <details><summary>Change this program</summary><ProgramForm key={JSON.stringify(p.steps) + p.startDate + p.intervalDays} plan={p} today={today} /></details>
        </section>
      ))}
      <section className="card"><h2>{programs.length ? "Add another program" : "Set up your program"}</h2>
        <p className="muted">Enter the doses and dates you&apos;ve decided on. This site doesn&apos;t suggest doses. Saving a program for a peptide that already has one replaces it.</p>
        {programs.length ? <details><summary>New program</summary><ProgramForm key={`new-${programs.length}`} today={today} /></details> : <ProgramForm key="new" today={today} />}</section>
    </>
  );
}

function Doses({ items, vial }: { items: ScheduleItem[]; vial?: Vial }) {
  return (
    <div className="scroll tall" tabIndex={0}><table><thead><tr><th>Date</th><th className="wide">Step</th><th className="num">Dose</th><th className="num">Units</th><th>Status</th></tr></thead>
      <tbody>{items.map((i) => {
        const units = unitsWithVial(vial, i.doseMg);
        return <tr key={i.date} className={i.status}><td className="nowrap">{formatDate(i.date)}</td><td className="wide">{i.step + 1}</td><td className="num">{formatDose(i.doseMg)}</td>
          <td className="num">{units === null ? "–" : `${formatUnits(units)}${units > 100 ? ", over one syringe" : ""}`}</td><td>{STATUS[i.status]}{i.takenOn && i.takenOn !== i.date ? ` ${formatDate(i.takenOn, "short")}` : ""}</td></tr>;
      })}</tbody></table></div>
  );
}
