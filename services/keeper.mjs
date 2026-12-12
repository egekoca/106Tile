import { Wallet, JsonRpcProvider, getAddress } from "ethers";
import { setTimeout as wait } from "node:timers/promises";
import { Contract } from "ethers";
import { abi, batchSize } from "../packages/rules/chain.js";
import { relayer } from "../packages/zama/node.js";
const {
  SEPOLIA_RPC_URL,
  KEEPER_PRIVATE_KEY,
  TABLE_ADDRESS,
  RELAYER_URL,
  KEEPER_MAX_TX,
} = process.env;
const max = Number(KEEPER_MAX_TX);
if (
  !SEPOLIA_RPC_URL ||
  !KEEPER_PRIVATE_KEY ||
  !Number.isSafeInteger(max) ||
  max < 1
)
  throw Error("Set RPC, keeper key, and transaction limit");
const provider = new JsonRpcProvider(SEPOLIA_RPC_URL);
if ((await provider.getNetwork()).chainId !== 11155111n)
  throw Error("Wrong chain");
const t = new Contract(
  getAddress(TABLE_ADDRESS),
  abi,
  new Wallet(KEEPER_PRIVATE_KEY, provider),
);
const sdk = await relayer(SEPOLIA_RPC_URL, RELAYER_URL);
for (let sent = 0; sent < max; ) {
  const [p, v, d, c, , , , , , , , pending, , stamp] = await t.snapshot();
  const phase = Number(p);
  if (phase === 10) break;
  const start = Date.now();
  let tx;
  if (
    phase === 0 &&
    process.argv.includes("--prepare") &&
    (await t.seats()) === 0n
  ) {
    tx = await t.prepare();
  } else if (phase === 11 && process.argv.includes("--prepare")) {
    console.log("Deck ready for four wallets");
    break;
  } else if (pending.length) {
    const { abiEncodedClearValues, decryptionProof } = await sdk.publicDecrypt([
      ...pending,
    ]);
    tx = await t.finalize(v, abiEncodedClearValues, decryptionProof);
  } else if (phase >= 2 && phase <= 4) {
    let n = batchSize(phase);
    while (n > 1) {
      try {
        await t.advance.estimateGas(v, n);
        break;
      } catch {
        n = Math.floor(n / 2);
      }
    }
    tx = await t.advance(v, n);
  } else if ((phase === 5 || phase === 6) && stamp >= d) {
    tx = await t.timeout(v);
  } else {
    await wait(6000);
    continue;
  }
  sent++;
  const receipt = await tx.wait();
  console.log(
    JSON.stringify({
      phase,
      revision: String(v),
      cursor: String(c),
      tx: tx.hash,
      gas: String(receipt.gasUsed),
      elapsedMs: Date.now() - start,
    }),
  );
}
