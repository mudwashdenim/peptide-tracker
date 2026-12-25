import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  // The system tests build into their own folder, so they never disturb a running site.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ] }];
  },
};
export default config;
