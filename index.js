import express from "express";
import pg from "pg";
import { createApp } from "./server/app.js";

// Vercel invokes this Express app directly. Local startup uses server/index.js.
const { DATABASE_URL, APP_ORIGIN, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
const origin = APP_ORIGIN || (VERCEL_PROJECT_PRODUCTION_URL && "https://" + VERCEL_PROJECT_PRODUCTION_URL);
if (!DATABASE_URL || !origin || !origin.startsWith("https://") || new URL(origin).origin !== origin) {
  throw Error("Configure PostgreSQL and a canonical HTTPS origin");
}
const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 8000,
  allowExitOnIdle: true,
});
pool.on("error", () => console.error("Database connection interrupted"));
const app = express();
app.disable("x-powered-by");
const taskflow = createApp(pool, origin);
taskflow.set("trust proxy", 1);
app.use(taskflow);
app.set("trust proxy", 1);
export default app;
