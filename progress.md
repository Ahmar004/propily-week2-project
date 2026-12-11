# Progress

## Done
- Challenge analysed, roadmap rewritten (`Roadmap.md`), `CLAUDE.md` at the project root.
- All 8 parts built and deployed to https://viewly-scheduler.vercel.app, now on a real Neon Postgres database (London region).
- Security hardening: column level grants, audit log the app cannot edit, login rate limit, same site check, security headers, input limits, working hours and past time checks, replaceable magic links, data API lockdown for hosted Postgres.
- Admins add properties by postcode. Calendar time grid (day and week, drag to move, phone list view).
- Landing page with scroll driven motion, plain copy, sideways scroll on phones too.
- WSL2 Ubuntu and Docker Engine installed. 11 database rule tests pass on PGlite and on real Postgres 17 in Docker.
- Chrome device guard: Claude in Chrome may only drive the owner's PC (saved deviceId, hook in user settings).

## Decisions from the owner (11 Dec)
- Live database: Neon via the Vercel marketplace.
- `/app` must be production grade for real agencies. Demo data may stay.

## Done: production readiness (owner's request, 11 Dec)
- Agency sign up (rate limited), Team screen with one time access links, password reset by admin, remove and restore access, password change, session versioning, team changes in the audit log, setup guide for a new agency.
- Fixed: component CSS outside Tailwind layers (responsive buttons), hero heading spaces, audit wording.
- 14 rule tests pass on PGlite and on Postgres 17. 14 Playwright tests pass (desktop and phone). Neon migrated. Deployed.
- CI workflow added (rule tests on both databases, build, e2e, docker compose health check). README rewritten.

- `docker compose up` verified in WSL (both containers healthy, demo sign in works). CI green on GitHub (rule tests on both databases, build, e2e, docker).
- Fixed: idle database connections closed by the server no longer crash the process (found by CI, matters on Neon).

## Next
- Optional: an email service to send applicant and access links automatically, and to verify sign up emails.
- Optional: days off for agents (working hours are the same every day today).

## Background processes started by Claude (this session)
- `wsl -d Ubuntu -u root -- sleep infinity`: keeps WSL awake so the Docker Postgres container (port 5433) keeps running.
- `next start -p 3100` against Docker database `viewly_app`: local copy for checks. Restart after each build.
- `docker compose up -d` in WSL: the one command stack on http://localhost:3000. Stop with `docker compose down` from the repo in WSL.
