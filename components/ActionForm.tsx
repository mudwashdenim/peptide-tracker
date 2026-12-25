"use client";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { Result } from "@/app/actions";

/** Runs a server action without clearing what was typed, and shows its result. */
export function ActionForm({ action, submit, children, className, again = "Log it anyway", onDone }: {
  action: (f: FormData) => Promise<Result>; submit: string; children: ReactNode; className?: string; again?: string; onDone?: () => void;
}) {
  const [state, setState] = useState<Result>({});
  const [pending, start] = useTransition();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => { const r = (await action(data)) ?? {}; setState(r); if (r.ok) onDone?.(); });
  }
  return (
    <form onSubmit={onSubmit} className={className ?? "stack"}>
      {children}
      {state.confirm && <label className="check"><input type="checkbox" name="again" /> {again}</label>}
      <div className="form-end">
        <button className="btn" disabled={pending}>{pending ? "Saving…" : submit}</button>
        <p role="status" className={state.error ? "msg error" : "msg"}>{state.error ?? state.ok}</p>
      </div>
    </form>
  );
}
