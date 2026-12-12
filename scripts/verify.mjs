// Explorer source verification for a deployed table.
//
//   node --env-file=.env scripts/verify.mjs 0xTable            # OkeyTable
//   node --env-file=.env scripts/verify.mjs Probe 0xProbe
//
// Writes the exact standard JSON input this repository compiles, so the
// explorer verifies the same sources, settings and imports that produced the
// deployed bytecode. With ETHERSCAN_API_KEY set it also submits and polls.
// Without the key it prints the fields the explorer form asks for.
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { compile } from "./compile.mjs";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const address = args.find((a) => /^0x[0-9a-fA-F]{40}$/.test(a));
const name = args.find((a) => !/^0x/.test(a)) ?? "OkeyTable";
if (!address) throw Error("Pass the deployed contract address");

const { standardInput, target, compiler } = compile(name);
// "0.8.26+commit.8a97fa7a.Emscripten.clang" is how solc-js reports itself.
// The explorer wants the release tag only.
const release = "v" + compiler.replace(/\.Emscripten.*$/, "");
mkdirSync("artifacts", { recursive: true });
const file = "artifacts/verify-" + name + "-" + address + ".json";
writeFileSync(file, JSON.stringify(standardInput, null, 2));

console.log("Standard JSON input   " + file);
console.log("Compiler              " + release);
console.log("Contract              " + target);
console.log("Optimizer             enabled, 200 runs, via IR");
console.log("EVM version           " + standardInput.settings.evmVersion);
console.log("Constructor arguments none");

const key = process.env.ETHERSCAN_API_KEY;
if (!key) {
  console.log(
    "\nSet ETHERSCAN_API_KEY to submit automatically, or upload the file above\n" +
      "on https://sepolia.etherscan.io/verifyContract as Standard JSON Input.",
  );
  process.exit(0);
}

const endpoint = "https://api.etherscan.io/v2/api?chainid=11155111";
async function call(body) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ apikey: key, ...body }),
  });
  if (!response.ok) throw Error("Explorer HTTP " + response.status);
  return response.json();
}
const submitted = await call({
  module: "contract",
  action: "verifysourcecode",
  contractaddress: address,
  sourceCode: JSON.stringify(standardInput),
  codeformat: "solidity-standard-json-input",
  contractname: target,
  compilerversion: release,
});
if (submitted.status !== "1")
  throw Error("Submission refused: " + (submitted.result ?? submitted.message));
const guid = submitted.result;
console.log("\nSubmitted " + guid);
for (let attempt = 0; attempt < 30; attempt++) {
  await pause(5000);
  const status = await call({
    module: "contract",
    action: "checkverifystatus",
    guid,
  });
  const result = String(status.result ?? "");
  if (/pending/i.test(result)) continue;
  console.log(result);
  // "Already Verified" is a success for our purpose: the explorer holds
  // matching sources for this address.
  process.exit(
    status.status === "1" || /already verified/i.test(result) ? 0 : 1,
  );
}
console.log("Still pending. Check the address on the explorer.");
