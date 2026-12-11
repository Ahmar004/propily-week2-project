import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { SCHEMA } from "./schema.ts";
import { londonDay, addDays, londonToUtc } from "./time.ts";

// One tiny interface, two drivers:
//   DATABASE_URL set   -> real Postgres through `pg` (Docker, production on Neon)
//   DATABASE_URL unset -> PGlite, the same Postgres engine embedded in Node (tests, quick local runs)
export type Q = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };
export type Db = Q & { tx<T>(fn: (q: Q) => Promise<T>): Promise<T>; exec(sql: string): Promise<unknown>; close(): Promise<void> };

export type Role = "admin" | "agent" | "landlord" | "applicant";
export type Ctx = { agencyId: string; userId?: string; role: Role; actor: string; viewingId?: string };

async function pgliteDb(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const pg = await PGlite.create(dir || "memory://", { extensions: { btree_gist } });
  return {
    query: (s, p) => pg.query(s, p) as never,
    exec: (s) => pg.exec(s),
    tx: (fn) => pg.transaction((t) => fn(t as unknown as Q)),
    close: () => pg.close(),
  };
}

async function pgDb(url: string): Promise<Db> {
  const { Pool } = (await import("pg")).default;
  const pool = new Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX ?? 5), idleTimeoutMillis: 10_000 });
  // the server may close an idle connection (Neon scales down, a restart, a dropped database);
  // without this listener Node treats that as a crash. The pool simply opens a new connection next time.
  pool.on("error", (e) => console.error("Idle database connection closed:", e.message));
  return {
    query: (s, p) => pool.query(s, p as unknown[]) as never,
    exec: (s) => pool.query(s),
    tx: async (fn) => {
      const c = await pool.connect();
      try {
        await c.query("begin");
        const r = await fn(c as unknown as Q);
        await c.query("commit");
        return r;
      } catch (e) {
        await c.query("rollback").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Create tables, rules and demo data. Safe to run again. */
export async function setup(db: Db) {
  await db.exec(SCHEMA);
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from agencies");
  if (rows[0].n === 0) await seed(db);
}

export async function openDb(url = process.env.DATABASE_URL, dir = process.env.PGDATA): Promise<Db> {
  if (url) return pgDb(url);
  const db = await pgliteDb(dir);
  await setup(db);
  return db;
}

const g = globalThis as unknown as { __viewlyDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  g.__viewlyDb ??= openDb();
  return g.__viewlyDb;
}

/** Run fn as the restricted app_user with the caller's identity, so Row Level Security applies. */
export async function withCtx<T>(ctx: Ctx, fn: (q: Q) => Promise<T>, db?: Db): Promise<T> {
  const d = db ?? (await getDb());
  return d.tx(async (q) => {
    await q.query(
      `select set_config('app.agency_id',$1,true), set_config('app.user_id',$2,true),
              set_config('app.role',$3,true), set_config('app.actor',$4,true),
              set_config('app.viewing_id',$5,true)`,
      [ctx.agencyId, ctx.userId ?? "", ctx.role, ctx.actor, ctx.viewingId ?? ""],
    );
    await q.query("set local role app_user");
    return fn(q);
  });
}

/** Owner level query. Used only for sign in, session lookup and rate limiting. */
export async function systemQuery<T>(sql: string, params: unknown[], db?: Db) {
  return (await (db ?? (await getDb())).query<T>(sql, params)).rows;
}

export function hashPassword(pw: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
}
export function verifyPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const DEMO_PASSWORD = "viewly-demo";

const AGENCIES = [
  {
    key: "northgate", name: "Northgate Lettings",
    admin: "Nadia Shah", agents: [["Noah Bennett", 9, 17], ["Nina Clarke", 10, 18]], landlords: ["Leo Grant", "Lily Moore"],
    props: [["12 Marylebone High Street", "W1U 4NR", 51.5205, -0.151], ["4 Camden Mews", "NW1 9DB", 51.5443, -0.1345],
      ["88 Upper Street", "N1 0NP", 51.539, -0.103], ["21 Belsize Park Gardens", "NW3 4LH", 51.5468, -0.164]],
  },
  {
    key: "riverside", name: "Riverside Homes",
    admin: "Ravi Patel", agents: [["Rosa Diaz", 9, 17], ["Reece Owen", 8, 16]], landlords: ["Lara King", "Liam Ford"],
    props: [["7 Borough Road", "SE1 0AJ", 51.499, -0.101], ["21 Bermondsey Street", "SE1 3XF", 51.501, -0.0815],
      ["3 Westferry Circus", "E14 8RR", 51.506, -0.027], ["45 Clapham High Street", "SW4 7TL", 51.464, -0.132]],
  },
] as const;
const APPLICANTS = ["Sam Taylor", "Priya Nair", "Tom Hughes", "Aisha Khan", "Ben Wright", "Chloe Evans", "Dan Murphy", "Ella Brown"];

async function seed(db: Db) {
  const pw = hashPassword(DEMO_PASSWORD);
  await db.query("select set_config('app.actor', 'Demo data', false)");
  const today = londonDay(new Date());
  for (const a of AGENCIES) {
    const one = async (sql: string, p: unknown[]) => (await db.query<{ id: string }>(sql + " returning id", p)).rows[0].id;
    const agencyId = await one("insert into agencies(name) values ($1)", [a.name]);
    const user = (name: string, email: string, role: string, ws = 9, we = 17) =>
      one("insert into users(agency_id,name,email,password_hash,role,work_start,work_end) values ($1,$2,$3,$4,$5,$6,$7)", [agencyId, name, email, pw, role, ws, we]);
    await user(a.admin, `admin@${a.key}.test`, "admin");
    const agents: string[] = [];
    for (const [i, [n, ws, we]] of a.agents.entries()) agents.push(await user(n, `agent${i + 1}@${a.key}.test`, "agent", ws, we));
    const landlords: string[] = [];
    for (const [i, n] of a.landlords.entries()) landlords.push(await user(n, `landlord${i + 1}@${a.key}.test`, "landlord"));
    const props: string[] = [];
    for (const [i, [addr, pc, lat, lng]] of a.props.entries())
      props.push(await one("insert into properties(agency_id,landlord_id,address,postcode,lat,lng) values ($1,$2,$3,$4,$5,$6)", [agencyId, landlords[i < 2 ? 0 : 1], addr, pc, lat, lng]));

    // a realistic week: yesterday to five days ahead, two viewings per agent per day, well spaced
    let n = 0;
    for (let d = -1; d <= 5; d++) {
      const day = addDays(today, d);
      for (const [j, agentId] of agents.entries()) {
        const ws = a.agents[j][1];
        for (const [k, offset] of [[0, 60], [1, 210]] as const) {
          const start = londonToUtc(day, ws * 60 + offset + ((d + 3) % 3) * 30);
          await db.query(
            `insert into viewings(agency_id,property_id,agent_id,applicant_name,applicant_email,starts_at,ends_at,status)
             values ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [agencyId, props[(d + j + k + 4) % 4], agentId, APPLICANTS[n % 8], `${APPLICANTS[n % 8].split(" ")[0].toLowerCase()}@example.test`,
              start.toISOString(), new Date(start.getTime() + 30 * 60000).toISOString(), d < 0 || (d + k) % 3 === 0 ? "confirmed" : "booked"],
          );
          n++;
        }
      }
    }
    // a viewing on the day UK clocks go forward, to show times stay correct
    const dst = londonToUtc("2027-03-28", 10 * 60);
    await db.query(
      `insert into viewings(agency_id,property_id,agent_id,applicant_name,applicant_email,starts_at,ends_at)
       values ($1,$2,$3,'Clock Change Test','clock@example.test',$4,$5)`,
      [agencyId, props[0], agents[0], dst.toISOString(), new Date(dst.getTime() + 30 * 60000).toISOString()],
    );
  }
  await db.query("select set_config('app.actor', '', false)");
}
