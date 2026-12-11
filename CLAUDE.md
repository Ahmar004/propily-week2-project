# CLAUDE.md

> **Claude in Chrome is enabled.** Use it whenever it helps: to check the live site, debug with console and network logs, test every workflow on desktop and phone sizes, and set up external services.
>
> **Only on the owner's own PC.** Other people's devices are connected to the same account. Use only the Chrome whose deviceId is saved in `~/.claude/chrome-allowed-device.json`; a guard hook blocks every other device and blocks `switch_browser`. Never choose a browser by its "Browser 1/2/3" name, never guess. If the saved device is not connected, stop and ask the owner.

Guidance for anyone (human or AI) working on this repo. Read this and `Roadmap.md` before changing anything.

## What we are building

**Viewly**, the Viewing Scheduler for the Propily Build Week, Full Stack Track (Mon 7 Dec to Fri 11 Dec 2026).
Agencies book property viewings. No double bookings, no data leaking between agencies, and a calendar that updates live on every screen.

- Live: https://viewly-scheduler.vercel.app
- Repo: https://github.com/Ahmar004/propily-week2-project (this folder is the repo root)
- Source briefs: `Full stack challenge.pdf` (the task) and `Propily Build Week Internal Challenge (1).pdf` (the week and judging)

## The 8 required parts

1. Three roles: Agency Admin (whole agency), Agent (own diary), Landlord (read only, own properties).
2. Many agencies, fully separated. The database enforces it (Postgres Row Level Security), not only the screen.
3. Calendar: day and week view. Create, move, cancel. A change in one window shows in another without a refresh.
4. Smart suggestions: pick a property and a day, get the best 3 agent and time options. Respect working hours, a 30 minute viewing, and a travel gap based on distance.
5. Zero double bookings, even with simultaneous clicks. An automated test fires 20 requests at one slot and exactly one wins.
6. Magic link for the applicant: no password, confirm, reschedule or cancel. It expires and works for nothing else.
7. Audit log: admins see who changed what, and when.
8. One command to run: `docker compose up` starts everything with demo data for two agencies.

## What the judges will try to break

The data peek (Agency B IDs while logged in as Agency A), the double click, the UK clock change, the stolen or edited link, the wrong role, the small screen. They also test with **new data**, not only the demo data.

## What to submit

GitHub link, README (one command start, demo logins for each role, a short diagram), automated tests (including the 20 request test and a data separation test), a half page "what broke and why", a 5 minute demo.
Scoring: features 35, safe under attack 25, engineering 15, ease of use 15, demo 10. "Small and solid beats big and broken."

## Rules from the owner (must follow)

- **Writing:** simple, human, precise language for real people. No vague marketing lines (for example "Built to be attacked" is banned; say "Your dashboard is safe" instead).
- **No emojis, no hyphens, no italics** in UI copy, docs or code comments. Use plain words ("read only", "30 minute", "sign in"). Unavoidable syntax (CSS class names, package names, ISO dates, the minus operator) is the only exception.
- **UI:** inspired by Jev's Playground (https://letsplaywithjev.vercel.app): warm cream background, Plus Jakarta Sans 800 headings, Nunito body, rust pill buttons, floating pill nav, soft blurred blobs, scroll driven motion. No gradient text, no rainbow gradients, no yellowish glowing edges.
- **Mobile first class:** every screen must work and scale on a phone. The landing page sideways scroll must also work on mobile.
- **YAGNI and KISS:** no over engineering. Build the smallest thing that fully works.
- **Security:** think like a senior security analyst. Least privilege, validate every input on the server, never trust the client, never store secrets in localStorage, sessions in HttpOnly cookies.
- **Real, not fake:** synthetic demo data only, but every feature must truly work.
- **Verify, do not assume:** test every workflow, popup and screen in a real browser (Claude in Chrome) on desktop and mobile sizes, plus automated unit, API and end to end tests.
- **Be honest:** keep the README "what broke and why" section true.
- **README top:** link to https://lawsofsoftwareengineering.com/ (Dr Milan Milanovic) and list which laws we adopted.

## Engineering principles adopted (from Laws of Software Engineering)

Gall's Law (start simple, evolve), YAGNI, KISS, Murphy's Law (assume clashes and attacks will happen, enforce in the database), Postel's Law (strict output, forgiving input such as email case), Principle of Least Astonishment (clear messages, UK time everywhere), Testing Pyramid (many unit tests, fewer API tests, a few browser tests), Fallacies of Distributed Computing (the network is not reliable: live updates recover by themselves), DRY, Boy Scout Rule.

## Stack and layout

- Next.js 16 (App Router) + TypeScript + Tailwind 4, one app for UI and API (`src/app/api/[...path]/route.ts`).
- Postgres. `DATABASE_URL` set: real Postgres via `pg` (Docker, production). Not set: PGlite, embedded Postgres, for zero setup dev and tests.
- Schema, RLS policies, exclusion constraint and audit trigger: `src/lib/schema.ts`. Business rules: `src/lib/core.ts`. DB access: `src/lib/db.ts`.
- Tests: `npm test` (unit and database rules), `npm run e2e` (Playwright, browser and HTTP).

## Workflow

- Update `progress.md` after each piece of work: what is done, what is left, where to resume.
- Commit and push small steps to `main`. Deploy with `vercel deploy --prod` from the repo root.
- Windows machine: Bash (Git Bash) and PowerShell are available. Docker runs inside WSL.
