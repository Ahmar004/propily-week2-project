import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, withCtx, systemQuery, type Ctx } from "../src/lib/db.ts";
import { bookViewing, updateViewing, getViewing, listViewings, sign, verify, magicLinkToken, londonToUtc } from "../src/lib/core.ts";

async function setup() {
  const db = await createDb();
  const users = await systemQuery<{ id: string; agency_id: string; email: string; role: string }>("select id, agency_id, email, role from users", [], db);
  const u = (e: string) => users.find((x) => x.email === e)!;
  const ctxOf = (e: string): Ctx => ({ agencyId: u(e).agency_id, userId: u(e).id, role: u(e).role as Ctx["role"], actor: e });
  return { db, u, ctxOf };
}

test("20 simultaneous bookings on one slot: exactly one wins", async () => {
  const { db, u, ctxOf } = await setup();
  const admin = ctxOf("admin@northgate.test");
  const [prop] = await withCtx(admin, async (tx) => (await tx.query<{ id: string }>("select id from properties")).rows, db);
  const start = londonToUtc("2030-06-03", 11 * 60).toISOString();
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) =>
      bookViewing(admin, { propertyId: prop.id, agentId: u("agent2@northgate.test").id, startsAt: start, applicantName: `A${i}`, applicantEmail: `a${i}@x.test` }, db)),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected" && (r.reason as { status: number }).status === 409).length, 19);
});

test("Agency A cannot read or change Agency B data, even by ID", async () => {
  const { db, ctxOf } = await setup();
  const a = ctxOf("admin@northgate.test"), b = ctxOf("admin@riverside.test");
  const [bView] = await listViewings(b, new Date(0), new Date(2e12), db);
  assert.ok(bView);
  assert.equal(await getViewing(a, bView.id, db), null);
  await assert.rejects(updateViewing(a, bView.id, { status: "cancelled" }, db), { status: 404 });
  const leaked = await withCtx(a, async (tx) => (await tx.query("select * from viewings where agency_id = $1", [b.agencyId])).rows, db);
  assert.equal(leaked.length, 0);
  const props = await withCtx(a, async (tx) => (await tx.query("select * from properties where agency_id = $1", [b.agencyId])).rows, db);
  assert.equal(props.length, 0);
});

test("Wrong role: landlord cannot move, agent cannot see another agent's diary", async () => {
  const { db, ctxOf } = await setup();
  const admin = ctxOf("admin@northgate.test");
  const [v] = await listViewings(admin, new Date(0), new Date(2e12), db);
  await assert.rejects(updateViewing(ctxOf("landlord@northgate.test"), v.id, { status: "cancelled" }, db), { status: 403 });
  assert.equal(await getViewing(ctxOf("agent2@northgate.test"), v.id, db), null); // belongs to agent1
  assert.ok(await getViewing(ctxOf("agent1@northgate.test"), v.id, db));
});

test("Magic link: edited, expired or wrong-purpose tokens fail", () => {
  const t = magicLinkToken({ id: "v1", agency_id: "a1", starts_at: new Date(Date.now() + 864e5) });
  assert.equal(verify<{ vid: string; exp: number; purpose: string }>(t, "applicant")?.vid, "v1");
  const [body, mac] = t.split(".");
  const evil = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), vid: "v2" })).toString("base64url");
  assert.equal(verify(`${evil}.${mac}`, "applicant"), null);
  assert.equal(verify(sign({ purpose: "applicant", vid: "v1", exp: Date.now() - 1 }), "applicant"), null);
  assert.equal(verify(t, "session"), null);
});

test("UK clock change: 10:00 London stays 10:00 on both DST days", () => {
  assert.equal(londonToUtc("2027-03-28", 600).toISOString(), "2027-03-28T09:00:00.000Z"); // BST starts
  assert.equal(londonToUtc("2027-10-31", 600).toISOString(), "2027-10-31T10:00:00.000Z"); // GMT returns
  assert.equal(londonToUtc("2027-03-27", 600).toISOString(), "2027-03-27T10:00:00.000Z");
});
