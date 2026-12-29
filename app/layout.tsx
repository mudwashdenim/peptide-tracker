import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import { cookies } from "next/headers";
import { BARS } from "@/lib/options";
import "./globals.css";
export const metadata: Metadata = { title: { default: "Peptide Tracker", template: "%s · Peptide Tracker" }, robots: { index: false, follow: false } };
// Light or dark if chosen in Settings on this device, otherwise the device setting.
const chosen = async () => { const t = (await cookies()).get("theme")?.value; return t === "light" || t === "dark" ? t : undefined; };
/** Browsers color their own bars with this, so it has to match the page, not just the device. */
export async function generateViewport(): Promise<Viewport> {
  const theme = await chosen();
  return { themeColor: theme ? BARS[theme] : [{ media: "(prefers-color-scheme: light)", color: BARS.light }, { media: "(prefers-color-scheme: dark)", color: BARS.dark }] };
}
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-theme={await chosen()}><body>{children}</body></html>;
}
