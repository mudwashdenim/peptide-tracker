"use client";
import { signIn, signUp, type Result } from "@/app/actions";
import { readDraft } from "@/lib/draft";
import type { Next } from "@/lib/program";
import { ActionForm } from "./ActionForm";
export function AuthForm({ mode, next }: { mode: "in" | "up"; next?: Next }) {
  function submit(f: FormData): Promise<Result> {
    f.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (next) f.set("next", next);
    // Only when they came here to save it, so an old draft is never saved by surprise.
    const draft = next === "program" ? readDraft() : null;
    if (draft) f.set("program", JSON.stringify(draft));
    return mode === "in" ? signIn(f) : signUp(f);
  }
  return (
    <ActionForm action={submit} submit={mode === "in" ? "Sign in" : "Create account"}>
      <label>Email<input name="email" type="email" autoComplete="email" required autoFocus /></label>
      <label>Password<input name="password" type="password" minLength={mode === "up" ? 10 : undefined} autoComplete={mode === "in" ? "current-password" : "new-password"} required />
        {mode === "up" && <small>At least 10 characters.</small>}</label>
    </ActionForm>
  );
}
