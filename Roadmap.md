# What we are building

### Name: Viewly — The Viewing Scheduler

A web app where letting agencies book property viewings. No double bookings, no data leaking between agencies, and the calendar updates live on every screen. (Source: `Full stack challenge.pdf`, Propily Build Week, Challenge 2.)

## Rules (carried over from the original roadmap)

- **R0 Simple:** YAGNI, no over-engineering.
- **R1 Clarity:** docs short and precise; `progress.md` says where to resume.
- **R2 Verify in browser:** use Claude-in-Chrome to check localhost and the deploy.
- **R3 UI:** inspired by Jev's Playground (https://letsplaywithjev.vercel.app): warm cream background, Plus Jakarta Sans 800 headings, Nunito body, rust pill buttons, floating pill nav, soft blurred blobs. No italics, no gradient text, no rainbow gradients.
- **R4 Security first:** tenant separation enforced by the database (Postgres Row Level Security), sessions in HttpOnly signed cookies, never secrets in localStorage.
- **R5 Real, not fake:** synthetic demo data only (two agencies), but every feature works for real.
- **R6 Deploy** on Vercel; source on GitHub.

## Requirements (the 8 parts)

1. Three roles: Agency Admin (whole agency), Agent (own diary), Landlord (read-only, own properties).
2. Many agencies fully separated, enforced in the DB (RLS on `agency_id`).
3. Calendar: day + week view; create, move, cancel; live updates in other windows without refresh.
4. Smart suggestions: property + day -> best 3 agent/time options; respects working hours, 30 min viewing, travel gap from distance between properties.
5. Zero double bookings: DB exclusion constraint on (agent, time range); test fires 20 parallel requests at one slot, exactly one wins.
6. Magic link for applicant: signed, expiring token scoped to one viewing; confirm / reschedule / cancel only.
7. Audit log: admins see who changed what and when.
8. One command to run: `docker compose up` with demo data for two agencies.

Attacks to survive: data peek (foreign IDs), double click, UK clock change (store UTC `timestamptz`, render in `Europe/London`), stolen/edited link, wrong role, small screen.

## Steps (compressed for a 35-minute build)

1. Analyze the challenge PDF + Jev's Playground UI. ✅
2. Rewrite this roadmap for this project. ✅
3. Scaffold Next.js + TypeScript; Postgres schema (RLS, exclusion constraint, audit trigger), seed for two agencies.
4. API routes: login (demo users), viewings CRUD, suggestions, magic link, audit.
5. UI: landing page (Jev-style, scroll reveal animations), app calendar (day/week), mobile-friendly.
6. Tests: 20-parallel-bookings test and data separation test.
7. Docker compose + README (one-command start, demo logins, diagram, "what broke and why").
8. Push to GitHub and deploy on Vercel; verify with Claude-in-Chrome.
