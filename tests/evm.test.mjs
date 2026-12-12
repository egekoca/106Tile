import test from "node:test";
import assert from "node:assert/strict";
import hre from "hardhat";
import {
  BrowserProvider,
  ContractFactory,
  AbiCoder,
  Interface,
  getBytes,
} from "ethers";
import { abi as webABI, batchSize } from "../packages/rules/chain.js";
import { compile } from "../scripts/compile.mjs";
import { partition } from "../packages/rules/index.js";

import { start, move } from "../packages/rules/match.js";
import { planDiscard, chooseDraw } from "../packages/rules/strategy.js";
let compiled;
async function fixture() {
  const provider = new BrowserProvider(hre.network.provider, undefined, {
    cacheTimeout: -1,
  });
  const seats = await Promise.all(
    [0, 1, 2, 3].map((i) => provider.getSigner(i)),
  );
  const { abi, bytecode } = (compiled ??= compile("TestTable"));
  const t = await new ContractFactory(abi, bytecode, seats[0]).deploy();
  await t.waitForDeployment();
  const send = async (tx) => (await tx).wait();
  const snapshot = () => t.snapshot();
  const proof = async () => {
    const [, revision, , , , , , , , , , pending] = await snapshot();
    const abi = AbiCoder.defaultAbiCoder();
    const clear = abi.encode(
      pending.map(() => "uint8"),
      pending.map((x) => Number(BigInt(x) % 256n)),
    );
    return [
      revision,
      clear,
      abi.encode(
        ["uint", "bytes32[]", "bytes"],
        [revision + 1n, pending, clear],
      ),
    ];
  };
  const finish = async () => send(t.finalize(...(await proof())));
  return { t, seats, send, snapshot, proof, finish };
}
test("Four EVM accounts · permissions, timeout, exhausted deck, left and proven win (transparent test adapter)", async () => {
  const { t, seats, send, proof, finish } = await fixture();
  const web = new Interface(webABI);
  web.forEachFunction((f) => {
    assert.equal(
      t.interface.getFunction(f.selector)?.format("sighash"),
      f.format("sighash"),
    );
  });
  const pairCount = Number(await t.sortLength());
  assert.equal(pairCount, 1174);
  const empty = await hre.network.provider.send("evm_snapshot");
  await send(t.prepare());
  await assert.rejects(t.prepare());
  await assert.rejects(t.join());
  await finish();
  for (const count of [105, ...Array(Math.ceil(pairCount / 128)).fill(128)])
    await send(t.advance(await t.revision(), count));
  assert.equal(await t.phase(), 11n);
  assert.ok((await t.rack(0)).every((h) => BigInt(h) === 0n));
  await assert.rejects(t.advance(await t.revision(), 1));
  for (const s of seats) await send(t.connect(s).join());
  assert.equal(await t.phase(), 4n);
  await send(t.advance(await t.revision(), 57));
  assert.equal(await t.phase(), 5n);
  await hre.network.provider.send("evm_revert", [empty]);
  for (const s of seats) {
    await send(t.connect(s).join());
    await assert.rejects(t.connect(s).join());
  }
  const old = await proof();
  await assert.rejects(t.finalize(old[0], old[1], "0x1234"));
  await finish();
  await assert.rejects(t.finalize(...old));
  let revision = await t.revision();
  for (const count of [
    ...Array(Math.ceil(105 / batchSize(2))).fill(batchSize(2)),
    ...Array(Math.ceil(pairCount / batchSize(3))).fill(batchSize(3)),
    ...Array(Math.ceil(57 / batchSize(4))).fill(batchSize(4)),
  ]) {
    await send(t.advance(revision++, count));
  }
  for (let i = 0; i < 4; i++) {
    for (let seat = 0; seat < 4; seat++) {
      const [occupied, read, published] = await t.rackAccess(
        seats[i].address,
        seat,
      );
      assert.equal(occupied, seat === 0 ? 32767n : 16383n);
      assert.equal(read, seat === i ? occupied : 0n);
      assert.equal(published, 0n);
    }
  }
  const racks = await Promise.all([0, 1, 2, 3].map((i) => t.rack(i)));
  const tiles = racks.flat().filter((h) => BigInt(h) !== 0n);
  assert.equal(tiles.length, 57);
  assert.equal(new Set(tiles).size, 57);
  assert.equal(await t.allowed(tiles[0], seats[0].address), true);
  assert.equal(await t.allowed(tiles[0], seats[1].address), false);
  await assert.rejects(t.connect(seats[1]).discard(revision, 1));
  await assert.rejects(t.draw(revision, false));
  await assert.rejects(t.timeout(revision));
  await assert.rejects(t.declare(revision, new Uint8Array(15), "0x"));
  const exhaustion = await hre.network.provider.send("evm_snapshot");
  const seen = new Set([
    Number(await t.indicator()),
    ...tiles.map((h) => Number(BigInt(h) % 256n)),
  ]);
  for (let turn = 0; turn <= 48; turn++) {
    const player = t.connect(seats[turn % 4]);
    if (turn) {
      await send(player.draw(await t.revision(), false));
      const drawn = (await t.rack(turn % 4))[14];
      const id = Number(BigInt(drawn) % 256n);
      assert.ok(id < 106 && !seen.has(id));
      assert.equal(await t.revealed(drawn), false);
      seen.add(id);
    }
    await send(player.discard(await t.revision(), 14));
    await finish();
    assert.equal(await t.stock(), BigInt(48 - turn));
  }
  assert.equal(seen.size, 106);
  assert.equal(await t.phase(), 10n);
  assert.equal(await t.winner(), 4n);
  await assert.rejects(t.draw(await t.revision(), false));
  await hre.network.provider.send("evm_revert", [exhaustion]);
  const bad = await hre.network.provider.send("evm_snapshot");
  await send(
    t.declare(
      revision,
      Uint8Array.from({ length: 15 }, (_, i) => i),
      "0x0e",
    ),
  );
  await finish();
  assert.equal(await t.winner(), 4n);
  assert.equal(await t.turn(), 1n);
  await hre.network.provider.send("evm_revert", [bad]);
  const snap = await hre.network.provider.send("evm_snapshot");
  await send(t.discard(revision++, 14));
  assert.equal(await t.revealed(tiles[0]), false);
  assert.equal(await t.revealed(tiles[14]), true);
  await finish();
  revision++;
  const two = t.connect(seats[1]);
  await send(two.draw(revision++, true));
  assert.equal((await t.rack(1))[14], tiles[14]);
  const [, otherRead, publicAfterPickup] = await t.rackAccess(
    seats[2].address,
    1,
  );
  assert.equal(otherRead, 0n);
  assert.equal(publicAfterPickup, 1n << 14n);
  await assert.rejects(two.draw(revision, false));
  await send(two.discard(revision++, 14));
  await finish();
  revision++;
  await send(t.connect(seats[2]).draw(revision++, false));
  assert.equal(await t.stock(), 47n);
  await hre.network.provider.send("evm_increaseTime", [91]);
  await send(t.timeout(revision++));
  await finish();
  await finish();
  revision += 2n;
  assert.equal(await t.turn(), 3n);
  await hre.network.provider.send("evm_increaseTime", [91]);
  await send(t.timeout(revision++));
  await finish();
  await finish();
  assert.equal(await t.stock(), 46n);
  assert.equal(await t.turn(), 0n);
  await hre.network.provider.send("evm_revert", [snap]);
  const hand = racks[0].map((h) => Number(BigInt(h) % 256n));
  const groups = partition(hand.slice(0, 14), 39);
  const order = Uint8Array.from([
    ...groups.flat().map((x) => hand.indexOf(x)),
    14,
  ]);
  await send(
    t.declare(
      await t.revision(),
      order,
      Uint8Array.from(groups.map((g) => g.length)),
    ),
  );
  const claim = await proof();
  await finish();
  assert.equal(await t.winner(), 0n);
  assert.equal(getBytes(await t.winningTiles()).length, 14);
  await assert.rejects(t.finalize(...claim));
  assert.equal(await t.phase(), 10n);
});

