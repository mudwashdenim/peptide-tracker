import Link from "next/link";
import { redirect } from "next/navigation";
import { Backdrop } from "@/components/Backdrop";
import { AuthForm } from "@/components/AuthForm";
import { signupsOpen } from "@/lib/accounts";
import { db } from "@/lib/db";
import { NEXT, nextFrom } from "@/lib/program";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Create your account" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = nextFrom((await searchParams).next), query = next ? `?next=${next}` : "";
  if (await currentUser()) redirect(next ? NEXT[next] : "/");
  if (!(await signupsOpen(db))) redirect(`/login${query}`);
  return (
    <div className="auth">
      <Backdrop full />
      <h1>Create your account</h1>
      {next === "program" && <p className="muted">Create an account to save your program. What you entered will be there.</p>}
      <div className="card"><AuthForm mode="up" next={next} /></div>
      <p className="muted">Already have an account? <Link href={`/login${query}`}>Sign in</Link></p>
      <p className="muted">Other people using this site can&apos;t see your entries. You can download or delete them at any time.</p>
    </div>
  );
}
