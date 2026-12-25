"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LINKS: [string, string, ReactNode][] = [
  ["/", "Overview", <><rect x="4" y="4" width="7" height="9" rx="1.5" /><rect x="13" y="4" width="7" height="5" rx="1.5" /><rect x="4" y="15" width="7" height="5" rx="1.5" /><rect x="13" y="11" width="7" height="9" rx="1.5" /></>],
  ["/program", "Program", <path key="p" d="M4 19h4v-5h4V9h4V5h4" />],
  ["/log", "Log", <path key="l" d="M12 5v14M5 12h14" />],
  ["/calculator", "Calculator", <path key="c" d="M9 4h6M12 4v3M8 7h8v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM8 12h4M8 16h4" />],
  ["/settings", "Settings", <><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></>],
];
export function Nav() {
  const path = usePathname();
  return <nav aria-label="Main">{LINKS.map(([href, label, icon]) =>
    <Link key={href} href={href} className={href === "/log" ? "add" : undefined} aria-current={path === href || (href === "/" && path === "/login") ? "page" : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg><span>{label}</span></Link>)}</nav>;
}
