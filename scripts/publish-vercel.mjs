// Run after build:vercel. The working directory must contain only public assets.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const cwd = "dist/106-tile-club";
const result = spawnSync("vercel", ["deploy", "--prod", "--yes"], {
  cwd,
  stdio: ["ignore", "pipe", "inherit"],
  encoding: "utf8",
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
const url = result.stdout.trim();
if (!/^https:\/\/[a-z0-9-]+\.vercel\.app\/?$/i.test(url)) {
  throw Error(
    "Vercel CLI returned no verified deployment URL. Check connectivity and account access.",
  );
}
console.log("Deployment", url);
const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
const html = readFileSync(cwd + "/index.html", "utf8");
const entry = html.match(/src="(\/assets\/index-[\w-]+\.js)"/)[1];
if (!response.ok || !(await response.text()).includes(entry))
  throw Error("The deployment does not serve this build publicly.");
console.log("Public site verified", url);
