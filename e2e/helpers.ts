import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { openDb, type Db } from "../lib/db";
import { localUrl } from "../scripts/local-postgres";

export const DEMO = ["steady", "gaps", "plateau", "two", "new"] as const;
export type Demo = (typeof DEMO)[number];
export const PAGES = ["/", "/log", "/program", "/calculator", "/settings"];
/** An ordinary account the tests create through the sign-up page. */
export const TESTER = { email: "tester@sit.example", password: "only-for-sit-runs" };

export function demoLogin(who: Demo) {
  const line = readFileSync(".sit/logins.txt", "utf8").split("\n").find((l) => l.startsWith(`${who}@demo.test`))!;
  const [email, password] = line.split(/\s+/);
  return { email, password };
}
export async function signIn(page: Page, who: Demo | { email: string; password: string }) {
  const { email, password } = typeof who === "string" ? demoLogin(who) : who;
  await page.goto("/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}
const db = openDb(localUrl(".sit/pg"));
/** Reads the test database directly, so expected values don't come from the app. */
export const rows = async <T = Record<string, number | string>>(sql: string, ...args: (string | number)[]) => (await db.all(sql, ...args)) as T[];
export const userId = async (email: string) => Number((await rows("SELECT id FROM users WHERE email = $1", email))[0].id);
export const localDate = (timezone: string, offset = 0) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
};
export const NY = "America/New_York";
/** Changes the test database directly, for setting up long histories and other people's entries. */
export const write = (work: (db: Db) => Promise<unknown>) => db.transaction(work);
