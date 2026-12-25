import Link from "next/link";
import { redirect } from "next/navigation";
import { resetPassword } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Backdrop } from "@/components/Backdrop";
import { currentUser } from "@/lib/session";
export const metadata = { title: "Forgot password" };
export default async function Page() {
  if (await currentUser()) redirect("/settings");
  return (
    <div className="auth">
      <Backdrop full />
      <h1>Set a new password</h1>
      <p className="muted">Use the recovery code you saved. It works once, and you&apos;ll get a new one afterwards.</p>
      <div className="card"><ActionForm action={resetPassword} submit="Set new password">
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Recovery code<input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" required /></label>
        <label>New password<input name="next" type="password" minLength={10} autoComplete="new-password" required /><small>At least 10 characters.</small></label>
      </ActionForm></div>
      <p className="muted">No code? Then there&apos;s no way to reset it, because this site can&apos;t check who you are. If you&apos;re still signed in on another device, you can download your entries there in Settings.</p>
      <p className="muted"><Link href="/login">Back to sign in</Link></p>
    </div>
  );
}
