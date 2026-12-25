import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { signupsOpen } from "@/lib/accounts";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Create your account" };
export default async function Page() {
  if (await currentUser()) redirect("/");
  const open = signupsOpen(db());
  if (!open) redirect("/login");
  return (
    <main className="auth">
      <p className="brand">Peptide Tracker</p>
      <h1>Create your account</h1>
      <div className="card"><AuthForm mode="up" /></div>
      <p className="muted">Your entries stay in a database on the computer running this site.</p>
    </main>
  );
}
