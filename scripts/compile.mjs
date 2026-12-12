import solc from "solc";
import fs from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const compiler = solc.version();
/// `overrides` maps an import path to a replacement file. The local FHEVM mock
/// needs it: the hardhat plugin generates a ZamaConfig.sol carrying the
/// addresses it actually deployed, and a mock run must compile against that
/// instead of the pinned library. Production builds pass nothing.
export function compile(name, overrides = {}) {
  const source = name + ".sol";
  const read = (file) => fs.readFileSync(file, "utf8");
  const input = {
    language: "Solidity",
    sources: { [source]: { content: read("packages/contracts/" + source) } },
    settings: {
      evmVersion: "cancun",
      viaIR: true,
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        "*": {
          "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"],
        },
      },
    },
  };
  const out = JSON.parse(
    solc.compile(JSON.stringify(input), {
      import(filename) {
        if (overrides[filename]) {
          const contents = read(overrides[filename]);
          input.sources[filename] = { content: contents };
          return { contents };
        }
        // packages/zama is the pinned boundary the browser and keeper import,
        // so it wins over any copy the test tooling pulled into the root.
        for (const dir of [
          "packages/contracts/",
          "packages/zama/node_modules/",
          "node_modules/",
        ]) {
          if (fs.existsSync(dir + filename)) {
            const contents = read(dir + filename);
            // Keep every resolved import, so an explorer can be handed the
            // exact same standard JSON input this build used.
            input.sources[filename] = { content: contents };
            return { contents };
          }
        }
        return {
          error:
            "Missing " +
            filename +
            " — install packages/zama for the Sepolia target",
        };
      },
    }),
  );
  const errors = out.errors?.filter((e) => e.severity === "error");
  if (errors?.length)
    throw Error(errors.map((e) => e.formattedMessage).join("\n"));
  const { abi, evm } = out.contracts[source][name];
  if (evm.deployedBytecode.object.length > 49152)
    throw Error("Contract too large");
  return {
    abi,
    bytecode: "0x" + evm.bytecode.object,
    compiler,
    // Flat, self-contained and ordered the way solc asked for the files.
    standardInput: input,
    target: source + ":" + name,
  };
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const named = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const name = process.argv.includes("--test")
    ? "TestTable"
    : (named ?? "OkeyTable");
  const artifact = compile(name);
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync("artifacts/" + name + ".json", JSON.stringify(artifact));
  console.log(name, "compiled", artifact.bytecode.length / 2 - 1, "bytes");
}
