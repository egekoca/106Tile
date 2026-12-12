import { build } from "vite";
import { readFileSync, writeFileSync } from "node:fs";
const root = "apps/web";
const { output } = await build({
  root,
  define: { __ZAMA__: "false" },
  build: {
    write: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  logLevel: "error",
});
const bundle = output.find((x) => x.type === "chunk");
const styles = output.find((x) => x.fileName.endsWith(".css"));
const html = readFileSync(root + "/index.html", "utf8")
  .replace(
    /<link rel="stylesheet"[^>]*>/,
    () => "<style>" + styles.source + "</style>",
  )
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () =>
      "<script>" +
      bundle.code.replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
writeFileSync("106-Play.html", html);

// Include the practice client and friend-table authority. No npm packages
// are required on the host once this single file has been built.
const server = await build({
  configFile: false,
  define: {
    __CLUB_DOCUMENT__: JSON.stringify(Buffer.from(html).toString("base64")),
  },
  build: {
    ssr: "services/club.mjs",
    target: "node22",
    write: false,
    minify: false,
    rollupOptions: { output: { format: "es", inlineDynamicImports: true } },
  },
  logLevel: "error",
});
const entry = server.output.find(
  (file) => file.type === "chunk" && file.isEntry,
);
if (!entry || entry.imports.some((id) => !id.startsWith("node:")))
  throw Error("Portable club has unresolved imports");
writeFileSync("106-Club.mjs", entry.code);
