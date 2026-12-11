import { PGlite, type Transaction } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { SCHEMA } from "./schema.ts";

// Embedded Postgres (PGlite = real Postgres compiled to WASM). Data dir comes
// from PGDATA (docker volume); in-memory when unset (Vercel demo / tests).
export type Tx = Transaction;
export type Ctx = {
  agencyId: string;
  userId?: string;
  role: "admin" | "agent" | "landlord" | "applicant";
  actor: string;
  viewingId?: string;
};

let dbPromise: Promise<PGlite> | null = null;

export async function createDb(dataDir?: string): Promise<PGlite> {
  const db = await PGlite.create(dataDir ?? "memory://", { extensions: { btree_gist } });
  await db.exec(SCHEMA);
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from agencies");
  if (rows[0].n === 0) await seed(db);
  return db;
}

export function getDb(): Promise<PGlite> {
  if (!dbPromise) dbPromise = createDb(process.env.PGDATA || undefined);
  return dbPromise;
}

/** Run fn as the restricted app_user with the caller's identity; RLS applies. */
export async function withCtx<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>, db?: PGlite): Promise<T> {
  const d = db ?? (await getDb());
  return d.transaction(async (tx) => {
    await tx.query(
      `select set_config('app.agency_id',$1,true), set_config('app.user_id',$2,true),
              set_config('app.role',$3,true), set_config('app.actor',$4,true),
              set_config('app.viewing_id',$5,true)`,
      [ctx.agencyId, ctx.userId ?? "", ctx.role, ctx.actor, ctx.viewingId ?? ""],
    );
    await tx.exec("set local role app_user");
    return fn(tx);
  });
}

/** Superuser lookup, used ONLY for login and session resolution. */
export async function systemQuery<T>(sql: string, params: unknown[], db?: PGlite) {
  const d = db ?? (await getDb());
  return (await d.query<T>(sql, params)).rows;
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

async function seed(db: PGlite) {
  const pw = hashPassword(DEMO_PASSWORD);
  const agencies = [
    { key: "northgate", name: "Northgate Lettings", base: [51.515, -0.141] },
    { key: "riverside", name: "Riverside Homes", base: [51.501, -0.09] },
  ];
  for (const a of agencies) {
    const [{ id: agencyId }] = (
      await db.query<{ id: string }>("insert into agencies(name) values ($1) returning id", [a.name])
    ).rows;
    const mk = async (name: string, email: string, role: string) =>
      (
        await db.query<{ id: string }>(
          "insert into users(agency_id,name,email,password_hash,role) values ($1,$2,$3,$4,$5) returning id",
          [agencyId, name, email, pw, role],
        )
      ).rows[0].id;
    await mk(`${a.key === "northgate" ? "Nadia" : "Ravi"} (Admin)`, `admin@${a.key}.test`, "admin");
    const agent1 = await mk(a.key === "northgate" ? "Noah Agent" : "Rosa Agent", `agent1@${a.key}.test`, "agent");
    await mk(a.key === "northgate" ? "Nina Agent" : "Reece Agent", `agent2@${a.key}.test`, "agent");
    const landlord = await mk(a.key === "northgate" ? "Leo Landlord" : "Lara Landlord", `landlord@${a.key}.test`, "landlord");
    const streets = a.key === "northgate"
      ? ["12 Marylebone High St", "4 Camden Mews", "88 Islington Green"]
      : ["7 Borough Rd", "21 Bermondsey St", "3 Canary Wharf Quay"];
    const offs = [[0, 0], [0.02, 0.01], [0.025, 0.04]];
    const propIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await db.query<{ id: string }>(
        "insert into properties(agency_id,landlord_id,address,lat,lng) values ($1,$2,$3,$4,$5) returning id",
        [agencyId, i < 2 ? landlord : null, streets[i], a.base[0] + offs[i][0], a.base[1] + offs[i][1]],
      );
      propIds.push(r.rows[0].id);
    }
    // one demo viewing tomorrow at 10:00 UTC-ish
    const t = new Date();
    t.setUTCDate(t.getUTCDate() + 1);
    t.setUTCHours(10, 0, 0, 0);
    await db.query(
      `insert into viewings(agency_id,property_id,agent_id,applicant_name,applicant_email,starts_at,ends_at)
       values ($1,$2,$3,'Sam Applicant','sam@example.test',$4,$5)`,
      [agencyId, propIds[0], agent1, t.toISOString(), new Date(t.getTime() + 30 * 60000).toISOString()],
    );
  }
}
