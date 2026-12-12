import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Interface } from "ethers";
import solc from "solc";
import { compile } from "../scripts/compile.mjs";
import { abi as webABI } from "../packages/rules/chain.js";

// The real FHE library lives in the isolated package. Without it these are
// skipped rather than failed, so npm test still runs on a bare checkout.
const installed = existsSync(
  new URL(
    "../packages/zama/node_modules/@fhevm/solidity/lib/FHE.sol",
    import.meta.url,
  ),
);
const reason = "Run npm run setup:zama to build against the real FHE library";

test(
  "OkeyTable builds against the pinned FHE library and fits the code limit",
  { skip: installed ? false : reason },
  () => {
    const { abi, bytecode } = compile("OkeyTable");
    // EIP-170. compile() already refuses a larger deployed size; this pins the
    // margin so a growing state machine fails here instead of on Sepolia.
    assert.ok(bytecode.length / 2 - 1 < 24576, "Creation code is too large");
    // Every call the browser client and the keeper make must exist on the
    // contract that actually gets deployed, not only on the test adapter.
    const table = new Interface(abi);
    new Interface(webABI).forEachFunction((f) => {
      assert.equal(
        table.getFunction(f.selector)?.format("sighash"),
        f.format("sighash"),
        f.format("sighash") + " is missing from OkeyTable",
      );
    });
  },
);

test(
  "the two-wallet probe script and the Probe contract agree",
  { skip: installed ? false : reason },
  () => {
    const { abi } = compile("Probe");
    const contract = new Interface(abi);
    // The script hard-codes a human-readable ABI so it can run without an
    // artifact. Drift between the two would fail mid-run on the network.
    const source = readFileSync(
      new URL("../scripts/probe.mjs", import.meta.url),
      "utf8",
    );
    const declared = source
      .match(/^const abi = \[\n([\s\S]*?)^\];$/m)[1]
      .split("\n")
      .map((line) => line.trim().replace(/^"|",?$/g, ""))
      .filter(Boolean);
    assert.ok(declared.length >= 9, "The probe ABI was not parsed");
    for (const entry of declared) {
      const fragment = Interface.from([entry]).fragments[0];
      assert.equal(
        contract.getFunction(fragment.selector)?.format("sighash"),
        fragment.format("sighash"),
        entry + " is not on Probe",
      );
    }
  },
);

test(
  "the standard JSON input an explorer receives builds with no further files",
  { skip: installed ? false : reason },
  () => {
    const { standardInput, bytecode, target } = compile("OkeyTable");
    // An explorer cannot resolve imports. Verification only succeeds if every
    // source travels inside the request, so the callback refuses to help.
    const out = JSON.parse(
      solc.compile(JSON.stringify(standardInput), {
        import: (file) => ({ error: "an explorer cannot fetch " + file }),
      }),
    );
    const errors = (out.errors ?? []).filter((e) => e.severity === "error");
    assert.deepEqual(
      errors.map((e) => e.formattedMessage),
      [],
    );
    const [file, name] = target.split(":");
    // Same settings, same sources, so the same creation code. A mismatch here
    // is exactly what the explorer would report as a failed verification.
    assert.equal(
      "0x" + out.contracts[file][name].evm.bytecode.object,
      bytecode,
    );
  },
);
