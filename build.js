import { build } from "esbuild";
import { mkdir, copyFile, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
const resolve = createRequire(import.meta.url).resolve;
// Resolve through Node when a sandbox prevents directory enumeration above the project.
const resolver = {
  name: "node-resolution",
  setup(ctx) {
    ctx.onResolve({ filter: /.*/ }, ({ path: p, importer, kind }) => {
      const dir = importer ? path.dirname(importer) : process.cwd();
      if (p === "lucide-react")
        return {
          path: path.resolve(
            path.dirname(resolve(p)),
            "../esm/lucide-react.mjs",
          ),
          namespace: "local",
        };
      const file =
        kind === "entry-point" || p.startsWith(".")
          ? resolve(path.resolve(dir, p))
          : resolve(p, { paths: [dir] });
      return {
        path: file,
        namespace: "local",
        sideEffects: !file.includes("lucide-react"),
      };
    });
    ctx.onLoad({ filter: /.*/, namespace: "local" }, async ({ path: p }) => ({
      contents: await readFile(p),
      loader:
        {
          ".svg": "file",
          ".woff2": "file",
          ".css": "css",
          ".jsx": "jsx",
          ".json": "json",
        }[path.extname(p)] || "js",
    }));
  },
};
await mkdir("dist", { recursive: true });
await build({
  entryPoints: ["client/main.jsx"],
  plugins: [resolver],
  bundle: true,
  minify: true,
  outdir: "dist",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const asset of ["index.html", "favicon.png", "favicon.ico"]) {
  await copyFile(`client/${asset}`, `dist/${asset}`);
}
