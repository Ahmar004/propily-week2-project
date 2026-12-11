import { NextRequest, NextResponse } from "next/server";
import { withCtx, getDb, type Ctx } from "@/lib/db";
import {
  AppError, accessInfo, addMember, addProperty, applicantCtx, bookViewing, changePassword, changeViewing, getViewing, isUuid,
  listTeam, listViewings, login, magicLinkToken, newAccessLink, sessionUser, sign, signup, suggest, updateMember, useAccessLink,
  verify, type SessionUser,
} from "@/lib/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESSION_HOURS = 8;
const isHttps = (req: NextRequest) => req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
// "__Host-" cookies are locked to this exact site, HTTPS only, and cannot be set by a subdomain
const cookieName = (req: NextRequest) => (isHttps(req) ? "__Host-viewly" : "viewly");

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });

async function session(req: NextRequest): Promise<{ ctx: Ctx; user: SessionUser }> {
  const p = verify<{ uid: string; ver: number; exp: number; purpose: string }>(req.cookies.get(cookieName(req))?.value, "session");
  const user = p && (await sessionUser(p.uid, p.ver));
  if (!user) throw new AppError(401, "Please sign in again.");
  return { user, ctx: { agencyId: user.agency_id, userId: user.id, role: user.role, actor: user.name } };
}

async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  if (req.method === "GET") return {};
  // only JSON from our own pages: blocks cross site form posts (CSRF)
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new AppError(415, "Please send JSON.");
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) throw new AppError(403, "Request blocked: it did not come from this site.");
  const text = await req.text();
  if (text.length > 8_000) throw new AppError(413, "That request is too large.");
  try {
    const body = JSON.parse(text || "{}");
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error();
    return body;
  } catch { throw new AppError(400, "That request was not valid JSON."); }
}

const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
async function lookupPostcode(raw: unknown) {
  const pc = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!POSTCODE.test(pc)) throw new AppError(400, "Please enter a full UK postcode, for example N1 9GU.");
  const r = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!r) throw new AppError(503, "We could not check that postcode right now. Please try again in a minute.");
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.result) throw new AppError(400, "We could not find that postcode. Please check it and try again.");
  return { postcode: String(j.result.postcode), lat: Number(j.result.latitude), lng: Number(j.result.longitude) };
}

/** Sign the user in on this browser. The session carries the account version, so a new password or removed access ends it. */
function withSession(req: NextRequest, res: NextResponse, user: SessionUser) {
  res.cookies.set(cookieName(req), sign({ purpose: "session", uid: user.id, ver: user.token_version, exp: Date.now() + SESSION_HOURS * 3600e3 }), {
    httpOnly: true, secure: isHttps(req), sameSite: "lax", path: "/", maxAge: SESSION_HOURS * 3600,
  });
  return res;
}
const clientIp = (req: NextRequest) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";

const linkFor = async (ctx: Ctx, id: string) => {
  const v = await getViewing(ctx, id);
  if (!v) throw new AppError(404, "We could not find that viewing.");
  return `/v/${magicLinkToken(v)}`;
};

