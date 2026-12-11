// End to end tests: real browser, real server, real database. Run: npm run e2e
import { test, expect, request as pw, type Page, type APIRequestContext, type Browser } from "@playwright/test";
import { addDays, londonDay, londonMinutes, toIso } from "../src/lib/time.ts";

const PASSWORD = "viewly-demo";
const ALERT = "[role=alert]:not(#__next-route-announcer__)"; // Next.js adds its own empty alert region
const day = (n: number) => addDays(londonDay(new Date()), n);

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app/);
  await expect(page.getByTestId("cal-title")).toBeVisible();
}

async function apiAs(baseURL: string, email: string): Promise<APIRequestContext> {
  const ctx = await pw.newContext({ baseURL });
  const r = await ctx.post("/api/login", { data: { email, password: PASSWORD } });
  expect(r.status()).toBe(200);
  return ctx;
}

type Me = { user: { id: string }; agents: { id: string; name: string }[]; properties: { id: string; address: string }[] };
async function book(api: APIRequestContext, agentName: string, d: string, time: string, propertyIndex = 0) {
  const me: Me = await (await api.get("/api/me")).json();
  const agent = me.agents.find((a) => a.name === agentName)!;
  const r = await api.post("/api/viewings", { data: { propertyId: me.properties[propertyIndex].id, agentId: agent.id, startsAt: toIso(d, time), applicantName: "Test Applicant", applicantEmail: "test@example.test" } });
  return { status: r.status(), body: await r.json(), me };
}

test("landing page: plain language, no vague lines, sideways feature scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Book property viewings without the double bookings");
  await expect(page.getByText("Your dashboard is safe.")).toBeAttached();
  await expect(page.getByText(/built to be attacked/i)).toHaveCount(0);
  await expectSidewaysScroll(page);
});

async function expectSidewaysScroll(page: Page) {
  const x = async (at: number) => page.evaluate(async (k) => {
    const f = document.getElementById("features")!;
    scrollTo({ top: f.offsetTop + (f.offsetHeight - innerHeight) * k, behavior: "instant" });
    await new Promise((r) => setTimeout(r, 400));
    return new DOMMatrix(getComputedStyle(document.querySelector(".hscroll-row")!).transform).m41;
  }, at);
  const start = await x(0), middle = await x(0.6);
  expect(middle).toBeLessThan(start - 100); // the cards moved sideways while scrolling down
}

test("sign in: clear message for a wrong password, demo buttons work, signed out users go to sign in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?expired=1/);
  await expect(page.getByText("Your session ended. Please sign in again.")).toBeVisible();
  await page.getByLabel("Email").fill("admin@northgate.test");
  await page.getByLabel("Password").fill("wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(ALERT)).toHaveText("The email or password is not correct.");
  await page.getByRole("button", { name: "Admin" }).first().click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("cal-title")).toContainText("today");
});

test("admin books from a suggestion, sees it in the calendar, and the applicant confirms by link", async ({ page, browser }) => {
  await signIn(page, "admin@northgate.test");
  await page.getByRole("button", { name: "Book viewing" }).click();
  const sheet = page.getByRole("dialog", { name: "Book a viewing" });
  await sheet.getByLabel("Day").fill(day(10));
  await expect(sheet.getByTestId("suggestions").getByRole("button")).toHaveCount(3);
  const firstChoice = (await sheet.getByTestId("suggestions").getByRole("button").first().textContent())!;
  await sheet.getByLabel("Applicant name").fill("Grace Hopper");
  await sheet.getByLabel("Applicant email").fill("grace@example.test");
  await sheet.getByRole("button", { name: "Book 30 minute viewing" }).click();
  const done = page.getByRole("dialog", { name: "Viewing booked" });
  await expect(done).toContainText("Grace Hopper");
  const link = await done.getByLabel("Applicant link").inputValue();
  await done.getByRole("button", { name: "Done" }).click();

  await page.goto(`/app?day=${day(10)}`);
  const time = firstChoice.slice(0, 5);
  await expect(page.getByTestId("viewing").filter({ hasText: time }).first()).toBeVisible();

  await applicantConfirms(browser, link);
});

