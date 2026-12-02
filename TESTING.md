# Testing SNS Academy ERP

All commands run from `backend/` with the backend on port 5000 (and the frontend on 3001 for the browser flows). Every suite creates throw-away data prefixed `ZZ` and removes it.

| Check | Command | What it covers | Last result |
|---|---|---|---|
| Feature smoke test | `node --env-file=.env scripts/smoke-test.js` | Admin, teacher and pupil walk through enrolment, attendance, homework, timetable, chat, leaves, results, report cards, import/export | 147/147 |
| Marks workflow | `node --env-file=.env scripts/workflow-test.js` | Teacher limits, draft → submit → return → publish, parents see published only, subject and class group rules | 35/35 |
| Who can call what | `node scripts/rbac-test.js` | 23 routes against admin, teacher, pupil and no sign-in | 92/92 |
| Open routes | `node scripts/open-routes.js` | Calls all 60 GET routes without a token. Only `/health` may answer | pass |
| Load | `node scripts/load-test.js 30 10 3 30` | 30 pupils, 10 teachers, 3 office users for 30 s | 0 errors, see below |
| Latency probe | `node --env-file=.env scripts/latency-probe.js` | One user, key screens, plus database round trip | see below |
| Leftover scan | `node --env-file=.env scripts/leftovers.js` | Test rows left behind after any run | all zero |
| Browser flows | `_e2e/flow1..7.js`, `_e2e/crawl.js` (Playwright) | Admin console, results grid, timetable, staff, chat, login, marks workflow, every page for console errors | flow1 9/9, flow2 24/24, flow3 7/7, flow4 20/20, flow5 4/4, flow6 11/11, flow7 10/10, crawl 0 problems |

## Load test, 2026-11-30

Backend in dev mode on a laptop in India, database on Neon (US). One database round trip costs about 280 ms from there, which dominates every number below.

* 43 simultaneous users, about 13 requests/s, 0 errors out of 436 requests.
* Pupil screens: median 0.3 to 3.3 s, p95 3 to 5 s under that load. One user alone: 0.3 to 1.2 s.
* Teacher and office screens are the heaviest (p95 6 to 9 s under load, 1.2 to 2.7 s alone).
* Fixes made after the first run: attendance, teacher dashboard and the mark sheet run their independent queries together (attendance 3.3 s → 1.2 s, teacher dashboard 3.9 s → 1.7 s alone). The attendance screen no longer reads every attendance row ever recorded, only the last 90 days.
* Before go-live: run the backend in the same region as the Neon database. That removes most of the latency. Repeat this test there.

## Go-live checklist (from ERP and school-ERP guides) and where we stand

* Functional workflows end to end: covered by smoke, workflow and browser flows.
* Role-based access: covered by `rbac-test.js` and `open-routes.js`.
* Data accuracy: classes, sections, subjects, timetable come from the school's own files. Class teachers are set for Grade 1A only. 143 timetable periods have no teacher yet.
* Performance at peak concurrency: tested above on a remote database. Repeat in the real hosting region.
* Security: passwords hashed, every route needs sign-in except `/health`, parents can read only their own child. Still to do: HTTPS and secrets in the host's environment, and a rate-limit review of the login route.
* Backup and recovery: not tested. Turn on Neon point-in-time restore and do one restore drill.
* Device compatibility: Android app checked on one phone only. Check a small and an older phone.
* User acceptance: the school's staff should run the marks workflow, homework, attendance and chat with real timetables and sign off.

## Interface checks (run from `_e2e/`, outside the repo)

| Check | What it measures | Result, 2026-11-30 |
|---|---|---|
| `axe.js`, `axe2.js`, `axe3.js` | WCAG 2.1 A and AA with axe-core on all admin, teacher and parent screens | No unnamed buttons, selects or inputs. Remaining contrast findings are the sidebar helper text and the "Workspace" eyebrow, both from the Figma design |
| `ux-check.js` | Horizontal overflow at 390 and 820 px, tap targets, keyboard focus ring | No overflow on any screen. Parent portal has no tap target under 32 px. Admin tables on a phone still have 28 px icon buttons |
| `web-orange.js` and `meas.ps1` | Share of saturated orange pixels per screen | Web: 0.5 to 0.7% everywhere, 0% in the parent portal. Phone: 24 to 28% on the two home screens, under 1% on every other screen |

## Access by class, wing and substitution (2026-12-01)

| Check | Command | What it covers |
|---|---|---|
| Scope | `node --env-file=.env scripts/scope-test.js` | The office sees every class. A class teacher sees her class, a subject teacher the classes she takes, a wing coordinator every class of her wing. A pupil cannot read the list. Leave requests: only the wing coordinator or the office may answer. |
| Substitution | `node --env-file=.env scripts/cover-test.js` | A substitution shows in the class timetable, the substitute's own week and the pupils' timetable, and disappears when removed. |
| Clean up | `node --env-file=.env scripts/cleanup-zz.js` | Removes anything an interrupted run left behind (names starting "ZZ"). |

Test data named "ZZ ..." never sends a phone or browser alert outside production.

## Exam timetable

- `node --env-file=.env scripts/exam-schedule-test.js` (backend/): 19 checks. Validation, draft vs published visibility, who is notified, parent/teacher/office views. Uses the term "ZZ Test Exam" and removes it.
- Browser flow (builder, overlap check, save, publish, teacher read-only, remove): `_e2e/flow11.js`. Uses "ZZ" paper names so no real push is sent.
