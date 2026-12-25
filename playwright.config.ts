import { defineConfig } from "@playwright/test";
// System tests: a fresh database, the example accounts, a real build and a real browser.
// Everything they create lives in .sit, so the real data folder is never opened.
const env = { DATABASE_PATH: ".sit/sit.db", DEMO_LOGINS: ".sit/logins.txt", NEXT_DIST_DIR: ".sit/next", ALLOW_SIGNUPS: "" };
export default defineConfig({
  testDir: "e2e", workers: 1, timeout: 45_000, reporter: [["list"], ["json", { outputFile: ".sit/results.json" }]], outputDir: ".sit/output",
  use: { baseURL: "http://localhost:3200", channel: "chrome", viewport: { width: 1200, height: 900 }, timezoneId: "America/New_York", trace: "retain-on-failure" },
  webServer: {
    command: "rm -rf .sit/sit.db* .sit/logins.txt && npm run demo && npx next build && npx next start -H 127.0.0.1 -p 3200",
    url: "http://localhost:3200/login", timeout: 180_000, reuseExistingServer: false, env,
  },
});
