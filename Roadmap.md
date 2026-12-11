# Roadmap: Viewly, the Viewing Scheduler

A web app where letting agencies book property viewings. No double bookings, no data leaking between agencies, and a calendar that updates live on every screen.
Sources: `Full stack challenge.pdf` (the task) and `Propily Build Week Internal Challenge (1).pdf` (the week and the judging). Working rules for every session are in `CLAUDE.md`. Status and where to resume are in `progress.md`.

## The 8 required parts

1. Three roles: Agency Admin (whole agency), Agent (own diary), Landlord (read only, own properties).
2. Many agencies fully separated, enforced by the database (Row Level Security).
3. Calendar: day and week view; create, move, cancel; live updates in other windows without a refresh.
4. Smart suggestions: property and day in, best 3 agent and time options out; working hours, 30 minute viewing, travel gap from distance.
5. Zero double bookings: database constraint; a test fires 20 requests at one slot and exactly one wins.
6. Magic link for the applicant: signed, expires, one viewing only, confirm, reschedule or cancel.
7. Audit log: admins see who changed what and when.
8. One command to run: `docker compose up` with demo data for two agencies.

Attacks to survive: the data peek, the double click, the UK clock change, the stolen or edited link, the wrong role, the small screen. Judges also test with new data.

## Phase 1: first version (done, 11 Dec)

1. Analyse both PDFs and Jev's Playground. Done.
2. Next.js app with all 8 parts, deployed to Vercel. Done.
3. Landing page with scroll driven motion. Done.

## Phase 2: hardening and production readiness (owner's brief of 11 Dec)

The owner asked for a complete, robust, secure and impressive result, checked by real tests. Each step below comes from that brief.

1. **Machine setup.** WSL (Ubuntu) and Docker Engine inside it, so `docker compose up` truly runs here. Done.
2. **Real Postgres everywhere it matters.** `pg` driver for Docker and production, PGlite only for quick local runs and tests. Live database on Neon (London) through the Vercel marketplace. Done.
3. **Security review as a senior security analyst.** Least privilege column grants, audit log the app cannot edit, sign in and sign up limits, same site check on every write, security headers, input limits, working hours and past time checks on the server, replaceable magic links, data API lockdown. Done, covered by tests.
4. **New data and real agencies.** Admins add properties by postcode. Agencies sign up, add their team with one time access links, reset forgotten passwords, remove access, change passwords. Sessions end when the password changes or access is removed. Done, covered by tests.
5. **Calendar a professional would use.** Time grid for day and week, drag to move on desktop, list view on phones, setup guide for a new agency, clear messages. Done.
6. **Writing.** Plain, human, precise language everywhere. No emojis, no hyphens, no italics, no vague lines (use "Your dashboard is safe"). Done, swept.
7. **Mobile.** Every screen works on a phone, including the landing page sideways scroll. Done, checked with phone screenshots and a phone browser test.
8. **Tests.** 14 rule tests (embedded and real Postgres), 14 browser tests (desktop and phone), GitHub Actions also runs `docker compose up`. Done.
9. **Browser checks with Claude in Chrome (owner PC only).** New agency flow checked on the local copy; production smoke checked. Done.
10. **README.** Laws link at the top, one command start, demo logins, diagram, honest "what broke and why". Done.
11. **YAGNI and KISS throughout.** No feature or layer that the brief does not need.
