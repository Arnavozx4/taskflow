# Verification record

Tested on Windows with Node 24.19.0, temporary PostgreSQL 19 binaries from @embedded-postgres/windows-x64 (beta package), and installed Chrome 158 through Playwright. The tests use a separate PostgreSQL schema and random credentials. The project ships without seed users or tasks.

| Check | Observed outcome |
| --- | --- |
| npm run build | Succeeded. React assets built successfully. |
| Migration | Applied successfully to a local PostgreSQL database and fresh test schemas. |
| Startup | The server entry point returned 200 for the page, stylesheet and script and 401 for anonymous GET /api/me. |
| Node test runner with browser enabled | 17 passes including the parent suite, 0 failures, 0 skipped. |
| npm audit | 0 known vulnerabilities reported for the installed dependency tree at review time. |

The suite exercises validation, cross-origin rejection, cookie attributes, CSP, authentication throttling, invalid login, session revocation and expiry, cross-account access, stale version conflicts, literal substring matching, priority filtering, deadline ordering, an empty second page and task mutations. It opens an account in Chrome, creates a long title, filters, edits, completes, reloads, searches, deletes and signs out. It checks document width at 320, 375, 768 and 1366 CSS pixels.

Visual review caught a clipped priority label at 375px despite a passing document width check. The toolbar now uses a two-column mobile grid. Regression assertions check that the filters share a row and have room at both phone widths. The bundled icon library was also reduced by enabling tree shaking for its ES modules.

Not verified here are Docker image execution, remote TLS and proxy configuration, a hosted deployment, assistive technologies, real mobile hardware, Safari, Firefox, load capacity, backups and recovery. Repeat the suite against the chosen production PostgreSQL release before launch. The audit covers published dependency advisories only.

Registration tests cover username format, case-insensitive uniqueness, repeat sign-in, password rules and legacy account migration.

The browser test advances a simulated clock through the 24-hour and 1-hour reminders and the deadline. It checks alarm oscillator starts, dismissal, and calendar download. Database tests cover time zone conversion, ordering, completion and overdue transitions. Physical speaker volume and operating-system notification delivery are not verified.

Sort tests cover priority in both directions, newest and oldest creation order, filter combinations and page boundaries across 24 test tasks. Browser tests exercise both arrow controls and the creation-order menu.

Deadline ordering is tested in both directions across two pages with 21 dated tasks and two undated tasks. Same-day timed tasks also reverse order.
