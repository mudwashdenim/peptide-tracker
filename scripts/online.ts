// Looks after the online copy of the site from this computer.
//   npm run online -- connect         asks for the database address and keeps it in .env.online, which git ignores
//   npm run online -- copy            copies the real accounts from data/tracker.db to the online site
//   npm run online -- backup          saves a copy of the online database in data/backups, and removes ones over 30 days old
//   npm run online -- daily           does that backup every day at noon, or when the Mac next wakes
//   npm run online -- restore <file>  puts a backup's accounts into a database that doesn't have them
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import { migrate, openDb, type Db } from "../lib/db";
import { count, exportAccounts, fingerprints, importAccounts, TABLES, type Accounts } from "../lib/transfer";

const root = resolve(import.meta.dirname, ".."), KEY = join(root, ".env.online"), BACKUPS = process.env.BACKUP_DIR ?? join(root, "data/backups");
const NAME = /^online-(\d{4}-\d{2}-\d{2})\.json\.gz$/, KEEP_DAYS = 30;

function address(): string {
  if (process.env.ONLINE_DATABASE_URL) return process.env.ONLINE_DATABASE_URL;
  if (!existsSync(KEY)) throw new Error("Not connected yet. Run: npm run online -- connect");
  return readFileSync(KEY, "utf8").match(/^ONLINE_DATABASE_URL=(.+)$/m)![1].trim();
}
async function using<T>(url: string, work: (db: Db) => Promise<T>): Promise<T> {
  const db = openDb(url);
  try { return await work(db); } finally { await db.close(); }
}
/** Reads what's typed or pasted without showing it. */
function secret(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error("Run this in a terminal window, so the address can be pasted in without being shown.");
  stdout.write(question);
  stdin.setRawMode(true).setEncoding("utf8").resume();
  return new Promise((done) => {
    let typed = "";
    const listen = (s: string) => {
      for (const c of s.replace(/\u001b\[20[01]~/g, "")) {
        if (c === "\u0003") { stdin.setRawMode(false); stdout.write("\n"); process.exit(1); }
        if (c === "\r" || c === "\n") { stdin.off("data", listen).setRawMode(false).pause(); stdout.write("\n"); return done(typed.trim()); }
        typed = c === "\u007f" ? typed.slice(0, -1) : typed + c;
      }
    };
    stdin.on("data", listen);
  });
}
/** Real accounts only. The example ones never leave this computer. */
export function readMacCopy(file: string): Accounts {
  const old = new DatabaseSync(file, { readOnly: true });
  try {
    old.exec("BEGIN");
    const real = "(SELECT id FROM users WHERE email NOT LIKE '%@demo.test')";
    const has = (t: string) => old.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(t);
    const all = Object.fromEntries(TABLES.map((t) => [t, has(t) ? old.prepare(`SELECT * FROM ${t} WHERE ${t === "users" ? "id" : "user_id"} IN ${real} ORDER BY 1, 2`).all().map((r) => ({ ...r })) : []])) as Accounts;
    // SQLite wrote these in UTC without saying so.
    for (const u of all.users) u.created_at = `${String(u.created_at).replace(" ", "T")}Z`;
    return all;
  } finally { old.close(); }
}
const same = (a: Accounts, b: Accounts) => { const there = fingerprints(b); return [...fingerprints(a)].every(([email, print]) => there.get(email) === print); };

async function backup() {
  const data = await using(address(), exportAccounts);
  mkdirSync(BACKUPS, { recursive: true, mode: 0o700 });
  const file = join(BACKUPS, `online-${new Date().toISOString().slice(0, 10)}.json.gz`);
  writeFileSync(`${file}.part`, gzipSync(JSON.stringify(data)), { mode: 0o600 });
  // Reads it back before it replaces anything.
  if (!same(data, JSON.parse(gunzipSync(readFileSync(`${file}.part`)).toString()))) throw new Error("The backup didn't read back correctly.");
  renameSync(`${file}.part`, file);
  const oldest = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const f of readdirSync(BACKUPS)) if ((NAME.exec(f)?.[1] ?? oldest) < oldest) unlinkSync(join(BACKUPS, f));
  console.log(`${new Date().toISOString()} Backed up ${count(data)}.`);
}

const commands: Record<string, (arg?: string) => Promise<void>> = {
  async connect() {
    const url = await secret("Paste the database address from Neon, then press Return. It won't be shown: ");
    if (!/^postgres(ql)?:\/\/\S+@\S+$/.test(url)) throw new Error("That doesn't look like a database address. It starts with postgresql://");
    await using(url, (db) => db.all("SELECT 1"));
    writeFileSync(KEY, `ONLINE_DATABASE_URL=${url}\n`, { mode: 0o600 });
    chmodSync(KEY, 0o600);
    console.log("Connected. The address is saved in .env.online on this computer only.");
  },
  async copy(file = join(root, "data/tracker.db")) {
    const mine = readMacCopy(file);
    if (!mine.users.length) throw new Error("There are no real accounts to copy.");
    await using(address(), async (db) => {
      await migrate(db);
      await importAccounts(db, mine);
      if (!same(mine, await exportAccounts(db))) throw new Error("The online copy doesn't match. Don't use it yet.");
    });
    console.log(`Copied and checked: ${count(mine)}. The copy on this computer wasn't changed.`);
  },
  async backup() {
    try { await backup(); } catch (e) {
      if (process.env.TRACKER_DAILY) execFileSync("osascript", ["-e", 'display notification "Today\'s backup of the online site failed. See data/backups/backup.log." with title "Peptide Tracker"']);
      throw e;
    }
  },
  async daily() {
    const label = "local.peptide-tracker.backup", plist = join(homedir(), "Library/LaunchAgents", `${label}.plist`), log = join(BACKUPS, "backup.log");
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const args = [process.execPath, join(root, "node_modules/tsx/dist/cli.mjs"), join(root, "scripts/online.ts"), "backup"].map((a) => `<string>${esc(a)}</string>`).join("");
    await backup();
    writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>${label}</string><key>ProgramArguments</key><array>${args}</array>
<key>EnvironmentVariables</key><dict><key>TRACKER_DAILY</key><string>1</string></dict><key>WorkingDirectory</key><string>${esc(root)}</string>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
<key>StandardOutPath</key><string>${esc(log)}</string><key>StandardErrorPath</key><string>${esc(log)}</string></dict></plist>\n`);
    const me = `gui/${process.getuid!()}`;
    try { execFileSync("launchctl", ["bootout", `${me}/${label}`], { stdio: "ignore" }); } catch { /* it wasn't set up before */ }
    execFileSync("launchctl", ["bootstrap", me, plist]);
    console.log("A backup will run every day at noon, or when the Mac next wakes.");
  },
  async restore(file) {
    if (!file) throw new Error("Say which backup: npm run online -- restore data/backups/online-2027-01-31.json.gz");
    const data = JSON.parse(gunzipSync(readFileSync(file)).toString()) as Accounts;
    await using(address(), async (db) => { await migrate(db); await importAccounts(db, data); if (!same(data, await exportAccounts(db))) throw new Error("The restored copy doesn't match the backup."); });
    console.log(`Restored and checked: ${count(data)}.`);
  },
};
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [name, arg] = process.argv.slice(2), command = commands[name];
  try {
    if (!command) throw new Error(`Say what to do: ${Object.keys(commands).join(", ")}.`);
    await command(arg);
  } catch (e) { console.error(`${new Date().toISOString()} ${(e as Error).message}`); process.exitCode = 1; }
}