test("A full bot match produces the same hands, discards and winner in JS and Solidity", async (ctx) => {
  const { t, seats, send, snapshot, finish } = await fixture();
  let seed = 4;
  const pick = (n) =>
    ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const g = start(0, pick);
  const dealOrder = Array.from(
    { length: 57 },
    (_, i) => g.hands[i % 4][Math.floor(i / 4)],
  );
  await send(
    t.setDeck(
      Uint8Array.from([
        ...dealOrder,
        ...g.stock.slice().reverse(),
        g.indicator,
      ]),
    ),
  );
  for (const seat of seats) await send(t.connect(seat).join());
  await finish();
  for (let i = 0; i < 20; i++) {
    const [phase, v] = await snapshot();
    if (phase === 5n) break;
    await send(t.advance(v, 117));
  }
  const read = async (i) =>
    (await t.rack(i))
      .filter((h) => BigInt(h) !== 0n)
      .map((h) => Number(BigInt(h) % 256n));
  const byId = (a, b) => a - b;
  let left = 0,
    stock = 0;
  while (!g.ended && g.revision < 350) {
    const { turn, phase, joker, revision } = g;
    const player = t.connect(seats[turn]);
    const hand = g.hands[turn];
    const rack = await read(turn);
    assert.deepEqual([...rack].sort(byId), [...hand].sort(byId));
    const v = await t.revision();
    let intent;
    if (phase === "draw") {
      const action = chooseDraw(
        hand,
        joker,
        g.discards[(turn + 3) % 4].at(-1),
        pick,
      );
      intent = { action };
      if (action === "left") left++;
      else stock++;
      await send(player.draw(v, action === "left"));
    } else {
      intent = planDiscard(hand, joker);
      const slot = rack.indexOf(intent.tile);
      if (intent.action === "win") {
        const groups = partition(
          rack.filter((x) => x !== intent.tile),
          joker,
        );
        await send(
          player.declare(
            v,
            Uint8Array.from([
              ...groups.flat().map((x) => rack.indexOf(x)),
              slot,
            ]),
            Uint8Array.from(groups.map((a) => a.length)),
          ),
        );
      } else await send(player.discard(v, slot));
      await finish();
    }
    move(g, turn, { revision, ...intent }, 0);
    const [p, , , , u, i, s, w, , , piles] = await snapshot();
    assert.equal(Number(p), g.ended ? 10 : g.phase === "discard" ? 5 : 6);
    assert.equal(Number(u), g.turn);
    assert.equal(Number(i), g.indicator);
    assert.equal(Number(s), g.stock.length);
    assert.equal(Number(w), g.winner ?? 4);
    assert.deepEqual(
      piles.map((x) => Array.from(getBytes(x))),
      g.discards,
    );
  }
  assert.ok(g.ended && g.winner != null && left && stock);
  assert.deepEqual(
    Array.from(getBytes(await t.winningTiles())).sort(byId),
    [...g.hands[g.winner]].sort(byId),
  );
  ctx.diagnostic(
    g.revision +
      " moves, " +
      stock +
      " stock draws, " +
      left +
      " left pickups, seat " +
      (g.winner + 1) +
      " won.",
  );
});
