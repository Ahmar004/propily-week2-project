import { createHmac, timingSafeEqual } from "node:crypto";
import { withCtx, systemQuery, getDb, hashPassword, verifyPassword, type Ctx, type Db, type Q } from "./db.ts";
import { londonDay, londonMinutes, londonToUtc, fmtTime, VIEW_MIN } from "./time.ts";

export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

// ---------- input checks (the server never trusts the browser) ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,20}$/;
const cleanText = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max + 1) : "");
function parseTime(v: unknown): Date {
  const d = new Date(typeof v === "string" ? v : NaN);
  if (isNaN(d.getTime())) throw new AppError(400, "Please choose a valid date and time.");
  return d;
}

/** Travel minutes between two places: straight line distance at 20 km/h London speed, plus 10 minutes to park and walk, rounded up to 5. */
export function travelMinutes(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  if (km < 0.05) return 0;
  return Math.ceil(((km / 20) * 60 + 10) / 5) * 5;
}

function dbError(e: unknown): never {
  const msg = String((e as Error)?.message ?? e);
  if (msg.includes("users_email_key")) throw new AppError(409, "This email already has a Viewly account. Please use another email.");
  if (msg.includes("no_double_booking")) throw new AppError(409, "This agent already has a viewing at that time. Please pick another time.");
  if (msg.includes("row-level security") || msg.includes("permission denied")) throw new AppError(403, "You do not have permission to do that.");
  throw e;
}
async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { if (e instanceof AppError) throw e; dbError(e); }
}

type Agent = { id: string; name: string; work_start: number; work_end: number };

/** A slot must be in the future and fully inside the agent's working hours (UK time). */
function checkSlot(start: Date, agent: Agent) {
  if (start.getTime() < Date.now()) throw new AppError(400, "That time has already passed. Please pick a time in the future.");
  if (start.getTime() > Date.now() + 366 * 864e5) throw new AppError(400, "Viewings can be booked up to one year ahead.");
  const m = londonMinutes(start);
  const sameDay = londonDay(start) === londonDay(new Date(start.getTime() + VIEW_MIN * 60000 - 1));
  if (!sameDay || m < agent.work_start * 60 || m + VIEW_MIN > agent.work_end * 60)
    throw new AppError(400, `${agent.name} works ${String(agent.work_start).padStart(2, "0")}:00 to ${String(agent.work_end).padStart(2, "0")}:00 UK time. Please pick a time inside those hours.`);
}

async function loadAgent(q: Q, id: unknown): Promise<Agent> {
  if (!isUuid(id)) throw new AppError(404, "We could not find that agent.");
  const a = (await q.query<Agent>("select id, name, work_start, work_end from users where id = $1 and role = 'agent' and active", [id])).rows[0];
  if (!a) throw new AppError(404, "We could not find that agent.");
  return a;
}

export type BookInput = { propertyId?: unknown; agentId?: unknown; startsAt?: unknown; applicantName?: unknown; applicantEmail?: unknown };

