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

## In progress: production readiness (owner's request, 11 Dec)
1. Create an agency (sign up) with its first admin. Rate limited.
2. Team screen for admins: add agent, landlord or admin; one time "set your password" link; new link for a forgotten password; change working hours; remove or restore access (blocked while the person has upcoming viewings).
3. Change password. Sessions end at once when the password changes or access is removed (token version in the session).
4. Team changes in the audit log. Empty states that guide a brand new agency.
5. Unit tests for all of the above, then Playwright end to end (`e2e/app.spec.ts`, written, not run yet).

## Next
6. CI workflow (unit tests, build, e2e, docker compose health check). Run `docker compose up` in WSL.
7. Deploy, then check every screen in Chrome (owner PC only) on desktop and phone sizes.
8. README rewrite: laws link at top, one command start, demo logins, diagram, what broke and why. Sweep for hyphens, emojis and italics.

## Background processes started by Claude (this session)
- `wsl -d Ubuntu -u root -- sleep infinity`: keeps WSL awake so the Docker Postgres container (port 5433) keeps running.
- `next start -p 3100` against Docker database `viewly_app`: local copy for checks. Restart after each build.
