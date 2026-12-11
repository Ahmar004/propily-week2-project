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

## Phase 2: hardening (in progress, owner's brief of 11 Dec)

The owner asked for a complete, robust, secure and impressive result, checked by real tests. Each step below comes from that brief.

1. **Machine setup.** Install WSL (Ubuntu) and Docker Engine inside it, so `docker compose up` truly runs here. Done.
2. **Real Postgres everywhere it matters.** `pg` driver for Docker and production, embedded PGlite only for quick local runs and tests. Live database on Neon through the Vercel marketplace (owner's choice). Driver done; Neon pending.
3. **Security review as a senior security analyst.** Least privilege column grants, audit log the app cannot edit, login rate limit, same site check on every write, security headers, input limits, working hours and past time checks on the server, replaceable magic links. Done in code, covered by tests.
4. **New data.** Admins can add properties by postcode, so judges can test with their own data. Done in the API; screen in progress.
5. **Calendar a professional would use.** Time grid for day and week, drag to move on desktop, list view on phones, clear messages when something fails. In progress.
6. **Writing.** Plain, human, precise language everywhere. No emojis, no hyphens, no italics, no vague lines such as "Built to be attacked" (use "Your dashboard is safe"). In progress.
7. **Mobile.** Every screen works on a phone, and the landing page sideways scroll also works on a phone. In progress.
8. **Tests.** Unit and database rule tests (done, 11 passing on PGlite and on real Postgres), API tests with 20 real HTTP requests, Playwright end to end tests for every workflow, a GitHub Actions workflow that also runs `docker compose up`. In progress.
9. **Browser checks with Claude in Chrome.** Every workflow, popup and screen, on desktop and phone sizes, on localhost and on the live site. Pending.
10. **README.** Link to https://lawsofsoftwareengineering.com/ at the top with the laws we adopted, one command start, demo logins, a diagram, honest "what broke and why". Pending.
11. **YAGNI and KISS throughout.** No feature or layer that the brief does not need.
