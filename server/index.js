import pg from "pg";
import { createApp } from "./app.js";
const { DATABASE_URL, APP_ORIGIN, PORT = 3000, NODE_ENV } = process.env;
if (
  !DATABASE_URL ||
  !APP_ORIGIN ||
  new URL(APP_ORIGIN).origin !== APP_ORIGIN ||
  (NODE_ENV === "production" && !APP_ORIGIN.startsWith("https://"))
)
  throw Error("Check DATABASE_URL and APP_ORIGIN");
const db = new pg.Pool({
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 8000,
});
db.on("error", () => console.error("Database connection interrupted"));
await db.query("SELECT id FROM tasks LIMIT 0");
const server = createApp(db, APP_ORIGIN).listen(Number(PORT), () =>
  console.log("Taskflow listening at", APP_ORIGIN),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => server.close(() => db.end()));
