import { validPassword } from "../shared/password.js";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import * as cookie from "cookie";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const derive = promisify(scrypt);
const hash = (password, salt) =>
  derive(password, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 160 * 1024 * 1024,
  });
const digest = (value) => createHash("sha256").update(value).digest("hex");
const auth = z.strictObject({
  username: z
    .string()
    .regex(/^[a-zA-Z0-9_.-]{3,30}$/)
    .toLowerCase(),
  password: z.string().min(8).max(128),
});
const priority = z.enum(["High", "Medium", "Low"]);
const clean = z
  .string()
  .trim()
  .regex(/^[^\x00]*$/);
export const task = z.strictObject({
  title: clean.min(1).max(160),
  notes: clean.max(4000).default(""),
  priority,
  deadline: z.iso
    .date()
    .refine((v) => v >= "0001-01-01")
    .nullable(),
  due_at: z.iso.datetime({ offset: true }).nullable().optional(),
  done: z.boolean().default(false),
});
function validateDeadline(t) {
  if (!t.due_at) return true;
  const offset = Date.parse(t.due_at) - Date.parse(t.deadline + "T00:00:00Z");
  return !!t.deadline && offset >= -14 * 3600000 && offset < 36 * 3600000;
}
const createTask = task.refine(validateDeadline);
const version = z.number().int().positive().max(2147483646);
const listing = z.strictObject({
  zone: z
    .string()
    .max(80)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    })
    .default("UTC"),
  q: clean.max(160).default(""),
  status: z
    .enum(["All", "Open", "Completed", "Today", "Overdue", "Upcoming"])
    .default("All"),
  priority: priority.optional(),
  today: z.iso.date().refine((v) => v >= "0001-01-01"),
  sort: z.enum(["asc", "desc", "new", "old"]).default("asc"),
  priorityOrder: z.enum(["high", "low"]).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
const fields =
  "id,title,notes,priority,deadline::text AS deadline,due_at,done,version";
