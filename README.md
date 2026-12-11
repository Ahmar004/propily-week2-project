# Viewly, the viewing scheduler

**Engineering principles.** We followed [Laws of Software Engineering](https://lawsofsoftwareengineering.com/) by Dr Milan Milanovic. The laws we adopted, and where they show:

* **Gall's Law:** we shipped a small working version first, then grew it step by step.
* **YAGNI and KISS:** one Next.js app for screens and API, one database, no extra services.
* **Murphy's Law:** double bookings, data peeks and edited links will happen, so the database itself refuses them.
* **Postel's Law:** we accept emails in any letter case and postcodes with or without the space, and always store one clean form.
* **Principle of Least Astonishment:** every time is UK time, and every error says what went wrong and what to do next.
* **Testing Pyramid:** many fast rule tests, fewer browser tests.
* **Fallacies of Distributed Computing:** the network is not reliable. Live updates recover by themselves and show "Reconnecting".
* **DRY and the Boy Scout Rule:** one place for each rule, and we fixed what we touched.

Letting agencies book property viewings with Viewly. No double bookings, no data leaking between agencies, and one calendar that updates live on every screen.

* Live: https://viewly-scheduler.vercel.app
* Code: https://github.com/Ahmar004/propily-week2-project

## Start it with one command

```
docker compose up
```

Open http://localhost:3000. Docker starts Postgres 17 and the app, creates the tables and safety rules, and loads demo data for two agencies.

## Demo logins

Every demo password is `viewly-demo`. The sign in page also has one click buttons for these.

**Northgate Lettings**
* Admin: admin@northgate.test (Nadia Shah)
* Agent: agent1@northgate.test (Noah Bennett, works 09:00 to 17:00)
* Agent: agent2@northgate.test (Nina Clarke, works 10:00 to 18:00)
* Landlord: landlord1@northgate.test (Leo Grant)

**Riverside Homes**
* Admin: admin@riverside.test
* Agent: agent1@riverside.test
* Landlord: landlord1@riverside.test

There is also a viewing on 28 March 2027 at 10:00, the day the UK clocks go forward, to check the clock change: open `/app?day=2027-03-28`.

## Ready for real agencies, not only the demo

The demo data stays, but a real agency can start from nothing:

1. **Create your agency** at `/signup`. You become its admin.
2. **Add your team** in Team: agents (with their working hours), landlords and other admins. Each person gets a private link that works once, for 7 days, to choose their own password. The admin never knows anyone's password.
3. **Add properties** by address and UK postcode. We look up the postcode so travel times are right.
4. **Book.** The calendar guides a new agency through these three steps.

Forgotten password: an admin makes a new access link for that person. Leaving staff: an admin removes their access, which signs them out at once. Viewly refuses to remove an agent who still has upcoming viewings, so no viewing is left without an agent. Changing your password signs you out on every other device.

## How it works

```mermaid
flowchart LR
  B[Browser: calendar, applicant page] ==>|JSON over HTTPS, session cookie| A[Next.js API]
  A ==>|every request as app_user, inside a transaction with agency, user and role set| P[(Postgres)]
  P ==> R[Row Level Security: own agency, own role]
  P ==> X[Exclusion constraint: one agent, one time]
  P ==> T[Triggers: audit log]
```

* **One app.** Next.js 16 with TypeScript and Tailwind. Screens in `src/app`, all API routes in `src/app/api/[...path]/route.ts`, business rules in `src/lib/core.ts`, the whole database in `src/lib/schema.ts`.
* **The database is the referee.** The app never queries as the owner. Each request runs as `app_user`, a role with only the column grants it needs, inside a transaction that sets the agency, user and role. Postgres Row Level Security then decides which rows exist for that person.
* **Live database.** Neon Postgres in London for the live site, Postgres 17 in Docker, and PGlite (the same Postgres engine, embedded) for tests and quick local runs.

## The 8 required parts, and where each lives

1. **Three roles.** Admin sees the whole agency. Agent sees and books their own diary. Landlord can only look, and only at viewings at their own properties. Enforced by RLS policies in `schema.ts`, not only by hiding buttons.
2. **Many agencies, fully separated.** Every table carries `agency_id` and every policy checks it. Asking for Agency B's viewing by its exact ID while signed in to Agency A returns "not found", and the tests prove it with raw SQL too.
3. **Calendar.** Day view (a column per agent) and week view, on a real time grid. Click an empty time to book, drag a viewing to move it, open it to move or cancel. On phones the week becomes a list. Other screens update within 3 seconds without a refresh.
4. **Smart suggestions.** Pick a property and a day, get the best 3 options. Each option respects the agent's working hours, the 30 minute viewing, and travel time from the previous viewing (straight line distance at 20 km/h for London traffic, plus 10 minutes to park and walk). Ranked by least travel, least idle time and lightest diary.
5. **Zero double bookings.** A Postgres exclusion constraint (`no_double_booking`) refuses any two active viewings for one agent that overlap in time. It holds under simultaneous requests because Postgres checks it, not the app. The loser gets a clear message.
6. **Magic link for the applicant.** A signed link (HMAC) for one viewing only. It lets the applicant confirm, change or cancel, and nothing else. It expires after 7 days, and making a new link switches the old one off. An edited link fails.
7. **Audit log.** Database triggers record every booking, move, confirmation, cancellation, new link and team change, with who and when. The app role cannot write, edit or delete the log. Only admins can read it.
8. **One command.** `docker compose up`, as above.

## Your dashboard is safe

* **Passwords:** stored with scrypt and a salt.
* **Sign in limits:** 8 wrong passwords per account, or 32 per network, lock sign in for 15 minutes, and an unknown email takes the same time as a known one. Sign up is limited to 5 new agencies per network per hour.
* **Sessions:** kept in an HttpOnly, SameSite cookie (`__Host-` on HTTPS) for 8 hours. Each session carries a version number, so a new password or removed access ends it at once.
* **Requests:** writes must be JSON from our own site, which blocks cross site form posts. Bodies are capped at 8 KB. Every input is checked on the server.
* **Headers:** a Content Security Policy, no framing, no referrer, and no caching of API answers.
* **Least privilege:** the app role cannot read password hashes, change a user's role, move a viewing to another agency, or touch the audit log. For the hosted database we also locked out every other role a data API could use.
* **Time:** stored as UTC and shown as UK time, so clock changes never shift a viewing.

## Tests

```
npm test        # 14 rule tests on embedded Postgres
npm run e2e     # 14 browser tests in Chrome, desktop and phone sizes
```

Set `TEST_DATABASE_URL` to a Postgres server to run the rule tests on real Postgres. Each run creates and drops its own database, and the double booking test then uses 20 real connections at the same moment.

The rule tests cover:
* 20 simultaneous bookings, of which exactly one wins
* agency separation (including raw SQL)
* roles and least privilege
* the audit log
* magic links (edited, expired, wrong purpose, replaced)
* the UK clock change, working hours and the past
* suggestions and sign in limits
* sign up, team links, removing access, and password changes

The browser tests cover:
* the landing page sideways scroll, on desktop and on a phone
* sign in errors, and booking from a suggestion
* live updates between two windows, and moving and cancelling with audit entries
* the applicant confirming, and a new link switching off the old one
* the agent and landlord limits, and attacks with another agency's IDs and cross site requests
* 20 parallel HTTP bookings
* the clock change day, and adding a property by postcode
* a brand new agency from sign up to first booking
* a password change signing out another device

GitHub Actions runs all of this on every push, plus `docker compose up` with a health check (`.github/workflows/ci.yml`).

## What broke and why

* **The first live version kept its data inside each server.** It used embedded PGlite on Vercel, and every serverless instance got its own copy. Two people could see different calendars. We moved the live site to Neon Postgres, so there is one database for everyone.
* **Styles vanished in production once.** Rewriting `next.config.ts` removed the Tailwind loader. We put it back and now check the built site, not only the dev server.
* **Buttons meant for phones showed on desktop.** Our own `.btn` and `.card` classes sat outside Tailwind's layers, so they beat utilities such as `hidden` and `sm:hidden`. A browser test caught two "Book viewing" buttons on desktop. We moved the classes into `@layer components`.
* **Screen readers heard one long word in the main heading.** The animated words had no real spaces between them. A browser test caught it. Each word is now followed by a real space.
* **Docker would not start on this Windows machine.** Hardware virtualization (SVM) was off in the BIOS, and WSL needed two restarts. The Postgres container also stopped whenever WSL went idle.
* **Live updates poll every 3 seconds instead of using websockets.** Vercel serverless functions do not keep connections open, and polling with a change check is simple and reliable. Updates also come at once when a tab becomes visible again or the network returns.
* **No emails are sent automatically.** There is no email service yet, so the applicant link and team access links are copied, or opened in your own email app with the text ready. For the same reason, new sign up emails are not verified.
* **Known limits.** Working hours are the same every day (no days off yet), all times are UK time, and the commit history was squeezed into one day.

## How AI was used

The owner directed the work and set the rules: plain language, safety first, verify everything. Claude Code (Anthropic) wrote most of the code, tests and documents, and checked every screen in a real browser. Nothing is assumed to work until a test or a browser check shows it.
