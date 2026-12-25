import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { startPostgres, stopPostgres } from "../scripts/local-postgres";
import { PAGES, localDate, rows, signIn, userId, write } from "./helpers";
// Runs after sit.spec.ts. What strangers, bad input and long use could do to the site.

const URL = "http://localhost:3200", PASSWORD = "only-for-sit-runs";
type Sent = { url: string; headers: Record<string, string>; body: Buffer };
/** A different network address for each person, the way a hosting provider would report it. */
const from = (ip: string, more: BrowserContextOptions = {}): BrowserContextOptions => ({ baseURL: URL, extraHTTPHeaders: { "x-forwarded-for": ip }, ...more });
async function join(browser: Browser, email: string, ip: string, more?: BrowserContextOptions): Promise<Page> {
  const page = await (await browser.newContext(from(ip, more))).newPage();
  await page.goto("/signup");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return page;
}
const record = (page: Page) => {
  const sent: Sent[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"]) sent.push({ url: r.url(), headers: r.headers(), body: r.postDataBuffer() ?? Buffer.alloc(0) }); });
  return sent;
};
const replay = async (s: Sent, headers: Record<string, string>, change = (b: string) => b) => {
  const h = { ...s.headers, ...headers };
  delete h["content-length"];
  const r = await fetch(s.url, { method: "POST", headers: h, redirect: "manual", body: new Uint8Array(Buffer.from(change(s.body.toString("latin1")), "latin1")) });
  return { status: r.status, text: await r.text() };
};
const cookies = async (page: Page) => (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
const everything = () => Promise.all(["users", "days", "doses", "vials", "programs", "sessions", "recovery"].map((t) => rows(`SELECT * FROM ${t} ORDER BY 1, 2`)));
const says = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

test("SIT-30 No action can touch another account, a signed-out one, or run from another site", async ({ browser }) => {
  const page = await join(browser, "attacker@sit.example", "198.51.100.1"), victim = await join(browser, "victim@sit.example", "198.51.100.2");
  const v = await userId("victim@sit.example"), today = localDate("America/New_York");
  await write(async (db) => {
    await db.run("INSERT INTO days (user_id, date, weight_kg, note) VALUES ($1,$2,$3,$4)", v, today, 90, "private");
    await db.run("INSERT INTO vials (user_id, peptide, vial_mg, water_ml, mixed_on) VALUES ($1,$2,$3,$4,$5)", v, "Retatrutide", 10, 2, today);
    await db.run("INSERT INTO doses (user_id, peptide, date, dose_mg) VALUES ($1,$2,$3,$4)", v, "Retatrutide", today, 2);
    await db.run("INSERT INTO programs (user_id, peptide, start_date, interval_days, steps) VALUES ($1,$2,$3,$4,$5)", v, "Retatrutide", today, 7, '[{"doseMg":2,"weeks":4}]');
  });
  const theirs = () => Promise.all(["days", "vials", "doses", "programs"].map((t) => rows(`SELECT * FROM ${t} WHERE user_id = $1`, v)));
  const before = await theirs(), sent = record(page);
  page.on("dialog", (d) => d.accept());
  const step = async (path: string, act: () => Promise<void>) => { const n = sent.length; await page.goto(path); await act(); await expect.poll(() => sent.length).toBe(n + 1); await page.waitForLoadState("networkidle"); };
  // Use every action on the site once.
  await step("/log", async () => { await page.locator("[name=weight]").fill("200"); await page.getByRole("button", { name: "Save day" }).click(); await says(page, "Day saved"); });
  await step("/log", async () => { await page.locator("[name=amount]").fill("2"); await page.getByRole("button", { name: "Log dose" }).click(); });
  await step("/calculator", async () => { await page.getByLabel("Peptide in the vial").fill("10"); await page.getByLabel("Bac water added").fill("2"); await page.getByRole("button", { name: "Save vial" }).click(); });
  await step("/program", async () => { await page.getByLabel("Step 1 dose").fill("2"); await page.getByRole("button", { name: "Save program" }).click(); });
  await step("/settings", async () => { await page.locator("[name=goal]").fill("180"); await page.getByRole("button", { name: "Save settings" }).click(); });
  const saves = sent.length;
  await step("/log", async () => { await page.getByRole("button", { name: /^Delete entry/ }).click(); });
  await step("/log", async () => { await page.getByRole("button", { name: /^Delete Retatrutide dose/ }).click(); });
  await step("/calculator", async () => { await page.getByRole("button", { name: "Remove" }).click(); });
  await step("/program", async () => { await page.getByRole("button", { name: "Delete program" }).click(); });
  expect([saves, sent.length]).toEqual([5, 9]);

  // The attacker aims each delete at the victim's own rows.
  const jar = await cookies(page), ids = await Promise.all(["doses", "vials", "programs"].map(async (t) => Number((await rows(`SELECT id FROM ${t} WHERE user_id = $1`, v))[0].id)));
  for (const [i, s] of sent.slice(saves + 1).entries()) {
    let aimed = false;
    await replay(s, { cookie: jar }, (b) => b.replace(/(name="[^"]*id"\r\n\r\n)\d+/g, (_, k) => { aimed = true; return k + ids[i]; }));
    expect(aimed).toBe(true);
  }
  expect(await theirs()).toEqual(before);

  const all = await everything();
  for (const s of sent) await replay(s, { cookie: "" });
  expect(await everything(), "signed out").toEqual(all);
  for (const s of sent) await replay(s, { cookie: jar, origin: "https://evil.example" });
  expect(await everything(), "sent from another site").toEqual(all);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  const after = await everything();
  for (const s of sent) await replay(s, { cookie: jar });
  expect(await everything(), "old cookie after signing out").toEqual(after);
  expect((await fetch(`${URL}/api/export`, { headers: { cookie: jar } })).status).toBe(401);
  await page.goBack();
  await page.waitForTimeout(300);
  await expect(page.locator("body")).not.toContainText("attacker@sit.example");
  await victim.context().close(); await page.context().close();
});

test("SIT-31 Guessing is stopped even when sent all at once, without locking out the owner", async ({ browser }) => {
  await (await join(browser, "target@sit.example", "198.51.100.3")).context().close();
  const page = await (await browser.newContext(from("203.0.113.9"))).newPage(), sent = record(page);
  const enter = async (p: Page, password: string) => { await p.goto("/login"); await p.locator("[name=email]").fill("target@sit.example"); await p.locator("[name=password]").fill(password); await p.getByRole("button", { name: "Sign in" }).click(); };
  await enter(page, "wrong-guess-000");
  await says(page, "don't match");
  // Pretending to be someone else in the address header doesn't help.
  const tries = await Promise.all(Array.from({ length: 30 }, (_, i) => replay(sent[0], { "x-forwarded-for": `10.0.0.${i}, 203.0.113.9` })));
  expect(tries.filter((t) => t.text.includes("don't match"))).toHaveLength(7);
  expect(tries.filter((t) => t.text.includes("Too many attempts"))).toHaveLength(23);
  await enter(page, PASSWORD);
  await says(page, "Too many attempts");
  const owner = await (await browser.newContext(from("198.51.100.3"))).newPage();
  await enter(owner, PASSWORD);
  await expect(owner.getByRole("button", { name: "Sign out" })).toBeVisible();
  await owner.context().close(); await page.context().close();
});

test("SIT-32 One visitor can't create accounts without end", async ({ browser }) => {
  const page = await (await browser.newContext(from("203.0.113.50"))).newPage(), sent = record(page);
  await page.goto("/signup");
  await page.locator("[name=email]").fill("bulk-00@sit.example");
  await page.locator("[name=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await Promise.all(Array.from({ length: 14 }, (_, i) => replay(sent[0], { cookie: "" }, (b) => b.replace("bulk-00@", `bulk-${i + 10}@`))));
  expect((await rows("SELECT count(*) n FROM users WHERE email LIKE 'bulk-%'"))[0].n).toBe(10);
  await (await join(browser, "neighbor@sit.example", "203.0.113.51")).context().close();
  await page.context().close();
});

test("SIT-33 Extreme values are refused with a reason, and nothing odd is stored", async ({ browser }) => {
  const page = await join(browser, "extreme@sit.example", "198.51.100.4"), me = await userId("extreme@sit.example");
  const loosen = () => page.evaluate(() => { document.querySelectorAll("form").forEach((f) => (f.noValidate = true)); document.querySelectorAll("[maxlength]").forEach((e) => e.removeAttribute("maxlength")); });
  const program = async (o: { start?: string; dose?: string; weeks?: string }, reason: string) => {
    await page.goto("/program"); await loosen();
    if (o.start) await page.locator("[name=startDate]").fill(o.start);
    await page.getByLabel("Step 1 dose").fill(o.dose ?? "1"); await page.getByLabel("Step 1 weeks").fill(o.weeks ?? "4");
    await page.getByRole("button", { name: "Save program" }).click(); await says(page, reason);
  };
  await program({ start: "9999-12-20" }, "Pick a start date");
  await program({ dose: "1" + "0".repeat(300) }, "over 1000 mg");
  for (const dose of ["-1", "0", "1e3", "2,5", "NaN", "１"]) await program({ dose }, "enter a dose");
  for (const weeks of ["0", "-4", "53", "1.5"]) await program({ weeks }, "whole number");
  for (const [w, reason] of [["5000", "doesn't look like"], ["1", "doesn't look like"], ["abc", "plain number"]]) {
    await page.goto("/log"); await page.locator("[name=weight]").fill(w); await page.getByRole("button", { name: "Save day" }).click(); await says(page, reason);
  }
  await page.goto("/log"); await page.locator("[name=amount]").fill("5000"); await page.getByRole("button", { name: "Log dose" }).click(); await says(page, "over 1000 mg");
  await page.goto("/calculator"); await page.getByLabel("Peptide in the vial").fill("999999"); await page.getByLabel("Bac water added").fill("2"); await page.getByRole("button", { name: "Save vial" }).click(); await says(page, "more than any vial");
  for (const date of ["0001-01-01", "2026-02-30", "x", "9999-01-01"]) { await page.goto(`/log?date=${date}`); await expect(page.getByRole("heading", { name: "Today" })).toBeVisible(); }
  for (const t of ["days", "doses", "vials", "programs"]) expect((await rows(`SELECT * FROM ${t} WHERE user_id = $1`, me))).toEqual([]);
  const post = (body: BodyInit) => fetch(`${URL}/api/reminders`, { method: "POST", body });
  const daily = new URLSearchParams([["peptide", "X\rATTENDEE:evil"], ["startDate", "2026-12-25"], ["intervalDays", "1"], ["time", "09:00"], ["dose", "1"], ["weeks", "4"]]);
  const ics = await (await post(daily)).text();
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(28);
  expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  expect((await post(new URLSearchParams([...daily, ...Array.from({ length: 40 }, () => [["dose", "1"], ["weeks", "52"]]).flat()] as string[][]))).status).toBe(400);
  expect((await post(new URLSearchParams({ peptide: "x".repeat(100_000) }))).status).toBe(413);
  expect((await fetch(`${URL}/nope`)).status).toBe(404);
  await page.context().close();
});

test("SIT-34 Five years of daily entries still load quickly, and typed code never runs", async ({ browser }) => {
  const page = await join(browser, "years@sit.example", "198.51.100.5"), me = await userId("years@sit.example"), today = localDate("America/New_York");
  const nasty = `<img src=x onerror="document.title='HACKED'"><script>document.title='HACKED'</script>`;
  await write(async (db) => {
    const day = (...v: [number, string, number, string]) => db.run("INSERT INTO days (user_id, date, weight_kg, note) VALUES ($1,$2,$3,$4)", ...v), dose = (...v: [number, string, string, number]) => db.run("INSERT INTO doses (user_id, peptide, date, dose_mg) VALUES ($1,$2,$3,$4)", ...v);
    for (let i = 0; i < 1825; i++) {
      const date = new Date(Date.parse(today) - i * 86_400_000).toISOString().slice(0, 10);
      await day(me, date, 80 + i * 0.01 + Math.sin(i), nasty); await dose(me, "BPC-157", date, 0.25); if (i % 7 === 0) await dose(me, "<b>Reta</b>", date, 1 + Math.floor(i / 200));
    }
    await db.run("INSERT INTO programs (user_id, peptide, start_date, interval_days, steps) VALUES ($1,$2,$3,$4,$5)", me, "BPC-157", new Date(Date.parse(today) - 1000 * 86_400_000).toISOString().slice(0, 10), 1, '[{"doseMg":0.25,"weeks":156}]');
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const path of PAGES) {
    const t = Date.now(); await page.goto(path); await expect(page.locator("h1")).toBeVisible();
    expect(Date.now() - t, `${path} took too long`).toBeLessThan(2500);
    expect(await page.title()).not.toContain("HACKED");
  }
  await page.goto("/log");
  await expect(page.locator(".history li")).toHaveCount(90);
  await expect(page.locator(".history")).toContainText("<img src=x");
  await page.getByRole("link", { name: "Show all 1825 days" }).click();
  await expect(page.locator(".history li")).toHaveCount(1825);
  expect(errors).toEqual([]);
  await page.context().close();
});

test("SIT-35 Today is the person's own date, wherever they are", async ({ browser }) => {
  for (const [i, timezoneId] of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "Asia/Kathmandu", "Europe/London"].entries()) {
    const date = localDate(timezoneId), visitor = await (await browser.newContext(from(`198.51.100.${20 + i}`, { timezoneId }))).newPage();
    await visitor.goto("/program");
    await expect(visitor.locator("[name=startDate]"), timezoneId).toHaveValue(date);
    await visitor.context().close();
    const page = await join(browser, `zone${i}@sit.example`, `198.51.100.${20 + i}`, { timezoneId });
    await page.goto("/log"); await page.locator("[name=weight]").fill("180"); await page.getByRole("button", { name: "Save day" }).click(); await says(page, "Day saved");
    expect((await rows("SELECT date FROM days WHERE user_id = $1", await userId(`zone${i}@sit.example`)))).toEqual([{ date }]);
    await page.context().close();
  }
});

test("SIT-36 Accessibility checks pass on every page, light and dark", async ({ browser }) => {
  test.setTimeout(120_000);
  const found: string[] = [];
  for (const who of ["visitor", "two", "gaps"] as const) for (const colorScheme of ["light", "dark"] as const) {
    const page = await (await browser.newContext(from("198.51.100.6", { colorScheme, reducedMotion: "reduce", viewport: { width: 390, height: 844 } }))).newPage();
    if (who !== "visitor") await signIn(page, who);
    for (const path of who === "visitor" ? ["/login", "/signup", "/forgot", ...PAGES.slice(1)] : [...PAGES, "/recovery"]) {
      await page.goto(path); await page.waitForTimeout(150);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      for (const x of violations) found.push(`${who} ${path} ${colorScheme} ${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ")}`);
    }
    await page.context().close();
  }
  expect(found).toEqual([]);
});

test("SIT-37 A whole day's use works by touch on a phone", async ({ browser }) => {
  const { defaultBrowserType: _, ...iphone } = devices["iPhone 15"];
  const page = await join(browser, "phone@sit.example", "198.51.100.7", iphone);
  const small = () => page.locator("input:not([type=checkbox]):not([type=hidden]):not([type=range]), select, textarea").evaluateAll((all) => all.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.getAttribute("name") ?? e.tagName));
  await page.getByRole("navigation").getByRole("link", { name: "Calculator" }).tap();
  await page.getByLabel("Peptide in the vial").fill("10"); await page.getByLabel("Bac water added").fill("2"); await page.getByLabel("Drawn on the syringe").fill("20");
  expect(await small()).toEqual([]);
  // Pull the plunger with a finger.
  await page.locator(".syringe").scrollIntoViewIfNeeded();
  const a = (await page.locator(".syringe .tick").first().boundingBox())!, z = (await page.locator(".syringe .tick").last().boundingBox())!, y = a.y - 25, at = (share: number) => ({ x: a.x + (z.x - a.x) * share, y });
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at(0.2)] });
  for (const s of [0.3, 0.4, 0.5]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [at(s)] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".hero")).toHaveText("2.5 mg");
  await page.getByRole("button", { name: "Save vial" }).tap(); await says(page, "Saved as your current vial");
  await page.getByRole("navigation").getByRole("link", { name: "Program" }).tap();
  await page.getByLabel("Step 1 dose").fill("2"); expect(await small()).toEqual([]);
  await page.getByRole("button", { name: "Save program" }).tap();
  await expect(page.locator("tr.due")).toContainText("40");
  await page.getByRole("navigation").getByRole("link", { name: "Overview" }).tap();
  await page.getByRole("link", { name: "Log dose" }).tap();
  await expect(page.locator("[name=amount]")).toHaveValue("2"); expect(await small()).toEqual([]);
  await page.getByRole("button", { name: "Log dose" }).tap();
  await expect(page.locator(".history")).toContainText("Retatrutide 2 mg");
  await page.locator("[name=weight]").fill("199.4"); await page.locator("label", { hasText: "Nausea" }).tap(); await page.getByRole("button", { name: "Save day" }).tap(); await says(page, "Day saved");
  await page.getByRole("navigation").getByRole("link", { name: "Overview" }).tap();
  await expect(page.locator(".tile").first()).toContainText("199.4"); await expect(page.locator(".week-sum")).toContainText("1 of 1");
  await page.context().close();
});

