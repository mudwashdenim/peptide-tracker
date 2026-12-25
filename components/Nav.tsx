"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const LINKS = [["/", "Overview"], ["/log", "Log"], ["/program", "Program"], ["/calculator", "Calculator"], ["/settings", "Settings"]];
export function Nav() {
  const path = usePathname();
  return <nav aria-label="Main">{LINKS.map(([href, label]) =>
    <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>;
}
