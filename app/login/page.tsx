import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { signupsOpen } from "@/lib/accounts";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Sign in" };
export default async function Page() {
  if (await currentUser()) redirect("/");
  const open = signupsOpen(db());
  const first = open && !db().prepare("SELECT 1 FROM users LIMIT 1").get();
  if (first) redirect("/signup");
  return (
    <main className="auth">
      <p className="brand">Peptide Tracker</p>
      <h1>Sign in</h1>
      <div className="card"><AuthForm mode="in" /></div>
      {open && <p className="muted">New here? <a href="/signup">Create an account</a></p>}
    </main>
  );
}
