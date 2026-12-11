import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { systemQuery, verifyPassword, withCtx, type Ctx } from "@/lib/db";
import { AppError, bookViewing, getViewing, listViewings, magicLinkToken, sign, suggest, updateViewing, verify } from "@/lib/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "viewly_session";

type UserRow = { id: string; agency_id: string; name: string; email: string; role: Ctx["role"]; password_hash: string; agency: string };

async function session(): Promise<{ ctx: Ctx; user: UserRow } | null> {
  const p = verify<{ uid: string; exp: number; purpose: string }>((await cookies()).get(COOKIE)?.value, "session");
  if (!p) return null;
  const [user] = await systemQuery<UserRow>(
    "select u.*, a.name as agency from users u join agencies a on a.id=u.agency_id where u.id=$1", [p.uid]);
  if (!user) return null;
  return { user, ctx: { agencyId: user.agency_id, userId: user.id, role: user.role, actor: `${user.name} <${user.email}>` } };
}

function applicantCtx(token: string | null): Ctx {
  const p = verify<{ vid: string; aid: string; exp: number; purpose: string }>(token ?? undefined, "applicant");
  if (!p) throw new AppError(401, "This link is invalid or has expired. Please contact the agency for a new one.");
  return { agencyId: p.aid, role: "applicant", viewingId: p.vid, actor: "Applicant (magic link)" };
}

const UUID = /^[0-9a-f-]{36}$/i;
const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });

async function handle(req: NextRequest, path: string[]) {
  const route = `${req.method} /${path.join("/")}`;
  const url = req.nextUrl;
  const body = req.method === "GET" ? {} : await req.json().catch(() => ({}));

  if (route === "POST /login") {
    const [user] = await systemQuery<UserRow>("select * from users where email = lower($1)", [String(body.email ?? "").trim()]);
    if (!user || !verifyPassword(String(body.password ?? ""), user.password_hash)) throw new AppError(401, "Wrong email or password.");
    (await cookies()).set(COOKIE, sign({ purpose: "session", uid: user.id, exp: Date.now() + 12 * 3600e3 }), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 12 * 3600,
    });
    return ok({ ok: true });
  }
  if (route === "POST /logout") { (await cookies()).delete(COOKIE); return ok({ ok: true }); }

  // ---- applicant (magic link, no account) ----
  if (path[0] === "applicant") {
    const ctx = applicantCtx(url.searchParams.get("token") ?? body.token);
    if (req.method === "GET") {
      const v = await getViewing(ctx, ctx.viewingId!);
      if (!v) throw new AppError(404, "Viewing not found.");
      return ok({ id: v.id, address: v.address, agent: v.agent_name, starts_at: v.starts_at, status: v.status, applicant_name: v.applicant_name });
    }
    if (body.action === "confirm") await updateViewing(ctx, ctx.viewingId!, { status: "confirmed" });
    else if (body.action === "cancel") await updateViewing(ctx, ctx.viewingId!, { status: "cancelled" });
    else if (body.action === "reschedule") await updateViewing(ctx, ctx.viewingId!, { startsAt: body.startsAt });
    else throw new AppError(400, "Unknown action.");
    return ok({ ok: true });
  }

  const s = await session();
  if (!s) throw new AppError(401, "Please sign in.");
  const { ctx, user } = s;

  if (route === "GET /me") {
    const data = await withCtx(ctx, async (tx) => ({
      properties: (await tx.query("select id,address,lat,lng from properties order by address")).rows,
      agents: (await tx.query("select id,name,work_start,work_end from users where role='agent' order by name")).rows,
    }));
    return ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role, agency: user.agency }, ...data });
  }
  if (route === "GET /viewings") {
    const from = new Date(url.searchParams.get("from") ?? ""), to = new Date(url.searchParams.get("to") ?? "");
    if (isNaN(+from) || isNaN(+to) || +to - +from > 40 * 864e5) throw new AppError(400, "Invalid range.");
    return ok(await listViewings(ctx, from, to));
  }
  if (route === "POST /viewings") {
    const id = await bookViewing(ctx, body);
    const v = (await getViewing(ctx, id!))!;
    return ok({ id, magicLink: `/v/${magicLinkToken({ ...v, agency_id: ctx.agencyId })}` }, 201);
  }
  if (path[0] === "viewings" && path[1] && req.method === "PATCH") {
    if (!UUID.test(path[1])) throw new AppError(404, "Viewing not found.");
    await updateViewing(ctx, path[1], { startsAt: body.startsAt, status: body.status === "cancelled" ? "cancelled" : undefined });
    return ok({ ok: true });
  }
  if (path[0] === "viewings" && path[1] && path[2] === "link" && req.method === "GET") {
    if (!UUID.test(path[1])) throw new AppError(404, "Viewing not found.");
    const v = await getViewing(ctx, path[1]);
    if (!v || ctx.role === "landlord") throw new AppError(404, "Viewing not found.");
    return ok({ magicLink: `/v/${magicLinkToken({ ...v, agency_id: ctx.agencyId })}` });
  }
  if (route === "GET /suggest") {
    const pid = url.searchParams.get("propertyId") ?? "", day = url.searchParams.get("day") ?? "";
    if (!UUID.test(pid) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new AppError(400, "Pick a property and a day.");
    if (ctx.role === "landlord") throw new AppError(403, "Landlords cannot book viewings.");
    return ok(await suggest(ctx, pid, day));
  }
  if (route === "GET /audit") {
    if (ctx.role !== "admin") throw new AppError(403, "Only agency admins can see the audit log.");
    return ok(await withCtx(ctx, async (tx) =>
      (await tx.query("select id, actor, action, viewing_id, detail, at from audit_log order by at desc limit 200")).rows));
  }
  throw new AppError(404, "Not found.");
}

async function wrap(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    return await handle(req, (await params).path);
  } catch (e) {
    if (e instanceof AppError) return ok({ error: e.message }, e.status);
    console.error(e);
    return ok({ error: "Something went wrong. Please try again." }, 500);
  }
}
export { wrap as GET, wrap as POST, wrap as PATCH };