async function applicantConfirms(browser: Browser, link: string) {
  const ctx = await browser.newContext(); // no account, no cookies: only the link
  const p = await ctx.newPage();
  await p.goto(link);
  await expect(p.getByTestId("status")).toHaveText("Please confirm you can come");
  await p.getByRole("button", { name: "Confirm" }).click();
  await expect(p.getByTestId("status")).toContainText("You have confirmed this viewing");
  await p.goto(link.slice(0, -3) + "abc"); // an edited link
  await expect(p.getByTestId("link-invalid")).toContainText("This link does not work");
  await ctx.close();
}

test("live: a booking made in one window appears in another window without a refresh", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  const watcher = await ctx.newPage();
  await signIn(watcher, "admin@northgate.test");
  await watcher.goto(`/app?day=${day(11)}`);
  await watcher.evaluate(() => ((window as unknown as { marker: number }).marker = 42));
  const before = await watcher.getByTestId("viewing").count();
  const api = await apiAs(baseURL!, "agent2@northgate.test");
  const r = await book(api, "Nina Clarke", day(11), "15:00");
  expect(r.status).toBe(201);
  await expect(watcher.getByTestId("viewing")).toHaveCount(before + 1, { timeout: 10_000 });
  expect(await watcher.evaluate(() => (window as unknown as { marker: number }).marker)).toBe(42); // same page, never reloaded
  await ctx.close();
});

