import "./build.js";
import { cp } from "node:fs/promises";
await cp("dist", "public", {recursive:true});
if (process.env.VERCEL_ENV === "production") {
  await import("./server/migrate.js");
}
