import { deleteAccount, saveSettings, updatePassword } from "@/app/actions";
import Link from "next/link";
import { AccountPrompt } from "@/components/AccountPrompt";
import { ActionForm } from "@/components/ActionForm";
import { ThemePicker } from "@/components/ThemePicker";
import { fromKg } from "@/lib/analysis";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/dosing";
import { codeStatus } from "@/lib/recovery";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Settings" };
export default async function Settings() {
  const user = await currentUser();
  if (!user) return (
    <><div className="title"><h1>Settings</h1></div>
      <section className="card"><h2>Theme</h2><ThemePicker /></section>
      <AccountPrompt title="More with an account" next="settings">Choose pounds or kilograms, set a goal weight, and download everything you&apos;ve entered.</AccountPrompt></>
  );
  const { madeAt } = await codeStatus(db(), user.id);
  const zones = [...new Set([user.timezone, "UTC", ...Intl.supportedValuesOf("timeZone")])];
  return (
    <>
      <div className="title"><h1>Settings</h1></div>
      <section className="card"><h2>Theme</h2><ThemePicker /></section>
      <div className="split">
        <section className="card"><h2>Preferences</h2><ActionForm key={user.weightUnit + user.goalKg} action={saveSettings} submit="Save settings">
          <label>Weight unit<select name="weightUnit" defaultValue={user.weightUnit}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
          <label>Goal weight<input name="goal" inputMode="decimal" autoComplete="off" defaultValue={user.goalKg ? formatNumber(fromKg(user.goalKg, user.weightUnit), 1) : ""} /><small>Optional, in the unit selected above.</small></label>
          <label>Timezone<select name="timezone" defaultValue={user.timezone}>{zones.map((z) => <option key={z}>{z}</option>)}</select></label>
        </ActionForm></section>
        <section className="card"><h2>Password</h2><ActionForm action={updatePassword} submit="Change password">
          <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
          <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
          <label>New password<input name="next" type="password" minLength={10} autoComplete="new-password" required /></label>
        </ActionForm></section>
      </div>
      <section className="card"><h2>Recovery code</h2>
        <p className="muted">{madeAt ? `You created a code on ${new Date(madeAt).toLocaleDateString("en-US", { timeZone: user.timezone, dateStyle: "long" })}. If you've lost it, create a new one.` : "You don't have one yet. If you forget your password, a recovery code is the only way back in."}</p>
        <Link className="btn quiet" href="/recovery?next=settings">{madeAt ? "Replace my code" : "Create a recovery code"}</Link></section>
      <section className="card"><h2>Your data</h2><p className="muted">Signed in as {user.email}. Download everything you&apos;ve entered as one file, which also works as a backup.</p><a className="btn quiet" href="/api/export" download>Download my data</a></section>
      <section className="card"><h2>Delete account</h2>
        <p className="muted">This permanently deletes your account and all your weigh-ins, doses, vials, programs and notes. It can&apos;t be undone, so download your data first if you might want it. Backup copies are gone within 30 days. Reminders you added to your calendar stay there until you delete them.</p>
        <details className="erase"><summary>Delete my account</summary>
          <ActionForm action={deleteAccount} submit="Delete everything" busy="Deleting…" danger>
            <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
            <label>Your password<input name="password" type="password" autoComplete="current-password" required /></label>
            <label className="check"><input type="checkbox" name="sure" required /> I understand this can&apos;t be undone</label>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
