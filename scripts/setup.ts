// Creates the tables, safety rules and demo data in the Postgres at DATABASE_URL.
// Safe to run more than once. Used by docker compose and for the first production deploy.
import { openDb, setup } from "../src/lib/db.ts";

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first.");
for (let attempt = 1; ; attempt++) {
  try {
    const db = await openDb();
    await setup(db);
    await db.close();
    console.log("Database ready.");
    break;
  } catch (e) {
    if (attempt >= 10) throw e;
    console.log(`Database not ready yet (${(e as Error).message}). Retrying in 2 seconds.`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
