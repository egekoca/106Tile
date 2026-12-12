import { batchSize } from "../packages/rules/chain.js";
import { network } from "./network.mjs";
import { readFileSync } from "node:fs";
import { solidity } from "./network.mjs";
import assert from "node:assert/strict";

assert.equal(
  readFileSync("packages/contracts/Network.sol", "utf8"),
  solidity(),
);
const layers = network(105),
  comparators = layers.flat().length;
const batch = batchSize(3);
const sortTransactions = Math.ceil(comparators / batch);
const dealTransactions = Math.ceil(57 / batchSize(4));
const setup =
  1 + Math.ceil(105 / batchSize(2)) + sortTransactions + dealTransactions;
// Model only. Includes min and max, not gas or latency.
console.log(
  JSON.stringify(
    {
      layers: layers.length,
      comparators,
      estimatedSortHCU: comparators * 579000,
      maxSortBatchHCU: batch * 579000,
      sortTransactions,
      setupTransactionsAfterJoin: setup,
      preparationTransactions: setup - dealTransactions + 1,
      dealTransactions,
    },
    null,
    2,
  ),
);
