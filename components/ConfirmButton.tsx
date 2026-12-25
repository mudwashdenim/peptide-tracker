"use client";
export function ConfirmButton({ children, question, label }: { children: React.ReactNode; question: string; label?: string }) {
  return <button className="link danger" aria-label={label} onClick={(e) => { if (!window.confirm(question)) e.preventDefault(); }}>{children}</button>;
}
