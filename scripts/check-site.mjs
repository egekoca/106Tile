// Only the compiled public site is sent to Vercel.
import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { parseEnv } from "node:util";
import assert from "node:assert/strict";
import { transformWithEsbuild } from "vite";
import { JSDOM } from "jsdom";

const secrets = [];
for (const dir of [".", "apps/web"]) {
  for (const file of readdirSync(dir).filter((name) =>
    /^\.env(?:\.|$)/.test(name),
  )) {
    const env = parseEnv(readFileSync(dir + "/" + file, "utf8"));
    for (const [key, value] of Object.entries(env)) {
      if (
        value.length >= 16 &&
        /PRIVATE_KEY|SECRET|PASSWORD|TOKEN|RPC_URL|API_KEY/.test(key)
      ) {
        secrets.push(value.replace(/^0x/, ""));
      }
    }
  }
}
const dir = "dist/106-tile-club/";
const files = readdirSync(dir, { recursive: true });
for (const name of files) {
  const stat = lstatSync(dir + name);
  if (name === "assets" && stat.isDirectory()) continue;
  if (
    !stat.isFile() ||
    !/^(index\.html|assets\/[\w-]+\.(css|js|wasm))$/.test(name)
  )
    throw Error("Unexpected file in public site");
  const file = readFileSync(dir + name);
  if (secrets.some((value) => file.includes(value)))
    throw Error("Local credential found in public site");
}
for (const asset of ["tfhe_bg-", "kms_lib_bg-", "sepolia-", "workerHelpers-"])
  assert.ok(
    files.some((f) => f.startsWith("assets/" + asset)),
    "Missing SDK asset " + asset,
  );

const html = readFileSync(dir + "index.html", "utf8");
const entry = html.match(/src="\/(assets\/index-[\w-]+\.js)"/)[1];
// jsdom executes classic scripts. Wrap the entry module without loading the lazy wallet bundle.
const { code } = await transformWithEsbuild(
  readFileSync(dir + entry, "utf8"),
  entry,
  { format: "iife", target: "es2022" },
);
const contract = "0x" + "12".repeat(20);
for (const table of ["", "123456ABCD", contract]) {
  const { window } = new JSDOM(html, {
    url: "https://club.test/?table=" + table,
    runScripts: "outside-only",
  });
  try {
    const { document } = window;
    window.HTMLCanvasElement.prototype.getContext = (type) =>
      type === "webgl"
        ? null
        : new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    window.requestAnimationFrame = () => 1;
    window.fetch = () => {
      throw Error("Unexpected request");
    };
    window.ethereum = {
      request() {
        throw Error("Unexpected wallet connection");
      },
    };
    window.eval(code);
    for (let i = 0; i < 50 && !document.querySelector("nav"); i++)
      await new Promise((r) => setTimeout(r, 10));
    const nav = document.querySelector("nav");
    assert.doesNotMatch(nav.textContent, /friends/i);
    assert.match(nav.textContent, /Sepolia/);
    if (table === contract) {
      assert.equal(document.querySelector(".controls input").value, contract);
      assert.equal(document.querySelector(".controls button").disabled, false);
      assert.match(document.querySelector(".notice").textContent, /explorer/);
    } else {
      assert.equal(
        nav.querySelector('[aria-pressed="true"]').textContent,
        "Practice",
      );
      document.querySelector("[data-room]").click();
      assert.equal(document.querySelectorAll(".rackTile").length, 15);
    }
  } finally {
    window.close();
  }
}
console.log("Site passed file, credential, practice and Sepolia link checks.");
