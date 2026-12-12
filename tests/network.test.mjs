import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { network, solidity } from "../scripts/network.mjs";
import { shuffle } from "../packages/rules/index.js";

function apply(layers, keys) {
  for (const layer of layers)
    for (const [i, j] of layer) {
      if (keys[i] > keys[j]) [keys[i], keys[j]] = [keys[j], keys[i]];
    }
  return keys;
}
test("Solidity wiring matches generator, no shared wires in one layer", () => {
  assert.equal(
    readFileSync("packages/contracts/Network.sol", "utf8"),
    solidity(),
  );
  const layers = network(105);
  assert.equal(layers.flat().length, 1174);
  for (const layer of layers) {
    assert.equal(new Set(layer.flat()).size, 2 * layer.length);
    assert.ok(layer.every(([i, j]) => 0 <= i && i < j && j < 105));
  }
});
test("all binary inputs for trimmed networks of 2 through 16 wires", () => {
  for (let n = 2; n <= 16; n++) {
    const layers = network(n);
    for (let bits = 0; bits < 2 ** n; bits++) {
      const keys = Array.from({ length: n }, (_, i) => (bits >> i) & 1);
      const output = apply(layers, keys);
      assert.ok(output.every((k, i) => !i || output[i - 1] <= k));
    }
  }
});
test("all 104 indicator choices, packed 128-bit keys and forced ties", () => {
  let seed = 1;
  const pick = (n) =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) % n;
  const layers = network(105);
  for (let indicator = 0; indicator < 104; indicator++) {
    for (let trial = 0; trial < 10; trial++) {
      const ids = shuffle(
        Array.from({ length: 106 }, (_, i) => i).filter((t) => t !== indicator),
        pick,
      );
      const keys = ids.map((id) => {
        let key = 0n;
        for (let i = 0; i < 4; i++) key = (key << 30n) | BigInt(pick(2 ** 30));
        return (trial ? key << 8n : 0n) | BigInt(id);
      });
      const expected = [...keys].sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
      assert.deepEqual(apply(layers, keys), expected);
      assert.equal(
        new Set([indicator, ...keys.map((k) => Number(k & 255n))]).size,
        106,
      );
    }
  }
});
