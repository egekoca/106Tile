// Public transitions only: deck preparation, public decryption proofs and
// expired deadlines. No player key is held here and no private handle is ever
// decrypted, so a compromised keeper cannot read a rack.
//
//   npm run keeper -- --prepare   shuffle an empty table, stop at Ready
//   npm run keeper                finalize proofs and enforce deadlines
//
// Any wallet can submit the same calls. Every transition is revision-bound,
// so a call that lost a race reverts instead of applying twice, and the loop
// re-reads the table and continues from wherever it actually is.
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
const prepare = process.argv.includes("--prepare");

// A run of 81 shuffle transactions will meet a rate limit or a dropped
// connection. Stopping on the first one would mean restarting by hand, so
// failures back off and retry; a run of them in a row still stops, because
// something structural is then wrong and more transactions will not fix it.
const retries = 12;
let sent = 0;
let failures = 0;
let gas = 0n;
const began = Date.now();
let reason = "transaction budget of " + max + " reached";
function summary() {
  console.log(
    JSON.stringify({
      stopped: reason,
      transactions: sent,
      totalGas: String(gas),
      failures,
      elapsedMs: Date.now() - began,
    }),
  );
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    reason = signal;
    summary();
    process.exit(0);
  });

while (sent < max) {
  const start = Date.now();
  let phase = -1;
  try {
    const [p, v, d, c, , , , , , , , pending, , stamp] = await t.snapshot();
    phase = Number(p);
    if (phase === 10) {
      reason = "the hand is finished";
      break;
    }
    let tx;
    if (phase === 0 && prepare && (await t.seats()) === 0n) {
      tx = await t.prepare();
    } else if (phase === 11 && prepare) {
      reason = "the deck is ready for four wallets";
      break;
    } else if (pending.length) {
      // The proof is public. Anyone can fetch it; only the exact pending
      // handles at this revision will be accepted.
      const { abiEncodedClearValues, decryptionProof } =
        await sdk.publicDecrypt([...pending]);
      tx = await t.finalize(v, abiEncodedClearValues, decryptionProof);
    } else if (phase >= 2 && phase <= 4) {
      // Shrink the batch until the node accepts it, so an HCU or gas ceiling
      // costs one estimate rather than a reverted transaction.
      let n = batchSize(phase);
      for (; n > 1; n = Math.floor(n / 2)) {
        try {
          await t.advance.estimateGas(v, n);
          break;
        } catch {
          /* try a smaller batch */
        }
      }
      if (n === 1) await t.advance.estimateGas(v, 1);
      tx = await t.advance(v, n);
    } else if ((phase === 5 || phase === 6) && stamp >= d) {
      tx = await t.timeout(v);
    } else {
      // Nothing public is due: a seat is still empty, or it is a player's
      // turn and the deadline has not passed.
      await wait(6000);
      continue;
    }
    sent++;
    const receipt = await tx.wait();
    if (receipt.status !== 1) throw Error("reverted");
    gas += receipt.gasUsed;
    failures = 0;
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
  } catch (error) {
    failures++;
    const message = error?.shortMessage || error?.message || String(error);
    console.error(
      JSON.stringify({
        phase,
        attempt: failures,
        error: message.slice(0, 300),
        elapsedMs: Date.now() - start,
      }),
    );
    if (failures >= retries) {
      reason = failures + " consecutive failures";
      summary();
      process.exit(1);
    }
    // A revision race is resolved by re-reading, not by waiting longer.
    const stale = /stale/i.test(message);
    await wait(stale ? 2000 : Math.min(60000, 5000 * failures));
  }
}
summary();
