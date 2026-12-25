import Link from "next/link";
import { redirect } from "next/navigation";
import { Backdrop } from "@/components/Backdrop";
import { AuthForm } from "@/components/AuthForm";
import { signupsOpen } from "@/lib/accounts";
import { db } from "@/lib/db";
import { NEXT, nextFrom } from "@/lib/program";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Sign in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; deleted?: string }> }) {
  const q = await searchParams, next = nextFrom(q.next);
  if (await currentUser()) redirect(next ? NEXT[next] : "/");
  return (
    <div className="auth">
      <Backdrop full />
      <h1>Sign in</h1>
      {q.deleted && <p role="status" className="msg">Your account and everything in it have been deleted.</p>}
      {next === "program" && <p className="muted">Sign in to save your program.</p>}
      <div className="card"><AuthForm mode="in" next={next} /></div>
      <p className="muted"><Link href="/forgot">Forgot your password?</Link></p>
      {(await signupsOpen(db)) && <p className="muted">New here? <Link href={`/signup${next ? `?next=${next}` : ""}`}>Create an account</Link></p>}
      {!next && <p className="muted">Just looking? The <Link href="/calculator">calculator</Link> and <Link href="/program">program builder</Link> work without an account.</p>}
    </div>
  );
}
