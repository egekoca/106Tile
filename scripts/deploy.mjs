import {
  ContractFactory,
  JsonRpcProvider,
  Wallet,
  keccak256,
} from "ethers";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { compile } from "./compile.mjs";
const { SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY } = process.env;
if (!SEPOLIA_RPC_URL || !DEPLOYER_PRIVATE_KEY)
  throw Error("Missing Sepolia deployment environment");
const provider = new JsonRpcProvider(SEPOLIA_RPC_URL);
if ((await provider.getNetwork()).chainId !== 11155111n)
  throw Error("Wrong network");
const signer = new Wallet(DEPLOYER_PRIVATE_KEY, provider);
const { abi, bytecode, compiler, target } = compile("OkeyTable");
const contract = await new ContractFactory(abi, bytecode, signer).deploy();
const receipt = await contract.deploymentTransaction().wait();
const address = await contract.getAddress();
if (receipt.status !== 1 || (await provider.getCode(address)) === "0x")
  throw Error("Deployment failed");
let commit = "unknown";
try {
  commit = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const dirty = execFileSync("git", ["status", "--porcelain"], {
    encoding: "utf8",
  }).trim();
  // A table deployed from uncommitted sources cannot be reproduced from the
  // repository, so the record says so instead of implying a clean build.
  if (dirty) commit += "+uncommitted";
} catch {
  commit = "unknown";
}
const record = {
  chainId: 11155111,
  address,
  transaction: receipt.hash,
  block: receipt.blockNumber,
  deployer: signer.address,
  deployedAt: new Date().toISOString(),
  bytecodeHash: keccak256(bytecode),
  gas: String(receipt.gasUsed),
  compiler,
  target,
  commit,
  abi,
};
mkdirSync("deployments", { recursive: true });
writeFileSync(
  "deployments/11155111-" + address + ".json",
  JSON.stringify(record, null, 2),
);
// One hand per contract, and the plan runs two tables at once: one kept as
// the recorded match, one left open for the jury. The index keeps both.
const index = "deployments/11155111.json";
const tables = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : [];
tables.push({
  address,
  transaction: record.transaction,
  block: record.block,
  deployedAt: record.deployedAt,
  commit,
  bytecodeHash: record.bytecodeHash,
});
writeFileSync(index, JSON.stringify(tables, null, 2));
console.log("Sepolia", address, receipt.hash);
console.log(
  "Verify with  node --env-file=.env scripts/verify.mjs " + address,
);
