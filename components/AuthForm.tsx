"use client";
import { useEffect, useState } from "react";
import { signIn, signUp } from "@/app/actions";
import { ActionForm } from "./ActionForm";
export function AuthForm({ mode }: { mode: "in" | "up" }) {
  const [tz, setTz] = useState("UTC");
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return (
    <ActionForm action={mode === "in" ? signIn : signUp} submit={mode === "in" ? "Sign in" : "Create account"}>
      <label>Email<input name="email" type="email" autoComplete="email" required autoFocus /></label>
      <label>Password<input name="password" type="password" minLength={mode === "up" ? 10 : undefined} autoComplete={mode === "in" ? "current-password" : "new-password"} required />
        {mode === "up" && <small>At least 10 characters.</small>}</label>
      <input type="hidden" name="timezone" value={tz} />
    </ActionForm>
  );
}
