import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSession, createUser, userForToken, verifyLogin } from "@/lib/accounts";
import type { Db } from "@/lib/db";
import { codeStatus, makeCode, offerCode, resetWithCode, tidyCode } from "@/lib/recovery";
import { testDb } from "./postgres";

let db: Db, id: number;
beforeEach(async () => { db = await testDb(); id = (await createUser(db, { email: "a@example.test", password: "correct horse", timezone: "UTC" }))!; });
afterEach(() => db.close());

describe("recovery codes", () => {
  it("reads a code however it was typed", () => {
    expect(tidyCode(" abcd-o1il 9xyz")).toBe("ABCD01119XYZ");
  });
  it("needs the password, except once in the first 15 minutes after signing up", async () => {
    expect(await makeCode(db, id, "")).toBeNull(); // an account from before codes existed
    expect(await makeCode(db, id, "correct horse")).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
    const b = (await createUser(db, { email: "b@example.test", password: "battery staple", timezone: "UTC" }))!;
    await offerCode(db, b, 0);
    expect((await codeStatus(db, b, 15 * 60_000)).needsPassword).toBe(true);
    expect(await makeCode(db, b, "", 1000)).not.toBeNull();
    expect(await makeCode(db, b, "", 2000)).toBeNull();
  });
  it("a new code ends the old one", async () => {
    const first = (await makeCode(db, id, "correct horse"))!, second = (await makeCode(db, id, "correct horse"))!;
    expect(await resetWithCode(db, "a@example.test", first, "a new password")).toBeNull();
    expect(await resetWithCode(db, "a@example.test", second, "a new password")).toBe(id);
  }, 20_000);
  it("works once, even when sent several times at the same moment", async () => {
    const code = (await makeCode(db, id, "correct horse"))!, { token } = await createSession(db, id);
    const tries = await Promise.all(["one password", "two password", "three password"].map((p) => resetWithCode(db, "a@example.test", code, p)));
    expect(tries.filter((t) => t === id)).toHaveLength(1);
    expect(await userForToken(db, token)).toBeNull();
    expect(await verifyLogin(db, "a@example.test", "correct horse")).toBeNull();
    expect(await verifyLogin(db, "a@example.test", ["one password", "two password", "three password"][tries.indexOf(id)])).toBe(id);
  }, 20_000);
});
