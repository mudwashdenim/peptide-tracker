import type { CSSProperties } from "react";
/** Six colors that stay apart for color-blind readers, set in globals.css. Any further peptide is gray. */
export const peptideColor = (peptides: string[], name: string): string => {
  const i = peptides.findIndex((p) => p.toLowerCase() === name.toLowerCase());
  return i >= 0 && i < 6 ? `var(--p${i + 1})` : "var(--soft)";
};
/** Marks pick this up through --c. */
export const colorVar = (color: string) => ({ "--c": color }) as CSSProperties;