test("move and cancel from the viewing popup; the audit log shows who did what", async ({ page, baseURL }) => {
  const api = await apiAs(baseURL!, "admin@northgate.test");
  expect((await book(api, "Noah Bennett", day(12), "10:00", 1)).status).toBe(201);
  await signIn(page, "admin@northgate.test");
  await page.goto(`/app?day=${day(12)}`);
  await page.getByTestId("viewing").filter({ hasText: "10:00" }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Start time (UK)").selectOption("11:15");
  await sheet.getByRole("button", { name: "Save new time" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Viewing moved." })).toBeVisible();
  await page.getByTestId("viewing").filter({ hasText: "11:15" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel viewing" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Viewing cancelled." })).toBeVisible();

  await page.getByRole("button", { name: "Audit log" }).first().click();
  const audit = page.getByTestId("audit");
  await expect(audit.locator("li").first()).toContainText("cancelled");
  await expect(audit.locator("li").first()).toContainText("Nadia Shah");
  await expect(audit.locator("li").nth(1)).toContainText("moved");
  await expect(audit.locator("li").nth(1)).toContainText("to ");
});

test("a new applicant link switches off the old one", async ({ baseURL }) => {
  const api = await apiAs(baseURL!, "admin@northgate.test");
  const { body } = await book(api, "Nina Clarke", day(13), "12:00");
  const token = (l: string) => l.replace("/v/", "");
  const anon = await pw.newContext({ baseURL });
  const old = token(body.link);
  expect((await anon.get("/api/applicant", { headers: { "x-link-token": old } })).status()).toBe(200);
  const fresh = token((await (await api.post(`/api/viewings/${body.id}/link`, { data: {} })).json()).link);
  expect((await anon.get("/api/applicant", { headers: { "x-link-token": old } })).status()).toBe(401);
  expect((await anon.get("/api/applicant", { headers: { "x-link-token": fresh } })).status()).toBe(200);
});

test("roles: an agent sees only their own diary; a landlord can look but not change", async ({ page, baseURL }) => {
  await signIn(page, "agent1@northgate.test");
  await expect(page.getByText("Noah Bennett").first()).toBeVisible();
  await expect(page.getByText("Nina Clarke")).toHaveCount(0);

  const landlord = await apiAs(baseURL!, "landlord1@northgate.test");
  const list = await (await landlord.get(`/api/viewings?from=${toIso(day(-1), "00:00")}&to=${toIso(day(6), "00:00")}`)).json();
  expect(list.length).toBeGreaterThan(0);
  const future = list.find((v: { starts_at: string }) => +new Date(v.starts_at) > Date.now());
  expect((await landlord.patch(`/api/viewings/${future.id}`, { data: { status: "cancelled" } })).status()).toBe(403);
  expect((await landlord.post("/api/viewings", { data: {} })).status()).toBe(403);

  await page.context().clearCookies();
  await signIn(page, "landlord1@northgate.test");
  await expect(page.getByText("Read only. You see viewings at your own properties.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Book viewing" })).toHaveCount(0);
});

test("attacks: another agency's IDs, cross site requests and oversized input all fail safely", async ({ baseURL }) => {
  const a = await apiAs(baseURL!, "admin@northgate.test");
  const b = await apiAs(baseURL!, "admin@riverside.test");
  const range = `from=${toIso(day(-1), "00:00")}&to=${toIso(day(6), "00:00")}`;
  const bViews: { id: string }[] = await (await b.get(`/api/viewings?${range}`)).json();
  const aViews: { id: string }[] = await (await a.get(`/api/viewings?${range}`)).json();
  expect(bViews.length).toBeGreaterThan(0);
  expect(aViews.some((v) => bViews.some((x) => x.id === v.id))).toBe(false);
  for (const v of bViews.slice(0, 3)) {
    expect((await a.get(`/api/viewings/${v.id}/link`)).status()).toBe(404);
    expect((await a.patch(`/api/viewings/${v.id}`, { data: { status: "cancelled" } })).status()).toBe(404);
  }
  expect((await a.post("/api/viewings", { data: {}, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  expect((await a.post("/api/viewings", { form: { a: "1" } })).status()).toBe(415);
  expect((await a.post("/api/viewings", { data: { applicantName: "x".repeat(9000) } })).status()).toBe(413);
  expect((await a.get("/api/audit")).status()).toBe(200);
  const agent = await apiAs(baseURL!, "agent1@northgate.test");
  expect((await agent.get("/api/audit")).status()).toBe(403);
});

test("20 booking requests for the same slot at the same moment: exactly one wins", async ({ baseURL }) => {
  const api = await apiAs(baseURL!, "admin@riverside.test");
  const me: Me = await (await api.get("/api/me")).json();
  const agent = me.agents.find((x) => x.name === "Rosa Diaz")!;
  const startsAt = toIso(day(14), "13:00");
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => api.post("/api/viewings", {
    data: { propertyId: me.properties[0].id, agentId: agent.id, startsAt, applicantName: `Racer ${i}`, applicantEmail: `racer${i}@example.test` },
  })));
  const codes = results.map((r) => r.status());
  expect(codes.filter((c) => c === 201)).toHaveLength(1);
  expect(codes.filter((c) => c === 409)).toHaveLength(19);
  expect((await results.find((r) => r.status() === 409)!.json()).error).toContain("already has a viewing");
});

test("UK clock change: the 10:00 viewing on 28 March 2027 shows at 10:00", async ({ page }) => {
  await signIn(page, "admin@northgate.test");
  await page.goto("/app?day=2027-03-28");
  await expect(page.getByTestId("cal-title")).toContainText("28 Mar");
  const v = page.getByTestId("viewing").first();
  await expect(v).toContainText("10:00");
  expect(londonMinutes("2027-03-28T09:00:00Z")).toBe(600);
});

test("admin adds a new property by postcode, then can book it", async ({ page }) => {
  await signIn(page, "admin@northgate.test");
  await page.getByRole("button", { name: "Properties" }).first().click();
  await page.getByLabel("Address").fill("1 Judges Road");
  await page.getByLabel("Postcode").fill("bad");
  await page.getByRole("button", { name: "Add property" }).click();
  await expect(page.locator(ALERT)).toContainText("full UK postcode");
  await page.getByLabel("Postcode").fill("N1 9GU");
  await page.getByRole("button", { name: "Add property" }).click();
  await expect(page.getByText("1 Judges Road was added.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("1 Judges Road").first()).toBeVisible();
});

test("@phone calendar, booking sheet, list view and the landing page sideways scroll work on a phone", async ({ page }) => {
  await page.goto("/");
  await expectSidewaysScroll(page);
  await signIn(page, "admin@northgate.test");
  const nav = page.getByRole("navigation", { name: "Sections" }).last();
  await expect(nav).toBeVisible();
  await page.getByRole("button", { name: "Book viewing" }).click();
  await expect(page.getByRole("dialog", { name: "Book a viewing" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("tab", { name: "week" }).click();
  await expect(page.getByTestId("agenda")).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(width).toBeLessThanOrEqual(1); // nothing sticks out sideways
});

test("a real agency from scratch: sign up, add an agent who sets a password by link, add a property, book, then remove access", async ({ page, browser }) => {
  const stamp = Date.now();
  const adminEmail = `owner${stamp}@oak.test`, agentEmail = `agent${stamp}@oak.test`;
  await page.goto("/signup");
  await page.getByLabel("Agency name").fill("Oak Lettings");
  await page.getByLabel("Your name").fill("Olive Park");
  await page.getByLabel("Work email").fill(adminEmail);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create agency" }).click();
  await expect(page.locator(ALERT)).toContainText("at least 10 characters");
  await page.getByLabel("Password").fill("oak tree by the river 7");
  await page.getByRole("button", { name: "Create agency" }).click();
  await expect(page.getByRole("region", { name: "Get started" })).toBeVisible();
  await expect(page.getByTestId("viewing")).toHaveCount(0); // nothing from the demo agencies

  // add an agent
  await page.getByRole("button", { name: "Team" }).first().click();
  await page.getByRole("button", { name: "Add a person" }).click();
  await page.getByLabel("Name").fill("Ade Ray");
  await page.getByLabel("Email").fill(agentEmail);
  await page.getByLabel("Starts work").selectOption("8");
  await page.getByLabel("Finishes work").selectOption("16");
  await page.getByRole("button", { name: "Add and create access link" }).click();
  const link = await page.getByLabel("Access link", { exact: true }).inputValue();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("team")).toContainText("Has not set a password yet");

  // the agent opens the link in their own browser and chooses a password
  const agentCtx = await browser.newContext();
  const agent = await agentCtx.newPage();
  await agent.goto(link);
  await expect(agent.getByRole("heading", { name: "Welcome, Ade Ray" })).toBeVisible();
  await agent.getByLabel("New password", { exact: true }).fill("ade likes long walks 3");
  await agent.getByLabel("New password again").fill("ade likes long walks 3");
  await agent.getByRole("button", { name: "Set password and open Viewly" }).click();
  await expect(agent.getByTestId("cal-title")).toBeVisible();
  await agent.goto(link); // the link works once
  await expect(agent.getByTestId("access-invalid")).toBeVisible();

  // add a property and book it
  await page.getByRole("button", { name: "Properties" }).first().click();
  await page.getByLabel("Address").fill("5 Oak Street");
  await page.getByLabel("Postcode").fill("N1 9GU");
  await page.getByRole("button", { name: "Add property" }).click();
  await expect(page.getByText("5 Oak Street was added.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Book", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Book a viewing" });
  await sheet.getByLabel("Day").fill(day(9));
  await expect(sheet.getByTestId("suggestions").getByRole("button").first()).toContainText("Ade Ray");
  await sheet.getByLabel("Applicant name").fill("Sam Lee");
  await sheet.getByLabel("Applicant email").fill("sam@example.test");
  await sheet.getByRole("button", { name: "Book 30 minute viewing" }).click();
  await expect(page.getByRole("dialog", { name: "Viewing booked" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "Get started" })).toHaveCount(0);

  // access cannot be removed while Ade has an upcoming viewing
  await page.getByRole("button", { name: "Team" }).first().click();
  await page.getByTestId("team").getByText("Ade Ray").click();
  await page.getByRole("button", { name: "Remove access" }).click();
  await page.getByRole("button", { name: "Yes, remove access" }).click();
  await expect(page.locator(ALERT)).toContainText("1 upcoming viewing");
  await agentCtx.close();
});

test("changing your password signs out your other devices", async ({ page, browser, baseURL }) => {
  const stamp = Date.now();
  const api = await pw.newContext({ baseURL });
  expect((await api.post("/api/signup", { data: { agency: "Pine Homes", name: "Pat Pine", email: `pat${stamp}@pine.test`, password: "pine cones in winter 5" } })).status()).toBe(201);
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/login");
  await otherPage.getByLabel("Email").fill(`pat${stamp}@pine.test`);
  await otherPage.getByLabel("Password").fill("pine cones in winter 5");
  await otherPage.getByRole("button", { name: "Sign in" }).click();
  await expect(otherPage.getByTestId("cal-title")).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("Email").fill(`pat${stamp}@pine.test`);
  await page.getByLabel("Password").fill("pine cones in winter 5");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByLabel("Current password").fill("pine cones in winter 5");
  await page.getByLabel("New password", { exact: true }).fill("pine needles in spring 6");
  await page.getByLabel("New password again").fill("pine needles in spring 6");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Password changed" })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("cal-title")).toBeVisible(); // this device stays signed in
  await expect(otherPage).toHaveURL(/\/login\?expired=1/, { timeout: 10_000 }); // the other device is signed out at its next update
  await other.close();
});
