// Creates any missing tables: npm run migrate. Runs before every online build too.
import { migrate, openDb } from "../lib/db";
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set, so there is no database to prepare.");
const db = openDb(process.env.DATABASE_URL);
try { await migrate(db); console.log("The database is ready."); } finally { await db.close(); }
