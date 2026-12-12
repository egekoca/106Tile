import { existsSync } from "node:fs";
import { defineConfig } from "vite";
import { middleware } from "../../services/rooms.js";
import { fileURLToPath } from "node:url";
function mount(server) {
  server.middlewares.use("/api/table", middleware());
}
const ready = existsSync(
  new URL(
    "../../packages/zama/node_modules/@zama-fhe/relayer-sdk/package.json",
    import.meta.url,
  ),
);
export default defineConfig({
  define: { __ZAMA__: JSON.stringify(ready) },
  resolve: {
    alias: {
      "#relayer": fileURLToPath(
        new URL(
          ready ? "../../packages/zama/browser.js" : "./src/no-sdk.js",
          import.meta.url,
        ),
      ),
    },
  },
  server: {
    fs: { allow: [fileURLToPath(new URL("../../", import.meta.url))] },
  },
  plugins: [
    {
      name: "friend-tables",
      configureServer: mount,
      configurePreviewServer: mount,
    },
  ],
  build: { target: "es2022" },
});
