# Progress

## Done
- Challenge analysed, roadmap rewritten (`Roadmap.md`), `CLAUDE.md` written at the project root.
- Next.js app with all 8 parts in a first version, deployed to https://viewly-scheduler.vercel.app (embedded PGlite per server instance).
- Landing page with scroll driven motion (pinned sideways feature track, scrubbed steps, route drawing, outline band, zoom, counters).
- 5 database rule tests pass (`npm test`).

## Decisions from the owner (11 Dec)
- Live database: **Neon via the Vercel marketplace**.
- WSL: install now and restart Windows, then install Docker Engine inside WSL Ubuntu.

## Where to resume (hardening phase)
1. After the restart: finish WSL (Ubuntu), install Docker Engine inside it as root, run `docker compose up` from `app/`.
2. Add `pg` adapter (DATABASE_URL) next to PGlite; Postgres service in docker compose; migrate and seed script.
3. Security hardening: column level grants, audit table write protected, login rate limit, Origin check, security headers, input limits, working hours and past time checks, magic link versioning.
4. Admin can add properties (postcode lookup) so judges can test with new data.
5. Calendar time grid (day and week), mobile layout; landing copy rewrite (plain language, no emojis, hyphens or italics), sideways scroll on mobile.
6. Tests: API test with 20 real HTTP requests, Playwright end to end, CI workflow.
7. Neon via Vercel, redeploy, verify everything in Chrome on desktop and mobile sizes.
8. README: laws of software engineering at top, one command start, demo logins, diagram, what broke and why.

## WSL status (11 Dec)
- `wsl --install` and the Virtual Machine Platform feature were enabled (admin prompts accepted). A Windows restart is pending.
- The CPU reports `VirtualizationFirmwareEnabled: False`. WSL2 and Docker need **SVM Mode** turned on in the BIOS (AMD Ryzen 5 3600).
- After the restart: `wsl --install -d Ubuntu --no-launch`, then `wsl -d Ubuntu -u root` to install Docker Engine, then `docker compose up` from the repo root.
