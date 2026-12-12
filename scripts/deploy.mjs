import { ContractFactory, JsonRpcProvider, Wallet, keccak256 } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { compile } from "./compile.mjs";
const { SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY } = process.env;
if (!SEPOLIA_RPC_URL || !DEPLOYER_PRIVATE_KEY)
  throw Error("Missing Sepolia deployment environment");
const provider = new JsonRpcProvider(SEPOLIA_RPC_URL);
if ((await provider.getNetwork()).chainId !== 11155111n)
  throw Error("Wrong network");
const signer = new Wallet(DEPLOYER_PRIVATE_KEY, provider);
const { abi, bytecode } = compile("OkeyTable");
const contract = await new ContractFactory(abi, bytecode, signer).deploy();
const receipt = await contract.deploymentTransaction().wait();
const address = await contract.getAddress();
if (receipt.status !== 1 || (await provider.getCode(address)) === "0x")
  throw Error("Deployment failed");
const record = {
  chainId: 11155111,
  address,
  transaction: receipt.hash,
  block: receipt.blockNumber,
  bytecodeHash: keccak256(bytecode),
  abi,
};
mkdirSync("deployments", { recursive: true });
writeFileSync(
  "deployments/11155111-" + address + ".json",
  JSON.stringify(record, null, 2),
);
console.log("Sepolia", address, receipt.hash);
