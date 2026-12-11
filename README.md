# Viewly: The Viewing Scheduler

Agencies book property viewings. No double bookings, no data leaking between agencies, and the calendar updates live on every screen.

**Live:** https://viewly-scheduler.vercel.app

## One command to run

```bash
docker compose up        # http://localhost:3000, demo data for two agencies
```
Without Docker: `npm install && npm run dev`. Tests: `npm test`.

## Demo logins (password for everyone: `viewly-demo`)

| Role | Northgate Lettings | Riverside Homes |
|---|---|---|
| Agency Admin | admin@northgate.test | admin@riverside.test |
| Agent | agent1@northgate.test, agent2@northgate.test | agent1@riverside.test, agent2@riverside.test |
| Landlord (read-only) | landlord@northgate.test | landlord@riverside.test |

## How it fits together

```
Browser (Next.js pages: landing, calendar, /v/<token> applicant page)
   │  fetch + HttpOnly signed session cookie; poll every 2.5s for live updates
   ▼
Next.js API (/api/[...path])  ── verifies the session or the magic-link token
   │  every query runs in a transaction: SET LOCAL ROLE app_user + app.agency_id/user_id/role
   ▼
Postgres (PGlite)
   • Row Level Security on every table → Agency A can never see Agency B
   • EXCLUDE USING gist (agent_id =, tstzrange &&) → no double bookings, ever
   • AFTER INSERT/UPDATE trigger → audit_log (who, what, when)
   • timestamptz (UTC) storage, Europe/London display
```

## Where each part lives
- Roles + tenant separation: `src/lib/schema.ts` (RLS policies), `src/lib/db.ts` (`withCtx`).
- Calendar (day/week, create/move/cancel, live): `src/app/app/page.tsx`.
- Smart suggestions (working hours, 30 min, travel gap from haversine distance): `suggest()` in `src/lib/core.ts`.
- Zero double bookings: `no_double_booking` constraint + `tests/safety.test.ts` (20 parallel requests → exactly 1 wins).
- Magic link: HMAC-signed token bound to one viewing, `purpose: "applicant"`, expires at the viewing start (max 14 days). RLS role `applicant` can only see/update that one row.
- Audit log: DB trigger, admin-only tab.

## Tests (`npm test`)
20-requests-one-slot, data separation by ID, wrong role (landlord move, agent reading another agent's diary), edited/expired/wrong-purpose magic links, UK clock change (both 2027 DST days).

## What broke and why (honest notes)
- **No Docker on the build machine.** The Dockerfile and compose file were written but never run here. I picked PGlite (real Postgres in WASM, embedded) so there is no separate DB container that could fail to start.
- **Vercel uses an in-memory database per server instance.** There was no time to set up hosted Postgres, so production re-seeds when an instance cold-starts, and two instances don't share data. The fix is to point the same SQL at Supabase/Neon. The schema is plain Postgres and doesn't need changes.
- **Live updates use polling (2.5s), not websockets.** Serverless instances can't share a pub/sub channel without extra infrastructure. Polling is simple and works anywhere.
- **PGlite runs one connection at a time,** so the 20 "simultaneous" requests queue up inside the engine. The guarantee comes from the exclusion constraint, which also holds under true parallelism on a multi-connection Postgres.
- **Built in ~35 minutes:** move is done with date/time inputs, not drag-and-drop. Applicant emails aren't sent; the link is copied for the agent to share.

## How AI was used
Built with Claude Code (Opus 5.5): it analysed the challenge PDF and the Jev's Playground UI with Claude-in-Chrome, rewrote the roadmap (`docs/Roadmap.md`), then wrote the schema, API, UI and tests and deployed with the Vercel CLI.
