"use client";
import { useEffect, useState } from "react";
import { BARS } from "@/lib/options";
const OPTIONS = [["system", "System"], ["light", "Light"], ["dark", "Dark"]] as const;
/** Saved in a cookie on this device, so the page arrives in the right colors. */
export function ThemePicker() {
  const [theme, setTheme] = useState("");
  useEffect(() => setTheme(document.documentElement.dataset.theme ?? "system"), []);
  function pick(t: string) {
    setTheme(t);
    document.cookie = `theme=${t}; path=/; max-age=${t === "system" ? 0 : 31_536_000}; samesite=lax`;
    if (t === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    // The browser's own bars change right away too.
    for (const m of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) {
      const dark = t !== "system" ? t === "dark" : m.media ? m.media.includes("dark") : matchMedia("(prefers-color-scheme: dark)").matches;
      m.content = dark ? BARS.dark : BARS.light;
    }
  }
  return <div className="themes" role="group" aria-label="Theme">{OPTIONS.map(([k, label]) =>
    <button key={k} type="button" aria-pressed={theme === k} onClick={() => pick(k)}>
      <span className={`swatch ${k}`} aria-hidden="true"><i>Aa</i><i>Aa</i></span>{label}</button>)}</div>;
}