async function handle(req: NextRequest, path: string[]) {
  const [a, b, c] = path;
  const m = req.method;
  const body = await readBody(req);
  const url = req.nextUrl;

  if (m === "GET" && a === "health") {
    await (await getDb()).query("select 1");
    return json({ ok: true });
  }

  if (m === "POST" && a === "login" && !b) {
    return withSession(req, json({ ok: true }), await login(body.email, body.password, clientIp(req)));
  }
  if (m === "POST" && a === "signup" && !b) {
    return withSession(req, json({ ok: true }, 201), await signup(body, clientIp(req)));
  }
  // ---- a person added by an admin sets their password from a one time link ----
  if (a === "access" && !b) {
    const token = req.headers.get("x-link-token");
    if (m === "GET") return json(await accessInfo(token));
    if (m === "POST") return withSession(req, json({ ok: true }), await useAccessLink(token, body.password));
  }
  if (m === "POST" && a === "logout") {
    const res = json({ ok: true });
    res.cookies.set(cookieName(req), "", { httpOnly: true, secure: isHttps(req), sameSite: "lax", path: "/", maxAge: 0 });
    return res;
  }

  // ---- applicant, signed in by their magic link only ----
  if (a === "applicant" && !b) {
    const ctx = await applicantCtx(req.headers.get("x-link-token"));
    if (m === "GET") {
      const v = (await getViewing(ctx, ctx.viewingId))!;
      return json({ address: v.address, postcode: v.postcode, agent: v.agent_name, starts_at: v.starts_at, status: v.status, applicant_name: v.applicant_name });
    }
    if (m === "POST") {
      const action = body.action;
      if (action === "confirm") await changeViewing(ctx, ctx.viewingId, { status: "confirmed" });
      else if (action === "cancel") await changeViewing(ctx, ctx.viewingId, { status: "cancelled" });
      else if (action === "reschedule") await changeViewing(ctx, ctx.viewingId, { startsAt: body.startsAt });
      else throw new AppError(400, "Unknown action.");
      return json({ ok: true });
    }
  }

  // ---- everything below needs a signed in user ----
  const { ctx, user } = await session(req);

  if (m === "POST" && a === "password" && !b) {
    return withSession(req, json({ ok: true }), await changePassword(user, body.current, body.next));
  }

  if (a === "team") {
    if (b && !isUuid(b)) throw new AppError(404, "We could not find that person.");
    if (m === "GET" && !b) return json(await listTeam(ctx));
    if (m === "POST" && !b) return json(await addMember(ctx, body), 201);
    if (m === "PATCH" && b && !c) { await updateMember(ctx, b, body); return json({ ok: true }); }
    if (m === "POST" && b && c === "link") return json({ link: await newAccessLink(ctx, b) });
  }

  if (m === "GET" && a === "me") {
    const data = await withCtx(ctx, async (q) => ({
      properties: (await q.query(`select p.id, p.address, p.postcode, p.landlord_id, u.name as landlord_name
        from properties p left join users u on u.id = p.landlord_id order by p.address`)).rows,
      agents: (await q.query("select id, name, work_start, work_end, active from users where role = 'agent' order by active desc, name")).rows,
      landlords: ctx.role === "admin" ? (await q.query("select id, name from users where role = 'landlord' and active order by name")).rows : [],
    }));
    return json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, agency: user.agency }, ...data });
  }

  if (a === "viewings") {
    if (m === "GET" && !b) {
      const from = new Date(url.searchParams.get("from") ?? ""), to = new Date(url.searchParams.get("to") ?? "");
      if (isNaN(+from) || isNaN(+to) || +to <= +from || +to - +from > 42 * 864e5) throw new AppError(400, "Please ask for a date range of up to six weeks.");
      return json(await listViewings(ctx, from, to));
    }
    if (m === "POST" && !b) {
      const id = await bookViewing(ctx, body);
      return json({ id, link: await linkFor(ctx, id) }, 201);
    }
    if (b && !isUuid(b)) throw new AppError(404, "We could not find that viewing.");
    if (m === "PATCH" && b && !c) {
      await changeViewing(ctx, b, { startsAt: body.startsAt, agentId: body.agentId, status: body.status === "cancelled" ? "cancelled" : undefined });
      return json({ ok: true });
    }
    if (b && c === "link" && ctx.role !== "landlord") {
      if (m === "POST") await changeViewing(ctx, b, { newLink: true }); // a new link replaces, and switches off, the old one
      if (m === "GET" || m === "POST") return json({ link: await linkFor(ctx, b) });
    }
  }

  if (m === "GET" && a === "suggest") return json(await suggest(ctx, url.searchParams.get("propertyId"), url.searchParams.get("day") ?? ""));

  if (m === "POST" && a === "properties") {
    if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can add properties.");
    const place = await lookupPostcode(body.postcode);
    return json({ id: await addProperty(ctx, { address: body.address, landlordId: body.landlordId || undefined, ...place }) }, 201);
  }

  if (m === "GET" && a === "audit") {
    if (ctx.role !== "admin") throw new AppError(403, "Only an agency admin can see the audit log.");
    return json(await withCtx(ctx, async (q) => (await q.query(
      `select l.id, l.actor, l.action, l.at, l.detail, v.applicant_name, p.address, u.name as agent_name, ou.name as old_agent_name
       from audit_log l
       left join viewings v on v.id = l.viewing_id
       left join properties p on p.id = v.property_id
       left join users u on u.id = (l.detail->>'agent_id')::uuid
       left join users ou on ou.id = (l.detail->>'old_agent_id')::uuid
       order by l.at desc, l.id desc limit 300`)).rows));
  }

  throw new AppError(404, "Not found.");
}

async function route(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    return await handle(req, (await params).path);
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Something went wrong on our side. Please try again." }, 500);
  }
}
export { route as GET, route as POST, route as PATCH };