export async function bookViewing(ctx: Ctx, input: BookInput, db?: Db): Promise<string> {
  if (ctx.role !== "admin" && ctx.role !== "agent") throw new AppError(403, "Only agency staff can book viewings.");
  const name = cleanText(input.applicantName, 80);
  const email = cleanText(input.applicantEmail, 120).toLowerCase();
  if (!name || name.length > 80) throw new AppError(400, "Please enter the applicant's name (up to 80 characters).");
  if (!EMAIL.test(email)) throw new AppError(400, "Please enter a valid email address for the applicant.");
  const start = parseTime(input.startsAt);
  if (ctx.role === "agent" && input.agentId !== ctx.userId) throw new AppError(403, "Agents can only book viewings in their own diary.");
  return guarded(() => withCtx(ctx, async (q) => {
    if (!isUuid(input.propertyId) || !(await q.query("select 1 from properties where id = $1", [input.propertyId])).rows.length)
      throw new AppError(404, "We could not find that property.");
    const agent = await loadAgent(q, input.agentId);
    checkSlot(start, agent);
    const r = await q.query<{ id: string }>(
      `insert into viewings(agency_id,property_id,agent_id,applicant_name,applicant_email,starts_at,ends_at)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [ctx.agencyId, input.propertyId, agent.id, name, email, start.toISOString(), new Date(start.getTime() + VIEW_MIN * 60000).toISOString()],
    );
    return r.rows[0].id;
  }, db));
}

export type Change = { startsAt?: unknown; agentId?: unknown; status?: unknown; newLink?: boolean };

/** Move, cancel, confirm or issue a new applicant link. RLS decides which rows the caller may touch. */
export async function changeViewing(ctx: Ctx, id: unknown, change: Change, db?: Db) {
  if (ctx.role === "landlord") throw new AppError(403, "Landlords can view viewings but cannot change them.");
  if (!isUuid(id)) throw new AppError(404, "We could not find that viewing.");
  return guarded(() => withCtx(ctx, async (q) => {
    const cur = (await q.query<{ status: string; starts_at: Date; agent_id: string }>("select status, starts_at, agent_id from viewings where id = $1", [id])).rows[0];
    if (!cur) throw new AppError(404, "We could not find that viewing.");
    if (cur.status === "cancelled") throw new AppError(409, "This viewing was cancelled, so it cannot be changed.");
    if (new Date(cur.starts_at).getTime() < Date.now()) throw new AppError(409, "This viewing has already started or finished, so it cannot be changed.");

    if (change.newLink) {
      if (ctx.role === "applicant") throw new AppError(403, "You do not have permission to do that.");
      await q.query("update viewings set link_version = link_version + 1, updated_at = now() where id = $1", [id]);
    } else if (change.startsAt !== undefined || change.agentId !== undefined) {
      if (change.agentId !== undefined && change.agentId !== cur.agent_id && ctx.role !== "admin")
        throw new AppError(403, "Only an agency admin can give a viewing to another agent.");
      const start = change.startsAt !== undefined ? parseTime(change.startsAt) : new Date(cur.starts_at);
      const agent = await loadAgent(q, change.agentId ?? cur.agent_id);
      checkSlot(start, agent);
      await q.query(
        "update viewings set starts_at = $2, ends_at = $3, agent_id = $4, status = 'booked', updated_at = now() where id = $1",
        [id, start.toISOString(), new Date(start.getTime() + VIEW_MIN * 60000).toISOString(), agent.id],
      );
    } else if (change.status === "cancelled" || change.status === "confirmed") {
      if (change.status === "confirmed" && ctx.role !== "applicant") throw new AppError(403, "Only the applicant can confirm a viewing.");
      await q.query("update viewings set status = $2, updated_at = now() where id = $1", [id, change.status]);
    } else throw new AppError(400, "Nothing to change.");
    return true;
  }, db));
}

export type ViewingRow = {
  id: string; property_id: string; agent_id: string; applicant_name: string; applicant_email: string;
  starts_at: string; ends_at: string; status: string; address: string; postcode: string; agent_name: string; link_version: number; agency_id: string;
};
const VIEWING_SQL = `select v.id, v.agency_id, v.property_id, v.agent_id, v.applicant_name, v.applicant_email, v.starts_at, v.ends_at, v.status, v.link_version,
  p.address, p.postcode, u.name as agent_name
  from viewings v join properties p on p.id = v.property_id join users u on u.id = v.agent_id`;

export async function listViewings(ctx: Ctx, from: Date, to: Date, db?: Db) {
  return withCtx(ctx, async (q) => (await q.query<ViewingRow>(`${VIEWING_SQL} where v.starts_at < $2 and v.ends_at > $1 order by v.starts_at`, [from.toISOString(), to.toISOString()])).rows, db);
}

export async function getViewing(ctx: Ctx, id: unknown, db?: Db): Promise<ViewingRow | null> {
  if (!isUuid(id)) return null;
  return withCtx(ctx, async (q) => (await q.query<ViewingRow>(`${VIEWING_SQL} where v.id = $1`, [id])).rows[0] ?? null, db);
}

export async function addProperty(ctx: Ctx, input: { address?: unknown; postcode?: unknown; landlordId?: unknown; lat: number; lng: number }, db?: Db) {
  if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can add properties.");
  const address = cleanText(input.address, 120);
  if (address.length < 3 || address.length > 120) throw new AppError(400, "Please enter the property address (3 to 120 characters).");
  return guarded(() => withCtx(ctx, async (q) => {
    let landlord: string | null = null;
    if (input.landlordId) {
      if (!isUuid(input.landlordId) || !(await q.query("select 1 from users where id = $1 and role = 'landlord' and active", [input.landlordId])).rows.length)
        throw new AppError(404, "We could not find that landlord.");
      landlord = input.landlordId;
    }
    return (await q.query<{ id: string }>(
      "insert into properties(agency_id, landlord_id, address, postcode, lat, lng) values ($1,$2,$3,$4,$5,$6) returning id",
      [ctx.agencyId, landlord, address, String(input.postcode ?? ""), input.lat, input.lng])).rows[0].id;
  }, db));
}

export type Suggestion = { agentId: string; agentName: string; startsAt: string; travelBefore: number; reason: string };

/** The best 3 agent and time options for a property on a UK day. */
export async function suggest(ctx: Ctx, propertyId: unknown, day: string, db?: Db): Promise<Suggestion[]> {
  if (ctx.role !== "admin" && ctx.role !== "agent") throw new AppError(403, "Only agency staff can book viewings.");
  if (!isUuid(propertyId)) throw new AppError(404, "We could not find that property.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day))) throw new AppError(400, "Please choose a valid day.");
  return withCtx(ctx, async (q) => {
    const prop = (await q.query<{ lat: number; lng: number }>("select lat, lng from properties where id = $1", [propertyId])).rows[0];
    if (!prop) throw new AppError(404, "We could not find that property.");
    const agents = (await q.query<Agent>(
      `select id, name, work_start, work_end from users where role = 'agent' and active ${ctx.role === "agent" ? "and id = $1" : ""} order by name`,
      ctx.role === "agent" ? [ctx.userId] : [])).rows;
    const dayStart = londonToUtc(day, 0), dayEnd = londonToUtc(day, 24 * 60);
    const busy = (await q.query<{ agent_id: string; starts_at: Date; ends_at: Date; lat: number; lng: number }>(
      `select v.agent_id, v.starts_at, v.ends_at, p.lat, p.lng from viewings v join properties p on p.id = v.property_id
       where v.status <> 'cancelled' and v.starts_at < $2 and v.ends_at > $1`, [dayStart.toISOString(), dayEnd.toISOString()])).rows;
    const now = Date.now();
    const options: (Suggestion & { score: number })[] = [];
    for (const ag of agents) {
      const mine = busy.filter((b) => b.agent_id === ag.id);
      for (let m = ag.work_start * 60; m + VIEW_MIN <= ag.work_end * 60; m += 15) {
        const s = londonToUtc(day, m).getTime(), e = s + VIEW_MIN * 60000;
        if (s < now + 15 * 60000) continue;
        let ok = true, travelBefore = 0, gapBefore = Infinity;
        for (const b of mine) {
          const bs = new Date(b.starts_at).getTime(), be = new Date(b.ends_at).getTime();
          if (be <= s) {
            const t = travelMinutes(b, prop);
            if (s - be < t * 60000) { ok = false; break; }
            if (s - be < gapBefore) { gapBefore = s - be; travelBefore = t; }
          } else if (bs >= e) {
            if (bs - e < travelMinutes(prop, b) * 60000) { ok = false; break; }
          } else { ok = false; break; }
        }
        if (!ok) continue;
        // lower is better: short travel, little dead time before the slot, lighter diary, earlier in the day
        const idle = gapBefore === Infinity ? 45 : Math.min(120, gapBefore / 60000 - travelBefore);
        const score = travelBefore * 2 + idle + mine.length * 10 + (m - ag.work_start * 60) / 20;
        options.push({ agentId: ag.id, agentName: ag.name, startsAt: new Date(s).toISOString(), travelBefore, score,
          reason: gapBefore === Infinity ? "No viewings before this one" : travelBefore ? `${travelBefore} min travel from the previous viewing` : "Same building as the previous viewing" });
      }
    }
    options.sort((a, b) => a.score - b.score);
    const out: typeof options = [], seen = new Set<string>();
    for (const o of options) if (out.length < 3 && !seen.has(o.agentId)) { out.push(o); seen.add(o.agentId); }
    for (const o of options) if (out.length < 3 && !out.includes(o) && out.every((x) => Math.abs(Date.parse(x.startsAt) - Date.parse(o.startsAt)) >= 60 * 60000 || x.agentId !== o.agentId)) out.push(o);
    return out.sort((a, b) => a.score - b.score).map(({ score: _s, ...r }) => r);
  }, db);
}

// ---------- signed tokens: session cookie and applicant magic link ----------
function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production" && !process.env.ALLOW_DEV_SECRET) throw new Error("SESSION_SECRET (32+ characters) is required in production");
  return "dev-only-secret-not-for-production-use-0123456789";
}
export function sign(payload: object) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}
export function verify<T extends { exp: number; purpose: string }>(token: unknown, purpose: string): T | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, mac, extra] = token.split(".");
  if (!body || !mac || extra !== undefined) return null;
  const expect = createHmac("sha256", secret()).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== expect.length || !timingSafeEqual(got, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    if (p.purpose !== purpose || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return p;
  } catch { return null; }
}

export const LINK_DAYS = 7;
type LinkPayload = { purpose: string; vid: string; aid: string; ver: number; exp: number };
/** A magic link opens one viewing, for applicant actions only, for 7 days, until a newer link replaces it. */
export const magicLinkToken = (v: { id: string; agency_id: string; link_version: number }) =>
  sign({ purpose: "applicant", vid: v.id, aid: v.agency_id, ver: v.link_version, exp: Date.now() + LINK_DAYS * 864e5 });

export async function applicantCtx(token: unknown, db?: Db): Promise<Ctx> {
  const p = verify<LinkPayload>(token, "applicant");
  const bad = new AppError(401, "This link is not valid or has expired. Please ask the agency to send you a new one.");
  if (!p || !isUuid(p.vid) || !isUuid(p.aid)) throw bad;
  const ctx: Ctx = { agencyId: p.aid, role: "applicant", viewingId: p.vid, actor: "Applicant (magic link)" };
  const v = await getViewing(ctx, p.vid, db);
  if (!v || v.link_version !== p.ver) throw bad;
  return ctx;
}

// ---------- rate limits, kept in the database so they hold across server instances ----------
async function rateLimit(key: string, max: number, minutes: number, message: string, db?: Db) {
  const [c] = await systemQuery<{ n: number }>(
    `select count(*)::int as n from login_failures where key = $1 and at > now() - make_interval(mins => $2)`, [key, minutes], db);
  if (c.n >= max) throw new AppError(429, message);
}
const noteAttempt = (keys: string[], db?: Db) => systemQuery("insert into login_failures(key) select unnest($1::text[])", [keys], db);

// ---------- sign in ----------
export const MAX_FAILURES = 8;
const DUMMY_HASH = "00000000000000000000000000000000:" + "0".repeat(64);
export type SessionUser = { id: string; agency_id: string; name: string; email: string; role: Exclude<Ctx["role"], "applicant">; agency: string; token_version: number };
const USER_SQL = `select u.id, u.agency_id, u.name, u.email, u.role, u.token_version, a.name as agency from users u join agencies a on a.id = u.agency_id`;

export async function login(emailRaw: unknown, password: unknown, ip: string, db?: Db): Promise<SessionUser> {
  const email = cleanText(emailRaw, 120).toLowerCase();
  const pw = typeof password === "string" ? password.slice(0, 200) : "";
  const keys = [`e:${email}`, `ip:${ip}`];
  const [c] = await systemQuery<{ e: number; i: number }>(
    `select count(*) filter (where key = $1)::int as e, count(*) filter (where key = $2)::int as i
     from login_failures where key = any(array[$1, $2]) and at > now() - interval '15 minutes'`, keys, db);
  // 8 wrong passwords per account, or 32 per network, in 15 minutes
  if (c.e >= MAX_FAILURES || c.i >= MAX_FAILURES * 4) throw new AppError(429, "Too many failed attempts. Please wait 15 minutes and try again.");
  const [user] = await systemQuery<SessionUser & { password_hash: string | null; active: boolean }>(
    `${USER_SQL.replace("u.token_version,", "u.token_version, u.password_hash, u.active,")} where u.email = $1`, [email], db);
  const ok = verifyPassword(pw, user?.password_hash ?? DUMMY_HASH) && !!user?.password_hash; // same work whether or not the email exists
  if (!ok) {
    await noteAttempt(keys, db);
    await systemQuery("delete from login_failures where at < now() - interval '1 day'", [], db);
    throw new AppError(401, "The email or password is not correct.");
  }
  if (!user.active) throw new AppError(403, "Your access has been removed. Please contact your agency admin.");
  const { password_hash: _h, active: _a, ...safe } = user;
  return safe;
}

/** A session is valid only while the account is active and its version matches (a new password or a removed account ends it). */
export async function sessionUser(uid: unknown, ver: unknown, db?: Db): Promise<SessionUser | null> {
  if (!isUuid(uid) || typeof ver !== "number") return null;
  const [u] = await systemQuery<SessionUser>(`${USER_SQL} where u.id = $1 and u.token_version = $2 and u.active and u.password_hash is not null`, [uid, ver], db);
  return u ?? null;
}

// ---------- passwords ----------
const WEAK = ["password", "1234567890", "qwertyuiop", "letmein", "viewly"];
function checkPassword(pw: unknown, email: string): string {
  if (typeof pw !== "string" || pw.length < 10) throw new AppError(400, "Please choose a password of at least 10 characters.");
  if (pw.length > 200) throw new AppError(400, "Please choose a password of up to 200 characters.");
  const low = pw.toLowerCase();
  if (low === email || WEAK.some((w) => low.startsWith(w)) || new Set(low).size < 4)
    throw new AppError(400, "That password is too easy to guess. Please choose another one.");
  return pw;
}

export async function changePassword(user: SessionUser, current: unknown, next: unknown, db?: Db): Promise<SessionUser> {
  await rateLimit(`pw:${user.id}`, MAX_FAILURES, 15, "Too many failed attempts. Please wait 15 minutes and try again.", db);
  const [row] = await systemQuery<{ password_hash: string }>("select password_hash from users where id = $1", [user.id], db);
  if (!row || !verifyPassword(typeof current === "string" ? current.slice(0, 200) : "", row.password_hash)) {
    await noteAttempt([`pw:${user.id}`], db);
    throw new AppError(400, "Your current password is not correct.");
  }
  const pw = checkPassword(next, user.email);
  // a new version ends every other session and any unused access link
  const [u] = await systemQuery<{ token_version: number }>(
    "update users set password_hash = $2, token_version = token_version + 1 where id = $1 and active returning token_version", [user.id, hashPassword(pw)], db);
  if (!u) throw new AppError(401, "Please sign in again.");
  return { ...user, token_version: u.token_version };
}

// ---------- a new agency and its first admin ----------
export async function signup(input: { agency?: unknown; name?: unknown; email?: unknown; password?: unknown }, ip: string, db?: Db): Promise<SessionUser> {
  const agency = cleanText(input.agency, 80), name = cleanText(input.name, 80), email = cleanText(input.email, 120).toLowerCase();
  if (agency.length < 2 || agency.length > 80) throw new AppError(400, "Please enter your agency name (2 to 80 characters).");
  if (!name || name.length > 80) throw new AppError(400, "Please enter your name (up to 80 characters).");
  if (!EMAIL.test(email)) throw new AppError(400, "Please enter a valid email address.");
  const pw = checkPassword(input.password, email);
  await rateLimit(`signup:${ip}`, 5, 60, "Too many new accounts from this network. Please try again in an hour.", db);
  await noteAttempt([`signup:${ip}`], db);
  const d = db ?? (await getDb());
  return guarded(() => d.tx(async (q) => {
    await q.query("select set_config('app.actor', $1, true)", [name]);
    const a = (await q.query<{ id: string }>("insert into agencies(name) values ($1) returning id", [agency])).rows[0];
    const u = (await q.query<SessionUser>(
      "insert into users(agency_id, name, email, password_hash, role) values ($1,$2,$3,$4,'admin') returning id, agency_id, name, email, role, token_version",
      [a.id, name, email, hashPassword(pw)])).rows[0];
    return { ...u, agency };
  }));
}

// ---------- team: admins add people, who set their own password from a one time link ----------
export const ACCESS_DAYS = 7;
type AccessPayload = { purpose: string; uid: string; ver: number; exp: number };
const accessToken = (u: { id: string; token_version: number }) =>
  sign({ purpose: "access", uid: u.id, ver: u.token_version, exp: Date.now() + ACCESS_DAYS * 864e5 });
const accessBad = () => new AppError(401, "This link is not valid, was already used, or has expired. Please ask your agency admin for a new one.");

export async function accessInfo(token: unknown, db?: Db) {
  const p = verify<AccessPayload>(token, "access");
  if (!p || !isUuid(p.uid)) throw accessBad();
  const [u] = await systemQuery<{ name: string; email: string; agency: string; has_password: boolean }>(
    "select u.name, u.email, a.name as agency, u.has_password from users u join agencies a on a.id = u.agency_id where u.id = $1 and u.token_version = $2 and u.active",
    [p.uid, p.ver], db);
  if (!u) throw accessBad();
  return u;
}

/** Set a password from a one time link. Bumping the version makes the link single use and ends older sessions. */
export async function useAccessLink(token: unknown, password: unknown, db?: Db): Promise<SessionUser> {
  const p = verify<AccessPayload>(token, "access");
  if (!p || !isUuid(p.uid)) throw accessBad();
  const info = await accessInfo(token, db);
  const pw = checkPassword(password, info.email);
  const [u] = await systemQuery<{ id: string; token_version: number }>(
    "update users set password_hash = $3, token_version = token_version + 1 where id = $1 and token_version = $2 and active returning id, token_version",
    [p.uid, p.ver, hashPassword(pw)], db);
  if (!u) throw accessBad();
  return (await sessionUser(u.id, u.token_version, db))!;
}

export type Member = { id: string; name: string; email: string; role: string; work_start: number; work_end: number; active: boolean; has_password: boolean; upcoming: number };

export async function listTeam(ctx: Ctx, db?: Db): Promise<Member[]> {
  if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can manage the team.");
  return withCtx(ctx, async (q) => (await q.query<Member>(
    `select u.id, u.name, u.email, u.role, u.work_start, u.work_end, u.active, u.has_password,
       (select count(*)::int from viewings v where v.agent_id = u.id and v.status <> 'cancelled' and v.starts_at > now()) as upcoming
     from users u order by u.active desc, array_position(array['admin','agent','landlord'], u.role), u.name`)).rows, db);
}

function hours(start: unknown, end: unknown) {
  const s = Number(start), e = Number(end);
  if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e > 24 || e <= s) throw new AppError(400, "Please choose working hours where the end is after the start.");
  return [s, e];
}

export async function addMember(ctx: Ctx, input: { name?: unknown; email?: unknown; role?: unknown; workStart?: unknown; workEnd?: unknown }, db?: Db) {
  if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can manage the team.");
  const name = cleanText(input.name, 80), email = cleanText(input.email, 120).toLowerCase();
  const role = input.role;
  if (role !== "admin" && role !== "agent" && role !== "landlord") throw new AppError(400, "Please choose a role: admin, agent or landlord.");
  if (!name || name.length > 80) throw new AppError(400, "Please enter their name (up to 80 characters).");
  if (!EMAIL.test(email)) throw new AppError(400, "Please enter a valid email address.");
  const [ws, we] = role === "agent" ? hours(input.workStart ?? 9, input.workEnd ?? 17) : [9, 17];
  return guarded(() => withCtx(ctx, async (q) => {
    const u = (await q.query<{ id: string; token_version: number }>(
      "insert into users(agency_id, name, email, role, work_start, work_end) values ($1,$2,$3,$4,$5,$6) returning id, token_version",
      [ctx.agencyId, name, email, role, ws, we])).rows[0];
    return { id: u.id, link: `/join/${accessToken(u)}` };
  }, db));
}

export async function updateMember(ctx: Ctx, id: unknown, input: { name?: unknown; workStart?: unknown; workEnd?: unknown; active?: unknown }, db?: Db) {
  if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can manage the team.");
  if (!isUuid(id)) throw new AppError(404, "We could not find that person.");
  return guarded(() => withCtx(ctx, async (q) => {
    const cur = (await q.query<Member>("select id, name, role, work_start, work_end, active from users where id = $1", [id])).rows[0];
    if (!cur) throw new AppError(404, "We could not find that person.");
    const name = input.name === undefined ? cur.name : cleanText(input.name, 80);
    if (!name || name.length > 80) throw new AppError(400, "Please enter their name (up to 80 characters).");
    const [ws, we] = cur.role === "agent" && (input.workStart !== undefined || input.workEnd !== undefined)
      ? hours(input.workStart ?? cur.work_start, input.workEnd ?? cur.work_end) : [cur.work_start, cur.work_end];
    if (input.active !== undefined && typeof input.active !== "boolean") throw new AppError(400, "Please send active as true or false.");
    const active = input.active === undefined ? cur.active : input.active;
    if (!active && cur.active) {
      if (id === ctx.userId) throw new AppError(400, "You cannot remove your own access. Ask another admin to do it.");
      const n = (await q.query<{ n: number }>("select count(*)::int as n from viewings where agent_id = $1 and status <> 'cancelled' and starts_at > now()", [id])).rows[0].n;
      if (n) throw new AppError(409, `${cur.name} has ${n} upcoming ${n === 1 ? "viewing" : "viewings"}. Please move or cancel ${n === 1 ? "it" : "them"} first.`);
    }
    await q.query("update users set name = $2, work_start = $3, work_end = $4, active = $5 where id = $1", [id, name, ws, we, active]);
    return true;
  }, db));
}

/** A new one time link, for someone who never set a password or has forgotten it. It ends their sessions and older links. */
export async function newAccessLink(ctx: Ctx, id: unknown, db?: Db) {
  if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can manage the team.");
  if (!isUuid(id)) throw new AppError(404, "We could not find that person.");
  return guarded(() => withCtx(ctx, async (q) => {
    const u = (await q.query<{ id: string; token_version: number }>(
      "update users set token_version = token_version + 1 where id = $1 and active returning id, token_version", [id])).rows[0];
    if (!u) throw new AppError(404, "We could not find that person, or their access is removed. Restore access first.");
    return `/join/${accessToken(u)}`;
  }, db));
}

export const describeSlot = (iso: string) => `${londonDay(iso)} ${fmtTime(iso)}`;
