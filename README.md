# Taskflow

**[Open the live app ↗](https://taskflow-arnavo.vercel.app)** · [Quick start](#quick-start) · [Architecture](#architecture) · [API](docs/API.md) · [Security](SECURITY.md)

Taskflow is a personal task manager built with **React, Express, Node.js and PostgreSQL**. Plan your day, find overdue work and track completion across devices. Each account has its own workspace.

[![Taskflow desktop workspace showing seven tasks, priority labels, deadlines and overall progress](docs/workspace.png)](https://taskflow-arnavo.vercel.app)

## Try it

1. [Create an account](https://taskflow-arnavo.vercel.app) with a unique username and password. No email is required. Save your credentials securely because password recovery is unavailable.
2. Create a task with a deadline and priority. Open **Today**, **Upcoming** or **Overdue** to see where it belongs.
3. Search by title or notes, filter by priority and toggle the arrow beside **All priorities** to switch between high and low priority first. Use **Newest task** or **Oldest task** and the adjacent arrow to sort by creation time. Click the arrow beside **Deadline** to switch between nearest and farthest first. Undated tasks stay at the bottom in both directions. Check a task off to update your progress, or select its title to edit it.

The live app stores changes in PostgreSQL. Screenshots use temporary demonstration records. New accounts start with an empty list.

## Deadline reminders

Choose a date and optional local time in **New task** or **Edit task**. Unfinished timed tasks trigger in-app reminders 24 hours and 1 hour before they are due, followed by a dismissible alarm at the deadline. A task added inside a reminder window shows the time remaining. Date-only tasks keep their original calendar behavior.

Use the bell to test the sound, mute alarms or opt in to desktop notifications. Keep the page open and interact with it to enable sound. Browsers may suspend background tabs or block notifications. For reminders outside the browser, reopen a saved timed task and choose **Export to calendar (.ics)**. The exported file contains three display alerts. Calendar apps vary in their support for imported reminders. The export is a snapshot, so update your calendar separately after changes.

## Screenshots

<table>
  <tr>
    <th width="68%">Task editor</th>
    <th width="32%">Mobile workspace</th>
  </tr>
  <tr>
    <td align="center" valign="top">
      <img src="docs/editor.png" alt="Editing a task, its notes, deadline, priority and completion status" width="100%">
      <br><br>
      <b>Sign in</b><br><br>
      <img src="docs/sign-in.png" alt="Username and password sign-in screen" width="100%">
    </td>
    <td align="center" valign="top">
      <img src="docs/mobile.png" alt="Mobile layout with search, filters and task completion controls" width="100%">
    </td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
  Browser["React in the browser"] -->|HTML, JS and CSS| CDN["Vercel CDN"]
  Browser -->|Same-origin JSON| API["Express on Node.js 24"]
  API --> Guard["Origin checks, validation and rate limits"]
  Guard --> Auth["Session lookup"]
  Auth --> Tasks["Owner-scoped task queries"]
  Tasks --> DB[("Neon PostgreSQL")]
  Auth --> DB
```

| Engineering decision | Behavior |
| --- | --- |
| Optimistic concurrency | Updates and deletes match the account, task ID and version in a single SQL statement. A stale tab receives HTTP 409 instead of silently replacing a newer edit. |
| Calendar deadlines | Date-only tasks use PostgreSQL DATE. Timed tasks also store a TIMESTAMPTZ instant and display it in the viewer’s local time zone. |
| Consistent search results | One database statement returns a page of 20 tasks, the filtered count and overall progress. UUIDs break sorting ties and undated tasks appear last in deadline order. |
| Account isolation | The server derives ownership from a revocable session. Client requests cannot specify another owner. Passwords use salted scrypt hashes and the database stores session token digests. |
| Responsive search | React debounces keystrokes and cancels superseded requests so a slow response cannot replace newer results. |

See the [database schema](server/schema.sql), [request and response examples](docs/API.md) and [security model](SECURITY.md). Rate limits are per process. A multi-instance deployment needs shared counters for consistent enforcement.

## Quick start

Install Node.js 24 with npm and a running PostgreSQL server. Clone this repository and run the following commands from its root.

### 1. Create the databases

Open `psql` as a local database administrator. The password command prompts for a new password.

```sql
CREATE ROLE taskflow LOGIN;
\password taskflow
CREATE DATABASE taskflow OWNER taskflow;
CREATE DATABASE taskflow_test OWNER taskflow;
```

### 2. Configure the environment

Copy [`.env.example`](.env.example) to `.env`. Use `cp .env.example .env` in a Unix shell or `Copy-Item .env.example .env` in PowerShell.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Local PostgreSQL connection string. Replace the sample password and URL-encode any reserved characters. |
| `APP_ORIGIN` | Exact browser origin without a trailing slash. Use `http://localhost:3000` locally. |
| `PORT` | Local HTTP port, defaulting to 3000. |
| `TEST_DATABASE_URL` | Separate disposable database for integration tests. Uncomment the example and set its password. |

### 3. Build and run

```sh
npm ci
npm run migrate
npm run build
npm start
```

Visit [localhost:3000](http://localhost:3000). Rebuild after client changes and restart after server changes.

## Testing

```sh
npm test
npm audit
```

The Node test runner exercises validation, session expiry, cross-account isolation, search, sorting, edit conflicts and migration behavior. It creates a temporary schema in the test database and uses port 35192 on loopback.

To include the Playwright browser workflow, build the app first and install Chromium with `npx playwright install chromium`. Run `BROWSER_TEST=1 npm test` on macOS or Linux. On Windows PowerShell, run `$env:BROWSER_TEST='1'` followed by `npm test`. Set `CHROME=1` to use an installed Chrome browser instead.

[Read the verification record and remaining test gaps](docs/QA.md).

## Deployment

The [live deployment](https://taskflow-arnavo.vercel.app) runs on Vercel with Neon PostgreSQL. To deploy your own instance, select the Express preset on Vercel, connect a dedicated PostgreSQL database and configure production secrets in the hosting dashboard.

- [The Vercel build](vercel-build.js) generates static assets and runs the transactional schema migration in production. It uses `DATABASE_URL_UNPOOLED` for migration when available and `DATABASE_URL` for runtime queries.
- [The serverless entry point](index.js) uses the production domain for origin checks. Set `APP_ORIGIN` to the exact HTTPS origin if you use another canonical domain.
- For self-hosting, [the local entry point](server/index.js) serves both the built React app and API. Run the migration separately, set `NODE_ENV=production` and put the service behind HTTPS. A [Dockerfile](Dockerfile) is included.

Keep database credentials and local environment files out of version control. Review [operational limits and security guidance](SECURITY.md) before opening registration.
