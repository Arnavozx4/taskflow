import { readFile } from "node:fs/promises";
import pg from "pg";
if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
await db.connect();
try {
  await db.query(
    await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
  );
} finally {
  await db.end();
}
