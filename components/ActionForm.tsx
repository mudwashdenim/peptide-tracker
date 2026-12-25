"use client";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { Result } from "@/app/actions";

/** Runs a server action without clearing what was typed, and shows its result. */
export function ActionForm({ action, submit, children, className, again = "Log it anyway", onDone, check, after, busy = "Saving…", danger }: {
  action: (f: FormData) => Promise<Result>; submit: string; children: ReactNode; className?: string; again?: string; onDone?: () => void;
  /** For a second button with its own formAction: checked first, then sent as an ordinary form. */
  check?: (f: FormData) => Result; after?: ReactNode; busy?: string; danger?: boolean;
}) {
  const [state, setState] = useState<Result>({});
  const [pending, start] = useTransition();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const data = new FormData(e.currentTarget);
    if ((e.nativeEvent as SubmitEvent).submitter?.hasAttribute("formaction")) {
      const r = check?.(data) ?? {};
      setState(r);
      if (r.error) e.preventDefault();
      return;
    }
    e.preventDefault();
    start(async () => { const r = (await action(data)) ?? {}; setState(r); if (r.ok) onDone?.(); });
  }
  return (
    <form onSubmit={onSubmit} className={className ?? "stack"}>
      {children}
      {state.confirm && <label className="check"><input type="checkbox" name="again" /> {again}</label>}
      <div className="form-end">
        <button className={danger ? "btn danger" : "btn"} disabled={pending}>{pending ? busy : submit}</button>
        <p role="status" className={state.error ? "msg error" : "msg"}>{state.error ?? state.ok}</p>
      </div>
      {after}
    </form>
  );
}
