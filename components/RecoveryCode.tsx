"use client";
import Link from "next/link";
import { useState } from "react";
import { createRecoveryCode, type Result } from "@/app/actions";
import { ActionForm } from "./ActionForm";

/** Makes a code and shows it this once. */
export function RecoveryCode({ email, needsPassword, replaces, onward }: { email: string; needsPassword: boolean; replaces: boolean; onward: string }) {
  const [code, setCode] = useState(""), [copied, setCopied] = useState(""), [ask, setAsk] = useState(needsPassword);
  async function make(f: FormData): Promise<Result> {
    const { code, askPassword, ...rest } = await createRecoveryCode(f);
    if (askPassword) setAsk(true);
    if (code) setCode(code);
    return rest;
  }
  if (code) return (
    <div className="stack">
      <p role="status">Here is your recovery code. <strong>It&apos;s only shown now</strong>, so save it before you leave this page.</p>
      <p className="code">{code}</p>
      <div className="form-end">
        <button className="btn quiet" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied("Copied."), () => setCopied("Couldn't copy. Select the code instead."))}>Copy code</button>
        <p role="status" className="msg">{copied}</p>
      </div>
      <p className="muted">A password manager or a piece of paper at home both work. Anyone with this code and your email can get into your account.</p>
      <Link className="btn" href={onward}>I&apos;ve saved it</Link>
    </div>
  );
  return (
    <ActionForm action={make} submit={replaces ? "Create a new code" : "Create my code"} busy="Creating…"
      after={!ask && <p className="muted"><Link href={onward}>Skip for now</Link>. You can create one later in Settings.</p>}>
      {ask && <><input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <label>Your password<input name="password" type="password" autoComplete="current-password" required /></label></>}
      {replaces && <p className="muted">The code you have now will stop working.</p>}
    </ActionForm>
  );
}
