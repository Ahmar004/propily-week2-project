import { createHmac, timingSafeEqual } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { withCtx, type Ctx } from "./db.ts";

export const TZ = "Europe/London";
export const VIEW_MIN = 30;

/** London wall-clock (YYYY-MM-DD, minutes from midnight) -> UTC Date. DST-safe. */
export function londonToUtc(day: string, minutes: number): Date {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const offset = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(t)).map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}

/** Travel minutes between two points: haversine at 25 km/h city speed + 5 min buffer, rounded up to 5. */
export function travelMinutes(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  if (km < 0.05) return 0;
  return Math.ceil(((km / 25) * 60 + 5) / 5) * 5;
}

export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function mapPgError(e: unknown): never {
  const msg = String((e as Error)?.message ?? e);
  if (msg.includes("no_double_booking")) throw new AppError(409, "That agent is already booked at that time. Pick another slot.");
  if (msg.includes("row-level security")) throw new AppError(403, "You are not allowed to do that.");
  throw e;
}

export type BookInput = { propertyId: string; agentId: string; startsAt: string; applicantName: string; applicantEmail: string };

export async function bookViewing(ctx: Ctx, input: BookInput, db?: PGlite) {
  if (ctx.role === "landlord" || ctx.role === "applicant") throw new AppError(403, "Your role cannot book viewings.");
  const start = new Date(input.startsAt);
  if (isNaN(start.getTime())) throw new AppError(400, "Invalid start time.");
  if (!input.applicantName?.trim() || !/^\S+@\S+\.\S+$/.test(input.applicantEmail ?? "")) throw new AppError(400, "Applicant name and a valid email are required.");
  const end = new Date(start.getTime() + VIEW_MIN * 60000);
  try {
    return await withCtx(ctx, async (tx) => {
      // property must be visible to caller (RLS) -> foreign IDs simply do not exist
      const p = await tx.query<{ agency_id: string }>("select agency_id from properties where id = $1", [input.propertyId]);
      const a = await tx.query("select 1 from users where id = $1 and role = 'agent'", [input.agentId]);
      if (!p.rows.length || !a.rows.length) throw new AppError(404, "Property or agent not found.");
      const r = await tx.query<{ id: string }>(
        `insert into viewings(agency_id,property_id,agent_id,applicant_name,applicant_email,starts_at,ends_at)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [ctx.agencyId, input.propertyId, input.agentId, input.applicantName.trim(), input.applicantEmail.trim(), start.toISOString(), end.toISOString()],
      );
      return r.rows[0].id;
    }, db);
  } catch (e) { if (e instanceof AppError) throw e; mapPgError(e); }
}

export async function updateViewing(ctx: Ctx, id: string, change: { startsAt?: string; status?: "cancelled" | "confirmed" }, db?: PGlite) {
  if (ctx.role === "landlord") throw new AppError(403, "Landlords have read-only access.");
  try {
    return await withCtx(ctx, async (tx) => {
      const cur = await tx.query<{ status: string }>("select status from viewings where id = $1", [id]);
      if (!cur.rows.length) throw new AppError(404, "Viewing not found.");
      if (cur.rows[0].status === "cancelled") throw new AppError(409, "This viewing was cancelled.");
      let r;
      if (change.startsAt) {
        const s = new Date(change.startsAt);
        if (isNaN(s.getTime())) throw new AppError(400, "Invalid start time.");
        r = await tx.query(
          "update viewings set starts_at=$2, ends_at=$3, status='booked', updated_at=now() where id=$1",
          [id, s.toISOString(), new Date(s.getTime() + VIEW_MIN * 60000).toISOString()],
        );
      } else if (change.status) {
        r = await tx.query("update viewings set status=$2, updated_at=now() where id=$1", [id, change.status]);
      } else throw new AppError(400, "Nothing to change.");
      if (!r.affectedRows) throw new AppError(404, "Viewing not found.");
      return true;
    }, db);
  } catch (e) { if (e instanceof AppError) throw e; mapPgError(e); }
}

export type ViewingRow = {
  id: string; property_id: string; agent_id: string; applicant_name: string; applicant_email: string;
  starts_at: string; ends_at: string; status: string; address: string; agent_name: string;
};

export async function listViewings(ctx: Ctx, from: Date, to: Date, db?: PGlite) {
  return withCtx(ctx, async (tx) =>
    (await tx.query<ViewingRow>(
      `select v.id, v.property_id, v.agent_id, v.applicant_name, v.applicant_email, v.starts_at, v.ends_at, v.status,
              p.address, u.name as agent_name
       from viewings v join properties p on p.id = v.property_id join users u on u.id = v.agent_id
       where v.starts_at < $2 and v.ends_at > $1 order by v.starts_at`, [from.toISOString(), to.toISOString()])).rows, db);
}

export async function getViewing(ctx: Ctx, id: string, db?: PGlite) {
  return withCtx(ctx, async (tx) =>
    (await tx.query<ViewingRow>(
      `select v.*, p.address, u.name as agent_name from viewings v
       join properties p on p.id = v.property_id join users u on u.id = v.agent_id where v.id = $1`, [id])).rows[0] ?? null, db);
}

export type Suggestion = { agentId: string; agentName: string; startsAt: string; travelBefore: number; reason: string };

/** Best 3 agent/time options for a property on a London day. */
export async function suggest(ctx: Ctx, propertyId: string, day: string, db?: PGlite): Promise<Suggestion[]> {
  return withCtx(ctx, async (tx) => {
    const prop = (await tx.query<{ lat: number; lng: number }>("select lat,lng from properties where id=$1", [propertyId])).rows[0];
    if (!prop) throw new AppError(404, "Property not found.");
    const agents = (await tx.query<{ id: string; name: string; work_start: number; work_end: number }>(
      `select id,name,work_start,work_end from users where role='agent' ${ctx.role === "agent" ? "and id = $1" : ""} order by name`,
      ctx.role === "agent" ? [ctx.userId] : [])).rows;
    const dayStart = londonToUtc(day, 0), dayEnd = londonToUtc(day, 24 * 60);
    const busy = (await tx.query<{ agent_id: string; starts_at: Date; ends_at: Date; lat: number; lng: number }>(
      `select v.agent_id, v.starts_at, v.ends_at, p.lat, p.lng from viewings v join properties p on p.id=v.property_id
       where v.status <> 'cancelled' and v.starts_at < $2 and v.ends_at > $1`, [dayStart.toISOString(), dayEnd.toISOString()])).rows;
    const now = Date.now();
    const all: (Suggestion & { score: number })[] = [];
    for (const ag of agents) {
      const mine = busy.filter((b) => b.agent_id === ag.id);
      for (let m = ag.work_start * 60; m + VIEW_MIN <= ag.work_end * 60; m += 15) {
        const s = londonToUtc(day, m).getTime(), e = s + VIEW_MIN * 60000;
        if (s < now + 15 * 60000) continue;
        let ok = true, travelBefore = 0, prevGap = Infinity;
        for (const b of mine) {
          const bs = new Date(b.starts_at).getTime(), be = new Date(b.ends_at).getTime();
          if (be <= s) {
            const t = travelMinutes(b, prop);
            if (s - be < t * 60000) { ok = false; break; }
            if (s - be < prevGap) { prevGap = s - be; travelBefore = t; }
          } else if (bs >= e) {
            if (bs - e < travelMinutes(prop, b) * 60000) { ok = false; break; }
          } else { ok = false; break; }
        }
        if (!ok) continue;
        // prefer short travel from previous viewing, tight packing, then earlier times
        const packing = prevGap === Infinity ? 30 : Math.min(60, (prevGap / 60000 - travelBefore));
        const score = travelBefore * 2 + packing + (m - ag.work_start * 60) / 30 + mine.length * 5;
        all.push({ agentId: ag.id, agentName: ag.name, startsAt: new Date(s).toISOString(), travelBefore, score,
          reason: prevGap === Infinity ? "Free day so far" : `${travelBefore} min travel from previous viewing` });
      }
    }
    all.sort((a, b) => a.score - b.score);
    const out: typeof all = [], seen = new Set<string>();
    for (const s of all) if (!seen.has(s.agentId) && out.length < 3) { out.push(s); seen.add(s.agentId); }
    for (const s of all) if (out.length < 3 && !out.includes(s)) out.push(s);
    return out.map(({ score: _s, ...r }) => r);
  }, db);
}

// ---------- signed tokens (session cookie + applicant magic link) ----------
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is required");
  return s || "dev-only-secret-change-me";
}
export function sign(payload: object) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}
export function verify<T extends { exp: number; purpose: string }>(token: string | undefined, purpose: string): T | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expect = createHmac("sha256", secret()).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== expect.length || !timingSafeEqual(got, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    if (p.purpose !== purpose || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return p;
  } catch { return null; }
}

/** Magic link: only for this one viewing, only for applicant actions, expires at viewing start (max 14 days). */
export function magicLinkToken(v: { id: string; agency_id: string; starts_at: string | Date }) {
  const exp = Math.min(new Date(v.starts_at).getTime(), Date.now() + 14 * 864e5);
  return sign({ purpose: "applicant", vid: v.id, aid: v.agency_id, exp });
}