const fail = (res, status, error) => res.status(status).json({ error });
export function createApp(db, origin) {
  const app = express(),
    secure = origin.startsWith("https://"),
    name = secure ? "__Host-taskflow" : "taskflow";
  if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
  app.use(
    helmet({
      strictTransportSecurity: secure ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'"],
          "style-src": ["'self'"],
          "upgrade-insecure-requests": secure ? [] : null,
          "frame-ancestors": ["'none'"],
        },
      },
    }),
  );
  const limit = (max, windowMs) =>
    rateLimit({
      max,
      windowMs,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests. Try again later." },
    });
  const api = express.Router();
  app.use("/api", api);
  api.use(
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (
        req.method !== "GET" &&
        (req.get("origin") !== origin || !req.is("application/json"))
      )
        return fail(res, 403, "Invalid request origin or content type.");
      const raw = cookie.parseCookie(req.headers.cookie || "")[name];
      req.digest = raw ? digest(raw) : null;
      next();
    },
    limit(180, 60000),
    express.json({ limit: "32kb" }),
  );
  async function signIn(req, res, id, username) {
    const token = randomBytes(32).toString("hex");
    await db.query("DELETE FROM sessions WHERE digest=$1 OR expires<=now()", [
      req.digest,
    ]);
    await db.query(
      "INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')",
      [digest(token), id],
    );
    res
      .cookie(name, token, {
        secure,
        httpOnly: true,
        sameSite: "strict",
        maxAge: 604800000,
        path: "/",
      })
      .json({ username });
  }
  let busy = 0;
  api.post(["/register", "/login"], limit(10, 900000), async (req, res) => {
    const parsed = auth.safeParse(req.body);
    if (!parsed.success)
      return fail(
        res,
        400,
        "Use a username of 3–30 letters, numbers, periods, underscores or hyphens and a password of 8–128 characters.",
      );
    const { username, password } = parsed.data;
    if (req.path === "/register") {
      if (!validPassword(password))
        return fail(
          res,
          400,
          "Use 8–128 characters with an uppercase letter, a number, a special character and no whitespace.",
        );
    }
    if (busy >= 2) return fail(res, 503, "Please retry shortly.");
    busy++;
    try {
      let user;
      if (req.path === "/register") {
        const salt = randomBytes(16).toString("hex");
        const encoded =
          salt + ":" + (await hash(password, salt)).toString("hex");
        user = (
          await db.query(
            "INSERT INTO users(username,password_hash) VALUES ($1,$2) ON CONFLICT (username) DO NOTHING RETURNING id",
            [username, encoded],
          )
        ).rows[0];
        if (!user)
          return fail(
            res,
            409,
            "That username is already taken. Choose another or sign in.",
          );
      } else {
        user = (
          await db.query(
            "SELECT id,password_hash FROM users WHERE username=$1",
            [username],
          )
        ).rows[0];
        const [salt, expected] = user?.password_hash.split(":") || [
          "missing",
          "00".repeat(64),
        ];
        if (
          !timingSafeEqual(
            await hash(password, salt),
            Buffer.from(expected, "hex"),
          ) ||
          !user
        )
          return fail(res, 401, "Invalid username or password.");
      }
      await signIn(req, res, user.id, username);
    } finally {
      busy--;
    }
  });
  async function currentUser(req) {
    if (!req.digest) return null;
    return (
      await db.query(
        "SELECT id,username FROM users JOIN sessions ON owner=id WHERE digest=$1 AND expires>now()",
        [req.digest],
      )
    ).rows[0];
  }
  // Public session discovery never grants access to protected resources.
  api.get("/session", async (req, res) => {
    const user = await currentUser(req);
    res.json({ user: user ? { username: user.username } : null });
  });
  api.use(async (req, res, next) => {
    const user = await currentUser(req);
    if (!user) return fail(res, 401, "Sign in to continue.");
    req.user = user;
    next();
  });
  api.get("/me", (req, res) => res.json({ username: req.user.username }));
  api.post("/logout", async (req, res) => {
    await db.query("DELETE FROM sessions WHERE digest=$1", [req.digest]);
    res
      .clearCookie(name, {
        secure,
        httpOnly: true,
        sameSite: "strict",
        path: "/",
      })
      .json({ ok: true });
  });
  api.get("/reminders", async (req, res) => {
    const result = await db.query(
      "SELECT id,title,due_at FROM tasks WHERE owner=$1 AND NOT done AND due_at BETWEEN now()-interval '24 hours' AND now()+interval '25 hours' ORDER BY due_at,id",
      [req.user.id],
    );
    res.json(result.rows);
  });
  api.get("/tasks", async (req, res) => {
    const f = listing.parse(req.query);
    const condition = {
      All: "true",
      Open: "NOT done",
      Completed: "done",
      Overdue: "NOT done AND late",
      Today: "NOT done AND deadline=$2 AND NOT late",
      Upcoming: "NOT done AND deadline>$2",
    }[f.status];
    const secondary = {
      asc: "deadline ASC NULLS LAST,due_at ASC NULLS LAST",
      desc: "deadline DESC NULLS LAST,due_at DESC NULLS FIRST",
      new: "created_at DESC",
      old: "created_at ASC",
    }[f.sort];
    // Priority is categorical. Alphabetical ordering places Medium after Low.
    const rank =
      "CASE priority WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 ELSE 1 END";
    const order = f.priorityOrder
      ? rank + (f.priorityOrder === "high" ? " DESC, " : " ASC, ") + secondary
      : secondary;
    const result = await db.query(
      `WITH owned AS (
 SELECT id,title,notes,priority,done,version,created_at,due_at,
 CASE WHEN due_at IS NULL THEN deadline ELSE (due_at AT TIME ZONE $6)::date END AS deadline,
 CASE WHEN due_at IS NULL THEN deadline < $2::date ELSE due_at <= now() END AS late
 FROM tasks WHERE owner=$1
 ), filtered AS (
 SELECT * FROM owned WHERE ${condition}
 AND ($3::text IS NULL OR priority=$3) AND strpos(lower(title||' '||notes),lower($4))>0
 ), page AS (SELECT ${fields},created_at FROM filtered ORDER BY ${order},id LIMIT 20 OFFSET $5)
 SELECT count(*)::int AS total,count(*) FILTER(WHERE done)::int AS completed,
 count(*) FILTER(WHERE NOT done AND deadline=$2::date AND NOT late)::int AS today,
 count(*) FILTER(WHERE NOT done AND late)::int AS overdue,
 count(*) FILTER(WHERE NOT done AND deadline>$2)::int AS upcoming,
 (SELECT count(*)::int FROM filtered) AS matches,
 COALESCE((SELECT json_agg(page ORDER BY ${order},id) FROM page),'[]') AS items
 FROM owned`,
      [
        req.user.id,
        f.today,
        f.priority || null,
        f.q,
        (f.page - 1) * 20,
        f.zone,
      ],
    );
    res.json(result.rows[0]);
  });
  api.post("/tasks", async (req, res) => {
    const t = createTask.parse(req.body);
    res
      .status(201)
      .json(
        (
          await db.query(
            "INSERT INTO tasks(owner,title,notes,deadline,priority,done,due_at) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING " +
              fields,
            [
              req.user.id,
              t.title,
              t.notes,
              t.deadline,
              t.priority,
              t.done,
              t.due_at ?? null,
            ],
          )
        ).rows[0],
      );
  });
  api.route("/tasks/:id").put(change).delete(change);
  async function change(req, res) {
    const del = req.method === "DELETE";
    const t = (
      del
        ? z.strictObject({ version })
        : task.extend({ version }).refine(validateDeadline)
    ).parse(req.body);
    const args = [req.user.id, z.uuid().parse(req.params.id), t.version];
    const sql = del
      ? "DELETE FROM tasks"
      : "UPDATE tasks SET title=$4,notes=$5,deadline=$6,priority=$7,done=$8,due_at=CASE WHEN $10 OR deadline IS DISTINCT FROM $6 THEN $9 ELSE due_at END,version=version+1,updated_at=now()";
    if (!del)
      args.push(
        t.title,
        t.notes,
        t.deadline,
        t.priority,
        t.done,
        t.due_at ?? null,
        t.due_at !== undefined,
      );
    const row = (
      await db.query(
        sql + " WHERE owner=$1 AND id=$2 AND version=$3 RETURNING " + fields,
        args,
      )
    ).rows[0];
    if (!row)
      return fail(
        res,
        409,
        "Task changed or unavailable. Close and refresh before retrying.",
      );
    res.json(row);
  }
  api.use((req, res) => fail(res, 404, "Unknown endpoint."));
  app.use(express.static(fileURLToPath(new URL("../dist", import.meta.url))));
  app.use((err, req, res, next) => {
    if (
      err instanceof z.ZodError ||
      err.status === 400 ||
      err instanceof URIError
    )
      return fail(res, 400, "Check your input and try again.");
    if (err.status === 413) return fail(res, 413, "Request too large.");
    console.error("Request failed", err.code || err.name);
    fail(res, 500, "Something went wrong. Please retry.");
  });
  return app;
}
