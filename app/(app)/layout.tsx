import Link from "next/link";
import { signOut } from "@/app/actions";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/session";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <>
      <header className="top"><div className="wrap">
        <Link href="/" className="brand">Peptide Tracker</Link>
        <Nav />
        <form action={signOut}><button className="link">Sign out</button></form>
      </div></header>
      <main className="wrap page">{children}</main>
      <footer className="wrap foot">A personal log, not medical advice. Retatrutide is investigational and not FDA approved. Doses shown are the ones you entered.</footer>
    </>
  );
}
