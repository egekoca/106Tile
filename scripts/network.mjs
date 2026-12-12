import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Batcher's odd-even mergesort. Every comparator sends the smaller key
// to the lower wire. Padding with +infinity is therefore a no-op.
export function network(size) {
  if (!Number.isInteger(size) || size < 2 || size > 256)
    throw RangeError("Wire count");
  const layers = [],
    next = Array(size).fill(0);
  function compare(i, j) {
    if (j >= size) return;
    const depth = Math.max(next[i], next[j]);
    (layers[depth] ??= []).push([i, j]);
    next[i] = next[j] = depth + 1;
  }
  function merge(first, n, step) {
    const stride = step * 2;
    if (stride === n) return compare(first, first + step);
    merge(first, n, stride);
    merge(first + step, n, stride);
    for (let i = first + step; i + step < first + n; i += stride)
      compare(i, i + step);
  }
  function sort(first, n) {
    if (n === 1 || first >= size) return;
    sort(first, n / 2);
    sort(first + n / 2, n / 2);
    merge(first, n, 1);
  }
  sort(0, 2 ** Math.ceil(Math.log2(size)));
  return layers;
}

export function solidity() {
  const layers = network(105);
  const lines = layers.map(
    (layer) => '        hex"' + Buffer.from(layer.flat()).toString("hex") + '"',
  );
  return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Generated with node scripts/network.mjs. Each line is one independent layer.
// Each byte pair gives the ascending left and right wire indices.
library Network {
    uint internal constant COUNT = ${layers.flat().length};
    bytes internal constant PAIRS =
${lines.join("\n")};
}
`;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync("packages/contracts/Network.sol", solidity());
