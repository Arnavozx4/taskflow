# Same-origin API

Prefix every route with /api. Send JSON, a matching Origin and the session cookie on mutations. Sign-in and registration issue the cookie. Errors use `{"error":"message"}`. Responses are private and marked no-store.

| Method | Path | Request | Success |
| --- | --- | --- | --- |
| POST | /register | username, password | 200 username and session |
| POST | /login | username, password | 200 username and session |
| GET | /session | optional cookie | 200 with user set to null or a username object |
| GET | /me | cookie | 200 username |
| POST | /logout | {} | 200 ok, cookie revoked |
| GET | /reminders | session cookie | 200 open timed tasks from 24 hours ago through the next 25 hours, independent of list filters |
| GET | /tasks | query below | 200 counts and items |
| POST | /tasks | task | 201 saved task |
| PUT | /tasks/:id | task plus current version | 200 replacement task |
| DELETE | /tasks/:id | current version in JSON object | 200 removed task |

Example task replacement body

```json
{"title":"Review release notes","notes":"Check upgrade instructions","priority":"High","deadline":"2027-03-04","done":false,"version":1}
```

Omit version on create. Never submit id, created_at or owner. Task title is trimmed and required (1–160), notes default to empty (up to 4000), done defaults to false. Required priority is High, Medium or Low. Required deadline is a valid YYYY-MM-DD or null. PUT replaces the record, so submit notes and done to preserve their current values. Mutation responses include id and version. Delete sends only `{"version":1}`.

Example list request

```http
GET /api/tasks?today=2027-03-04&status=Open&priority=High&q=review&sort=new&priorityOrder=high&page=1
```

- today is required and comes from the browser's local calendar. Today, Upcoming and Overdue only include unfinished tasks. Other status values are All (default), Open and Completed.
- q is a literal case-insensitive substring of the combined title and notes, up to 160 characters. Omit priority for all priorities.
- The UI sends sort=new (newest first) or sort=old (oldest first). The Deadline arrow sends asc (earliest first) or desc (latest first). Both keep undated tasks last. Date-only tasks sort as end of day. The API defaults to asc when sort is omitted. Optional priorityOrder=high or priorityOrder=low sorts by priority first, then the selected order. UUID breaks ties. Page numbers start at 1 with 20 rows per page.
- The response includes total, completed, today, overdue and upcoming for the account, matches for the filtered list and items for this page. Listed tasks also include created_at.
- 400 indicates invalid input, 401 missing/expired session or bad login, 403 origin or media-type rejection, 409 unavailable username or stale/unavailable task, 413 oversize, 429 throttled, 500 internal failure and 503 busy authentication workers.

## Data model

Each user has one unique normalized username and a salted password hash. Sessions store a digest primary key and expiry. Each task has a UUID, owner foreign key, title, notes, date, priority, boolean completion flag, version and timestamps. Deleting a user cascades to their sessions and tasks. Indexes cover owner with deadline and ID, owner with completion status, and session expiry. The summary and page use a single PostgreSQL statement for a consistent snapshot. Deep offsets and substring matching can become expensive. Measure with EXPLAIN ANALYZE on representative data before introducing cursor pagination or trigram search.

Usernames are case-insensitive. Use 3–30 ASCII letters, numbers, periods, underscores or hyphens. Registration creates a session immediately. An existing username returns 409.

For a timed task send deadline and due_at, an ISO 8601 timestamp with an explicit offset or Z. Send due_at as null to remove the time. Omitting due_at on an update keeps the time when the date is unchanged. Pass the browser IANA time zone in the zone query field for local-day grouping (UTC by default). Overdue timed tasks leave Today at the deadline. Only open timed tasks generate alerts.
