import {
  calendar,
  instantFor,
  localInput,
  phase,
} from "../client/deadlines.js";
test("timed deadlines round trip and calendar reminders match the alert boundaries", () => {
  const instant = instantFor("2028-03-05", "12:30");
  assert.equal(localInput(instant), "2028-03-05T12:30");
  assert.equal(instantFor("2028-03-05", ""), null);
  const t = Date.parse(instant);
  for (const [ms, stage] of [
    [86400001, null],
    [86400000, "day"],
    [3600001, "day"],
    [3600000, "hour"],
    [1, "hour"],
    [0, "due"],
    [-86400001, null],
  ])
    assert.equal(phase(instant, t - ms), stage);
  const ics = calendar({
    id: "example",
    version: 2,
    title: "Review,plan;\nEND:VEVENT",
    due_at: instant,
  });
  assert.equal(ics.match(/BEGIN:VALARM/g).length, 3);
  assert.equal(ics.match(/\r\nEND:VEVENT/g).length, 1);
  for (const trigger of ["-PT24H", "-PT1H", "PT0S"])
    assert.ok(ics.includes("TRIGGER:" + trigger));
});
import { validPassword } from "../shared/password.js";
test("password requires 8 characters, uppercase, punctuation or symbol, digit and no whitespace", () => {
  for (const p of [
    "A1!abcd",
    "abcde1!x",
    "Abcdefg!",
    "Abcd1234",
    "Abcd 1!x",
    "Abcd1!x\t",
    "Abcd1!x\u00a0",
    "Abcd1!x\u200b",
    "A1!" + "a".repeat(126),
  ])
    assert.equal(validPassword(p), false);
  assert.ok(validPassword("Abcde1!x"));
  assert.ok(validPassword("ABCDEFG1#"));
});
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { createApp, task } from "../server/app.js";
const base = {
  title: "Review notes",
  deadline: "2028-02-29",
  priority: "High",
};
test("validation enforces dates, title, priority and ownership boundary", () => {
  for (const patch of [
    { deadline: "2027-02-29" },
    { title: "  " },
    { priority: "Urgent" },
    { owner: randomUUID() },
    { title: "x".repeat(161) },
  ])
    assert.equal(task.safeParse({ ...base, ...patch }).success, false);
  assert.ok(task.safeParse(base).success);
});
test("PostgreSQL API and browser suite", async (t) => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Set TEST_DATABASE_URL to a disposable PostgreSQL database");
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const db = new pg.Pool({
    connectionString: url,
    options: "-c search_path=" + schema,
  });
  await db.query("CREATE SCHEMA " + schema);
  t.after(async () => {
    try {
      await db.query("DROP SCHEMA " + schema + " CASCADE");
    } finally {
      await db.end();
    }
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  await t.test(
    "migration preserves task ownership and password hashes and resolves duplicate prefixes",
    async () => {
      const client = await db.connect();
      try {
        const legacy = "legacy_" + randomUUID().replaceAll("-", "");
        await client.query("CREATE SCHEMA " + legacy);
        try {
          await client.query("SET search_path=" + legacy);
          await client.query(
            "CREATE TABLE users(id uuid primary key default gen_random_uuid(),email text unique not null,password_hash text not null,created_at timestamptz default now()); INSERT INTO users(email,password_hash) VALUES ('alex@example.org','one'),('alex@example.net','two')",
          );
          const schemaSql = await readFile(
            new URL("../server/schema.sql", import.meta.url),
            "utf8",
          );
          const old = (
            await client.query("SELECT id FROM users WHERE password_hash='one'")
          ).rows[0];
          await client.query(
            "CREATE TABLE tasks_placeholder(owner uuid REFERENCES users(id))",
          );
          await client.query("INSERT INTO tasks_placeholder VALUES($1)", [
            old.id,
          ]);
          await client.query(schemaSql);
          await client.query(schemaSql);
          assert.equal(
            (
              await client.query(
                "SELECT count(distinct username)::int AS n FROM users",
              )
            ).rows[0].n,
            2,
          );
          assert.equal(
            (
              await client.query(
                "SELECT password_hash FROM users JOIN tasks_placeholder ON owner=id",
              )
            ).rows[0].password_hash,
            "one",
          );
        } finally {
          await client.query("ROLLBACK");
          await client.query("SET search_path=" + schema);
          await client.query("DROP SCHEMA " + legacy + " CASCADE");
        }
      } finally {
        client.release();
      }
    },
  );
  const origin = "http://127.0.0.1:35192";
  const server = createApp(db, origin).listen(35192, "127.0.0.1");
  t.after(() => server.close());
  const credentials = () => ({
    username: "User_" + randomUUID().slice(0, 12),
    password: "Abcde1!x",
  });
  const request = async (
    path,
    method = "GET",
    body,
    cookie = "",
    source = origin,
  ) => {
    const r = await fetch(origin + "/api/" + path, {
      method,
      headers: { origin: source, "Content-Type": "application/json", cookie },
      body: JSON.stringify(body),
    });
    return {
      status: r.status,
      body: await r.json(),
      cookie: r.headers.get("set-cookie"),
      headers: r.headers,
    };
  };
  const account = credentials();
  const signup = (person) => request("register", "POST", person);
  await t.test("rejects weak passwords and invalid usernames", async () => {
    for (const patch of [
      { password: "abcdefgh" },
      { username: "bad user" },
      { username: "a@b.com" },
    ])
      assert.equal((await signup({ ...account, ...patch })).status, 400);
  });
  await t.test(
    "signed-out session discovery returns no identity and /me stays protected",
    async () => {
      const result = await request("session");
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("cache-control"), "no-store");
      assert.deepEqual(result.body, { user: null });
      assert.equal((await request("me")).status, 401);
    },
  );
  const a = await signup(account);
  await t.test(
    "usernames are normalized and unique across case variants",
    async () => {
      assert.deepEqual(a.body, { username: account.username.toLowerCase() });
      assert.equal(
        (await signup({ ...account, username: account.username.toUpperCase() }))
          .status,
        409,
      );
    },
  );
  assert.equal(a.status, 200);
  const session = a.cookie.split(";")[0];
  assert.deepEqual((await request("session", "GET", undefined, session)).body, {
    user: a.body,
  });
  const list = "tasks?today=2028-03-01";
  const call = (path, method, body) => request(path, method, body, session);
  await t.test(
    "cookie, headers, unauthorized and cross-origin writes",
    async () => {
      assert.match(a.cookie, /HttpOnly/);
      assert.match(a.cookie, /SameSite=Strict/i);
      assert.match(
        a.headers.get("content-security-policy"),
        /script-src 'self'/,
      );
      assert.equal((await request(list)).status, 401);
      assert.equal(
        (await request("tasks", "POST", base, session, "https://example.org"))
          .status,
        403,
      );
      assert.equal(
        (await call("tasks", "POST", { ...base, done: "false" })).status,
        400,
      );
      assert.equal((await call(list + "&sort=invalid")).status, 400);
    },
  );
  await t.test(
    "timed tasks use local dates, order by instant and skip completed reminders",
    async () => {
      const due_at = new Date(Date.now() + 1800000).toISOString();
      const body = { ...base, deadline: due_at.slice(0, 10), due_at };
      assert.equal(
        (await call("tasks", "POST", { ...body, deadline: null })).status,
        400,
      );
      const saved = await call("tasks", "POST", body);
      assert.equal(saved.status, 201);
      assert.equal((await call("reminders")).body[0].id, saved.body.id);
      assert.equal((await request("reminders")).status, 401);
      const endpoint = "tasks?today=" + body.deadline + "&zone=Asia%2FKolkata";
      const visible = (await call(endpoint)).body.items[0];
      assert.equal(
        visible.deadline,
        new Date(Date.parse(due_at) + 19800000).toISOString().slice(0, 10),
      );
      const path = "tasks/" + saved.body.id;
      const result = await call(path, "PUT", {
        ...body,
        due_at: visible.due_at,
        version: 1,
        done: true,
      });
      assert.equal(result.status, 200);
      assert.deepEqual((await call("reminders")).body, []);
      const earlier = new Date(Date.now() - 60000).toISOString();
      const past = await call(path, "PUT", {
        ...body,
        deadline: earlier.slice(0, 10),
        due_at: earlier,
        version: 2,
      });
      assert.equal(past.status, 200);
      assert.equal((await call(endpoint + "&status=Overdue")).body.matches, 1);
      await call(path, "DELETE", { version: 3 });
      const ids = [];
      for (const time of ["19:30", "08:15"]) {
        const r = await call("tasks", "POST", {
          ...base,
          due_at: base.deadline + "T" + time + ":00Z",
        });
        ids.push(r.body.id);
      }
      assert.deepEqual(
        (await call(list)).body.items.map((i) => i.id),
        [ids[1], ids[0]],
      );
      assert.deepEqual(
        (await call(list + "&sort=desc")).body.items.map((i) => i.id),
        ids,
      );
      for (const id of ids) await call("tasks/" + id, "DELETE", { version: 1 });
    },
  );
  await t.test(
    "priority and creation order are stable across pages and filters",
    async () => {
      const owner = (
        await db.query("SELECT id FROM users WHERE username=$1", [
          a.body.username,
        ])
      ).rows[0].id;
      const tasks = Array.from({ length: 24 }, (_, i) => ({
        title: "Sort test " + i,
        priority: ["Low", "High", "Medium"][i % 3],
        age: i,
      }));
      await db.query(
        "INSERT INTO tasks(owner,title,priority,created_at) SELECT $1,title,priority,now()-age*interval '1 minute' FROM json_to_recordset($2::json) AS v(title text,priority text,age int)",
        [owner, JSON.stringify(tasks)],
      );
      try {
        const ranks = { High: 3, Medium: 2, Low: 1 };
        for (const sort of ["old", "new"])
          for (const direction of ["high", "low", null]) {
            const query =
              list +
              "&sort=" +
              sort +
              (direction ? "&priorityOrder=" + direction : "");
            const page1 = (await call(query)).body.items;
            const page2 = (await call(query + "&page=2")).body.items;
            assert.equal(page1.length, 20);
            assert.equal(page2.length, 4);
            const expected = [...tasks].sort(
              (x, y) =>
                (direction
                  ? (ranks[x.priority] - ranks[y.priority]) *
                    (direction === "high" ? -1 : 1)
                  : 0) || (x.age - y.age) * (sort === "old" ? -1 : 1),
            );
            assert.deepEqual(
              [...page1, ...page2].map((i) => i.title),
              expected.map((i) => i.title),
            );
          }
        assert.equal((await call(list + "&priorityOrder=invalid")).status, 400);
        assert.equal(
          (await call(list + "&priorityOrder=low&priority=Medium&sort=new"))
            .body.matches,
          8,
        );
      } finally {
        await db.query(
          "DELETE FROM tasks WHERE owner=$1 AND title LIKE 'Sort test %'",
          [owner],
        );
      }
    },
  );
  await t.test(
    "deadline order reverses across pages while undated tasks remain last",
    async () => {
      const owner = (
        await db.query("SELECT id FROM users WHERE username=$1", [
          a.body.username,
        ])
      ).rows[0].id;
      await db.query(
        "INSERT INTO tasks(owner,title,priority,deadline) SELECT $1,'Deadline test '||i,'High',CASE WHEN i<=21 THEN date '2028-04-01'+i ELSE NULL END FROM generate_series(1,23) i",
        [owner],
      );
      try {
        for (const sort of ["asc", "desc"]) {
          const query = list + "&q=Deadline&priority=High&sort=" + sort;
          const tasks = [
            ...(await call(query)).body.items,
            ...(await call(query + "&page=2")).body.items,
          ];
          const dates = Array.from(
            { length: 21 },
            (_, i) => "2028-04-" + String(i + 2).padStart(2, "0"),
          );
          if (sort === "desc") dates.reverse();
          assert.deepEqual(
            tasks.map((t) => t.deadline),
            [...dates, null, null],
          );
        }
      } finally {
        await db.query(
          "DELETE FROM tasks WHERE owner=$1 AND title LIKE 'Deadline test %'",
          [owner],
        );
      }
    },
  );
  const first = await call("tasks", "POST", base);
  assert.equal(first.status, 201);
  const path = "tasks/" + first.body.id;
  await t.test(
    "literal search, filters, deadline ordering and pagination",
    async () => {
      const title = "<script>alert(1)</script> %_ ' OR true --";
      await call("tasks", "POST", {
        ...base,
        title,
        priority: "Low",
        deadline: null,
      });
      await call("tasks", "POST", { ...base, deadline: "2028-03-02" });
      const result = (await call(list)).body;
      assert.equal(result.overdue, 1);
      assert.equal(result.upcoming, 1);
      assert.deepEqual(
        result.items.map((i) => i.deadline),
        ["2028-02-29", "2028-03-02", null],
      );
      assert.equal(
        (await call(list + "&q=" + encodeURIComponent(title))).body.matches,
        1,
      );
      assert.equal((await call(list + "&priority=Low")).body.matches, 1);
      assert.equal(
        (await call(list + "&sort=desc")).body.items[0].deadline,
        "2028-03-02",
      );
      assert.equal((await call(list + "&page=2")).body.items.length, 0);
    },
  );
  await t.test(
    "other accounts cannot list, update or delete a task",
    async () => {
      const b = (await signup(credentials())).cookie.split(";")[0];
      assert.equal((await request(list, "GET", undefined, b)).body.total, 0);
      assert.equal(
        (await request(path, "PUT", { ...base, version: 1 }, b)).status,
        409,
      );
      assert.equal(
        (await request(path, "DELETE", { version: 1 }, b)).status,
        409,
      );
    },
  );
  await t.test(
    "completion, stale update, delete, logout, login and expiry",
    async () => {
      const change = { ...base, version: 1, done: true };
      assert.equal((await call(path, "PUT", change)).body.version, 2);
      assert.equal((await call(path, "PUT", change)).status, 409);
      assert.equal((await call(list + "&status=Completed")).body.matches, 1);
      assert.equal((await call(path, "DELETE", { version: 2 })).status, 200);
      await call("logout", "POST", {});
      assert.equal((await call("me")).status, 401);
      assert.deepEqual((await call("session")).body, { user: null });
      assert.equal(
        (await request("login", "POST", { ...account, password: randomUUID() }))
          .status,
        401,
      );
      const login = await request("login", "POST", account);
      assert.equal(login.status, 200);
      await db.query("UPDATE sessions SET expires=now()-interval '1 day'");
      assert.deepEqual(
        (await request("session", "GET", undefined, login.cookie.split(";")[0]))
          .body,
        { user: null },
      );
      assert.equal(
        (await request("me", "GET", undefined, login.cookie.split(";")[0]))
          .status,
        401,
      );
    },
  );
  if (process.env.BROWSER_TEST)
    await t.test(
      "browser CRUD, responsive views and reload persistence",
      async () => {
        const { chromium } = await import("playwright");
        const browser = await chromium.launch(
          process.env.CHROME ? { channel: "chrome" } : {},
        );
        try {
          const p = await browser.newPage();
          p.setDefaultTimeout(5000);
          const issues = [];
          p.on("pageerror", (err) => issues.push(err.message));
          p.on("console", (m) => {
            if (
              m.type() === "error" ||
              m.text().includes("Content Security Policy")
            )
              issues.push(m.text());
          });
          const btn = (name) => p.getByRole("button", { name, exact: true });
          const click = (name) => btn(name).click();
          const size = async (width) => {
            await p.setViewportSize({ width, height: 850 });
            assert.ok(
              await p.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
              "overflow " + width,
            );
          };
          await p.goto(origin);
          assert.equal(
            await p.locator('link[rel="icon"]').getAttribute("href"),
            "/favicon.png?v=2",
          );
          for (const file of ["favicon.png", "favicon.ico"]) {
            const response = await p.request.get(origin + "/" + file);
            assert.equal(response.status(), 200);
            assert.match(response.headers()["content-type"], /^image\//);
            assert.deepEqual(
              await response.body(),
              await readFile(new URL("../client/" + file, import.meta.url)),
            );
          }
          await btn("Create account").waitFor();
          await size(375);
          await size(1366);
          await click("Create account");
          const person = credentials();
          await p.locator("[name=username]").fill(person.username);
          await p.locator("[name=password]").fill(person.password);
          await click("Create account");
          await click("Create your first task");
          await p.locator("[name=title]").fill("A".repeat(160));
          await p.locator("[name=deadline]").fill("2028-02-29");
          await click("Create task");
          await p.locator(".task").waitFor();
          for (const width of [1366, 768, 375, 320]) {
            await size(width);
            if (width <= 375) {
              const [priority, sort] = await p
                .locator(".tools .sort-control")
                .evaluateAll((nodes) =>
                  nodes.map((n) => n.getBoundingClientRect().toJSON()),
                );
              assert.equal(priority.y, sort.y);
              assert.ok(priority.width >= 140 && sort.width >= 140);
            }
          }
          await p.getByLabel("Filter priority").selectOption("Low");
          await p.getByText("No matching tasks").waitFor();
          await click("Show all tasks");
          assert.deepEqual(
            await p
              .locator('[aria-label="Sort tasks"] option')
              .allTextContents(),
            ["Newest task", "Oldest task"],
          );
          await click("Sort priority highest to lowest");
          await click("Sort deadlines nearest to farthest");
          await click("Sort deadlines farthest to nearest");
          await click("Sort priority highest to lowest");
          await click("Sort priority lowest to highest");
          await click("Sort oldest to newest");
          assert.equal(await p.getByLabel("Sort tasks").inputValue(), "old");
          await click("Sort newest to oldest");
          assert.equal(await p.getByLabel("Sort tasks").inputValue(), "new");
          await p.getByLabel("Sort tasks").selectOption("old");
          await p.locator(".task").waitFor();
          await p.locator(".task").click();
          await p.locator("[name=title]").fill("Review design");
          await click("Save changes");
          await p
            .getByRole("checkbox", { name: "Complete Review design" })
            .click();
          await p.locator(".finished").waitFor();
          await p.reload();
          await p.locator(".finished").waitFor();
          await p.getByLabel("Search tasks").fill("no results");
          await p.getByText("No matching tasks").waitFor();
          await click("Show all tasks");
          await p.locator(".task").click();
          await click("Delete task");
          await click("Delete");
          await btn("Create your first task").waitFor();
          await click("Menu");
          await click("Sign out");
          await btn("Sign in").waitFor();
          await p
            .locator("[name=username]")
            .fill(person.username.toUpperCase());
          await p.locator("[name=password]").fill(person.password);
          await click("Sign in");
          await btn("Create your first task").waitFor();
          const sessionCheck = p.waitForResponse(
            (r) => new URL(r.url()).pathname === "/api/session",
          );
          await p.reload();
          assert.equal((await sessionCheck).status(), 200);
          await btn("Create your first task").waitFor();
          await p.setViewportSize({ width: 1280, height: 900 });
          await p.clock.install({ time: new Date() });
          await p.evaluate(() => {
            window.tones = 0;
            const start = OscillatorNode.prototype.start;
            OscillatorNode.prototype.start = function (...a) {
              window.tones++;
              return start.apply(this, a);
            };
          });
          await click("Reminder settings");
          await click("Test sound");
          await click("Close reminders");
          await click("Create your first task");
          const due =
            Math.ceil((Date.now() + 86400000 + 180000) / 60000) * 60000;
          const input = localInput(due);
          await p.locator('[name="title"]').fill("Timed task");
          await p.locator('[name="deadline"]').fill(input.slice(0, 10));
          await p.getByLabel("Deadline time").fill(input.slice(11));
          const synced = p.waitForResponse((r) =>
            r.url().endsWith("/api/reminders"),
          );
          await click("Create task");
          await synced;
          await p.locator(".task").waitFor();
          await p.locator(".task").click();
          assert.equal(
            await p.getByLabel("Deadline time").inputValue(),
            input.slice(11),
          );
          const download = p.waitForEvent("download");
          await click("Export to calendar (.ics)");
          assert.equal(
            (await download).suggestedFilename(),
            "taskflow-deadline.ics",
          );
          await click("Cancel");
          const advance = async (target) =>
            p.clock.fastForward(
              Math.ceil(target - (await p.evaluate(() => Date.now()))),
            );
          await advance(due - 86400000 + 1000);
          await p.getByText("Due in 1 day", { exact: true }).waitFor();
          await click("Dismiss");
          await advance(due - 3600000 + 1000);
          await p.getByText("Due in 1 hour", { exact: true }).waitFor();
          await click("Dismiss");
          const tones = await p.evaluate(() => window.tones);
          await advance(due + 1000);
          await p.getByText("Deadline reached", { exact: true }).waitFor();
          assert.ok((await p.evaluate(() => window.tones)) > tones);
          await click("Dismiss alarm");
          await p.clock.fastForward(4000);
          assert.equal(await p.locator(".deadline-alert").count(), 0);
          assert.deepEqual(issues, []);
        } finally {
          await browser.close();
        }
      },
    );
  await t.test("authentication throttling", async () => {
    let status;
    for (let i = 0; i < 11; i++)
      status = (await request("login", "POST", {})).status;
    assert.equal(status, 429);
  });
});
