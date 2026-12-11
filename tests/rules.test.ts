// Database and business rule tests. Run: npm test
// With TEST_DATABASE_URL set (a Postgres server), each run creates a throwaway
// database, so the 20 booking test uses 20 real connections at the same moment.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openDb, setup, withCtx, systemQuery, type Ctx, type Db } from "../src/lib/db.ts";
import {
  bookViewing, changeViewing, getViewing, listViewings, suggest, addProperty, login, applicantCtx,
  magicLinkToken, sign, verify, travelMinutes, MAX_FAILURES,
  signup, sessionUser, changePassword, addMember, updateMember, newAccessLink, useAccessLink, accessInfo, listTeam,
} from "../src/lib/core.ts";
import { londonToUtc, londonMinutes, londonDay, addDays, toIso } from "../src/lib/time.ts";

const dbs: Db[] = [];
const cleanups: (() => Promise<void>)[] = [];
after(async () => { for (const d of dbs) await d.close(); for (const c of cleanups) await c(); });

async function fresh() {
  let db: Db;
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    const name = `viewly_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const admin = await openDb(url);
    await admin.exec(`create database ${name}`);
    db = await openDb(url.replace(/\/[^/?]*(\?|$)/, `/${name}$1`));
    await setup(db);
    cleanups.push(async () => { await admin.exec(`drop database if exists ${name} with (force)`); await admin.close(); });
  } else db = await openDb(undefined, undefined);
  dbs.push(db);
  const users = await systemQuery<{ id: string; agency_id: string; email: string; role: Ctx["role"]; name: string }>("select id, agency_id, email, role, name from users", [], db);
  const u = (e: string) => users.find((x) => x.email === e)!;
  const as = (e: string): Ctx => ({ agencyId: u(e).agency_id, userId: u(e).id, role: u(e).role, actor: u(e).name });
  const props = async (ctx: Ctx) => withCtx(ctx, async (q) => (await q.query<{ id: string; address: string; lat: number; lng: number }>("select id, address, lat, lng from properties order by address")).rows, db);
  return { db, u, as, props };
}

const FUTURE = addDays(londonDay(new Date()), 30); // always in the future, inside working hours
const at = (hhmm: string, day = FUTURE) => toIso(day, hhmm);
const applicant = (i: number) => ({ applicantName: `Applicant ${i}`, applicantEmail: `a${i}@example.test` });

test("20 bookings for the same slot at the same moment: exactly one wins", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test");
  const [p] = await props(admin);
  const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) =>
    bookViewing(admin, { propertyId: p.id, agentId: u("agent1@northgate.test").id, startsAt: at("11:00"), ...applicant(i) }, db)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  assert.equal(rejected.length, 19);
  assert.ok(rejected.every((r) => r.reason.status === 409), "every loser gets a clear 409");
  // an overlapping (not identical) slot is refused too
  await assert.rejects(bookViewing(admin, { propertyId: p.id, agentId: u("agent1@northgate.test").id, startsAt: at("11:15"), ...applicant(99) }, db), { status: 409 });
});

test("Agency A cannot read, list or change Agency B data, even with the exact ID", async () => {
  const { db, as, props } = await fresh();
  const a = as("admin@northgate.test"), b = as("admin@riverside.test");
  const bViews = await listViewings(b, new Date(0), new Date(4e12), db);
  assert.ok(bViews.length > 0);
  assert.equal(await getViewing(a, bViews[0].id, db), null);
  await assert.rejects(changeViewing(a, bViews[0].id, { status: "cancelled" }, db), { status: 404 });
  const [bProp] = await props(b);
  await assert.rejects(bookViewing(a, { propertyId: bProp.id, agentId: as("agent1@riverside.test").userId, startsAt: at("12:00"), ...applicant(1) }, db), { status: 404 });
  // even raw SQL with no filter, run as Agency A, sees zero Agency B rows
  const leaked = await withCtx(a, async (q) => ({
    viewings: (await q.query("select 1 from viewings where agency_id = $1", [b.agencyId])).rows.length,
    properties: (await q.query("select 1 from properties where agency_id = $1", [b.agencyId])).rows.length,
    users: (await q.query("select 1 from users where agency_id = $1", [b.agencyId])).rows.length,
    agencies: (await q.query("select 1 from agencies where id = $1", [b.agencyId])).rows.length,
  }), db);
  assert.deepEqual(leaked, { viewings: 0, properties: 0, users: 0, agencies: 0 });
  const updated = await withCtx(a, async (q) => (await q.query("update viewings set status = 'cancelled' where agency_id = $1 returning id", [b.agencyId])).rows.length, db);
  assert.equal(updated, 0);
});

test("Roles: landlord is read only and sees only their own properties; agent sees only their own diary", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test"), l1 = as("landlord1@northgate.test"), l2 = as("landlord2@northgate.test");
  const all = await listViewings(admin, new Date(0), new Date(4e12), db);
  const l1Views = await listViewings(l1, new Date(0), new Date(4e12), db);
  const l1Props = (await props(l1)).map((p) => p.id);
  assert.equal(l1Props.length, 2);
  assert.ok(l1Views.length > 0 && l1Views.every((v) => l1Props.includes(v.property_id)));
  assert.ok((await listViewings(l2, new Date(0), new Date(4e12), db)).every((v) => !l1Props.includes(v.property_id)));
  await assert.rejects(changeViewing(l1, l1Views.at(-1)!.id, { startsAt: at("10:00") }, db), { status: 403 });
  await assert.rejects(bookViewing(l1, { propertyId: l1Props[0], agentId: u("agent1@northgate.test").id, startsAt: at("10:00"), ...applicant(1) }, db), { status: 403 });
  // the database itself refuses a landlord write, even if the app check were missing
  const raw = await withCtx(l1, async (q) => (await q.query("update viewings set status = 'cancelled' returning id")).rows.length, db);
  assert.equal(raw, 0);

  const a1 = as("agent1@northgate.test"), a2 = as("agent2@northgate.test");
  const a2Views = await listViewings(a2, new Date(0), new Date(4e12), db);
  assert.ok(a2Views.every((v) => v.agent_id === a2.userId));
  const other = all.find((v) => v.agent_id === a1.userId)!;
  assert.equal(await getViewing(a2, other.id, db), null);
  await assert.rejects(changeViewing(a2, other.id, { status: "cancelled" }, db), { status: 404 });
  const [p] = await props(a2);
  await assert.rejects(bookViewing(a2, { propertyId: p.id, agentId: a1.userId, startsAt: at("12:00"), ...applicant(2) }, db), { status: 403 });
  await assert.rejects(changeViewing(a2, a2Views.find((v) => new Date(v.starts_at) > new Date())!.id, { agentId: a1.userId }, db), { status: 403 });
  const noAudit = await withCtx(a2, async (q) => (await q.query("select 1 from audit_log")).rows.length, db);
  assert.equal(noAudit, 0, "only admins can read the audit log");
});

test("Least privilege: the app role cannot read password hashes, write the audit log or move a viewing to another agency", async () => {
  const { db, as } = await fresh();
  const admin = as("admin@northgate.test");
  const denied = (sql: string, p: unknown[] = []) => assert.rejects(withCtx(admin, (q) => q.query(sql, p), db), /permission denied/);
  await denied("select password_hash from users");
  await denied("insert into audit_log(agency_id, actor, action) values ($1, 'me', 'fake')", [admin.agencyId]);
  await denied("update audit_log set actor = 'someone else'");
  await denied("delete from audit_log");
  await denied("update viewings set agency_id = gen_random_uuid()");
  await denied("select * from login_failures");
});

test("Audit log records who did what and when", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test");
  const [p] = await props(admin);
  const id = await bookViewing(admin, { propertyId: p.id, agentId: u("agent1@northgate.test").id, startsAt: at("13:00"), ...applicant(1) }, db);
  await changeViewing(admin, id, { startsAt: at("14:00") }, db);
  await changeViewing(admin, id, { status: "cancelled" }, db);
  const rows = await withCtx(admin, async (q) => (await q.query<{ action: string; actor: string }>("select action, actor from audit_log where viewing_id = $1 order by id", [id])).rows, db);
  assert.deepEqual(rows.map((r) => r.action), ["created", "moved", "cancelled"]);
  assert.ok(rows.every((r) => r.actor === "Nadia Shah"));
});

test("Magic link: works for its own viewing only; edited, expired, wrong purpose and replaced links fail", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test");
  const [p] = await props(admin);
  const id = await bookViewing(admin, { propertyId: p.id, agentId: u("agent1@northgate.test").id, startsAt: at("15:00"), ...applicant(1) }, db);
  const v = (await getViewing(admin, id, db))!;
  const token = magicLinkToken(v);
  const ctx = await applicantCtx(token, db);
  assert.equal((await getViewing(ctx, id, db))?.address, p.address);
  await changeViewing(ctx, id, { status: "confirmed" }, db);
  // the applicant cannot see or touch any other viewing, even with raw SQL
  const others = await withCtx(ctx, async (q) => (await q.query("select id from viewings where id <> $1", [id])).rows.length, db);
  assert.equal(others, 0);
  assert.equal(await withCtx(ctx, async (q) => (await q.query("select 1 from users where role = 'admin'")).rows.length, db), 0);
  await assert.rejects(changeViewing(ctx, id, { newLink: true }, db), { status: 403 });

  const [body, mac] = token.split(".");
  const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), vid: "00000000-0000-0000-0000-000000000000" })).toString("base64url");
  await assert.rejects(applicantCtx(`${edited}.${mac}`, db), { status: 401 });
  await assert.rejects(applicantCtx(token.slice(0, -2) + "xx", db), { status: 401 });
  await assert.rejects(applicantCtx(sign({ purpose: "applicant", vid: id, aid: v.agency_id, ver: 1, exp: Date.now() - 1 }), db), { status: 401 });
  await assert.rejects(applicantCtx(sign({ purpose: "session", uid: id, exp: Date.now() + 1e6 }), db), { status: 401 });
  assert.equal(verify(token, "session"), null);

  await changeViewing(admin, id, { newLink: true }, db);
  await assert.rejects(applicantCtx(token, db), { status: 401 }, "an old link stops working once a new one is sent");
  const fresher = magicLinkToken((await getViewing(admin, id, db))!);
  await changeViewing(await applicantCtx(fresher, db), id, { startsAt: at("16:00") }, db);
  await changeViewing(await applicantCtx(fresher, db), id, { status: "cancelled" }, db);
  await assert.rejects(changeViewing(await applicantCtx(fresher, db), id, { status: "confirmed" }, db), { status: 409 });
});

test("UK clock change: 10:00 stays 10:00 on both 2027 change days", async () => {
  assert.equal(londonToUtc("2027-03-28", 600).toISOString(), "2027-03-28T09:00:00.000Z"); // clocks go forward
  assert.equal(londonToUtc("2027-10-31", 600).toISOString(), "2027-10-31T10:00:00.000Z"); // clocks go back
  assert.equal(londonToUtc("2027-03-27", 600).toISOString(), "2027-03-27T10:00:00.000Z");
  assert.equal(londonMinutes("2027-03-28T09:00:00.000Z"), 600);
  assert.equal(londonMinutes("2027-10-31T10:00:00.000Z"), 600);

  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test");
  const [p] = await props(admin);
  for (const day of ["2027-03-28", "2027-10-31"]) {
    const id = await bookViewing(admin, { propertyId: p.id, agentId: u("agent2@northgate.test").id, startsAt: at("10:30", day), ...applicant(3) }, db);
    const v = (await getViewing(admin, id, db))!;
    assert.equal(londonMinutes(v.starts_at), 630);
    assert.equal(new Date(v.ends_at).getTime() - new Date(v.starts_at).getTime(), 30 * 60000);
  }
});

test("Working hours and the past are enforced on the server", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test");
  const [p] = await props(admin);
  const book = (startsAt: string, agent = "agent1@northgate.test") => bookViewing(admin, { propertyId: p.id, agentId: u(agent).id, startsAt, ...applicant(5) }, db);
  await assert.rejects(book(at("08:30")), { status: 400 });           // Noah starts at 09:00
  await assert.rejects(book(at("16:45")), { status: 400 });           // would end after 17:00
  await assert.rejects(book(new Date(Date.now() - 3600e3).toISOString()), { status: 400 });
  await assert.rejects(book("not a date"), { status: 400 });
  await assert.rejects(bookViewing(admin, { propertyId: p.id, agentId: u("agent1@northgate.test").id, startsAt: at("10:00"), applicantName: "x", applicantEmail: "nope" }, db), { status: 400 });
  assert.ok(await book(at("17:30"), "agent2@northgate.test"));        // Nina works until 18:00
});

test("Suggestions: best 3, inside working hours, 30 minutes long, with room to travel", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test");
  const ps = await props(admin);
  const near = ps[0], far = ps.reduce((a, b) => (travelMinutes(near, b) > travelMinutes(near, a) ? b : a));
  const noah = u("agent1@northgate.test");
  await bookViewing(admin, { propertyId: far.id, agentId: noah.id, startsAt: at("10:00"), ...applicant(1) }, db);
  const s = await suggest(admin, near.id, FUTURE, db);
  assert.ok(s.length === 3);
  const gap = travelMinutes(far, near);
  for (const o of s) {
    const m = londonMinutes(o.startsAt);
    const agent = o.agentId === noah.id ? { ws: 9, we: 17 } : { ws: 10, we: 18 };
    assert.ok(m >= agent.ws * 60 && m + 30 <= agent.we * 60, "inside working hours");
    if (o.agentId === noah.id) assert.ok(m >= 10 * 60 + 30 + gap || m + 30 + gap <= 10 * 60, "leaves travel time around the 10:00 viewing");
  }
  const asAgent = await suggest(as("agent2@northgate.test"), near.id, FUTURE, db);
  assert.ok(asAgent.every((o) => o.agentId === u("agent2@northgate.test").id), "an agent only gets their own slots");
  await assert.rejects(suggest(as("landlord1@northgate.test"), near.id, FUTURE, db), { status: 403 });
});

test("Sign in: wrong passwords are rate limited and give the same message for unknown emails", async () => {
  const { db } = await fresh();
  assert.equal((await login("ADMIN@northgate.test ", "viewly-demo", "1.1.1.1", db)).role, "admin");
  await assert.rejects(login("nobody@northgate.test", "x", "1.1.1.1", db), { status: 401, message: "The email or password is not correct." });
  for (let i = 0; i < MAX_FAILURES; i++) await assert.rejects(login("agent1@northgate.test", "wrong", "2.2.2.2", db), { status: 401 });
  await assert.rejects(login("agent1@northgate.test", "viewly-demo", "3.3.3.3", db), { status: 429 });
});

test("Admins can add properties; agents cannot", async () => {
  const { db, u, as, props } = await fresh();
  const id = await addProperty(as("admin@northgate.test"), { address: "1 Test Street", postcode: "N1 1AA", landlordId: u("landlord1@northgate.test").id, lat: 51.53, lng: -0.1 }, db);
  assert.ok((await props(as("landlord1@northgate.test"))).some((p) => p.id === id));
  await assert.rejects(addProperty(as("agent1@northgate.test"), { address: "2 Test Street", lat: 51.5, lng: -0.1 }, db), { status: 403 });
  await assert.rejects(addProperty(as("admin@northgate.test"), { address: "3 Test Street", landlordId: u("landlord1@riverside.test").id, lat: 51.5, lng: -0.1 }, db), { status: 404 });
});

const tokenOf = (link: string) => link.replace("/join/", "");
const ctxOf = (u: { id: string; agency_id: string; role: string; name: string }): Ctx => ({ agencyId: u.agency_id, userId: u.id, role: u.role as Ctx["role"], actor: u.name });

test("A new agency signs up, adds an agent who sets a password from a one time link, and books a viewing", async () => {
  const { db, as } = await fresh();
  await assert.rejects(signup({ agency: "Oak Lettings", name: "Olive Park", email: "olive@oak.test", password: "short" }, "ip1", db), { status: 400 });
  await assert.rejects(signup({ agency: "Oak Lettings", name: "Olive Park", email: "olive@oak.test", password: "password12345" }, "ip1", db), { status: 400 });
  await assert.rejects(signup({ agency: "Oak", name: "Dup", email: "admin@northgate.test", password: "a long safe phrase 42" }, "ip1", db), { status: 409 });
  const owner = await signup({ agency: "Oak Lettings", name: "Olive Park", email: "Olive@Oak.test", password: "a long safe phrase 42" }, "ip1", db);
  assert.equal(owner.role, "admin");
  assert.equal(owner.email, "olive@oak.test");
  const admin = ctxOf(owner);

  // a brand new agency sees nothing from the demo agencies
  assert.equal((await listViewings(admin, new Date(0), new Date(4e12), db)).length, 0);
  assert.deepEqual((await listTeam(admin, db)).map((m) => m.email), ["olive@oak.test"]);
  assert.deepEqual((await withCtx(admin, (q) => q.query<{ action: string }>("select action from audit_log"), db)).rows.map((r) => r.action), ["agency created"]);

  const { id, link } = await addMember(admin, { name: "Ade Ray", email: "ade@oak.test", role: "agent", workStart: 8, workEnd: 16 }, db);
  await assert.rejects(addMember(admin, { name: "X", email: "ade@oak.test", role: "agent" }, db), { status: 409 });
  await assert.rejects(addMember(admin, { name: "X", email: "x@oak.test", role: "owner" }, db), { status: 400 });
  await assert.rejects(addMember(admin, { name: "X", email: "x@oak.test", role: "agent", workStart: 17, workEnd: 9 }, db), { status: 400 });
  await assert.rejects(login("ade@oak.test", "", "ip2", db), { status: 401 }); // no password yet

  assert.equal((await accessInfo(tokenOf(link), db)).has_password, false);
  const ade = await useAccessLink(tokenOf(link), "another safe phrase 7", db);
  assert.equal(ade.id, id);
  await assert.rejects(useAccessLink(tokenOf(link), "another safe phrase 8", db), { status: 401 }); // one time only
  assert.equal((await login("ade@oak.test", "another safe phrase 7", "ip2", db)).id, id);

  const pid = await addProperty(admin, { address: "5 Oak Street", postcode: "N1 9GU", lat: 51.53, lng: -0.12 }, db);
  const vid = await bookViewing(admin, { propertyId: pid, agentId: id, startsAt: at("09:00"), ...applicant(1) }, db);
  assert.ok(vid);
  // working hours set by the admin are enforced (Ade works 08:00 to 16:00)
  await assert.rejects(bookViewing(admin, { propertyId: pid, agentId: id, startsAt: at("16:00"), ...applicant(2) }, db), { status: 400 });

  // the demo admin of another agency cannot see or touch Oak's team
  const other = as("admin@northgate.test");
  assert.ok(!(await listTeam(other, db)).some((m) => m.id === id));
  await assert.rejects(updateMember(other, id, { active: false }, db), { status: 404 });
  await assert.rejects(newAccessLink(other, id, db), { status: 404 });
});

test("Team rules: only admins manage people; removing access ends sessions; upcoming viewings block removal", async () => {
  const { db, u, as, props } = await fresh();
  const admin = as("admin@northgate.test"), agent = as("agent1@northgate.test"), landlord = as("landlord1@northgate.test");
  await assert.rejects(addMember(agent, { name: "X", email: "x@n.test", role: "admin" }, db), { status: 403 });
  await assert.rejects(listTeam(landlord, db), { status: 403 });
  // even raw SQL as an agent cannot add or change users
  await withCtx(agent, (q) => q.query("update users set work_end = 24 where id = $1", [agent.userId]), db); // RLS: matches no rows
  assert.equal((await systemQuery<{ work_end: number }>("select work_end from users where id = $1", [agent.userId], db))[0].work_end, 17);
  await assert.rejects(withCtx(agent, (q) => q.query("insert into users(agency_id, name, email, role) values ($1,'Evil','evil@x.test','admin')", [agent.agencyId]), db));
  await assert.rejects(withCtx(admin, (q) => q.query("update users set password_hash = 'x' where id = $1", [agent.userId]), db), /permission denied/);
  await assert.rejects(withCtx(admin, (q) => q.query("update users set role = 'admin' where id = $1", [agent.userId]), db), /permission denied/);

  await assert.rejects(updateMember(admin, admin.userId, { active: false }, db), { status: 400 });
  const noah = u("agent1@northgate.test");
  await assert.rejects(updateMember(admin, noah.id, { active: false }, db), { status: 409 }); // demo diary has upcoming viewings

  // a fresh agent with no viewings can be removed, which ends their session at once
  const { id, link } = await addMember(admin, { name: "Temp Agent", email: "temp@n.test", role: "agent" }, db);
  const temp = await useAccessLink(tokenOf(link), "temporary phrase 99", db);
  assert.ok(await sessionUser(temp.id, temp.token_version, db));
  await updateMember(admin, id, { active: false }, db);
  assert.equal(await sessionUser(temp.id, temp.token_version, db), null);
  await assert.rejects(login("temp@n.test", "temporary phrase 99", "ip3", db), { status: 403 });
  const [p] = await props(admin);
  await assert.rejects(bookViewing(admin, { propertyId: p.id, agentId: id, startsAt: at("10:00"), ...applicant(3) }, db), { status: 404 });
  await updateMember(admin, id, { active: true }, db);
  assert.ok(await login("temp@n.test", "temporary phrase 99", "ip3", db));

  const actions = (await withCtx(admin, (q) => q.query<{ action: string }>("select action from audit_log where viewing_id is null order by id"), db)).rows.map((r) => r.action);
  assert.deepEqual(actions.slice(-4), ["member added", "joined", "access removed", "access restored"]);
});

test("Passwords: changing one ends other sessions; a new access link resets a forgotten one", async () => {
  const { db } = await fresh();
  const user = await login("agent2@northgate.test", "viewly-demo", "ip4", db);
  await assert.rejects(changePassword(user, "wrong", "new safe phrase 11", db), { status: 400 });
  await assert.rejects(changePassword(user, "viewly-demo", "short", db), { status: 400 });
  const after = await changePassword(user, "viewly-demo", "new safe phrase 11", db);
  assert.equal(await sessionUser(user.id, user.token_version, db), null, "old session ended");
  assert.ok(await sessionUser(user.id, after.token_version, db), "new session works");
  await assert.rejects(login("agent2@northgate.test", "viewly-demo", "ip4", db), { status: 401 });

  const admin = ctxOf(await login("admin@northgate.test", "viewly-demo", "ip4", db));
  const link = await newAccessLink(admin, user.id, db);
  assert.equal(await sessionUser(user.id, after.token_version, db), null, "a reset ends sessions");
  const reset = await useAccessLink(tokenOf(link), "reset safe phrase 12", db);
  assert.ok(await login("agent2@northgate.test", "reset safe phrase 12", "ip4", db));
  assert.equal(reset.id, user.id);
  // a forged link for another account fails
  await assert.rejects(accessInfo(sign({ purpose: "access", uid: user.id, ver: 0, exp: Date.now() + 1e6 }), db), { status: 401 });
  await assert.rejects(accessInfo(magicLinkToken({ id: user.id, agency_id: user.agency_id, link_version: 1 }), db), { status: 401 });
});