test("SIT-38 The browser is told to protect the session and the page", async ({ browser }) => {
  const page = await join(browser, "cookie@sit.example", "198.51.100.8");
  const c = (await page.context().cookies()).find((x) => x.name === "tracker_session")!;
  expect([c.httpOnly, c.sameSite]).toEqual([true, "Lax"]);
  expect(JSON.stringify((await rows("SELECT * FROM sessions")))).not.toContain(c.value);
  const h = (await fetch(`${URL}/login`)).headers;
  expect(h.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(h.get("x-content-type-options")).toBe("nosniff");
  expect(h.get("cache-control")).toContain("no-store");
  await page.context().close();
});

test("SIT-39 Deleting an account needs the password, signs out every device, and leaves everyone else alone", async ({ browser }) => {
  const page = await join(browser, "leaving@sit.example", "198.51.100.9"), id = await userId("leaving@sit.example"), today = localDate("America/New_York");
  await write(async (db) => {
    await db.run("INSERT INTO days (user_id, date, weight_kg, note) VALUES ($1,$2,$3,$4)", id, today, 90, "mine");
    const [vial] = await db.all("INSERT INTO vials (user_id, peptide, vial_mg, water_ml, mixed_on) VALUES ($1,$2,$3,$4,$5) RETURNING id", id, "Retatrutide", 10, 2, today);
    await db.run("INSERT INTO doses (user_id, peptide, date, dose_mg, vial_id) VALUES ($1,$2,$3,$4,$5)", id, "Retatrutide", today, 2, vial.id);
    await db.run("INSERT INTO programs (user_id, peptide, start_date, interval_days, steps) VALUES ($1,$2,$3,$4,$5)", id, "Retatrutide", today, 7, '[{"doseMg":2,"weeks":4}]');
  });
  const phone = await (await browser.newContext(from("198.51.100.10"))).newPage();
  await signIn(phone, { email: "leaving@sit.example", password: PASSWORD });
  const TABLES = ["days", "vials", "doses", "programs", "sessions", "recovery"];
  const others = () => Promise.all([rows("SELECT * FROM users WHERE id <> $1 ORDER BY id", id), ...TABLES.map((t) => rows(`SELECT * FROM ${t} WHERE user_id <> $1 ORDER BY 1, 2`, id))]);
  const before = await others(), sent = record(page);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Delete everything" })).toBeHidden();
  await page.getByText("Delete my account").click();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.locator("[name=password]").fill("not-my-password");
  await page.getByRole("button", { name: "Delete everything" }).click();
  expect(sent, "the box must be ticked").toHaveLength(0);
  await page.getByLabel("I understand").check();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await says(page, "Nothing was deleted");
  expect((await rows("SELECT * FROM doses WHERE user_id = $1", id))).toHaveLength(1);
  await page.locator("[name=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page).toHaveURL(/\/login/);
  await says(page, "have been deleted");
  expect((await rows("SELECT * FROM users WHERE id = $1", id))).toEqual([]);
  for (const t of TABLES) expect((await rows(`SELECT * FROM ${t} WHERE user_id = $1`, id)), t).toEqual([]);
  expect(await others()).toEqual(before);
  await phone.goto("/log");
  await expect(phone.getByRole("button", { name: "Sign out" })).toBeHidden();
  await phone.goto("/login");
  await phone.locator("[name=email]").fill("leaving@sit.example"); await phone.locator("[name=password]").fill(PASSWORD);
  await phone.getByRole("button", { name: "Sign in" }).click();
  await says(phone, "don't match");
  await phone.context().close(); await page.context().close();
});

test("SIT-40 A forgotten password is reset with the recovery code, once", async ({ browser }) => {
  const page = await join(browser, "forgetful@sit.example", "198.51.100.11"), id = await userId("forgetful@sit.example"), CODE = /^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/;
  await expect(page).toHaveURL(/\/recovery$/);
  await page.getByRole("button", { name: "Create my code" }).click();
  await expect(page.locator(".code")).toHaveText(CODE);
  const code = (await page.locator(".code").textContent())!;
  expect(JSON.stringify((await rows("SELECT * FROM recovery")))).not.toContain(code);
  await page.getByRole("link", { name: "I've saved it" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  // It can't be seen again, and replacing it needs the password, so an unlocked phone isn't enough.
  await page.goto("/settings");
  await expect(page.getByText("You created a code on")).toBeVisible();
  await page.getByRole("link", { name: "Replace my code" }).click();
  await expect(page.locator(".code")).toHaveCount(0);
  await page.locator("[name=password]").fill("not-my-password");
  await page.getByRole("button", { name: "Create a new code" }).click();
  await says(page, "password is wrong");

  const reset = async (p: Page, email: string, c: string, next: string) => {
    await p.goto("/login"); await p.getByRole("link", { name: "Forgot your password?" }).click();
    await expect(p.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await p.locator("[name=email]").fill(email); await p.locator("[name=code]").fill(c); await p.locator("[name=next]").fill(next);
    await p.getByRole("button", { name: "Set new password" }).click();
  };
  const other = await (await browser.newContext(from("198.51.100.12"))).newPage(), hash = () => rows("SELECT password_hash FROM users ORDER BY id");
  const before = await hash(), refused = "That email and code don't match";
  await reset(other, "forgetful@sit.example", "0000-0000-0000-0000-0000", "brand-new-password"); await says(other, refused);
  await reset(other, "neighbor@sit.example", code, "brand-new-password"); await says(other, refused);
  await reset(other, "no-such-person@sit.example", code, "brand-new-password"); await says(other, refused);
  expect(await hash()).toEqual(before);
  await reset(other, "Forgetful@sit.example", ` ${code.toLowerCase().replaceAll("-", " ")} `, "brand-new-password");
  await says(other, "Your password is changed");
  // The old device is signed out, the old password and the used code stop working, and nobody else changed.
  await page.goto("/log");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeHidden();
  expect((await rows("SELECT u.id FROM users u")).length).toBe(before.length);
  expect((await hash()).filter((h, i) => h.password_hash !== before[i].password_hash)).toHaveLength(1);
  await reset(page, "forgetful@sit.example", code, "another-new-password"); await says(page, refused);
  await other.getByRole("button", { name: "Create my code" }).click();
  await expect(other.locator(".code")).toHaveText(CODE);
  expect(await other.locator(".code").textContent()).not.toBe(code);
  await signIn(page, { email: "forgetful@sit.example", password: "brand-new-password" });
  expect((await rows("SELECT * FROM sessions WHERE user_id = $1", id))).toHaveLength(2);
  await other.context().close(); await page.context().close();
});

test("SIT-41 Resetting can't be hammered, and replacing a code needs the password", async ({ browser }) => {
  const owner = await join(browser, "careful@sit.example", "198.51.100.13");
  await owner.getByRole("button", { name: "Create my code" }).click();
  await expect(owner.locator(".code")).toBeVisible();
  const page = await (await browser.newContext(from("203.0.113.60"))).newPage(), sent = record(page);
  await page.goto("/forgot");
  await page.locator("[name=email]").fill("careful@sit.example"); await page.locator("[name=code]").fill("1111-1111-1111-1111-1111"); await page.locator("[name=next]").fill("brand-new-password");
  await page.getByRole("button", { name: "Set new password" }).click();
  await says(page, "don't match");
  const tries = await Promise.all(Array.from({ length: 20 }, () => replay(sent[0], {})));
  expect(tries.filter((t) => t.text.includes("don't match"))).toHaveLength(9);
  expect(tries.filter((t) => t.text.includes("Too many attempts"))).toHaveLength(11);
  // The action itself refuses too, even with the password box missing from the page.
  const made = record(owner), careful = await userId("careful@sit.example"), row = () => rows("SELECT * FROM recovery WHERE user_id = $1", careful);
  const before = await row();
  await owner.goto("/recovery");
  await owner.locator("[name=password]").evaluate((e) => e.remove());
  await owner.getByRole("button", { name: "Create a new code" }).click();
  await says(owner, "Enter your password");
  expect(made).toHaveLength(1);
  expect(await row()).toEqual(before);
  await page.context().close(); await owner.context().close();
});

test("SIT-42 A recovery page left open past 15 minutes asks for the password", async ({ browser }) => {
  const page = await join(browser, "slow@sit.example", "198.51.100.14"), id = await userId("slow@sit.example");
  await expect(page.locator("[name=password]")).toHaveCount(0);
  await write((db) => db.run("UPDATE recovery SET free_until = $1 WHERE user_id = $2", Date.now() - 1000, id));
  await page.getByRole("button", { name: "Create my code" }).click();
  await says(page, "Enter your password");
  await expect(page.locator(".code")).toHaveCount(0);
  await page.locator("[name=password]").fill("not-my-password");
  await page.getByRole("button", { name: "Create my code" }).click();
  await says(page, "password is wrong");
  await page.locator("[name=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Create my code" }).click();
  await expect(page.locator(".code")).toBeVisible();
  await page.context().close();
});

test("SIT-43 If the database drops out, the site says so and recovers by itself", async ({ browser }) => {
  const page = await join(browser, "outage@sit.example", "198.51.100.15");
  await page.goto("/log"); await page.locator("[name=weight]").fill("180"); await page.getByRole("button", { name: "Save day" }).click(); await says(page, "Day saved");
  stopPostgres(".sit/pg");
  try {
    await page.goto("/log");
    await expect(page.getByRole("heading", { name: "That didn't load" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/postgres|socket|ENOENT/i);
    // Tools that need no account keep working.
    const visitor = await (await browser.newContext(from("198.51.100.16"))).newPage();
    await visitor.goto("/calculator");
    await expect(visitor.getByLabel("Peptide in the vial")).toBeVisible();
    await visitor.context().close();
  } finally { startPostgres(".sit/pg"); }
  await page.goto("/log");
  await expect(page.locator("[name=weight]")).toHaveValue("180");
  await page.context().close();
});
