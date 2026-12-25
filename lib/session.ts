import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSession, endSession, userForToken } from "./accounts";
import { db } from "./db";
import { storeFor } from "./store";

const COOKIE = "tracker_session";

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? userForToken(db(), token) : null;
});
export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return { user, store: storeFor(db(), user.id) };
}
/**
 * The visitor's network address, for limits. The last entry is the one added by the
 * hosting provider's own proxy. Earlier ones can be made up by the visitor.
 */
export async function visitor(): Promise<string> {
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}
export async function startSession(userId: number) {
  const { token, expires } = await createSession(db(), userId);
  // Safari drops Secure cookies on http://localhost, so only set it behind HTTPS.
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", expires });
}
export async function stopSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await endSession(db(), token);
  jar.delete(COOKIE);
}
