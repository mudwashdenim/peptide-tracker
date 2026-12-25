import { redirect } from "next/navigation";
import { RecoveryCode } from "@/components/RecoveryCode";
import { db } from "@/lib/db";
import { NEXT, nextFrom } from "@/lib/program";
import { codeStatus } from "@/lib/recovery";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Recovery code" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const user = await currentUser(), q = await searchParams, next = nextFrom(q.next), onward = next ? NEXT[next] : "/";
  if (!user) redirect("/login?next=settings");
  const { madeAt, needsPassword } = await codeStatus(db(), user.id);
  return (
    <div className="auth">
      <h1>{madeAt ? "Recovery code" : "Save a recovery code"}</h1>
      {q.reset && <p role="status" className="msg">Your password is changed, and every other device was signed out. Your old code is used up, so make a new one.</p>}
      <p className="muted">If you forget your password, this code lets you set a new one. This site doesn&apos;t send email, so without the code nobody can let you back in.</p>
      <div className="card"><RecoveryCode email={user.email} needsPassword={needsPassword} replaces={madeAt !== null} onward={onward} /></div>
    </div>
  );
}
