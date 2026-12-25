import Link from "next/link";
import { signupsOpen } from "@/lib/accounts";
import { db } from "@/lib/db";
import type { Next } from "@/lib/program";
/** Shown in place of anything that has to be saved to an account. */
export async function AccountPrompt({ title, children, next }: { title: string; children: React.ReactNode; next: Next }) {
  const open = await signupsOpen(db);
  return (
    <section className="card"><h2>{title}</h2><p className="muted">{children}</p>
      <div className="prompt">{open && <Link className="btn" href={`/signup?next=${next}`}>Create an account</Link>}
        <Link className={open ? "btn quiet" : "btn"} href={`/login?next=${next}`}>Sign in</Link></div></section>
  );
}
