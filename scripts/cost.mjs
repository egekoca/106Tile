import { batchSize } from "../packages/rules/chain.js";
import { network } from "./network.mjs";
import { readFileSync } from "node:fs";
import { solidity } from "./network.mjs";
import assert from "node:assert/strict";

assert.equal(
  readFileSync("packages/contracts/Network.sol", "utf8"),
  solidity(),
);

// Measured by npm run test:fhevm against the local FHEVM mock, which enforces
// the same HCU transaction limit and charges from the same operator price
// table as the deployed host contracts. Not a Sepolia measurement: it says
// nothing about gas price, relayer latency or KMS availability.
const measured = {
  hcuTransactionLimit: 20000000,
  // Observed on Sepolia, 12 December 2026, block 12324512.
  observedBlockGasLimit: 199804689,
  observedGasPriceWei: 13,
  largestAcceptedSortBatch: 34, // 40 reverts with HCUTransactionLimitExceeded
  prepare: { hcu: 23000, gas: 215914 },
  indicator: { hcu: 0, gas: 105668 },
  seedKey: { hcu: 99000, gas: 77940 },
  comparator: { hcu: 579000, gas: 91530 },
  dealTile: { hcu: 32, gas: 90736 },
  join: { gas: 64406 },
};

const layers = network(105);
const comparators = layers.flat().length;
const plan = {
  seed: { count: 105, batch: batchSize(2), unit: measured.seedKey },
  sort: { count: comparators, batch: batchSize(3), unit: measured.comparator },
  deal: { count: 57, batch: batchSize(4), unit: measured.dealTile },
};
let setupTransactions = 2; // prepare, plus one accepted indicator sample
let setupGas = measured.prepare.gas + measured.indicator.gas;
let setupHcu = measured.prepare.hcu + measured.indicator.hcu;
const stages = {};
for (const [name, { count, batch, unit }] of Object.entries(plan)) {
  const transactions = Math.ceil(count / batch);
  const gas = count * unit.gas;
  const hcu = count * unit.hcu;
  const worstBatchHcu = Math.min(count, batch) * unit.hcu;
  assert.ok(
    worstBatchHcu <= measured.hcuTransactionLimit,
    name + " exceeds the HCU transaction limit",
  );
  stages[name] = { transactions, batch, gas, hcu, worstBatchHcu };
  if (name !== "deal") {
    setupTransactions += transactions;
    setupGas += gas;
    setupHcu += hcu;
  }
}
// One hand per contract: preparation happens before anyone sits, and the
// fourth wallet to join only waits for the deal.
const afterFourthJoin = stages.deal.transactions;
const totalGas = setupGas + stages.deal.gas + 4 * measured.join.gas;
const eth = (gwei) => ((totalGas * gwei) / 1e9).toFixed(6);

console.log(
  JSON.stringify(
    {
      source: "npm run test:fhevm, local FHEVM mock, not Sepolia",
      layers: layers.length,
      comparators,
      hcuTransactionLimit: measured.hcuTransactionLimit,
      largestAcceptedSortBatch: measured.largestAcceptedSortBatch,
      stages,
      preparationTransactions: setupTransactions,
      preparationGas: setupGas,
      preparationHCU: setupHcu,
      afterFourthJoin,
      oneHandTotalGas: totalGas,
      largestTransactionGas: Math.max(
        ...Object.values(stages).map((s) => Math.ceil(s.gas / s.transactions)),
      ),
      // At the observed price a whole table is rounding error; the one gwei
      // row is the pessimistic ceiling to fund against, not a forecast.
      sepoliaEthAtObservedPrice:
        (totalGas * measured.observedGasPriceWei) / 1e18 + " ETH",
      sepoliaEthAtOneGwei: eth(1) + " ETH",
    },
    null,
    2,
  ),
);
