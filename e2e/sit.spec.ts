import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DEMO, NY, PAGES, TESTER, demoLogin, localDate, rows, signIn, userId } from "./helpers";

const status = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();
const card = (page: Page, heading: string) => page.locator("section.card").filter({ has: page.getByRole("heading", { name: heading, exact: true }) });

test.describe("Accounts", () => {
  test("SIT-01 Signed-out visitors start at sign-in, can open every tab, and see no one's data", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    for (const [tab, heading] of [["Program", "Build your program"], ["Calculator", "Your mix"], ["Log", "Create an account to keep a log"], ["Settings", "More with an account"]]) {
      await page.getByRole("navigation").getByRole("link", { name: tab }).click();
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(page.locator("body")).not.toContainText("@demo.test");
    }
    for (const path of ["/api/export", "/api/reminders?program=1&time=09:00"]) expect((await request.get(path)).status()).toBe(401);
  });
  test("SIT-02 Anyone can sign up and sign out", async ({ page }) => {
    await page.goto("/signup");
    await page.locator("[name=email]").fill(TESTER.email);
    await page.locator("[name=password]").fill(TESTER.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("link", { name: "Skip for now" }).click();
    await expect(page.getByText("Set up your dose program")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("link", { name: "Create an account" })).toBeVisible();
  });
  test("SIT-03 Every example account signs in, and a wrong password doesn't", async ({ browser }) => {
    for (const who of DEMO) { const c = await browser.newContext(); await signIn(await c.newPage(), who); await c.close(); }
    const page = await (await browser.newContext()).newPage();
    await page.goto("/login");
    await page.locator("[name=email]").fill(demoLogin("steady").email);
    await page.locator("[name=password]").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await status(page, "don't match");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("Example histories", () => {
  test("SIT-04 Stepped program: overview totals match the database", async ({ page }) => {
    await signIn(page, "steady");
    const id = await userId("steady@demo.test");
    const w = (await rows<{ weight_kg: number }>("SELECT weight_kg FROM days WHERE user_id = $1 AND weight_kg IS NOT NULL ORDER BY date", id)).map((r) => r.weight_kg / 0.45359237);
    const lost = w[0] - w.at(-1)!;
    const tile = (name: string) => page.locator(".tile").filter({ hasText: name });
    await expect(tile("Weight").locator("> b")).toHaveText(`${Number(w.at(-1)!.toFixed(1))}lb`);
    await expect(tile("Lost so far").locator("> b")).toHaveText(`${Number(lost.toFixed(1))}lb`);
    await expect(tile("Lost so far")).toContainText(`${Number(((lost / w[0]) * 100).toFixed(1))}%`);
    await expect(tile("Goal progress").locator("> b")).toHaveText(`${Number((w.at(-1)! - 190).toFixed(1))}lb to go`);
    // The last dose was 4 days ago on a weekly program.
    await expect(page.getByText("Next dose in 3 days: 10 mg")).toBeVisible();
    await expect(page.getByText("100 units from your current vial")).toBeVisible();
    await expect(card(page, "Weight loss at each dose").locator(".rate")).toHaveCount(5);
    await card(page, "Retatrutide").getByText("View as table").click();
    await expect(card(page, "Retatrutide").locator("tbody tr", { hasText: "Taken" })).toHaveCount(18);
  });
  test("SIT-05 Missed and late doses are shown honestly", async ({ page }) => {
    await signIn(page, "gaps");
    await expect(page.getByText(/dose isn't logged/)).toBeVisible();
    await expect(page.locator(".tile").filter({ hasText: "Weight" }).locator("> b")).toContainText("kg");
    await page.goto("/program");
    await page.getByText("Earlier doses").click();
    await expect(page.locator("tr.missed")).toHaveCount(3);
    await expect(page.locator("tr.taken")).toHaveCount(11);
    await expect(page.locator("tr.taken").filter({ hasText: /Taken \w{3} \d/ })).toHaveCount(2);
  });
  test("SIT-06 A finished program says so, and doses after it still count", async ({ page }) => {
    await signIn(page, "plateau");
    await expect(page.getByText("Program finished")).toBeVisible();
    await expect(page.getByText(/^Dose day/)).toHaveCount(0);
    await card(page, "Retatrutide").getByText("View as table").click();
    await expect(card(page, "Retatrutide").locator("tbody tr")).toHaveCount(34);
    const last = card(page, "Weight loss at each dose").locator("tbody tr").last();
    await expect(last).toContainText("8 mg");
    await expect(last.locator("td").nth(2)).toHaveText("22");
  });
  test("SIT-07 Two peptides stay separate, and an oversized draw is flagged", async ({ page }) => {
    await signIn(page, "two");
    await expect(page.getByText("Dose day: 4 mg")).toBeVisible();
    await expect(page.getByText(/120 units \(more than a 100-unit syringe holds\)/)).toBeVisible();
    await expect(page.getByText("Dose day: 0.25 mg (250 mcg)")).toBeVisible();
    await expect(page.getByText(/10 units from your current vial/)).toBeVisible();
    // Everything shows together. The buttons only filter the dose graphic.
    await expect(page.locator("main select")).toHaveCount(0);
    const doses = card(page, "Doses"), weight = card(page, "Weight trend"), taken = doses.locator("tbody tr", { hasText: "Taken" });
    await doses.getByText("View as table").click();
    await expect(taken).toHaveCount(16 + 28 + 26);
    const line = await weight.locator("polyline").last().getAttribute("points");
    await expect(weight.locator("svg .lane")).toHaveText(["Retatrutide", "BPC-157"]);
    await doses.getByRole("button", { name: "BPC-157" }).click();
    await expect(taken).toHaveCount(16);
    await expect(doses.locator("svg")).not.toContainText("BPC-157");
    await doses.getByRole("button", { name: "Retatrutide" }).click();
    await expect(doses.getByText("Pick a peptide above")).toBeVisible();
    await doses.getByRole("button", { name: "BPC-157" }).click();
    await expect(taken).toHaveCount(28 + 26);
    expect(await weight.locator("polyline").last().getAttribute("points")).toBe(line);
    // Each dose button opens the form on its own peptide.
    for (const [name, mg] of [["BPC-157", "0.25"], ["Retatrutide", "4"]]) {
      await page.goto("/");
      await page.locator("section.next").filter({ hasText: name }).getByRole("link", { name: "Log dose" }).click();
      await expect(page.locator("[name=peptide]")).toHaveValue(name);
      await expect(page.locator("[name=amount]")).toHaveValue(mg);
    }
  });
  test("SIT-19 Each mix of peptides is its own phase, and no days are counted twice", async ({ page }) => {
    await signIn(page, "two");
    const table = card(page, "Weight loss by phase").locator("tbody tr");
    const mixes = (await table.locator("td:first-child").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    const [r1, r2, b] = ["Retatrutide 1 mg", "Retatrutide 2 mg", "BPC-157 0.25 mg (250 mcg)"];
    expect(mixes).toEqual([r1, `${r1} ${b}`, `${r2} ${b}`, r2, `${r2} ${b}`]);
    const dates = (await table.locator("td:nth-child(2)").allInnerTexts()).map((t) => t.split(" to "));
    dates.slice(1).forEach(([from], i) => expect(from).toBe(dates[i][1]));
    // The doses in the phases add up to every dose logged.
    const counts = (await table.locator("td:nth-child(3) span").allInnerTexts()).map(Number);
    expect(counts.reduce((a, n) => a + n, 0)).toBe(Number((await rows("SELECT count(*) n FROM doses WHERE user_id = $1", await userId("two@demo.test")))[0].n));
  });
  test("SIT-08 A brand new account has a clear starting point on every page", async ({ page }) => {
    await signIn(page, "new");
    await expect(page.getByText("Set up your dose program")).toBeVisible();
    await expect(page.getByText("No weigh-ins in this range.")).toBeVisible();
    await page.goto("/log");
    await expect(page.getByText("Nothing logged yet.")).toBeVisible();
    await page.goto("/program");
    await expect(page.getByLabel("Step 1 dose")).toHaveValue("");
  });
});

test.describe("Calculator", () => {
  // Expected values worked by hand: mg in vial / mL water * units / 100.
  test("SIT-09 Gives the right dose and units", async ({ page }) => {
    await signIn(page, TESTER);
    await page.goto("/calculator");
    const [vial, water, amount] = [page.getByLabel("Peptide in the vial"), page.getByLabel("Bac water added"), page.locator(".calc-in label").nth(2).locator("input")];
    const hero = page.locator(".hero");
    for (const [v, w, u, dose] of [["10", "2", "20", "1 mg"], ["5", "2", "10", "0.25 mg (250 mcg)"], ["12", "2.4", "40", "2 mg"], ["30", "3", "80", "8 mg"]]) {
      await vial.fill(v); await water.fill(w); await amount.fill(u);
      await expect(hero).toHaveText(dose);
    }
    await page.getByRole("button", { name: "Dose to units" }).click();
    await vial.fill("5"); await water.fill("2"); await amount.fill("250");
    await page.getByLabel("Dose unit").selectOption("mcg");
    await expect(hero).toHaveText("10 units");
    await page.getByLabel("Dose unit").selectOption("mg");
    await expect(page.getByText(/more than the whole vial holds/)).toBeVisible();
    await amount.fill("2,5");
    await expect(page.getByText(/no commas/)).toBeVisible();
    await expect(hero).toHaveCount(0);
  });
  test("SIT-24 The syringe follows the numbers, and the numbers follow the plunger", async ({ page }) => {
    await page.goto("/calculator");
    const picture = (name: string | RegExp) => expect(page.getByRole("img", { name })).toBeVisible(), plunger = page.getByLabel("Drag to fill the syringe");
    // How far the drawn liquid reaches, from the first mark to the last.
    const filled = () => page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect(), ticks = [...document.querySelectorAll(".syringe .tick")].map((t) => box(t).left), liquid = box(document.querySelector(".syringe .liquid")!);
      return (liquid.right - ticks[0]) / (ticks.at(-1)! - ticks[0]);
    });
    await page.getByLabel("Drawn on the syringe").fill("50");
    await picture("100-unit syringe. 50 units");
    await expect(page.getByText("Enter what's in the vial and the water you added.")).toBeVisible();
    await page.getByLabel("Peptide in the vial").fill("10");
    await page.getByLabel("Bac water added").fill("2");
    await picture("100-unit syringe. 50 units, 2.5 mg");
    await expect.poll(filled).toBeCloseTo(0.5, 2);
    await expect(page.getByText("4 full doses of this size")).toBeVisible();
    await page.getByLabel("Syringe size").selectOption("30");
    await picture("30-unit syringe. 50 units is more than it holds");
    await page.getByLabel("Syringe size").selectOption("50");
    await expect.poll(filled).toBeCloseTo(1, 2);
    // A real drag to the middle of the barrel.
    const left = (await page.locator(".syringe .tick").first().boundingBox())!, right = (await page.locator(".syringe .tick").last().boundingBox())!, y = left.y - 25;
    await page.mouse.move(right.x, y); await page.mouse.down(); await page.mouse.move((left.x + right.x) / 2, y, { steps: 5 }); await page.mouse.up();
    await expect(page.getByLabel("Drawn on the syringe")).toHaveValue("25");
    await expect(page.locator(".hero")).toHaveText("1.25 mg");
    await page.getByRole("button", { name: "Dose to units" }).click();
    await expect(page.getByLabel("Dose you want")).toHaveValue("1.25");
    await expect(page.locator(".hero")).toHaveText("25 units");
    await plunger.press("ArrowRight");
    await expect(page.getByLabel("Dose you want")).toHaveValue("1.3");
    await expect(page.locator(".hero")).toHaveText("26 units");
  });
  test("SIT-10 A saved vial carries through to dosing and what's left", async ({ page }) => {
    await signIn(page, TESTER);
    await page.goto("/calculator");
    await page.getByLabel("Peptide in the vial").fill("10");
    await page.getByLabel("Bac water added").fill("2");
    await page.getByRole("button", { name: "Save vial" }).click();
    await status(page, "Saved as your current vial");
    await page.goto("/log");
    await page.locator("[name=amount]").fill("2");
    await expect(page.getByText("2 mg is 40 units on a U-100 syringe")).toBeVisible();
    await page.getByRole("button", { name: "Log dose" }).click();
    await expect(page.locator(".history")).toContainText("Retatrutide 2 mg");
    await page.locator("[name=amount]").fill("2");
    await page.getByRole("button", { name: "Log dose" }).click();
    await status(page, "already logged Retatrutide");
    await page.goto("/calculator");
    await expect(card(page, "Current vials")).toContainText("8 mg");
  });
});

test.describe("Logging and programs", () => {
  test("SIT-11 A day can be saved, corrected and deleted, and bad input is refused", async ({ page }) => {
    page.on("dialog", (d) => d.accept());
    await signIn(page, TESTER);
    const day = localDate(NY, -1), weight = page.locator("[name=weight]"), save = page.getByRole("button", { name: "Save day" });
    await page.goto(`/log?date=${day}`);
    for (const [bad, why] of [["2,5", /no commas/], ["2000", /doesn't look like/], ["abc", /plain number/]] as const) {
      await weight.fill(bad); await save.click(); await status(page, why); await expect(weight).toHaveValue(bad);
    }
    await weight.fill("201.4"); await page.getByRole("checkbox", { name: "Nausea" }).check(); await save.click(); await status(page, "Day saved");
    await weight.fill("200.2"); await save.click();
    await expect(page.locator(".history li", { hasText: "200.2 lb" })).toContainText("Nausea");
    expect((await rows("SELECT * FROM days WHERE user_id = $1 AND date = $2", await userId(TESTER.email), day))).toHaveLength(1);
    await page.locator(".history li", { hasText: "200.2 lb" }).getByRole("button", { name: /Delete entry/ }).click();
    await expect(page.locator(".history")).not.toContainText("200.2 lb");
    await page.goto(`/log?date=${localDate(NY, 30)}`);
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  });
  test("SIT-12 A stepped program raises the dose on the right dates", async ({ page }) => {
    await signIn(page, TESTER);
    await page.goto("/program");
    // A week out, because SIT-10 logged a dose today and a dose a day early counts as taken.
    const start = localDate(NY, 7);
    await page.locator("[name=startDate]").fill(start);
    for (const [label, value] of [["Start at (mg)", "1"], ["Go up by (mg)", "2"], ["Every (weeks)", "4"], ["Stop at (mg)", "6"]]) await page.getByLabel(label).fill(value);
    await page.getByRole("button", { name: "Fill in steps" }).click();
    await page.getByRole("button", { name: "Save program" }).click();
    const table = page.locator("tr.upcoming");
    await expect(table).toHaveCount(16);
    const shown = (n: number) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(Date.parse(start) + n * 86_400_000));
    for (const [row, dose] of [[0, "1 mg"], [3, "1 mg"], [4, "3 mg"], [8, "5 mg"], [12, "6 mg"]] as const) {
      await expect(table.nth(row)).toContainText(shown(row * 7));
      await expect(table.nth(row).locator("td").nth(2)).toHaveText(dose);
    }
  });
  test("SIT-13 Reminders cover every remaining dose and can stay discreet", async ({ page }) => {
    await signIn(page, TESTER);
    const id = (await rows("SELECT id FROM programs WHERE user_id = $1", await userId(TESTER.email)))[0].id;
    const get = async (extra: string) => (await page.request.get(`/api/reminders?program=${id}&time=20:15${extra}`)).text();
    const quiet = await get("&discreet=1"), full = await get("");
    expect(quiet.match(/BEGIN:VEVENT/g)).toHaveLength(16);
    expect(quiet.match(/BEGIN:VALARM/g)).toHaveLength(16);
    expect(quiet).toContain(`DTSTART:${localDate(NY, 7).replaceAll("-", "")}T201500`);
    expect(quiet).not.toMatch(/retatrutide|mg/i);
    expect(full).toContain("SUMMARY:Dose day: Retatrutide 1 mg");
    expect((await page.request.get(`/api/reminders?program=${id}&time=25:00`)).status()).toBe(400);
  });
});

test.describe("Privacy", () => {
  test("SIT-14 One account can't read or change another's entries", async ({ page }) => {
    page.on("dialog", (d) => d.accept());
    await signIn(page, "gaps");
    const mine = await userId("gaps@demo.test"), theirs = await userId("steady@demo.test");
    const program = (await rows("SELECT id FROM programs WHERE user_id = $1", theirs))[0].id;
    expect((await page.request.get(`/api/reminders?program=${program}&time=09:00`)).status()).toBe(404);
    const data = await (await page.request.get("/api/export")).json();
    expect(data.settings.id).toBe(mine);
    expect(data.doses).toHaveLength(Number((await rows("SELECT count(*) n FROM doses WHERE user_id = $1", mine))[0].n));
    // Tamper with the page to aim a delete at the other person's dose.
    const target = Number((await rows("SELECT id FROM doses WHERE user_id = $1 LIMIT 1", theirs))[0].id);
    const before = (await rows("SELECT count(*) n FROM doses"))[0].n;
    await page.goto("/log");
    const form = page.locator("form:has([name=id])").first();
    await form.locator("[name=id]").evaluate((el, id) => { (el as HTMLInputElement).value = String(id); }, target);
    const reply = page.waitForResponse((r) => r.request().method() === "POST");
    await form.getByRole("button").click();
    expect((await reply).status()).toBeLessThan(400);
    expect((await rows("SELECT count(*) n FROM doses"))[0].n).toBe(before);
    expect((await rows("SELECT id FROM doses WHERE id = $1", target))).toHaveLength(1);
  });
  test("SIT-15 Changing a password signs out other devices", async ({ browser }) => {
    const [a, b] = [await (await browser.newContext()).newPage(), await (await browser.newContext()).newPage()];
    await signIn(a, TESTER); await signIn(b, TESTER);
    await a.goto("/settings");
    await a.locator("[name=current]").fill(TESTER.password);
    await a.locator("[name=next]").fill("a-second-sit-password");
    await a.getByRole("button", { name: "Change password" }).click();
    await status(a, "Password changed");
    await b.goto("/"); await expect(b).toHaveURL(/\/login$/);
    await a.goto("/"); await expect(a.getByRole("heading", { name: "Overview" })).toBeVisible();
  });
  test("SIT-16 Repeated wrong passwords lock that email for a while", async ({ page }) => {
    await page.goto("/login");
    await page.locator("[name=email]").fill("guess@sit.example");
    for (let i = 0; i < 9; i++) {
      await page.locator("[name=password]").fill(`wrong-${i}`);
      const reply = page.waitForResponse((r) => r.request().method() === "POST");
      await page.getByRole("button", { name: /Sign in/ }).click();
      await reply;
      await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    }
    await status(page, "Too many attempts");
  });
});

test.describe("Without an account", () => {
  const build = async (page: Page, peptide: string) => {
    await page.goto("/program");
    await page.locator("[name=peptide]").fill(peptide);
    for (const [label, value] of [["Start at (mg)", "1"], ["Go up by (mg)", "1"], ["Every (weeks)", "2"], ["Stop at (mg)", "3"]]) await page.getByLabel(label).fill(value);
    await page.getByRole("button", { name: "Fill in steps" }).click();
  };
  const fillLogin = async (page: Page, email: string, password: string) => {
    await page.locator("[name=email]").fill(email);
    await page.locator("[name=password]").fill(password);
  };
  const totals = () => rows("SELECT (SELECT count(*) FROM users) u, (SELECT count(*) FROM programs) p, (SELECT count(*) FROM doses) d");

  test("SIT-20 A visitor can build a program and download reminders, and nothing is stored", async ({ page }) => {
    const before = await totals();
    await build(page, "Retatrutide");
    await expect(page.getByText("See all 6 dose days")).toBeVisible();
    const get = async () => {
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download reminders" }).click()]);
      expect(file.suggestedFilename()).toBe("dose-reminders.ics");
      return readFileSync(await file.path(), "utf8");
    };
    const quiet = await get();
    expect(quiet.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(quiet).toContain(`DTSTART:${localDate(NY).replaceAll("-", "")}T090000`);
    expect(quiet).not.toMatch(/retatrutide|mg/i);
    await page.getByLabel("Hide the peptide and dose").uncheck();
    expect(await get()).toContain("SUMMARY:Dose day: Retatrutide 3 mg");
    await page.locator("[name=startDate]").fill("2020-01-01");
    await page.getByRole("button", { name: "Download reminders" }).click();
    await status(page, "in the past");
    await page.getByLabel("Step 1 dose").fill("1,5");
    await page.getByRole("button", { name: "Download reminders" }).click();
    await status(page, "Step 1: enter a dose");
    expect(await totals()).toEqual(before);
    expect((await page.request.post("/api/reminders", { form: { time: "09:00" } })).status()).toBe(400);
  });
  test("SIT-21 Saving asks for an account, and the program comes along", async ({ page }) => {
    await build(page, "Tirzepatide");
    await page.getByRole("button", { name: "Save program" }).click();
    await expect(page).toHaveURL(/\/signup\?next=program$/);
    await page.goBack();
    await expect(page.locator("[name=peptide]")).toHaveValue("Tirzepatide");
    await expect(page.getByLabel("Step 3 dose")).toHaveValue("3");
    await page.getByRole("button", { name: "Save program" }).click();
    await fillLogin(page, "carry@sit.example", "only-for-sit-runs");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("link", { name: "Skip for now" }).click();
    await status(page, "saved to your account");
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(card(page, "Tirzepatide")).toBeVisible();
    const saved = (await rows("SELECT steps FROM programs WHERE user_id = $1", await userId("carry@sit.example")));
    expect(saved.map((r) => JSON.parse(String(r.steps)))).toEqual([[1, 2, 3].map((doseMg) => ({ doseMg, weeks: 2 }))]);
    await page.reload();
    await expect(page.getByText("saved to your account")).toHaveCount(0);
  });
  test("SIT-22 Signing in never replaces a program without asking", async ({ page }) => {
    const steady = await userId("steady@demo.test"), mine = () => rows("SELECT * FROM programs WHERE user_id = $1 ORDER BY id", steady);
    const before = await mine();
    await build(page, "retatrutide");
    await page.getByRole("button", { name: "Save program" }).click();
    await page.locator("main").getByRole("link", { name: "Sign in" }).click();
    await expect(page.getByText("Sign in to save your program.")).toBeVisible();
    const { email, password } = demoLogin("steady");
    await fillLogin(page, email, password);
    await page.getByRole("button", { name: "Sign in" }).click();
    const kept = card(page, "The program you built before signing in");
    await expect(kept).toContainText("Saving it replaces the one you have");
    expect(await mine()).toEqual(before);
    await kept.getByRole("button", { name: "Discard" }).click();
    await expect(kept).toHaveCount(0);
    await page.reload();
    await expect(card(page, "Retatrutide")).toBeVisible();
    await expect(kept).toHaveCount(0);
    expect(await mine()).toEqual(before);
  });
  test("SIT-23 The calculator works without an account, and the log leads to one", async ({ page }) => {
    await page.goto("/calculator");
    await page.getByLabel("Peptide in the vial").fill("10");
    await page.getByLabel("Bac water added").fill("2");
    await page.getByLabel("Drawn on the syringe").fill("20");
    await expect(page.locator(".hero")).toHaveText("1 mg");
    await expect(page.getByRole("button", { name: "Save vial" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Create an account to save" })).toBeVisible();
    await page.goto("/log");
    await page.getByRole("link", { name: "Create an account" }).click();
    await fillLogin(page, "logger@sit.example", "only-for-sit-runs");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("link", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/\/log$/);
    await expect(page.getByRole("button", { name: "Save day" })).toBeVisible();
    await page.goto("/login?next=https://example.com");
    await expect(page).toHaveURL("http://localhost:3200/");
  });
});

test.describe("Look and settings", () => {
  test("SIT-44 The browser's own bars match the theme picked on the site, not just the device", async ({ page }) => {
    // The color a browser would use: the first tag whose condition fits this device.
    const bar = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")].find((m) => !m.media || matchMedia(m.media).matches)?.content);
    const shown = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const WHITE = ["#ffffff", "rgb(255, 255, 255)"], BLACK = ["#000000", "rgb(0, 0, 0)"];
    const match = (want: string[]) => expect.poll(async () => [await bar(), await shown()]).toEqual(want);
    await signIn(page, "new");
    for (const [device, own, name, other] of [["dark", BLACK, "Light", WHITE], ["light", WHITE, "Dark", BLACK]] as const) {
      await page.emulateMedia({ colorScheme: device });
      await page.goto("/settings"); await match([...own]);
      await page.getByRole("button", { name }).click(); await match([...other]);
      await page.reload(); await match([...other]);
      await page.goto("/calculator"); await match([...other]);
      await page.goto("/settings"); await page.getByRole("button", { name: "System" }).click(); await match([...own]);
      await page.reload(); await match([...own]);
    }
  });
  test("SIT-17 Units and theme changes apply and stick", async ({ page }) => {
    await signIn(page, "plateau");
    const kg = Number((await rows("SELECT weight_kg FROM days WHERE user_id = $1 AND weight_kg IS NOT NULL ORDER BY date DESC LIMIT 1", await userId("plateau@demo.test")))[0].weight_kg);
    await page.goto("/settings");
    await page.getByRole("button", { name: "Dark" }).click();
    await page.locator("[name=goal]").fill("75");
    await page.locator("[name=weightUnit]").selectOption("kg");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect.poll(async () => (await rows("SELECT weight_unit FROM users WHERE email = 'plateau@demo.test'"))[0].weight_unit).toBe("kg");
    await page.goto("/");
    await expect(page.locator(".tile").first().locator("> b")).toHaveText(`${Number(kg.toFixed(1))}kg`);
    await expect(page.getByText("Goal 75 kg")).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  });
  test("SIT-25 The opening screens move gently, and hold still for reduced motion", async ({ browser }) => {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      const page = await (await browser.newContext({ baseURL: "http://localhost:3200", reducedMotion })).newPage();
      const place = () => page.locator(".backdrop svg").first().evaluate((e) => e.getBoundingClientRect().left);
      const moves = async () => { const a = await place(); await page.waitForTimeout(400); return Math.abs((await place()) - a) > 0.5; };
      await page.goto("/login");
      expect(await moves()).toBe(reducedMotion === "no-preference");
      await signIn(page, "steady");
      expect(await moves()).toBe(reducedMotion === "no-preference");
      await page.goto("/log");
      await expect(page.locator(".backdrop")).toHaveCount(0);
      await page.context().close();
    }
  });
  test("SIT-26 The week sits on a solid background, clear of the waves", async ({ page }) => {
    await signIn(page, "steady");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const [week, card, cell] = await Promise.all([".week", ".tile", ".week .cell"].map((s) => page.locator(s).first().evaluate((e) => getComputedStyle(e).backgroundColor)));
      expect(week).toMatch(/^rgb\(/); // no transparency
      expect(week).toBe(card);
      expect(cell).not.toBe(week);
    }
  });
  test("SIT-18 Every page fits a phone and a computer without errors", async ({ browser }) => {
    test.setTimeout(120_000);
    const problems: string[] = [];
    for (const who of [...DEMO, "visitor"] as const) {
      const page = await (await browser.newContext({ baseURL: "http://localhost:3200" })).newPage();
      page.on("pageerror", (e) => problems.push(`${who}: ${e.message}`));
      page.on("console", (m) => { if (m.type() === "error") problems.push(`${who} ${page.url()}: ${m.text()}`); });
      if (who !== "visitor") await signIn(page, who);
      for (const width of [375, 1200]) for (const path of who === "visitor" ? [...PAGES, "/signup", "/forgot"] : [...PAGES, "/recovery"]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        await expect(page.locator("main")).toBeVisible();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 0) problems.push(`${who} ${path} is ${over}px too wide at ${width}`);
      }
      await page.context().close();
    }
    expect(problems).toEqual([]);
  });
});
