// A private Postgres on this computer, for development and tests.
//   npm run db               starts one in data/postgres and puts its address in .env.local
//   npm run db -- stop       stops it
// It listens on a socket inside its own folder, which only your user account can open. Nothing is on the network.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function findTools(): string {
  const linux = existsSync("/usr/lib/postgresql") ? readdirSync("/usr/lib/postgresql").sort((a, b) => Number(b) - Number(a)).map((v) => `/usr/lib/postgresql/${v}/bin`) : [];
  const places = [process.env.PG_BIN, resolve(".tools/node_modules/@embedded-postgres/darwin-arm64/native/bin"), "/opt/homebrew/opt/postgresql@18/bin", "/opt/homebrew/bin", "/usr/local/bin", ...linux];
  const found = places.find((p) => p && existsSync(join(p, "initdb")));
  if (!found) throw new Error("Postgres isn't installed. On a Mac: brew install postgresql@18. Or set PG_BIN to its bin folder.");
  return found;
}
export const localUrl = (dir: string) => `postgresql://tracker@localhost/postgres?host=${encodeURIComponent(resolve(dir))}`;
export function stopPostgres(dir: string) {
  if (existsSync(join(dir, "postmaster.pid"))) try { execFileSync(join(findTools(), "pg_ctl"), ["-D", resolve(dir), "-m", "fast", "-w", "stop"], { stdio: "ignore" }); } catch { /* it had already stopped */ }
}
/** Starts Postgres in a folder, creating it the first time. With fresh, everything in the folder is wiped first. */
export function startPostgres(dir: string, { fresh = false } = {}): string {
  const bin = findTools(), at = resolve(dir), run = (tool: string, ...args: string[]) => execFileSync(join(bin, tool), args, { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, LC_ALL: "C" } });
  if (fresh) {
    // Only ever wipes throwaway test folders.
    if (!at.startsWith(resolve(".sit") + "/")) throw new Error("Only a folder inside .sit can be wiped.");
    stopPostgres(at);
    rmSync(at, { recursive: true, force: true });
  }
  if (!existsSync(join(at, "PG_VERSION"))) run("initdb", "-D", at, "-U", "tracker", "-A", "trust", "-E", "UTF8", "--no-locale");
  try { execFileSync(join(bin, "pg_ctl"), ["-D", at, "status"], { stdio: "ignore" }); }
  catch { run("pg_ctl", "-D", at, "-l", join(at, "server.log"), "-o", `-k '${at}' -c listen_addresses=''`, "-w", "start"); }
  return localUrl(at);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what = "start", dir = "data/postgres"] = process.argv.slice(2);
  if (what === "stop") stopPostgres(dir);
  else {
    const url = startPostgres(dir, { fresh: what === "fresh" });
    if (what === "start" && !existsSync(".env.local")) writeFileSync(".env.local", `DATABASE_URL="${url}"\n`, { mode: 0o600 });
    console.log(`Postgres is running. Its address is in .env.local, or use:\n${url}`);
  }
}
