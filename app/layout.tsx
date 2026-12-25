import type { Metadata, Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/dm-sans";
import { cookies } from "next/headers";
import "./globals.css";
export const metadata: Metadata = { title: { default: "Peptide Tracker", template: "%s · Peptide Tracker" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }] };
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Light or dark if chosen in Settings on this device, otherwise the device setting.
  const theme = (await cookies()).get("theme")?.value;
  return <html lang="en" data-theme={theme === "light" || theme === "dark" ? theme : undefined}><body>{children}</body></html>;
}
